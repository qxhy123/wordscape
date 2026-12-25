#!/usr/bin/env python3
"""Generate local Japanese expression audio from a frozen, reviewed input plan."""
import argparse
import array
import concurrent.futures
import datetime
import email.utils
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / 'audio'
RECEIPTS = OUTPUT / '.receipts'
GENERATOR = 'newconcept-categorized-expression-audio-v1'
PROFILE = {'provider': 'Google Translate public TTS', 'endpoint': 'https://translate.google.com/translate_tts', 'client': 'tw-ob', 'language': 'ja', 'processing': 'original-mp3-v1'}
STOP = threading.Event()
LOCK = threading.Lock()
LOCAL = threading.local()
PAUSE_UNTIL = 0.0
METRICS = {'httpAttempts': 0, 'http429': 0, 'transportRetries': 0, 'http5xxRetries': 0}


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def checked_directory(directory):
    if directory.is_symlink():
        raise ValueError(f'Refusing symlink directory {directory}')
    directory.mkdir(exist_ok=True)


def atomic_json(file, value):
    if file.is_symlink():
        raise ValueError(f'Refusing symlink receipt {file}')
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


def inspect(file):
    probe = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,sample_rate,channels', '-of', 'json', str(file)]))
    duration = float(probe['format']['duration'])
    stream = probe['streams'][0]
    if duration <= 0 or stream['codec_name'] != 'mp3':
        raise ValueError(f'Not positive-duration MP3: {file}')
    pcm = subprocess.check_output(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-xerror', '-i', str(file), '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', '1', '-ar', '24000', '-'])
    samples = array.array('f')
    samples.frombytes(pcm)
    if sys.byteorder != 'little':
        samples.byteswap()
    peak = max((abs(value) for value in samples), default=0)
    audible = sum(abs(value) > 0.0001 for value in samples)
    if peak <= 0.001 or audible < 240:
        raise ValueError(f'Silent or insufficient speech: {file}')
    return {'duration': duration, 'codec': 'mp3', 'sampleRate': int(stream['sample_rate']), 'channels': stream['channels'], 'bytes': file.stat().st_size, 'peak': peak, 'rms': (sum(value * value for value in samples) / len(samples)) ** 0.5, 'audibleSamples': audible, 'sha256': digest(file.read_bytes()), 'fullyDecodedAndNonSilent': True, 'validation': 'ffprobe + strict full PCM decode + non-silent + SHA256'}


def metric(name):
    with LOCK:
        METRICS[name] += 1


def wait_allowed():
    while not STOP.is_set():
        with LOCK:
            remaining = PAUSE_UNTIL - time.monotonic()
        if remaining <= 0:
            return
        STOP.wait(min(remaining, 1))
    raise RuntimeError('Generation stopped')


def request_audio(url):
    target = urllib.parse.urlsplit(url)
    proxy_url = urllib.request.getproxies().get('https')
    proxy = urllib.parse.urlsplit(proxy_url) if proxy_url else None
    if proxy and (proxy.scheme != 'http' or proxy.username or proxy.password):
        request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=35) as response:
            return response.read(), response.geturl(), response.headers
    connection = getattr(LOCAL, 'connection', None)
    try:
        if connection is None:
            context = ssl.create_default_context()
            if proxy and not urllib.request.proxy_bypass(target.hostname):
                connection = http.client.HTTPSConnection(proxy.hostname, proxy.port or 80, timeout=35, context=context)
                connection.set_tunnel(target.hostname, target.port or 443)
            else:
                connection = http.client.HTTPSConnection(target.hostname, target.port or 443, timeout=35, context=context)
            LOCAL.connection = connection
        connection.request('GET', target.path + '?' + target.query, headers={'User-Agent': 'Mozilla/5.0', 'Connection': 'keep-alive'})
        response = connection.getresponse()
        data = response.read()
        if response.will_close:
            connection.close()
            LOCAL.connection = None
        if response.status != 200:
            raise urllib.error.HTTPError(url, response.status, response.reason, response.headers, None)
        return data, url, response.headers
    except Exception:
        if connection:
            connection.close()
        LOCAL.connection = None
        raise


def retry_after(value, fallback):
    try:
        return max(1, float(value))
    except (TypeError, ValueError):
        try:
            return max(1, email.utils.parsedate_to_datetime(value).timestamp() - time.time())
        except (TypeError, ValueError, AttributeError):
            return fallback


def download(query):
    global PAUSE_UNTIL
    url = PROFILE['endpoint'] + '?' + urllib.parse.urlencode({'ie': 'UTF-8', 'q': query, 'tl': 'ja', 'client': 'tw-ob'})
    for attempt in range(6):
        wait_allowed()
        metric('httpAttempts')
        try:
            data, actual_url, headers = request_audio(url)
            content_type = headers.get('Content-Type', '')
            if not content_type.startswith('audio/'):
                raise ValueError(f'Non-audio response: {content_type}')
            return data, actual_url, content_type
        except urllib.error.HTTPError as error:
            if error.code == 429:
                metric('http429')
                seconds = retry_after(error.headers.get('Retry-After'), 30 * (attempt + 1))
                with LOCK:
                    PAUSE_UNTIL = max(PAUSE_UNTIL, time.monotonic() + seconds)
                print(f'HTTP 429: all workers pause {seconds:.1f}s', flush=True)
            elif error.code >= 500:
                metric('http5xxRetries')
                STOP.wait(min(2 ** attempt, 12))
            else:
                raise
        except (urllib.error.URLError, OSError, http.client.HTTPException) as error:
            metric('transportRetries')
            print(f'Transport retry {attempt + 1}/6: {type(error).__name__}', flush=True)
            STOP.wait(min(2 ** attempt, 12))
        if attempt == 5:
            raise RuntimeError(f'No successful response after six attempts: {query}')
    raise RuntimeError('No audio response')


def load_reuse():
    reuse = {}
    source = ROOT.parent / 'kanji/audio/manifest.json'
    manifest = json.loads(source.read_text())
    if manifest.get('generatorId') != 'newconcept-kanji-reviewed-word-audio-v1':
        raise ValueError('Unrecognized existing kanji manifest')
    for item in manifest['items']:
        url = urllib.parse.urlsplit(item.get('sourceUrl', ''))
        params = urllib.parse.parse_qs(url.query)
        query = item.get('actualQuery')
        if item.get('type') == 'synthesis' and item.get('provider') == 'Google Translate public TTS' and url.scheme == 'https' and url.netloc == 'translate.google.com' and url.path == '/translate_tts' and params.get('tl') == ['ja'] and params.get('client') == ['tw-ob'] and params.get('q') == [query]:
            reuse.setdefault(query, (source.parent / item['file'], item))
    return reuse


def process(item, reuse):
    identifier = item['id']
    destination = OUTPUT / (identifier + '.mp3')
    receipt_file = RECEIPTS / (identifier + '.json')
    if destination.is_symlink() or receipt_file.is_symlink():
        raise ValueError('Refusing symlink audio or receipt')
    if destination.exists():
        if not receipt_file.exists():
            raise ValueError(f'Refusing unowned audio {identifier}')
        receipt = json.loads(receipt_file.read_text())
        old = receipt.get('item', {})
        if receipt.get('generatorId') != GENERATOR or receipt.get('status') != 'complete' or old.get('id') != identifier or old.get('query') != item['query'] or old.get('profile') != PROFILE or old.get('sha256') != digest(destination.read_bytes()):
            raise ValueError(f'Changed/unowned cache {identifier}')
        return {**old, **inspect(destination), 'cacheVerifiedAt': now()}, 'cached'
    reused = reuse.get(item['query'])
    if reused:
        original, metadata = reused
        if original.is_symlink():
            raise ValueError('Refusing symlink reuse source')
        data = original.read_bytes()
        if digest(data) != metadata['sha256']:
            raise ValueError('Changed reuse source')
        provenance = {'sourceUrl': metadata['sourceUrl'], 'reuse': {'file': str(original.relative_to(ROOT.parent.parent)), 'sha256': metadata['sha256'], 'expression': metadata['expression'], 'reading': metadata['reading']}, 'contentType': metadata.get('contentType', 'audio/mpeg')}
        status = 'reused'
    else:
        data, url, content_type = download(item['query'])
        provenance = {'sourceUrl': url, 'contentType': content_type}
        status = 'downloaded'
    temporary = OUTPUT / f'.{identifier}-{uuid.uuid4().hex}.mp3'
    try:
        with temporary.open('xb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        checked = inspect(temporary)
        os.link(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)
    result = {'id': identifier, 'file': identifier + '.mp3', 'query': item['query'], 'profile': PROFILE, 'type': 'synthesis', 'label': 'Google 日语整词／整句合成参考音', 'humanRecording': False, 'model': 'undisclosed', 'createdAt': now(), 'processing': 'Original MP3 bytes, no trimming, stretching, transcoding or padding.', **provenance, **checked}
    atomic_json(receipt_file, {'generatorId': GENERATOR, 'status': 'complete', 'item': result})
    return result, status


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--concurrency', type=int, choices=(1, 2, 3, 4, 5, 6), default=4)
    args = parser.parse_args()
    plan_bytes = (ROOT / 'source/audio-plan.json').read_bytes()
    plan = json.loads(plan_bytes)
    if plan.get('generatorId') != GENERATOR or plan.get('profile') != PROFILE or not plan.get('items'):
        raise ValueError('Unrecognized or empty audio plan')
    identifiers = set()
    for item in plan['items']:
        identifier = item.get('id', '')
        if not re.fullmatch(r'E-[0-9a-f]{16}', identifier) or identifier in identifiers:
            raise ValueError('Unsafe or duplicate audio ID')
        identifiers.add(identifier)
        query = item.get('query', '')
        if not isinstance(query, str) or not query.strip() or len(query) > 180 or item.get('profile') != PROFILE or not item.get('refs'):
            raise ValueError('Invalid complete utterance')
        expected = 'E-' + digest(json.dumps({**PROFILE, 'query': query}, ensure_ascii=False, separators=(',', ':')).encode())[:16]
        if identifier != expected:
            raise ValueError('Input/ID identity differs')
    checked_directory(OUTPUT)
    checked_directory(RECEIPTS)
    manifest_file = OUTPUT / 'manifest.json'
    if manifest_file.exists():
        previous = json.loads(manifest_file.read_text())
        if previous.get('generatorId') != GENERATOR:
            raise ValueError('Refusing unrelated manifest')
    manifest = {'generatorId': GENERATOR, 'schemaVersion': 1, 'profile': PROFILE, 'planSHA256': digest(plan_bytes), 'requestedCount': len(plan['items']), 'requestedIds': [item['id'] for item in plan['items']], 'startedAt': now(), 'complete': False, 'concurrency': args.concurrency, 'items': [], 'errors': [], 'runCounts': {'cached': 0, 'reused': 0, 'downloaded': 0}, 'authentication': 'No paid credentials, API key, account token, or authentication used.'}
    atomic_json(manifest_file, manifest)
    reuse = load_reuse()
    print(f'Started {len(plan["items"])} complete utterances; {sum(item["query"] in reuse for item in plan["items"])} exact query reuse candidates; concurrency {args.concurrency}', flush=True)
    iterator = iter(plan['items'])
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as pool:
        pending = {}
        def submit_next():
            item = next(iterator, None)
            if item is not None and not STOP.is_set():
                pending[pool.submit(process, item, reuse)] = item
        for _ in range(args.concurrency):
            submit_next()
        while pending:
            done, _ = concurrent.futures.wait(pending, return_when=concurrent.futures.FIRST_COMPLETED)
            for future in done:
                item = pending.pop(future)
                try:
                    result, status = future.result()
                    manifest['items'].append(result)
                    manifest['runCounts'][status] += 1
                    if len(manifest['items']) % 25 == 0 or len(manifest['items']) == len(plan['items']):
                        print(f'{len(manifest["items"])}/{len(plan["items"])} verified; {manifest["runCounts"]}; {item["query"]}', flush=True)
                    submit_next()
                except Exception as error:
                    STOP.set()
                    manifest['errors'].append({'id': item['id'], 'message': str(error), 'time': now()})
                    print(f'STOPPED {item["id"]}: {error}', file=sys.stderr, flush=True)
                manifest['metrics'] = dict(METRICS)
                manifest['updatedAt'] = now()
                atomic_json(manifest_file, manifest)
    manifest['complete'] = not manifest['errors'] and len(manifest['items']) == len(plan['items'])
    manifest['completedAt'] = now()
    atomic_json(manifest_file, manifest)
    print(json.dumps({'complete': manifest['complete'], 'items': len(manifest['items']), 'runCounts': manifest['runCounts'], 'metrics': METRICS, 'errors': manifest['errors']}, ensure_ascii=False), flush=True)
    return 0 if manifest['complete'] else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        STOP.set()
        sys.exit(130)
