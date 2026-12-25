#!/usr/bin/env python3
"""Generate reviewed whole-word MP3s; write only beside this script in audio/."""
import argparse
import array
import concurrent.futures
import datetime
import email.utils
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / 'audio'
KANA = ROOT.parent / 'kana'
GENERATOR = 'newconcept-kanji-reviewed-word-audio-v1'
pause_lock = threading.Lock()
pause_until = 0.0
stop = threading.Event()


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def kana_key(value):
    # Only normalize the hiragana/katakana script; keep spelling and meaning.
    value = unicodedata.normalize('NFC', value)
    return ''.join(chr(ord(c) - 0x60) if '\u30a1' <= c <= '\u30f6' else c for c in value)


def query_for(item):
    reading = unicodedata.normalize('NFC', item['reading'])
    if re.fullmatch(r'[\u30a1-\u30fa\u30fc\u30fb]+', item['expression']):
        return ''.join(chr(ord(c) + 0x60) if '\u3041' <= c <= '\u3096' else c for c in reading)
    return reading


def inspect(file):
    probe = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_entries',
        'format=duration,size:stream=codec_name,sample_rate,channels',
        '-of', 'json', str(file)
    ]))
    duration = float(probe['format']['duration'])
    stream = probe['streams'][0]
    if not duration > 0 or stream['codec_name'] != 'mp3':
        raise ValueError(f'Not a positive-duration MP3: {file}')
    pcm = subprocess.check_output([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(file),
        '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', '1', '-ar', '24000', '-'
    ])
    samples = array.array('f')
    samples.frombytes(pcm)
    if sys.byteorder != 'little':
        samples.byteswap()
    peak = max((abs(x) for x in samples), default=0)
    audible = sum(abs(x) > 0.0001 for x in samples)
    if not peak > 0.001 or audible < 240:
        raise ValueError(f'Silent or insufficient speech: {file}')
    return {
        'duration': duration, 'codec': 'mp3',
        'sampleRate': int(stream['sample_rate']), 'channels': stream['channels'],
        'bytes': file.stat().st_size, 'peak': peak,
        'rms': (sum(x * x for x in samples) / len(samples)) ** 0.5,
        'audibleSamples': audible, 'sha256': digest(file.read_bytes()),
        'validation': 'ffprobe + full PCM decode + non-silent + SHA256'
    }


def wait_for_pause():
    while not stop.is_set():
        with pause_lock:
            remaining = pause_until - time.monotonic()
        if remaining <= 0:
            return
        stop.wait(min(remaining, 1.0))
    raise RuntimeError('Generation stopped; no additional network requests')


def retry_seconds(header, fallback):
    if not header:
        return fallback
    try:
        return max(0, float(header))
    except ValueError:
        try:
            date = email.utils.parsedate_to_datetime(header)
            return max(0, date.timestamp() - time.time())
        except (TypeError, ValueError):
            return fallback


def download(query):
    global pause_until
    url = 'https://translate.google.com/translate_tts?' + urllib.parse.urlencode({
        'ie': 'UTF-8', 'q': query, 'tl': 'ja', 'client': 'tw-ob'
    })
    for attempt in range(3):
        wait_for_pause()
        try:
            request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(request, timeout=35) as response:
                kind = response.headers.get('Content-Type', '')
                if not kind.startswith('audio/'):
                    raise ValueError(f'Unexpected content type: {kind}')
                return response.read(), response.geturl(), kind
        except urllib.error.HTTPError as error:
            if error.code == 429:
                seconds = max(1, retry_seconds(error.headers.get('Retry-After'), 30 * (attempt + 1)))
                with pause_lock:
                    pause_until = max(pause_until, time.monotonic() + seconds)
                print(f'HTTP 429: pausing all requests for {seconds:.1f}s; attempt {attempt + 1}/3', flush=True)
                if attempt == 2:
                    raise
            elif error.code >= 500 and attempt < 2:
                stop.wait(2 ** (attempt + 1))
            else:
                raise
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == 2:
                raise
            print(f'Network retry {attempt + 1}/3: {type(error).__name__}', flush=True)
            stop.wait(2 ** (attempt + 1))
    raise RuntimeError('No audio returned')


def load_reuse():
    text = (KANA / 'audio-sources.js').read_text()
    entries = json.loads(text.split('=', 1)[1].strip().removesuffix(';'))
    result = {}
    for key, source in entries.items():
        if not key.startswith('word-'):
            continue
        pair = (kana_key(source['japanese']), kana_key(source['reading']))
        result[pair] = (key, source)
    return result


def save_manifest(manifest):
    temporary = OUTPUT / f'.manifest-{os.getpid()}.json'
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    temporary.replace(OUTPUT / 'manifest.json')


def process(item, old, reuse):
    identifier = item['id']
    destination = OUTPUT / f'{identifier}.mp3'
    if destination.is_symlink():
        raise ValueError(f'Refusing symlink audio: {identifier}')
    if destination.exists():
        if not old or old.get('sha256') != digest(destination.read_bytes()):
            raise ValueError(f'Refusing to overwrite unowned/changed audio: {identifier}')
        if old['expression'] != item['expression'] or old['reading'] != item['reading']:
            raise ValueError(f'Existing ID has changed expression/reading: {identifier}')
        return {**old, **inspect(destination), 'cacheVerifiedAt': now()}, 'cached'
    pair = (kana_key(item['expression']), kana_key(item['reading']))
    source = reuse.get(pair)
    if source:
        key, metadata = source
        original = KANA / 'audio' / 'words' / f'{key}.mp3'
        data = original.read_bytes()
        if digest(data) != metadata['sha256']:
            raise ValueError(f'Kana reuse source SHA mismatch: {key}')
        url = metadata['url']
        query = urllib.parse.parse_qs(urllib.parse.urlparse(url).query).get('q', [None])[0]
        provenance = {
            'type': metadata['type'], 'label': metadata['label'],
            'humanRecording': metadata['type'] == 'recording',
            'sourceUrl': url, 'query': query, 'actualQuery': query,
            'reuse': {'key': key, 'file': str(original.relative_to(ROOT.parent.parent)),
                      'expression': metadata['japanese'], 'reading': metadata['reading'],
                      'sha256': metadata['sha256']}
        }
        status = 'reused'
    else:
        query = query_for(item)
        data, url, content_type = download(query)
        provenance = {
            'type': 'synthesis', 'label': 'Google 公开TTS整词合成朗读',
            'humanRecording': False, 'provider': 'Google Translate public TTS',
            'model': 'undisclosed', 'sourceUrl': url, 'query': query,
            'actualQuery': query, 'contentType': content_type
        }
        status = 'downloaded'
    temporary = OUTPUT / f'.{identifier}-{uuid.uuid4().hex}.mp3'
    try:
        with temporary.open('xb') as file:
            file.write(data)
        checked = inspect(temporary)
        # An exclusive hard link avoids overwriting any existing destination.
        os.link(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)
    return {
        'id': identifier, 'key': identifier, 'expression': item['expression'],
        'reading': item['reading'], 'file': f'{identifier}.mp3',
        **provenance, **checked, 'createdAt': now(),
        'processing': 'Original MP3 bytes; no stretching, trimming, transcoding, or padding.'
    }, status


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', required=True, type=Path)
    parser.add_argument('--concurrency', type=int, choices=(1, 2, 3), default=3)
    args = parser.parse_args()
    plan_bytes = args.plan.read_bytes()
    plan = json.loads(plan_bytes)
    if not isinstance(plan, list) or not plan:
        raise ValueError('Plan must be a nonempty list of reviewed id/expression/reading objects')
    ids = set()
    for item in plan:
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*', item.get('id', '')):
            raise ValueError('Unsafe plan ID')
        if item['id'] in ids:
            raise ValueError(f'Duplicate ID: {item["id"]}')
        ids.add(item['id'])
        if not all(isinstance(item.get(k), str) and item[k].strip() for k in ('expression', 'reading')):
            raise ValueError(f'Missing expression/reading: {item["id"]}')
    if OUTPUT.is_symlink():
        raise ValueError('Output directory may not be a symlink')
    OUTPUT.mkdir(exist_ok=True)
    manifest_file = OUTPUT / 'manifest.json'
    if manifest_file.is_symlink():
        raise ValueError('Manifest may not be a symlink')
    manifest = json.loads(manifest_file.read_text()) if manifest_file.exists() else {
        'generatorId': GENERATOR, 'schemaVersion': 1, 'items': [],
        'purpose': 'Reviewed course vocabulary for local personal study.',
        'authentication': 'No account, private API token, or paid credentials supplied.'
    }
    if manifest.get('generatorId') != GENERATOR:
        raise ValueError('Refusing to overwrite an unrelated manifest')
    known = {item['id']: item for item in manifest['items']}
    manifest.update({
        'plan': str(args.plan.resolve()), 'planSHA256': digest(plan_bytes),
        'requestedIds': [item['id'] for item in plan], 'requestedCount': len(plan),
        'completedRequestedIds': [], 'complete': False, 'errors': [],
        'startedAt': now(), 'concurrency': args.concurrency
    })
    save_manifest(manifest)
    reuse = load_reuse()
    reuse_count = sum((kana_key(x['expression']), kana_key(x['reading'])) in reuse for x in plan)
    print(f'Started {len(plan)} reviewed words; exact kana reuse candidates {reuse_count}; concurrency {args.concurrency}', flush=True)
    counts = {'cached': 0, 'reused': 0, 'downloaded': 0}
    iterator = iter(plan)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as pool:
        pending = {}
        def submit_next():
            item = next(iterator, None)
            if item is not None:
                pending[pool.submit(process, item, known.get(item['id']), reuse)] = item
        for _ in range(args.concurrency):
            submit_next()
        while pending:
            done, _ = concurrent.futures.wait(pending, return_when=concurrent.futures.FIRST_COMPLETED)
            for future in done:
                item = pending.pop(future)
                try:
                    entry, status = future.result()
                    known[item['id']] = entry
                    counts[status] += 1
                    manifest['completedRequestedIds'].append(item['id'])
                    manifest['items'] = list(known.values())
                    manifest['runCounts'] = counts
                    manifest['updatedAt'] = now()
                    save_manifest(manifest)
                    completed = len(manifest['completedRequestedIds'])
                    if completed % 25 == 0 or completed == len(plan):
                        print(f'{completed}/{len(plan)} verified; downloaded={counts["downloaded"]}, reused={counts["reused"]}, cached={counts["cached"]}; {item["expression"]} / {item["reading"]}', flush=True)
                    if not stop.is_set():
                        submit_next()
                except Exception as error:
                    stop.set()
                    manifest['errors'].append({'id': item['id'], 'error': str(error), 'time': now()})
                    save_manifest(manifest)
                    print(f'STOPPED {item["id"]}: {error}', file=sys.stderr, flush=True)
    if manifest['errors']:
        return 1
    manifest['complete'] = len(manifest['completedRequestedIds']) == len(plan)
    manifest['completedAt'] = now()
    manifest['validation'] = 'Every requested file: ffprobe positive-duration MP3, full PCM decode, non-silent, SHA256.'
    save_manifest(manifest)
    requested = [known[item['id']] for item in plan]
    print(json.dumps({
        'ok': manifest['complete'], 'count': len(requested), 'runCounts': counts,
        'durationRange': [min(x['duration'] for x in requested), max(x['duration'] for x in requested)],
        'bytes': sum(x['bytes'] for x in requested), 'manifest': str(manifest_file)
    }, ensure_ascii=False), flush=True)
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        stop.set()
        print('Interrupted; manifest remains incomplete and verified cache is retained.', file=sys.stderr)
        sys.exit(130)
