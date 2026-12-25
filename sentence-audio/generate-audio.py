#!/usr/bin/env python3
"""Generate reviewed complete US English sentences with explicit Aria en-US voice."""
import argparse
import array
import asyncio
import datetime
import email.utils
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import threading
import time
import urllib.request
import uuid

import aiohttp
import edge_tts

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
OUTPUT = ROOT / 'audio'
GENERATOR = 'newconcept-us-sentence-audio-v1'
spec = importlib.util.spec_from_file_location('nce_us_edge_provider', ROOT / 'edge-provider.py')
provider = importlib.util.module_from_spec(spec)
spec.loader.exec_module(provider)
PROFILE = provider.PROFILE
ENDPOINT = provider.ENDPOINT
STOP = threading.Event()
LOCK = threading.Lock()
PAUSE_UNTIL = 0.0
METRICS = {'synthesisAttempts':0, 'http429':0, 'http403':0, 'transportRetries':0, 'http5xxRetries':0, 'websocketConnections':0}


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def identity(value):
    return digest(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode())


def checked_directory(directory):
    if directory.is_symlink():
        raise ValueError(f'Refusing symlink directory: {directory}')
    directory.mkdir(exist_ok=True)
    if not directory.is_dir():
        raise ValueError(f'Not a directory: {directory}')


def atomic_json(file,value):
    if file.is_symlink():
        raise ValueError(f'Refusing symlink JSON: {file}')
    temporary = file.parent / f'.{file.name}-{uuid.uuid4().hex}.tmp'
    try:
        with temporary.open('x') as stream:
            json.dump(value,stream,ensure_ascii=False,indent=2)
            stream.write('\n');stream.flush();os.fsync(stream.fileno())
        temporary.replace(file)
    finally:
        temporary.unlink(missing_ok=True)


def read_owned(file,kind):
    if file.is_symlink():
        raise ValueError(f'Refusing symlink receipt: {file}')
    if not file.exists():
        return None
    value = json.loads(file.read_text())
    if value.get('generatorId') != GENERATOR or value.get('kind') != kind:
        raise ValueError(f'Refusing unrelated receipt: {file}')
    return value


def audio_identity(item):
    return identity({'spokenText':item['spokenText'],'segments':item['segments'],'voice':item['voice'],
        'endpoint':ENDPOINT,'client':'edge-tts '+provider.PINNED_CLIENT,'processing':'mp3-packet-copy-v1'})


def segment_identity(segment):
    return identity({'segment':segment,'voice':PROFILE,'endpoint':ENDPOINT,'client':'edge-tts '+provider.PINNED_CLIENT})


def validate_plan(plan):
    if not isinstance(plan,list) or not plan:
        raise ValueError('Plan must be a nonempty list')
    ids = set();books = {}
    directories = {'1':REPO/'book1','2':REPO/'book2','3':REPO,'4':REPO/'book4'}
    for item in plan:
        identifier = item.get('id','')
        if not re.fullmatch(r'E-[0-9a-f]{16}',identifier) or identifier in ids:
            raise ValueError(f'Unsafe or duplicate ID: {identifier}')
        ids.add(identifier)
        if item.get('voice') != PROFILE:
            raise ValueError(f'Voice differs from explicit reviewed US profile: {identifier}')
        spoken = item.get('spokenText');segments = item.get('segments')
        if not isinstance(spoken,str) or not spoken.strip() or not isinstance(segments,list) or not segments:
            raise ValueError(f'Missing approved speech text: {identifier}')
        for segment in segments:
            if set(segment) != {'text','language'} or segment['language'] != 'en-US':
                raise ValueError(f'Unexpected language or segment fields: {identifier}')
            provider.validate_text(segment['text'])
        if ''.join(segment['text'] for segment in segments) != spoken:
            raise ValueError(f'Segments omit or change speech text: {identifier}')
        if not isinstance(item.get('sourceRefs'),list) or not item['sourceRefs']:
            raise ValueError(f'Missing source references: {identifier}')
        for ref in item['sourceRefs']:
            book = str(ref.get('bookId'))
            if book not in directories:
                raise ValueError(f'Unknown book: {identifier}')
            if book not in books:
                frozen = json.loads((directories[book]/'source/lessons.json').read_text())
                books[book] = {sentence['id']:(lesson['id'],sentence['text']) for lesson in frozen['lessons'] for sentence in lesson['sentences']}
            if books[book].get(ref.get('sentenceId')) != (ref.get('lessonId'),ref.get('sourceText')):
                raise ValueError(f'Reference differs from frozen source: {identifier}/{book}/{ref.get("sentenceId")}')
    return {'sentences':len(plan),'segments':sum(len(x['segments']) for x in plan),
        'sourceRefs':sum(len(x['sourceRefs']) for x in plan),'voice':PROFILE,
        'maxSegmentCharacters':max(len(s['text']) for x in plan for s in x['segments'])}


def inspect(file):
    probe = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries',
        'format=duration,size:stream=codec_name,sample_rate,channels','-of','json',str(file)]))
    duration = float(probe['format']['duration']);stream=probe['streams'][0]
    if duration<=0 or stream['codec_name']!='mp3' or int(stream['sample_rate'])!=24000 or stream['channels']!=1:
        raise ValueError(f'Unexpected MP3 profile: {file}')
    pcm = subprocess.check_output(['ffmpeg','-hide_banner','-loglevel','error','-xerror','-i',str(file),
        '-f','f32le','-acodec','pcm_f32le','-ac','1','-ar','24000','-'])
    samples=array.array('f');samples.frombytes(pcm)
    if sys.byteorder!='little':samples.byteswap()
    peak=max((abs(x) for x in samples),default=0);audible=sum(abs(x)>0.0001 for x in samples)
    if peak<=0.001 or audible<240:raise ValueError(f'Silent or insufficient speech: {file}')
    return {'duration':duration,'codec':'mp3','sampleRate':24000,'channels':1,'bytes':file.stat().st_size,
        'peak':peak,'rms':(sum(x*x for x in samples)/len(samples))**0.5,'audibleSamples':audible,
        'sha256':digest(file.read_bytes()),'validation':'ffprobe + full PCM decode + non-silent + SHA256'}


def retry_after(value,fallback):
    try:return max(0,float(value))
    except (TypeError,ValueError):
        try:return max(0,email.utils.parsedate_to_datetime(value).timestamp()-time.time())
        except (TypeError,ValueError,AttributeError):return fallback


async def wait_until_allowed():
    while not STOP.is_set():
        remaining=PAUSE_UNTIL-time.monotonic()
        if remaining<=0:return
        await asyncio.sleep(min(remaining,1))
    raise RuntimeError('Generation stopped')


async def download(text,connection):
    global PAUSE_UNTIL
    http_failures=0
    for attempt in range(6):
        await wait_until_allowed();METRICS['synthesisAttempts']+=1
        try:
            return await connection.synthesize(text)
        except aiohttp.ClientResponseError as error:
            await connection.close();http_failures+=1
            if error.status in (403,429):
                METRICS['http'+str(error.status)]+=1
                seconds=max(1,retry_after(error.headers.get('Retry-After') if error.headers else None,30 if error.status==429 else 3))
                PAUSE_UNTIL=max(PAUSE_UNTIL,time.monotonic()+seconds)
                if error.status==403:
                    try:provider.protocol.DRM.handle_client_response_error(error)
                    except Exception:pass
                print(f'HTTP {error.status}: global pause {seconds:.1f}s, failure {http_failures}/3',flush=True)
                if http_failures>=3 or attempt==5:
                    STOP.set();raise
            elif error.status>=500 and http_failures<3 and attempt<5:
                METRICS['http5xxRetries']+=1
            else:raise
        except (aiohttp.ClientError,OSError,TimeoutError,ConnectionError) as error:
            await connection.close()
            if attempt==5:raise
            METRICS['transportRetries']+=1
            print(f'Transport retry {attempt+1}/6: {type(error).__name__}',flush=True)
        await asyncio.sleep(min(6,2**(attempt+1)))
    raise RuntimeError('No complete audio response')


def packet_hashes(file):
    result = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_packets',
                             '-show_data_hash', 'sha256', '-show_entries', 'packet=data_hash,size',
                             '-of', 'json', str(file)], capture_output=True, check=True)
    return [(p['data_hash'], p['size']) for p in json.loads(result.stdout)['packets']]


def join_segments(files, receipts, destination):
    profiles = {(x['codec'], x['sampleRate'], x['channels']) for x in receipts}
    if len(profiles) != 1 or next(iter(profiles))[0] != 'mp3':
        raise ValueError('Segment codec/sampleRate/channels differ; no implicit transcoding is permitted')
    concat = destination.parent / f'.concat-{uuid.uuid4().hex}.txt'
    try:
        # Generated file names contain only safe IDs, decimal indices and hex UUIDs.
        concat.write_text('ffconcat version 1.0\n' + ''.join("file '" + str(file) + "'\n" for file in files))
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0',
                        '-i', str(concat), '-map', '0:a:0', '-c:a', 'copy', '-map_metadata', '-1',
                        '-write_xing', '0', '-id3v2_version', '0', '-n', str(destination)],
                       capture_output=True, check=True)
        expected = [packet for file in files for packet in packet_hashes(file)]
        actual = packet_hashes(destination)
        if not expected or expected != actual:
            raise ValueError('Concatenation changed or omitted ordered MP3 audio packets')
        return {'method': 'ffmpeg concat stream copy; no re-encoding',
                'packetCount': len(actual), 'orderedPacketHashesPreserved': True}
    finally:
        concat.unlink(missing_ok=True)


def cached_audio(file, receipt, expected_identity):
    if file.is_symlink():
        raise ValueError(f'Refusing symlink audio: {file}')
    if receipt and receipt.get('audioIdentity') != expected_identity:
        raise ValueError(f'Owned cache has a different approved text/language/segmentation: {file}')
    if not file.exists():
        return None
    if not receipt or digest(file.read_bytes()) != receipt['item']['sha256']:
        raise ValueError(f'Refusing unowned or changed audio: {file}')
    item = receipt['item']
    if not item.get('fullyDecodedAndNonSilent') or item['duration'] <= 0:
        raise ValueError(f'Cache has no successful full-decode receipt: {file}')
    return item


def publish(temporary, destination, receipt_file, receipt):
    # Persist ownership, hash and decode receipt before exposing the final file.
    # A crash at either side of link() can therefore be recovered without guessing.
    receipt['status'] = 'prepared'
    atomic_json(receipt_file, receipt)
    os.link(temporary, destination)
    receipt['status'] = 'complete'
    atomic_json(receipt_file, receipt)


async def get_segment(item_id,index,segment,connection):
    directory=OUTPUT/'.segments'/item_id
    checked_directory(directory)
    file=directory/f'{index:03}.mp3';receipt_file=directory/f'{index:03}.json'
    key=segment_identity(segment)
    previous=read_owned(receipt_file,'segment')
    cached=cached_audio(file,previous,key)
    if cached:
        if previous['status']!='complete':
            previous['status']='complete';atomic_json(receipt_file,previous)
        return cached,file
    if STOP.is_set():raise RuntimeError('Stopped before segment synthesis')
    data,evidence=await download(segment['text'],connection)
    temporary=directory/f'.{index:03}-{uuid.uuid4().hex}.mp3'
    try:
        with temporary.open('xb') as stream:stream.write(data)
        checked=await asyncio.to_thread(inspect,temporary)
        if evidence['boundaryEndSeconds']>checked['duration']+0.15:
            raise ValueError('Decoded audio ends before the final provider word boundary')
        evidence['audioDurationCoversBoundaries']=True
        result={'index':index,'text':segment['text'],'language':segment['language'],
            'voice':dict(PROFILE),'sourceUrl':ENDPOINT,'contentType':'audio/mpeg',
            'providerEvidence':evidence,**checked,'file':str(file.relative_to(OUTPUT)),
            'fullyDecodedAndNonSilent':True}
        receipt={'generatorId':GENERATOR,'kind':'segment','audioIdentity':key,
            'createdAt':now(),'item':result}
        publish(temporary,file,receipt_file,receipt)
        return result,file
    finally:temporary.unlink(missing_ok=True)


async def generate_sentence(item,connection):
    identifier=item['id'];file=OUTPUT/f'{identifier}.mp3'
    receipt_file=OUTPUT/'.receipts'/f'{identifier}.json';key=audio_identity(item)
    previous=read_owned(receipt_file,'sentence')
    cached=cached_audio(file,previous,key)
    if cached:
        cached={**cached,'sourceRefs':item['sourceRefs'],'cacheVerifiedAt':now()}
        previous.update({'status':'complete','item':cached});atomic_json(receipt_file,previous)
        return cached,'cached'
    segments,files=[],[]
    for index,segment in enumerate(item['segments']):
        metadata,part=await get_segment(identifier,index,segment,connection)
        segments.append(metadata);files.append(part)
    if ''.join(segment['text'] for segment in segments)!=item['spokenText']:
        raise ValueError('Downloaded segments omit or change approved text')
    temporary=OUTPUT/'.tmp'/f'{identifier}-{uuid.uuid4().hex}.mp3'
    try:
        if len(files)==1:
            with temporary.open('xb') as stream:stream.write(files[0].read_bytes())
            checked={key:segments[0][key] for key in ('duration','codec','sampleRate','channels',
                'bytes','peak','rms','audibleSamples','sha256','validation')}
            if digest(temporary.read_bytes())!=checked['sha256']:
                raise ValueError('Single-segment original bytes changed')
            assembly={'method':'original single-segment MP3 bytes','byteIdenticalToSegment':True}
        else:
            assembly=await asyncio.to_thread(join_segments,files,segments,temporary)
            checked=await asyncio.to_thread(inspect,temporary)
        result={'id':identifier,'spokenText':item['spokenText'],'voice':dict(PROFILE),
            'segments':segments,'file':file.name,'type':'synthesis',
            'label':'美式英语合成朗读 · Aria','provider':PROFILE['provider'],
            'model':PROFILE['name'],'locale':'en-US','humanRecording':False,
            **checked,'fullyDecodedAndNonSilent':True,'sourceRefs':item['sourceRefs'],
            'assembly':assembly,'createdAt':now(),
            'completeness':'Approved full text sent in one chunk per segment; complete turn.end and matching word-boundary input text received. Technical checks do not establish every pronunciation or meaning.'}
        receipt={'generatorId':GENERATOR,'kind':'sentence','audioIdentity':key,
            'createdAt':now(),'item':result}
        publish(temporary,file,receipt_file,receipt)
        return result,'generated'
    finally:temporary.unlink(missing_ok=True)


async def run_plan(plan,manifest,manifest_file,concurrency):
    results,errors={},[];counts={'generated':0,'cached':0};iterator=iter(plan)
    # Retain explicit live voice provenance for every generation run.
    voices=await edge_tts.list_voices(proxy=urllib.request.getproxies().get('https'))
    matching=[voice for voice in voices if voice['ShortName']==PROFILE['name'] and voice['Locale']=='en-US']
    if len(matching)!=1:raise ValueError('Reviewed US voice is not in the live provider catalogue')
    manifest['liveVoiceMetadata']=matching[0];atomic_json(manifest_file,manifest)
    async def worker(number):
        connection=provider.Connection()
        try:
            while not STOP.is_set():
                item=next(iterator,None)
                if item is None:return
                try:
                    result,state=await generate_sentence(item,connection)
                    results[item['id']]=result;counts[state]+=1
                    if len(results)%25==0 or len(results)==len(plan):
                        manifest.update({'completedCount':len(results),'runCounts':dict(counts),
                            'network':dict(METRICS),'updatedAt':now()})
                        atomic_json(manifest_file,manifest)
                        print(f'{len(results)}/{len(plan)} verified; generated={counts["generated"]}, cached={counts["cached"]}',flush=True)
                except Exception as error:
                    await connection.close()
                    errors.append({'id':item['id'],'type':type(error).__name__,'error':str(error),'time':now()})
                    print(f'FAILED {item["id"]}: {error}',file=sys.stderr,flush=True)
        finally:
            METRICS['websocketConnections']+=connection.connections
            await connection.close()
    await asyncio.gather(*(worker(number) for number in range(concurrency)))
    return results,errors,counts


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan',type=Path,default=ROOT/'source/audio-plan.json')
    parser.add_argument('--validate-only',action='store_true')
    parser.add_argument('--concurrency',type=int,choices=(1,2,3,6,8),default=6)
    args=parser.parse_args();plan_bytes=args.plan.read_bytes();plan=json.loads(plan_bytes)
    summary=validate_plan(plan)
    print(json.dumps({'validated':True,**summary},ensure_ascii=False),flush=True)
    if args.validate_only:return 0
    checked_directory(OUTPUT)
    for child in ('.receipts','.segments','.tmp'):checked_directory(OUTPUT/child)
    manifest_file=OUTPUT/'manifest.json'
    if manifest_file.is_symlink():raise ValueError('Refusing symlink manifest')
    previous=json.loads(manifest_file.read_text()) if manifest_file.exists() else None
    if previous and previous.get('generatorId')!=GENERATOR:raise ValueError('Refusing unrelated manifest')
    history=previous.get('previousRuns',[]) if previous else []
    if previous:history.append({key:previous.get(key) for key in ('startedAt','completedAt','complete','completedCount','errors','network','planSHA256')})
    manifest={'generatorId':GENERATOR,'schemaVersion':1,'complete':False,
        'plan':str(args.plan.resolve()),'planSHA256':digest(plan_bytes),'voice':dict(PROFILE),
        'startedAt':now(),'requestedCount':len(plan),'completedCount':0,
        'concurrency':args.concurrency,'errors':[],'items':[],'previousRuns':history,
        'cache':'Owned atomic per-sentence and per-segment receipts permit verified crash recovery.',
        'authentication':'No account, private token or paid credentials supplied.',
        'processing':'No rewritten text, arbitrary splitting, clipping, stretching, silence padding or transcoding.',
        'dependencies':{'edge-tts':edge_tts.__version__,'aiohttp':aiohttp.__version__}}
    atomic_json(manifest_file,manifest)
    def interrupt(signum,frame):
        STOP.set();print('Stopping; all owned audio and receipts retained.',flush=True)
    signal.signal(signal.SIGINT,interrupt);signal.signal(signal.SIGTERM,interrupt)
    try:results,errors,counts=asyncio.run(run_plan(plan,manifest,manifest_file,args.concurrency))
    except Exception as error:
        results,errors,counts={},[{'type':type(error).__name__,'error':str(error),'time':now()}],{'generated':0,'cached':0}
    if digest(args.plan.read_bytes())!=manifest['planSHA256']:
        errors.append({'error':'Plan changed during generation','time':now()})
    manifest.update({'complete':not errors and len(results)==len(plan),'completedAt':now(),
        'completedCount':len(results),'runCounts':counts,'errors':errors,'network':dict(METRICS),
        'items':[results[item['id']] for item in plan if item['id'] in results]})
    atomic_json(manifest_file,manifest)
    print(json.dumps({'complete':manifest['complete'],'completed':len(results),'requested':len(plan),
        'counts':counts,'network':METRICS,'errors':errors,'manifest':str(manifest_file)},ensure_ascii=False),flush=True)
    return 0 if manifest['complete'] else 1


if __name__=='__main__':sys.exit(main())


