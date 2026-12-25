#!/usr/bin/env python3
"""Generate exactly planned sentence audio; write only to this module's audio/."""
import argparse
import concurrent.futures
import datetime
import email.utils
import hashlib
import http.client
import importlib.util
import json
import os
from pathlib import Path
import re
import signal
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent.parent
OUTPUT = ROOT / 'audio'
GENERATOR = 'newconcept-planned-sentence-audio-v1'
ENDPOINT = 'https://translate.google.com/translate_tts'
LANGUAGES = {'ja', 'zh-CN', 'en'}
MAX_CHARS = 180
STOP = threading.Event()
LOCK = threading.Lock()
PAUSE_UNTIL = 0.0
TRANSPORT = threading.local()
METRICS = {'httpAttempts': 0, 'http429': 0, 'transportRetries': 0, 'http5xxRetries': 0}
spec = importlib.util.spec_from_file_location('readonly_word_audio_inspector', ROOT.parent / 'kanji/generate-audio.py')
inspector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inspector)


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def identity(value):
    return digest(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode())


def checked_directory(directory):
    if directory.is_symlink():
        raise ValueError(f'Refusing symlink directory: {directory}')
    directory.mkdir(exist_ok=True)
    if not directory.is_dir():
        raise ValueError(f'Not a directory: {directory}')


def atomic_json(file, value):
    if file.is_symlink():
        raise ValueError(f'Refusing symlink JSON: {file}')
    temporary = file.parent / f'.{file.name}-{uuid.uuid4().hex}.tmp'
    try:
        with temporary.open('x') as stream:
            json.dump(value, stream, ensure_ascii=False, indent=2)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        temporary.replace(file)
    finally:
        temporary.unlink(missing_ok=True)


def read_owned(file, kind):
    if file.is_symlink():
        raise ValueError(f'Refusing symlink receipt: {file}')
    if not file.exists():
        return None
    value = json.loads(file.read_text())
    if value.get('generatorId') != GENERATOR or value.get('kind') != kind:
        raise ValueError(f'Refusing unrelated receipt: {file}')
    return value


def audio_identity(item):
    return identity({'spokenText': item['spokenText'], 'segments': item['segments'],
                     'endpoint': ENDPOINT, 'client': 'tw-ob', 'processing': 'mp3-packet-copy-v1'})


def validate_plan(plan):
    if not isinstance(plan, list) or not plan:
        raise ValueError('Plan must be a nonempty list')
    ids = set()
    books = {}
    for item in plan:
        identifier = item.get('id', '')
        if not re.fullmatch(r'J-[0-9a-f]{16}', identifier) or identifier in ids:
            raise ValueError(f'Unsafe or duplicate sentence ID: {identifier}')
        ids.add(identifier)
        spoken = item.get('spokenText')
        segments = item.get('segments')
        if not isinstance(spoken, str) or not spoken.strip() or not isinstance(segments, list) or not segments:
            raise ValueError(f'Missing spoken text/segments: {identifier}')
        for segment in segments:
            if not isinstance(segment, dict) or set(segment) != {'text', 'language'}:
                raise ValueError(f'Segment must contain exactly text and language: {identifier}')
            text = segment['text']
            if not isinstance(text, str) or not text.strip() or len(text) > MAX_CHARS:
                raise ValueError(f'Segment empty or longer than {MAX_CHARS} Unicode characters: {identifier}')
            if segment['language'] not in LANGUAGES:
                raise ValueError(f'Unsupported language: {identifier}')
        if ''.join(segment['text'] for segment in segments) != spoken:
            raise ValueError(f'Segments do not reconstruct the complete spokenText: {identifier}')
        references = item.get('sourceRefs')
        if not isinstance(references, list) or not references:
            raise ValueError(f'Missing source references: {identifier}')
        for ref in references:
            book = ref.get('bookId')
            if book not in {'beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2', 'advanced-1', 'advanced-2'}:
                raise ValueError(f'Unknown source book: {identifier}')
            if book not in books:
                frozen = json.loads((ROOT.parent / book / 'source/lessons.json').read_text())
                books[book] = {sentence['id']: (lesson['id'], sentence['text'])
                               for lesson in frozen['lessons'] for sentence in lesson['sentences']}
            if books[book].get(ref.get('sentenceId')) != (ref.get('lessonId'), ref.get('sourceText')):
                raise ValueError(f'Reference differs from frozen source: {identifier}/{book}/{ref.get("sentenceId")}')
    return {'sentences': len(plan), 'segments': sum(len(x['segments']) for x in plan),
            'sourceRefs': sum(len(x['sourceRefs']) for x in plan),
            'languages': sorted({s['language'] for x in plan for s in x['segments']}),
            'maxSegmentCharacters': max(len(s['text']) for x in plan for s in x['segments'])}


def retry_after(value, fallback):
    try:
        return max(0, float(value))
    except (TypeError, ValueError):
        try:
            return max(0, email.utils.parsedate_to_datetime(value).timestamp() - time.time())
        except (TypeError, ValueError, AttributeError):
            return fallback


def metric(name):
    with LOCK:
        METRICS[name] += 1


def wait_until_allowed():
    while not STOP.is_set():
        with LOCK:
            wait = PAUSE_UNTIL - time.monotonic()
        if wait <= 0:
            return
        STOP.wait(min(wait, 1.0))
    raise RuntimeError('Stopped; no further network requests')


def request_audio(url):
    """Reuse a validated TLS connection per worker instead of repeated handshakes."""
    target = urllib.parse.urlsplit(url)
    proxy_url = urllib.request.getproxies().get('https')
    proxy = urllib.parse.urlsplit(proxy_url) if proxy_url else None
    if proxy and (proxy.scheme != 'http' or proxy.username or proxy.password):
        # Preserve urllib's existing support for nonstandard/authenticated proxies.
        request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=35) as response:
            return response.read(), response.geturl(), response.headers
    connection = getattr(TRANSPORT, 'connection', None)
    try:
        if connection is None:
            context = ssl.create_default_context()
            if proxy and not urllib.request.proxy_bypass(target.hostname):
                connection = http.client.HTTPSConnection(proxy.hostname, proxy.port or 80,
                                                         timeout=35, context=context)
                connection.set_tunnel(target.hostname, target.port or 443)
            else:
                connection = http.client.HTTPSConnection(target.hostname, target.port or 443,
                                                         timeout=35, context=context)
            TRANSPORT.connection = connection
        connection.request('GET', target.path + '?' + target.query,
                           headers={'User-Agent': 'Mozilla/5.0', 'Connection': 'keep-alive'})
        response = connection.getresponse()
        data = response.read()
        headers = response.headers
        if response.will_close:
            connection.close()
            TRANSPORT.connection = None
        if response.status != 200:
            raise urllib.error.HTTPError(url, response.status, response.reason, headers, None)
        return data, url, headers
    except Exception:
        if connection:
            connection.close()
        TRANSPORT.connection = None
        raise


def download(text, language):
    global PAUSE_UNTIL
    url = ENDPOINT + '?' + urllib.parse.urlencode({'ie': 'UTF-8', 'q': text, 'tl': language, 'client': 'tw-ob'})
    http_failures = 0
    for attempt in range(8):
        wait_until_allowed()
        metric('httpAttempts')
        try:
            data, actual_url, headers = request_audio(url)
            content_type = headers.get('Content-Type', '')
            if not content_type.startswith('audio/'):
                raise ValueError(f'Non-audio response: {content_type}')
            return data, actual_url, content_type
        except urllib.error.HTTPError as error:
            http_failures += 1
            if error.code == 429:
                metric('http429')
                seconds = max(1, retry_after(error.headers.get('Retry-After'), 30 * (attempt + 1)))
                with LOCK:
                    PAUSE_UNTIL = max(PAUSE_UNTIL, time.monotonic() + seconds)
                print(f'HTTP 429: all workers pause {seconds:.1f}s; HTTP failure {http_failures}/3', flush=True)
                if http_failures == 3 or attempt == 7:
                    raise
                continue
            if error.code < 500 or http_failures == 3 or attempt == 7:
                raise
            metric('http5xxRetries')
            print(f'HTTP {error.code}: HTTP failure {http_failures}/3', flush=True)
        except (urllib.error.URLError, OSError, http.client.HTTPException) as error:
            if attempt == 7:
                raise
            metric('transportRetries')
            print(f'Transport retry {attempt + 1}/8: {type(error).__name__}', flush=True)
        if STOP.wait(min(8, 2 ** (attempt + 1))):
            raise RuntimeError('Stopped during retry backoff')
    raise RuntimeError('No successful audio response')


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


def get_segment(item_id, index, segment):
    directory = OUTPUT / '.segments' / item_id
    checked_directory(directory)
    file = directory / f'{index:03}.mp3'
    receipt_file = directory / f'{index:03}.json'
    key = identity({'segment': segment, 'endpoint': ENDPOINT, 'client': 'tw-ob'})
    previous = read_owned(receipt_file, 'segment')
    cached = cached_audio(file, previous, key)
    if cached:
        if previous['status'] != 'complete':
            previous['status'] = 'complete'
            atomic_json(receipt_file, previous)
        return cached, file
    if STOP.is_set():
        raise RuntimeError('Stopped before segment download')
    data, url, content_type = download(segment['text'], segment['language'])
    temporary = directory / f'.{index:03}-{uuid.uuid4().hex}.mp3'
    try:
        with temporary.open('xb') as stream:
            stream.write(data)
        checked = inspector.inspect(temporary)
        result = {'index': index, 'text': segment['text'], 'language': segment['language'],
                  'sourceUrl': url, 'contentType': content_type, **checked,
                  'file': str(file.relative_to(OUTPUT)), 'fullyDecodedAndNonSilent': True}
        receipt = {'generatorId': GENERATOR, 'kind': 'segment', 'audioIdentity': key,
                   'createdAt': now(), 'item': result}
        publish(temporary, file, receipt_file, receipt)
        return result, file
    finally:
        temporary.unlink(missing_ok=True)


def generate_sentence(item):
    identifier = item['id']
    file = OUTPUT / f'{identifier}.mp3'
    receipt_file = OUTPUT / '.receipts' / f'{identifier}.json'
    key = audio_identity(item)
    previous = read_owned(receipt_file, 'sentence')
    cached = cached_audio(file, previous, key)
    if cached:
        cached = {**cached, 'sourceRefs': item['sourceRefs'], 'cacheVerifiedAt': now()}
        previous.update({'status': 'complete', 'item': cached})
        atomic_json(receipt_file, previous)
        return cached, 'cached'
    segments, files = [], []
    for index, segment in enumerate(item['segments']):
        metadata, segment_file = get_segment(identifier, index, segment)
        segments.append(metadata)
        files.append(segment_file)
    if ''.join(s['text'] for s in segments) != item['spokenText']:
        raise ValueError('Downloaded segments fail complete spokenText reconstruction')
    temporary = OUTPUT / '.tmp' / f'{identifier}-{uuid.uuid4().hex}.mp3'
    try:
        if len(files) == 1:
            with temporary.open('xb') as stream:
                stream.write(files[0].read_bytes())
            checked = {k: segments[0][k] for k in ('duration', 'codec', 'sampleRate', 'channels', 'bytes',
                                                  'peak', 'rms', 'audibleSamples', 'sha256', 'validation')}
            if digest(temporary.read_bytes()) != checked['sha256']:
                raise ValueError('Single-segment sentence bytes changed')
            joining = {'method': 'original single-segment MP3 bytes', 'byteIdenticalToSegment': True}
        else:
            joining = join_segments(files, segments, temporary)
            checked = inspector.inspect(temporary)
        result = {'id': identifier, 'spokenText': item['spokenText'], 'segments': segments,
                  'file': file.name, 'type': 'synthesis', 'label': 'Google 合成朗读',
                  'provider': 'Google Translate public TTS', 'model': 'undisclosed', 'humanRecording': False,
                  **checked, 'fullyDecodedAndNonSilent': True, 'sourceRefs': item['sourceRefs'],
                  'assembly': joining, 'createdAt': now(),
                  'completeness': 'All planned segment text and ordered MP3 packets retained; technical decoding does not establish pronunciation or semantic completeness.'}
        receipt = {'generatorId': GENERATOR, 'kind': 'sentence', 'audioIdentity': key,
                   'createdAt': now(), 'item': result}
        publish(temporary, file, receipt_file, receipt)
        return result, 'generated'
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', type=Path, default=ROOT / 'source/audio-plan.json')
    parser.add_argument('--validate-only', action='store_true')
    parser.add_argument('--concurrency', type=int, choices=(1, 2, 3, 6), default=3)
    args = parser.parse_args()
    plan_bytes = args.plan.read_bytes()
    plan = json.loads(plan_bytes)
    summary = validate_plan(plan)
    print(json.dumps({'validated': True, **summary}, ensure_ascii=False), flush=True)
    if args.validate_only:
        return 0
    checked_directory(OUTPUT)
    for child in ('.receipts', '.segments', '.tmp'):
        checked_directory(OUTPUT / child)
    manifest_file = OUTPUT / 'manifest.json'
    if manifest_file.is_symlink():
        raise ValueError('Refusing symlink manifest')
    previous = json.loads(manifest_file.read_text()) if manifest_file.exists() else None
    if previous and previous.get('generatorId') != GENERATOR:
        raise ValueError('Refusing unrelated manifest')
    history = previous.get('previousRuns', []) if previous else []
    if previous:
        history.append({k: previous.get(k) for k in ('startedAt', 'completedAt', 'complete', 'completedCount', 'errors', 'network')})
    manifest = {'generatorId': GENERATOR, 'schemaVersion': 1, 'complete': False,
                'plan': str(args.plan.resolve()), 'planSHA256': digest(plan_bytes),
                'startedAt': now(), 'requestedCount': len(plan), 'completedCount': 0,
                'concurrency': args.concurrency, 'errors': [], 'items': [], 'previousRuns': history,
                'cache': 'Owned per-sentence and per-segment atomic receipts permit crash recovery.',
                'authentication': 'No account, private token or paid credentials supplied.',
                'processing': 'No text rewriting, implicit splitting, clipping, stretching, silence padding or transcoding.'}
    atomic_json(manifest_file, manifest)
    results, errors = {}, []
    counts = {'generated': 0, 'cached': 0}
    iterator = iter(plan)
    def interrupt(signum, frame):
        STOP.set()
        print('Stopping; retaining all owned audio and receipts.', flush=True)
    signal.signal(signal.SIGINT, interrupt)
    signal.signal(signal.SIGTERM, interrupt)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as pool:
        pending = {}
        def submit_next():
            if STOP.is_set():
                return
            item = next(iterator, None)
            if item is not None:
                pending[pool.submit(generate_sentence, item)] = item
        for _ in range(args.concurrency):
            submit_next()
        while pending:
            done, _ = concurrent.futures.wait(pending, return_when=concurrent.futures.FIRST_COMPLETED)
            for future in done:
                item = pending.pop(future)
                try:
                    result, state = future.result()
                    results[item['id']] = result
                    counts[state] += 1
                    if len(results) % 25 == 0 or len(results) == len(plan):
                        manifest.update({'completedCount': len(results), 'runCounts': counts,
                                         'network': dict(METRICS), 'updatedAt': now()})
                        atomic_json(manifest_file, manifest)
                        print(f'{len(results)}/{len(plan)} verified; generated={counts["generated"]}, cached={counts["cached"]}', flush=True)
                    submit_next()
                except Exception as error:
                    if isinstance(error, urllib.error.HTTPError) and error.code == 429:
                        STOP.set()
                    errors.append({'id': item['id'], 'type': type(error).__name__, 'error': str(error), 'time': now()})
                    print(f'FAILED {item["id"]}: {error}', file=sys.stderr, flush=True)
                    submit_next()
    if digest(args.plan.read_bytes()) != manifest['planSHA256']:
        errors.append({'error': 'Plan changed during generation', 'time': now()})
    manifest.update({'complete': not errors and len(results) == len(plan), 'completedAt': now(),
                     'completedCount': len(results), 'runCounts': counts, 'errors': errors,
                     'network': dict(METRICS), 'items': [results[x['id']] for x in plan if x['id'] in results]})
    atomic_json(manifest_file, manifest)
    print(json.dumps({'complete': manifest['complete'], 'completed': len(results), 'requested': len(plan),
                      'counts': counts, 'network': METRICS, 'errors': errors, 'manifest': str(manifest_file)}, ensure_ascii=False), flush=True)
    return 0 if manifest['complete'] else 1


if __name__ == '__main__':
    sys.exit(main())
