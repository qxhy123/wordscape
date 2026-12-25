#!/usr/bin/env node
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

// These recordings are imported only for this user's local personal study.
// The source policy does not grant permission to publish this audio collection.
const pageUrl = 'https://a1.marugotoweb.jp/en/hiragana.php';
const policyUrl = 'https://marugotoweb.jp/en/site_policy.php';
const attribution = 'The Japan Foundation Japanese-Language Institute, Kansai';
const useScope = 'private-personal-study-only';
const concurrency = 4;
const kanaDir = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(kanaDir, 'audio', 'teaching');
const run = promisify(execFile);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function request(url) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30000),
        headers: { 'User-Agent': 'NewConceptLocalKanaAudioImporter/1.0 (personal study)' }
      });
      if (response.status !== 200) throw new Error(`${url}: HTTP ${response.status}`);
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function inspectAudio(file) {
  const probe = await run('ffprobe', [
    '-v', 'error', '-show_entries',
    'format=duration,format_name:stream=codec_name,sample_rate,channels',
    '-of', 'json', file
  ]);
  const metadata = JSON.parse(probe.stdout);
  const stream = metadata.streams?.find(value => value.codec_name === 'mp3');
  const duration = Number(metadata.format?.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0 || duration > 10) {
    throw new Error(`Invalid single-kana MP3: ${file}`);
  }
  const volume = await run('ffmpeg', [
    '-hide_banner', '-nostats', '-i', file, '-vn',
    '-af', 'volumedetect', '-f', 'null', '-'
  ], { maxBuffer: 1024 * 1024 });
  const meanVolumeDb = Number(volume.stderr.match(/mean_volume:\s*([^\s]+)\s*dB/)?.[1]);
  const maxVolumeDb = Number(volume.stderr.match(/max_volume:\s*([^\s]+)\s*dB/)?.[1]);
  if (!Number.isFinite(meanVolumeDb) || !Number.isFinite(maxVolumeDb) ||
      meanVolumeDb <= -65 || maxVolumeDb <= -60) {
    throw new Error(`Silent or unusably quiet recording: ${file}`);
  }
  return {
    duration,
    codec: stream.codec_name,
    sampleRate: Number(stream.sample_rate),
    channels: stream.channels,
    meanVolumeDb,
    maxVolumeDb,
    nonSilent: true
  };
}

async function main() {
  // Read the public chart itself; never manufacture a URL from the kana ID.
  const pageResponse = await request(pageUrl);
  const pageBytes = Buffer.from(await pageResponse.arrayBuffer());
  const pageHtml = pageBytes.toString('utf8');
  const sourceUrls = new Map();
  for (const match of pageHtml.matchAll(/<source\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)) {
    const url = new URL(match[1], pageResponse.url);
    const key = url.pathname.match(/\/assets\/sounds\/common\/([a-z]+)\.mp3$/)?.[1];
    if (!key) continue;
    if (sourceUrls.has(key) && sourceUrls.get(key) !== url.href) {
      throw new Error(`Conflicting source URLs for ${key}`);
    }
    sourceUrls.set(key, url.href);
  }
  const context = { window: {} };
  vm.runInNewContext(await readFile(path.join(kanaDir, 'data.js'), 'utf8'), context);
  const items = context.window.KANA_DATA.items;
  if (items.length !== 104 || new Set(items.map(value => value.id)).size !== 104 ||
      sourceUrls.size !== 104 || items.some(value => !sourceUrls.has(value.id))) {
    throw new Error('The published chart and local data must contain the same 104 unique kana IDs.');
  }

  await mkdir(outputDir, { recursive: true });
  const files = new Array(items.length);
  let nextIndex = 0;
  let completed = 0;
  let failure;
  async function worker() {
    while (!failure) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      const item = items[index];
      const url = sourceUrls.get(item.id);
      const file = path.join(outputDir, `${item.id}.mp3`);
      const temporary = `${file}.part`;
      try {
        const response = await request(url);
        const contentType = response.headers.get('content-type') || '';
        if (!/^audio\/(?:mpeg|mp3)(?:;|$)/i.test(contentType)) {
          throw new Error(`${item.id}: expected audio/mpeg, received ${contentType}`);
        }
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length < 100 || bytes.length > 2 * 1024 * 1024) {
          throw new Error(`${item.id}: unexpected audio size ${bytes.length}`);
        }
        await writeFile(temporary, bytes);
        const audio = await inspectAudio(temporary);
        await rename(temporary, file);
        files[index] = {
          key: item.id,
          hiragana: item.hiragana,
          katakana: item.katakana,
          file: `audio/teaching/${item.id}.mp3`,
          url,
          resolvedUrl: response.url,
          httpStatus: response.status,
          contentType,
          bytes: bytes.length,
          sha256: sha256(bytes),
          ...audio,
          source: pageUrl,
          policy: policyUrl,
          useScope
        };
        completed += 1;
        if (completed % 10 === 0 || completed === items.length) {
          console.log(`Verified ${completed}/${items.length} teaching recordings`);
        }
      } catch (error) {
        failure = error;
        await rm(temporary, { force: true });
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  if (failure) throw failure;
  if (files.filter(Boolean).length !== 104) throw new Error('Incomplete audio collection.');

  const manifest = {
    schemaVersion: 1,
    checkedAt: new Date().toISOString(),
    count: files.length,
    source: {
      name: 'MARUGOTO+ Starter A1: Hiragana',
      owner: attribution,
      pageUrl,
      resolvedPageUrl: pageResponse.url,
      pageSHA256: sha256(pageBytes),
      policyUrl,
      attribution: `Source: ${attribution}`,
      useScope,
      permissionBasis: 'The site policy permits reproduction for private use. This import is solely for the user\'s local personal study.',
      redistribution: 'No permission to publicly redistribute this collection has been obtained.'
    },
    processing: 'Original downloaded MP3 bytes; no trimming, stretching, re-encoding, or loudness processing.',
    checks: {
      chartUrlsMatchedToAll104LocalIds: true,
      maximumConcurrentDownloads: concurrency,
      everyHttpStatus200: true,
      everyResponseAudioContentType: true,
      everyFileProbed: true,
      everyFileDecodedAndNonSilent: true,
      nonSilenceThreshold: { meanVolumeDbAbove: -65, maxVolumeDbAbove: -60 }
    },
    files
  };
  await writeFile(path.join(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({
    ok: true,
    count: files.length,
    minimumDuration: Math.min(...files.map(value => value.duration)),
    maximumDuration: Math.max(...files.map(value => value.duration)),
    bytes: files.reduce((sum, value) => sum + value.bytes, 0),
    manifest: 'japanese/kana/audio/teaching/manifest.json'
  }, null, 2));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
