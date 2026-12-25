import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const readJSON = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const digest = value => createHash('sha256').update(value).digest('hex');
const profile = {provider: 'Google Translate public TTS', endpoint: 'https://translate.google.com/translate_tts', client: 'tw-ob', language: 'ja', processing: 'original-mp3-v1'};
const generatorId = 'newconcept-categorized-expression-audio-v1';
const planById = new Map();
const entryIds = new Set();
const categoryIds = new Set();
const entryRefs = [];
const modelRefs = [];

function checked(value, label) {
  if (typeof value !== 'string' || !value.trim() || value !== value.normalize('NFC')) throw Error('Missing or non-NFC ' + label);
  return value.trim();
}

function add(input, ref) {
  const query = checked(input, 'audio input');
  if ([...query].length > 180 || /[~〜～…]|[\r\n]/u.test(query)) throw Error('Needs one reviewed complete utterance: ' + ref.id + ': ' + query);
  const id = 'E-' + digest(JSON.stringify({...profile, query})).slice(0, 16);
  const item = planById.get(id) || {id, query, profile, refs: []};
  if (item.query !== query) throw Error('Audio identity collision');
  item.refs.push(ref);
  planById.set(id, item);
  return id;
}

function wordInput(entry) {
  if (entry.spokenText) return checked(entry.spokenText, 'word spokenText');
  const reading = checked(entry.reading, 'word reading');
  // Keep loanword rhythm and vowel length in katakana rather than respelling it.
  return /^[\u30a1-\u30fa\u30fc\u30fb]+$/u.test(entry.expression)
    ? reading.replace(/[\u3041-\u3096]/gu, char => String.fromCharCode(char.charCodeAt(0) + 0x60))
    : reading;
}

for (const file of ['source/core.json', 'source/daily.json']) {
  const data = readJSON(file);
  for (const category of data.categories) {
    const categoryId = checked(category.id, 'category id');
    if (!/^[a-z][a-z0-9-]+$/.test(categoryId) || categoryIds.has(categoryId)) throw Error('Unsafe/duplicate category id: ' + categoryId);
    categoryIds.add(categoryId);
    for (const entry of category.entries) {
      const id = checked(entry.id, 'entry id');
      if (!/^[a-z][a-z0-9-]+$/.test(id) || entryIds.has(id)) throw Error('Unsafe/duplicate entry id: ' + id);
      entryIds.add(id);
      const expression = checked(entry.expression, 'expression');
      const reading = checked(entry.reading, 'reading');
      const example = entry.example;
      const wordId = add(wordInput(entry), {kind: 'word', id, categoryId, sourceText: expression, reading});
      const exampleId = add(example.spokenText || example.japanese, {kind: 'example', id, categoryId, sourceText: checked(example.japanese, 'example'), reading: checked(example.reading, 'example reading')});
      entryRefs.push({id, categoryId, wordId, exampleId});
    }
    const model = category.production.model;
    const audioId = add(model.spokenText || model.japanese, {kind: 'model', id: categoryId, categoryId, sourceText: checked(model.japanese, 'model'), reading: checked(model.reading, 'model reading')});
    modelRefs.push({id: categoryId, audioId});
  }
}

const plan = {schemaVersion: 1, generatorId, profile, counts: {categories: categoryIds.size, entries: entryIds.size, references: entryRefs.length * 2 + modelRefs.length, uniqueAudio: planById.size}, items: [...planById.values()]};
const serialized = JSON.stringify(plan, null, 2) + '\n';
const planFile = path.join(root, 'source/audio-plan.json');
if (process.argv.includes('--indexes-only')) {
  if (fs.readFileSync(planFile, 'utf8') !== serialized) throw Error('Frozen audio plan differs from reviewed source');
} else {
  if (fs.existsSync(path.join(root, 'audio/manifest.json')) && fs.readFileSync(planFile, 'utf8') !== serialized && !process.argv.includes('--update-plan')) throw Error('Audio generation has started; source changed. Explicit --update-plan required.');
  fs.writeFileSync(planFile, serialized);
}

const entries = Object.fromEntries(entryRefs.map(ref => [ref.id, {}]));
const models = {};
let readyReferences = 0;
let readyAudio = 0;
const absent = [];
for (const item of plan.items) {
  const receiptFile = path.join(root, 'audio/.receipts', item.id + '.json');
  if (!fs.existsSync(receiptFile)) { absent.push(item.id); continue; }
  const receipt = JSON.parse(fs.readFileSync(receiptFile, 'utf8'));
  const metadata = receipt.item;
  if (receipt.generatorId !== generatorId || receipt.status !== 'complete' || metadata.id !== item.id || metadata.query !== item.query || JSON.stringify(metadata.profile) !== JSON.stringify(profile) || !metadata.fullyDecodedAndNonSilent || metadata.file !== item.id + '.mp3') throw Error('Unrelated or incomplete audio receipt: ' + item.id);
  const audio = path.join(root, 'audio', metadata.file);
  if (fs.lstatSync(audio).isSymbolicLink() || digest(fs.readFileSync(audio)) !== metadata.sha256) throw Error('Changed audio: ' + item.id);
  const clip = {audioId: item.id, path: 'audio/' + metadata.file, type: metadata.type, label: metadata.label, locale: 'ja-JP', duration: metadata.duration, sha256: metadata.sha256, query: item.query};
  for (const ref of item.refs) {
    const mapped = {...clip, sourceText: ref.sourceText, reading: ref.reading};
    if (ref.kind === 'model') models[ref.id] = mapped;
    else entries[ref.id][ref.kind] = mapped;
    readyReferences++;
  }
  readyAudio++;
}
if (process.argv.includes('--require-complete') && absent.length) throw Error('Pending natural expression audio: ' + absent.length);
const bundle = {schemaVersion: 1, profile, counts: {...plan.counts, readyAudio, readyReferences}, entries, models};
fs.writeFileSync(path.join(root, 'audio-index.js'), 'window.JP_EXPRESSION_AUDIO = ' + JSON.stringify(bundle) + ';\n');
console.log(JSON.stringify({...bundle.counts, pendingAudio: absent.length}));
