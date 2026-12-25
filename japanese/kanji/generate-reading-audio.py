#!/usr/bin/env python3
"""Generate offline reading-reference audio in audio/readings/ only."""
import argparse
import concurrent.futures
import http.client
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import unicodedata
import urllib.parse
import uuid

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent.parent
OUTPUT = ROOT / 'audio' / 'readings'
GENERATOR = 'newconcept-kanji-reading-reference-audio-v1'
spec = importlib.util.spec_from_file_location('kanji_word_audio_helpers', ROOT / 'generate-audio.py')
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


def normalize(value):
    value = unicodedata.normalize('NFKC', value).replace('.', '').replace('-', '')
    return ''.join(chr(ord(c) - 96) if '\u30a1' <= c <= '\u30f6' else c for c in value)


def load(file):
    return json.loads(file.read_text())


def reuse_index():
    result = {}
    teaching_file = ROOT.parent / 'kana/audio/teaching/manifest.json'
    teaching = load(teaching_file)
    if not teaching['checks'].get('everyFileDecodedAndNonSilent'):
        raise ValueError('Kana teaching audio lacks full-decode receipt')
    for item in teaching['files']:
        if not (item.get('nonSilent') and item['duration'] > 0 and item['codec'] == 'mp3'):
            raise ValueError('Invalid teaching audio receipt: ' + item['key'])
        source_file = ROOT.parent / 'kana' / item['file']
        result.setdefault(normalize(item['hiragana']), {
            'path': source_file, 'reading': item['hiragana'], 'query': None,
            'type': 'recording', 'humanRecording': True,
            'label': 'MARUGOTO 教材真人读音示范',
            'sourceUrl': item.get('resolvedUrl', item['url']),
            'sha256': item['sha256'], 'manifest': teaching_file,
            'sourceItemId': item['key'], 'sourceReceipt': item,
            'receipt': {key: item[key] for key in ('duration', 'codec', 'sampleRate', 'channels', 'bytes', 'meanVolumeDb', 'maxVolumeDb', 'nonSilent')},
            'attribution': teaching['source']['attribution'],
            'useScope': item.get('useScope', 'private-personal-study-only')
        })
    manifest_file = ROOT / 'audio/manifest.json'
    manifest = load(manifest_file)
    for item in sorted(manifest['items'], key=lambda item: item['type'] != 'recording'):
        if not (item['duration'] > 0 and item.get('peak', 0) > 0.001 and item.get('audibleSamples', 0) >= 240 and 'full PCM decode' in item.get('validation', '')):
            raise ValueError('Existing word audio lacks full-decode receipt: ' + item['id'])
        reading = normalize(item['reading'])
        query = item.get('query')
        if item['type'] == 'synthesis':
            actual = urllib.parse.parse_qs(urllib.parse.urlparse(item['sourceUrl']).query).get('q', [None])[0]
            if not isinstance(query, str) or actual != query or normalize(query) != reading:
                continue
        result.setdefault(reading, {
            'path': ROOT / 'audio' / item['file'], 'reading': item['reading'],
            'query': query, 'type': item['type'], 'humanRecording': item['humanRecording'],
            'label': item['label'], 'sourceUrl': item['sourceUrl'],
            'sha256': item['sha256'], 'manifest': manifest_file,
            'sourceItemId': item['id'], 'sourceReceipt': item,
            'receipt': {key: item[key] for key in ('duration', 'codec', 'sampleRate', 'channels', 'bytes', 'peak', 'rms', 'audibleSamples')},
            'useScope': 'private-personal-study-only'
        })
    return result


def save(manifest):
    temporary = OUTPUT / f'.manifest-{os.getpid()}.json'
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    temporary.replace(OUTPUT / 'manifest.json')


def download_with_transport_retries(spoken):
    # Keep the existing HTTP/429 policy intact; only retry transport disconnects.
    for attempt in range(3):
        try:
            return helper.download(spoken)
        except (http.client.RemoteDisconnected, ConnectionResetError) as error:
            if attempt == 2:
                raise
            seconds = 2 ** (attempt + 1)
            print(f'Transport retry {attempt + 1}/3 after {seconds}s: {type(error).__name__}', flush=True)
            if helper.stop.wait(seconds):
                raise RuntimeError('Generation stopped during transport retry') from error


def process(item, previous, reuse):
    identifier = item['id']
    spoken = item['reading']
    destination = OUTPUT / f'{identifier}.mp3'
    if destination.is_symlink():
        raise ValueError('Refusing symlink audio: ' + identifier)
    if destination.exists():
        if not previous or previous['sha256'] != helper.digest(destination.read_bytes()):
            raise ValueError('Refusing unowned/changed audio: ' + identifier)
        if previous['reading'] != spoken or previous['expression'] != item['expression']:
            raise ValueError('Existing ID has changed spoken text: ' + identifier)
        if not previous.get('fullyDecodedAndNonSilent'):
            raise ValueError('Existing reading cache lacks decode receipt: ' + identifier)
        return {**previous, 'cacheVerifiedAt': helper.now()}, 'cached'
    source = reuse.get(normalize(spoken))
    if source:
        data = source['path'].read_bytes()
        if helper.digest(data) != source['sha256']:
            raise ValueError('Reuse source SHA256 mismatch: ' + str(source['path']))
        receipt = source['receipt']
        provenance = {
            'type': source['type'], 'humanRecording': source['humanRecording'],
            'label': source['label'], 'sourceUrl': source['sourceUrl'],
            'query': source['query'], 'actualQuery': source['query'],
            'reuse': {
                'file': str(source['path'].relative_to(REPO)),
                'manifest': str(source['manifest'].relative_to(REPO)),
                'sourceItemId': source['sourceItemId'],
                'sourceReading': source['reading'], 'sourceQuery': source['query'],
                'sha256': source['sha256'], 'sourceReceipt': source['sourceReceipt']
            },
            'validation': 'SHA256 + existing successful full-decode/non-silent receipt',
            'useScope': source['useScope']
        }
        if source.get('attribution'):
            provenance['attribution'] = source['attribution']
        status = 'reused'
    else:
        data, url, content_type = download_with_transport_retries(spoken)
        provenance = {
            'type': 'synthesis', 'humanRecording': False,
            'label': 'Google 公开TTS读法参考音', 'provider': 'Google Translate public TTS',
            'model': 'undisclosed', 'sourceUrl': url, 'query': spoken,
            'actualQuery': spoken, 'contentType': content_type,
            'validation': 'ffprobe + full PCM decode + non-silent + SHA256',
            'useScope': 'private-personal-study-only'
        }
        status = 'downloaded'
    temporary = OUTPUT / f'.{identifier}-{uuid.uuid4().hex}.mp3'
    try:
        with temporary.open('xb') as file:
            file.write(data)
        if not source:
            receipt = helper.inspect(temporary)
        os.link(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)
    return {
        'id': identifier, 'expression': item['expression'], 'reading': spoken,
        'file': f'{identifier}.mp3', **receipt, **provenance,
        'sha256': helper.digest(data), 'bytes': len(data),
        'fullyDecodedAndNonSilent': True, 'createdAt': helper.now(),
        'processing': 'Original MP3 bytes; no trimming, stretching, transcoding, or padding.',
        'usage': 'Reading reference only; this does not establish a fixed lexical pitch accent or a person’s name pronunciation.'
    }, status


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', type=Path, default=ROOT / 'source/reading-audio-plan.json')
    parser.add_argument('--count-only', action='store_true')
    parser.add_argument('--concurrency', type=int, choices=(1, 2, 3), default=3)
    args = parser.parse_args()
    plan_bytes = args.plan.read_bytes()
    plan = json.loads(plan_bytes)
    if not isinstance(plan, list) or not plan:
        raise ValueError('Expected a nonempty reviewed plan list')
    ids = set()
    for item in plan:
        if not re.fullmatch(r'S-[A-Za-z0-9_-]+', item.get('id', '')) or item['id'] in ids:
            raise ValueError('Unsafe or duplicate plan ID')
        ids.add(item['id'])
        if not isinstance(item.get('expression'), str) or not isinstance(item.get('reading'), str) or not item['reading']:
            raise ValueError('Missing expression/reading')
        if not re.fullmatch(r'[\u3041-\u3096\u3099\u309a\u30a1-\u30faー]+', item['reading']):
            raise ValueError('Spoken plan must contain kana only: ' + item['id'])
    reuse = reuse_index()
    reusable = sum(normalize(item['reading']) in reuse for item in plan)
    print(json.dumps({'plan': str(args.plan), 'total': len(plan), 'reusable': reusable, 'newGoogle': len(plan) - reusable, 'concurrency': args.concurrency}, ensure_ascii=False), flush=True)
    if args.count_only:
        return 0
    if (ROOT / 'audio').is_symlink() or OUTPUT.is_symlink():
        raise ValueError('Audio output directory may not be a symlink')
    OUTPUT.mkdir(exist_ok=True)
    manifest_file = OUTPUT / 'manifest.json'
    if manifest_file.is_symlink():
        raise ValueError('Manifest may not be a symlink')
    manifest = load(manifest_file) if manifest_file.exists() else {
        'generatorId': GENERATOR, 'schemaVersion': 1, 'items': [],
        'scope': 'Offline on/kun/nanori reading references. Not fixed whole-word pitch-accent or name-pronunciation claims.',
        'authentication': 'No account, private API key, paid credentials, or account token supplied.'
    }
    if manifest.get('generatorId') != GENERATOR:
        raise ValueError('Refusing unrelated manifest')
    known = {item['id']: item for item in manifest['items']}
    manifest.update({
        'plan': str(args.plan.relative_to(REPO) if args.plan.is_relative_to(REPO) else args.plan),
        'planSHA256': helper.digest(plan_bytes), 'requestedCount': len(plan),
        'requestedIds': [item['id'] for item in plan], 'completedRequestedIds': [],
        'complete': False, 'errors': [], 'startedAt': helper.now(),
        'concurrency': args.concurrency, 'exactReuseCandidates': reusable
    })
    counts = {'cached': 0, 'reused': 0, 'downloaded': 0}
    save(manifest)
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
                    manifest['updatedAt'] = helper.now()
                    save(manifest)
                    completed = len(manifest['completedRequestedIds'])
                    if completed % 50 == 0 or completed == len(plan):
                        print(f'{completed}/{len(plan)} verified; downloaded={counts["downloaded"]}, reused={counts["reused"]}, cached={counts["cached"]}; {item["reading"]}', flush=True)
                    if not helper.stop.is_set():
                        submit_next()
                except Exception as error:
                    helper.stop.set()
                    manifest['errors'].append({'id': item['id'], 'error': str(error), 'time': helper.now()})
                    save(manifest)
                    print(f'STOPPED {item["id"]}: {error}', file=sys.stderr, flush=True)
    if manifest['errors']:
        return 1
    manifest['complete'] = len(manifest['completedRequestedIds']) == len(plan)
    manifest['completedAt'] = helper.now()
    save(manifest)
    selected = [known[item['id']] for item in plan]
    print(json.dumps({
        'ok': manifest['complete'], 'count': len(selected), 'runCounts': counts,
        'durationRange': [min(x['duration'] for x in selected), max(x['duration'] for x in selected)],
        'bytes': sum(x['bytes'] for x in selected), 'manifest': str(manifest_file)
    }, ensure_ascii=False), flush=True)
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        helper.stop.set()
        print('Interrupted; verified cache and incomplete manifest retained.', file=sys.stderr)
        sys.exit(130)
