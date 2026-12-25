#!/usr/bin/env python3
"""Generate reviewed complete US English sentences with explicit Ava natural en-US voice."""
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
from edge_tts import voices as voice_api

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent.parent
OUTPUT = ROOT / 'audio'
GENERATOR = 'newconcept-natural-us-audio-v1'
spec = importlib.util.spec_from_file_location('nce_natural_us_edge_provider', ROOT / 'edge-provider.py')
provider = importlib.util.module_from_spec(spec)
spec.loader.exec_module(provider)
PROFILE = provider.PROFILE
ENDPOINT = provider.ENDPOINT
STOP = threading.Event()
LOCK = threading.Lock()
PAUSE_UNTIL = 0.0
METRICS = {'synthesisAttempts':0, 'http429':0, 'http403':0, 'transportRetries':0, 'http5xxRetries':0, 'websocketConnections':0, 'voiceCatalogRetries':0}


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


def utf16_length(text):
    return len(text.encode('utf-16-le'))//2


def source_inventory(file):
    """Independently rebuild context passages from unchanged frozen paragraphs."""
    inventory_bytes=file.read_bytes()
    inventory=json.loads(inventory_bytes)
    if inventory.get('voice')!=PROFILE:
        raise ValueError('Natural inventory differs from selected US voice')
    directories={'1':REPO/'book1','2':REPO/'book2','3':REPO,'4':REPO/'book4'}
    lessons={};sentences={};paragraphs={}
    for book,directory in directories.items():
        frozen=json.loads((directory/'source/lessons.json').read_text())
        for lesson in frozen['lessons']:
            lessons[book,lesson['id']]=lesson
            for sentence in lesson['sentences']:
                sentences[book,lesson['id'],sentence['id']]=sentence
            for paragraph in lesson['paragraphs']:
                paragraphs[book,lesson['id'],paragraph['id']]=paragraph
    old=json.loads((REPO/'sentence-audio/source/utterances.json').read_text())
    old_units={(unit['bookId'],unit['lessonId'],unit['sentenceId']):unit for unit in old['units']}
    units={};refs={}
    for unit in inventory['units']:
        key=str(unit['bookId']),unit['lessonId'],unit['sentenceId']
        frozen=sentences.get(key);previous=old_units.get(key)
        if key in units or not frozen or not previous:
            raise ValueError('Unknown or duplicate natural sentence inventory key')
        if unit['sourceText']!=frozen['text'] or previous['sourceText']!=frozen['text'] or unit['spokenText']!=previous['spokenText']:
            raise ValueError('Natural sentence changes frozen source or reviewed pronunciation: '+str(key))
        if unit['paragraphId']!=frozen.get('paragraph_id'):
            raise ValueError('Natural sentence has wrong frozen paragraph: '+str(key))
        units[key]=unit;refs['sentence',*key]=unit
    if set(units)!=set(sentences):
        raise ValueError('Natural inventory does not cover all frozen sentences exactly')
    covered_paragraphs=set()
    for passage in inventory['passages']:
        book=str(passage['bookId']);lesson_id=passage['lessonId']
        key='passage',book,lesson_id,passage['passageId']
        if key in refs or (book,lesson_id) not in lessons:
            raise ValueError('Unknown or duplicate passage inventory key')
        paragraph_ids=passage['paragraphIds']
        if not paragraph_ids or len(set(paragraph_ids))!=len(paragraph_ids):
            raise ValueError('Passage needs distinct ordered frozen paragraphs')
        original=lessons[book,lesson_id]['paragraphs']
        positions=[next((i for i,p in enumerate(original) if p['id']==pid),-1) for pid in paragraph_ids]
        if positions!=list(range(positions[0],positions[0]+len(positions))) or positions[0]<0:
            raise ValueError('Passage paragraphs are missing, reordered or not contiguous')
        selected=[paragraphs[book,lesson_id,pid] for pid in paragraph_ids]
        source='\n'.join(paragraph['text'] for paragraph in selected)
        expected_ids=[sid for paragraph in selected for sid in paragraph['sentence_ids']]
        if source!=passage['sourceText'] or expected_ids!=passage['sentenceIds']:
            raise ValueError('Passage does not reconstruct frozen paragraphs and sentence order')
        spans=passage['sentenceSpans']
        if len(spans)!=len(expected_ids):
            raise ValueError('Passage lacks complete sentence spans')
        cursor=0;parts=[]
        for sid,span in zip(expected_ids,spans):
            unit=units[book,lesson_id,sid]
            position=source.find(unit['sourceText'],cursor)
            if position<0 or span['sentenceId']!=sid or span['sourceStart']!=utf16_length(source[:position]) or span['sourceEnd']!=utf16_length(source[:position+len(unit['sourceText'])]):
                raise ValueError('Passage source sentence span differs from frozen text')
            parts.append(source[cursor:position])
            if span['spokenStart']!=utf16_length(''.join(parts)):
                raise ValueError('Passage spoken span start is incorrect')
            parts.append(unit['spokenText'])
            if span['spokenEnd']!=utf16_length(''.join(parts)):
                raise ValueError('Passage spoken span end is incorrect')
            cursor=position+len(unit['sourceText'])
        parts.append(source[cursor:])
        if ''.join(parts)!=passage['spokenText']:
            raise ValueError('Passage changes source gaps or reviewed pronunciation')
        for pid in paragraph_ids:
            pkey=book,lesson_id,pid
            if pkey in covered_paragraphs:
                raise ValueError('Frozen paragraph occurs in multiple context passages')
            covered_paragraphs.add(pkey)
        refs[key]=passage
    if covered_paragraphs!=set(paragraphs):
        raise ValueError('Context passages omit frozen paragraphs')
    return refs,digest(inventory_bytes)


def validate_plan(plan,inventory_file=ROOT/'source/utterances.json',require_full=False):
    if not isinstance(plan,list) or not plan:
        raise ValueError('Plan must be a nonempty list')
    ids=set();seen_refs=set()
    inventory_refs,inventory_sha=source_inventory(inventory_file)
    for item in plan:
        identifier = item.get('id','')
        if not re.fullmatch(r'N-[0-9a-f]{16}',identifier) or identifier in ids:
            raise ValueError(f'Unsafe or duplicate ID: {identifier}')
        ids.add(identifier)
        if item.get('voice') != PROFILE:
            raise ValueError(f'Voice differs from explicit reviewed US profile: {identifier}')
        spoken = item.get('spokenText');segments = item.get('segments')
        if not isinstance(spoken,str) or not spoken.strip() or not isinstance(segments,list) or len(segments)!=1:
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
            kind=ref.get('kind');book=str(ref.get('bookId'));lesson=ref.get('lessonId')
            if kind not in ('sentence','passage'):
                raise ValueError(f'Unknown reference kind: {identifier}')
            ref_id=ref.get('sentenceId') if kind=='sentence' else ref.get('passageId')
            key=kind,book,lesson,ref_id
            approved=inventory_refs.get(key)
            if not approved or approved['sourceText']!=ref.get('sourceText') or approved['spokenText']!=spoken or approved['audioId']!=identifier:
                raise ValueError(f'Reference differs from validated frozen natural inventory: {identifier}/{key}')
            if kind=='passage' and approved['paragraphIds']!=ref.get('paragraphIds'):
                raise ValueError(f'Passage reference paragraph IDs differ: {identifier}/{key}')
            if key in seen_refs:
                raise ValueError(f'Duplicate source reference: {identifier}/{key}')
            seen_refs.add(key)
    if require_full and seen_refs!=set(inventory_refs):
        raise ValueError('Full plan omits validated sentence or context references')
    return {'audioItems':len(plan),'segments':sum(len(x['segments']) for x in plan),
        'sourceRefs':sum(len(x['sourceRefs']) for x in plan),'voice':PROFILE,
        'sentenceRefs':sum(key[0]=='sentence' for key in seen_refs),
        'passageRefs':sum(key[0]=='passage' for key in seen_refs),
        'coversEntireInventory':seen_refs==set(inventory_refs),'inventorySHA256':inventory_sha,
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
            'label':'自然美式英语合成朗读 · Ava','provider':PROFILE['provider'],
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
    catalogue_errors=[]
    for attempt in range(2):
        try:
            async with aiohttp.ClientSession(trust_env=False,timeout=aiohttp.ClientTimeout(total=10)) as catalogue_session:
                catalogue_proxy=urllib.request.getproxies().get('https') if provider.TRANSPORT_ROUTE=='system-proxy' else None
                voices=await asyncio.wait_for(voice_api.__list_voices(catalogue_session,voice_api._SSL_CTX,catalogue_proxy),timeout=10)
            catalogue_evidence={'mode':'fresh-live-fetch','fetchedAt':now(),'boundedRetries':attempt,
                'transportRoute':provider.TRANSPORT_ROUTE,'environmentProxyDisabled':True}
            break
        except (aiohttp.ClientError,OSError,TimeoutError) as error:
            catalogue_errors.append({'type':type(error).__name__,'error':str(error),'time':now()})
            METRICS['voiceCatalogRetries']+=1
            print(f'Voice catalogue transport failure {attempt+1}/2: {type(error).__name__}',flush=True)
            if attempt==0:await asyncio.sleep(2)
    else:
        snapshot=REPO/'verification/english-prosody/live-us-voices.json'
        snapshot_bytes=snapshot.read_bytes()
        voices=json.loads(snapshot_bytes)
        catalogue_evidence={'mode':'cached-live-snapshot','snapshot':str(snapshot.relative_to(REPO)),
            'snapshotSHA256':digest(snapshot_bytes),
            'capturedAt':datetime.datetime.fromtimestamp(snapshot.stat().st_mtime,datetime.timezone.utc).isoformat(),
            'fetchFailed':True,'boundedAttempts':2,'attemptTimeoutSeconds':10,'fetchErrors':catalogue_errors,
            'scope':'Actual live provider catalogue captured earlier in this task; not a fresh successful fetch.'}
    matching=[voice for voice in voices if voice['ShortName']==PROFILE['name'] and voice['Locale']=='en-US']
    if len(matching)!=1:raise ValueError('Reviewed US voice is not in the live provider catalogue')
    manifest['liveVoiceMetadata']=matching[0];manifest['voiceCatalogueEvidence']=catalogue_evidence
    atomic_json(manifest_file,manifest)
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
    parser.add_argument('--inventory',type=Path,default=ROOT/'source/utterances.json')
    parser.add_argument('--validate-only',action='store_true')
    parser.add_argument('--concurrency',type=int,choices=(1,2,3,6,8),default=6)
    args=parser.parse_args();plan_bytes=args.plan.read_bytes();plan=json.loads(plan_bytes)
    summary=validate_plan(plan,args.inventory,require_full=args.plan.resolve()==(ROOT/'source/audio-plan.json').resolve())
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
        'transportRoute':provider.TRANSPORT_ROUTE,'environmentProxyDisabled':True,
        'inventory':str(args.inventory.resolve()),'inventorySHA256':summary['inventorySHA256'],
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
    if digest(args.inventory.read_bytes())!=manifest['inventorySHA256']:
        errors.append({'error':'Validated natural inventory changed during generation','time':now()})
    manifest.update({'complete':not errors and len(results)==len(plan),'completedAt':now(),
        'completedCount':len(results),'runCounts':counts,'errors':errors,'network':dict(METRICS),
        'items':[results[item['id']] for item in plan if item['id'] in results]})
    atomic_json(manifest_file,manifest)
    print(json.dumps({'complete':manifest['complete'],'completed':len(results),'requested':len(plan),
        'counts':counts,'network':METRICS,'errors':errors,'manifest':str(manifest_file)},ensure_ascii=False),flush=True)
    return 0 if manifest['complete'] else 1


if __name__=='__main__':sys.exit(main())


