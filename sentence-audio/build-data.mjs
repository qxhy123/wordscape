import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(root);
const books = [{bookId:'1',directory:'book1'},{bookId:'2',directory:'book2'},{bookId:'3',directory:''},{bookId:'4',directory:'book4'}];
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const profile = read(path.join(root,'source/voice-profile.json'));
const voice = Object.fromEntries(['provider','name','locale','outputFormat','rate','pitch','volume'].map(key => [key,profile[key]]));
if (voice.locale !== 'en-US' || !voice.name.startsWith('en-US-') || Object.values(voice).some(value => typeof value !== 'string' || !value)) throw Error('A named US English voice is required.');
const overrideFile = path.join(root,'source/pronunciation-overrides.json');
if (!fs.existsSync(overrideFile)) throw Error('Pronunciation review must be frozen before building audio.');
const reviewed = read(overrideFile);
const overrides = new Map();
for (const entry of reviewed.entries) {
  const key = String(entry.bookId) + '/' + entry.sentenceId;
  if (overrides.has(key)) throw Error('Duplicate pronunciation override: ' + key);
  overrides.set(key,entry);
}
const matched = new Set();
const units = [];
const inventoryBooks = [];
const voices = new Map();
for (const book of books) {
  const directory = path.join(repo,book.directory);
  const sourceBytes = fs.readFileSync(path.join(directory,'source/lessons.json'));
  const source = JSON.parse(sourceBytes);
  const metadata = {...book,sourceSHA256:hash(sourceBytes),lessons:[]};
  for (const lesson of source.lessons) {
    const context = {window:{NCE_LESSONS:{}}};
    vm.runInNewContext(fs.readFileSync(path.join(directory,'lessons',lesson.id + '.js'),'utf8'),context);
    const live = context.window.NCE_LESSONS[lesson.id].paragraphs.flatMap(paragraph => paragraph.sentences);
    if (JSON.stringify(live.map(sentence => sentence.id)) !== JSON.stringify(lesson.sentences.map(sentence => sentence.id))) throw Error('Sentence order differs from source: ' + book.bookId + '/' + lesson.id);
    const liveMap = new Map(live.map(sentence => [sentence.id,sentence]));
    const summary = {id:lesson.id,title:lesson.title,sentenceIds:[]};
    for (const sentence of lesson.sentences) {
      const key = book.bookId + '/' + sentence.id;
      if (liveMap.get(sentence.id)?.english !== sentence.text) throw Error('Frozen/live source differs: ' + key);
      const override = overrides.get(key);
      if (override) matched.add(key);
      const replacements = override?.replacements || [];
      let spokenText = sentence.text;
      const ranges = replacements.map(replacement => ({start:replacement.start,end:replacement.end})).sort((a,b) => a.start - b.start);
      if (ranges.some((range,index) => index && range.start < ranges[index - 1].end)) throw Error('Overlapping replacements: ' + key);
      for (const replacement of [...replacements].sort((a,b) => b.start - a.start)) {
        if (!Number.isInteger(replacement.start) || replacement.end !== replacement.start + replacement.source.length || !replacement.reading || !replacement.evidence || spokenText.slice(replacement.start,replacement.end) !== replacement.source) throw Error('Invalid pronunciation evidence or span: ' + key);
        spokenText = spokenText.slice(0,replacement.start) + replacement.reading + spokenText.slice(replacement.end);
      }
      if (override?.spokenText != null && override.spokenText !== spokenText) throw Error('Pronunciation text does not reconstruct: ' + key);
      if (!spokenText.trim() || [...spokenText].length > profile.maxSegmentCharacters) throw Error('A reviewed full sentence exceeds the voice limit: ' + key);
      const escaped = spokenText.replace(/[&<>"']/g,character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[character]));
      if (Buffer.byteLength(escaped,'utf8') >= profile.maxEscapedUTF8Bytes) throw Error('A full sentence needs reviewed voice chunking: ' + key);
      const segments = [{text:spokenText,language:'en-US'}];
      const id = 'E-' + hash(JSON.stringify({voice,segments})).slice(0,16);
      const unit = {bookId:book.bookId,lessonId:lesson.id,sentenceId:sentence.id,paragraphId:sentence.paragraph_id,sourceText:sentence.text,spokenText,kind:'speech',notes:override?.notes || [],replacements,voice,segments,audioId:id};
      units.push(unit);
      summary.sentenceIds.push(sentence.id);
      const audio = voices.get(id) || {id,spokenText,voice,segments,sourceRefs:[]};
      if (JSON.stringify(audio.voice) !== JSON.stringify(voice) || JSON.stringify(audio.segments) !== JSON.stringify(segments)) throw Error('Audio identity collision');
      audio.sourceRefs.push({bookId:book.bookId,lessonId:lesson.id,sentenceId:sentence.id,sourceText:sentence.text});
      voices.set(id,audio);
    }
    metadata.lessons.push(summary);
  }
  inventoryBooks.push(metadata);
}
if (matched.size !== overrides.size) throw Error('Unknown pronunciation source IDs: ' + [...overrides.keys()].filter(key => !matched.has(key)).join(', '));
const plan = [...voices.values()];
const counts = {books:books.length,lessons:inventoryBooks.reduce((count,book) => count + book.lessons.length,0),sourceUnits:units.length,speechUnits:units.length,nonSpeechUnits:0,uniqueAudio:plan.length,segments:plan.length,overriddenUnits:matched.size};
for (const [file,value] of [['source/utterances.json',{schemaVersion:1,voice,counts,books:inventoryBooks,units}],['source/audio-plan.json',plan]]) {
  const serialized = JSON.stringify(value,null,2) + '\n';
  if (process.argv.includes('--indexes-only')) {
    if (fs.readFileSync(path.join(root,file),'utf8') !== serialized) throw Error('Frozen audio plan differs: ' + file);
  } else fs.writeFileSync(path.join(root,file),serialized);
}
const manifestFile = path.join(root,'audio/manifest.json');
const manifest = fs.existsSync(manifestFile) ? read(manifestFile) : {items:[]};
const available = new Map((manifest.items || []).map(item => [item.id,item]));
if (process.argv.includes('--from-receipts')) for (const planned of plan) {
  const file = path.join(root,'audio/.receipts',planned.id + '.json');
  if (!fs.existsSync(file)) continue;
  const receipt = read(file);
  const item = receipt.item;
  if (receipt.generatorId === 'newconcept-us-sentence-audio-v1' && receipt.kind === 'sentence' && receipt.status === 'complete' && item?.fullyDecodedAndNonSilent) available.set(planned.id,item);
}
let availableUnits = 0;
for (const book of books) {
  const entries = {};
  for (const unit of units.filter(unit => unit.bookId === book.bookId)) {
    const entry = {sentenceId:unit.sentenceId,lessonId:unit.lessonId,sourceText:unit.sourceText,spokenText:unit.spokenText,kind:unit.kind,notes:unit.notes};
    const item = available.get(unit.audioId);
    if (item) {
      if (item.id !== unit.audioId || item.file !== item.id + '.mp3' || item.spokenText !== unit.spokenText || JSON.stringify(item.voice) !== JSON.stringify(voice) || JSON.stringify(item.segments.map(({text,language}) => ({text,language}))) !== JSON.stringify(unit.segments) || !item.fullyDecodedAndNonSilent) throw Error('Audio metadata differs: ' + unit.audioId);
      const bytes = fs.readFileSync(path.join(root,'audio',item.file));
      if (hash(bytes) !== item.sha256) throw Error('Audio bytes changed: ' + unit.audioId);
      Object.assign(entry,{audioId:item.id,path:(book.directory ? '../' : '') + 'sentence-audio/audio/' + item.file,type:'synthesis',label:profile.label,locale:voice.locale,duration:item.duration});
      availableUnits++;
    }
    entries[unit.sentenceId] = entry;
  }
  if (process.argv.includes('--require-complete') && Object.values(entries).some(entry => !entry.path)) throw Error('Sentence audio incomplete for Book ' + book.bookId);
  fs.writeFileSync(path.join(repo,book.directory,'audio-index.js'),'window.NCE_SENTENCE_AUDIO = ' + JSON.stringify({schemaVersion:1,bookId:book.bookId,entries}) + ';\n');
}
console.log(JSON.stringify({...counts,availableAudio:[...voices.keys()].filter(id => available.has(id)).length,availableUnits,voice:voice.name}));
