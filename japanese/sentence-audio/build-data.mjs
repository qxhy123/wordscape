import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const japanese = path.dirname(root);
const bookIds = ['beginner-1','beginner-2','intermediate-1','intermediate-2','advanced-1','advanced-2'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const readJSON = file => JSON.parse(fs.readFileSync(file,'utf8'));
const overrideFile = path.join(root,'source/pronunciation-overrides.json');
const overrideData = fs.existsSync(overrideFile) ? readJSON(overrideFile) : {entries:[]};
const overrides = new Map((overrideData.entries || []).map(entry => [entry.bookId + '/' + (entry.sentenceId || entry.id),entry]));
const extraFile = path.join(root,'source/extra-pronunciation-overrides.json');
if (fs.existsSync(extraFile)) for (const entry of readJSON(extraFile).entries) overrides.set(entry.bookId + '/' + entry.sentenceId,entry);
const matchedOverrides = new Set();
const units = [];
const books = [];
const voices = new Map();
const maxSegmentLength = 180;

function segmentAtNaturalBoundaries(text, language) {
  if ([...text].length <= maxSegmentLength) return [{text,language}];
  // Every original unit is shorter than 180. Only expanded pronunciation text
  // needs this path. Preserve every character and never cut a word arbitrarily.
  const pieces = text.match(/[^。！？!?、，,；;\n]*[。！？!?、，,；;\n]|[^。！？!?、，,；;\n]+$/gu) || [];
  if (pieces.join('') !== text || pieces.some(piece => [...piece].length > maxSegmentLength)) throw Error('An expanded reading needs a reviewed natural split: ' + text);
  const result = [];
  for (const piece of pieces) {
    const previous = result.at(-1);
    if (previous && [...previous.text + piece].length <= maxSegmentLength) previous.text += piece;
    else result.push({text:piece,language});
  }
  return result;
}

for (const bookId of bookIds) {
  const sourceFile = path.join(japanese,bookId,'source/lessons.json');
  const bytes = fs.readFileSync(sourceFile);
  const source = JSON.parse(bytes);
  const book = {bookId,title:source.title,sourceSHA256:digest(bytes),lessons:[]};
  for (const lesson of source.lessons) {
    const lessonSummary = {id:lesson.id,title:lesson.title,sentenceIds:[]};
    const context = {window:{JP_LESSONS:{}}};
    vm.runInNewContext(fs.readFileSync(path.join(japanese,bookId,'lessons',lesson.id + '.js'),'utf8'),context);
    const live = new Map(context.window.JP_LESSONS[lesson.id].paragraphs.flatMap(paragraph => paragraph.sentences).map(sentence => [sentence.id,sentence]));
    for (const sentence of lesson.sentences) {
      const sourceText = sentence.text;
      if (live.get(sentence.id)?.japanese !== sourceText) throw Error('Frozen/live sentence mismatch: ' + bookId + '/' + sentence.id);
      const key = bookId + '/' + sentence.id;
      const override = overrides.get(key);
      if (override) matchedOverrides.add(key);
      const kind = /^…+$/.test(sourceText) ? 'pause' : sourceText === '⌒' ? 'gesture' : 'speech';
      const unit = {bookId,lessonId:lesson.id,sentenceId:sentence.id,paragraphId:sentence.paragraph_id || null,sourceText,kind,notes:override?.notes || [],replacements:override?.replacements || []};
      if (kind !== 'speech') {
        unit.notes = [kind === 'pause' ? '原文为沉默或停顿记号，没有口头台词。' : '原文为表情记号，没有口头台词。'];
        unit.spokenText = '';
        unit.segments = [];
      } else {
        let spokenText = sourceText;
        const replacementsByPosition = [...unit.replacements].sort((a,b) => (b.start ?? -1) - (a.start ?? -1) || b.source.length - a.source.length);
        for (const replacement of replacementsByPosition) {
          if (!replacement.source || typeof replacement.reading !== 'string' || !replacement.reading || !replacement.evidence || !spokenText.includes(replacement.source)) throw Error('Invalid pronunciation replacement: ' + key);
          if (replacement.start != null) {
            if (!Number.isInteger(replacement.start) || spokenText.slice(replacement.start,replacement.start + replacement.source.length) !== replacement.source) throw Error('Replacement range mismatch: ' + key);
            spokenText = spokenText.slice(0,replacement.start) + replacement.reading + spokenText.slice(replacement.start + replacement.source.length);
          } else spokenText = spokenText.split(replacement.source).join(replacement.reading);
        }
        if (override?.spokenText != null) {
          if (unit.replacements.length && override.spokenText !== spokenText) throw Error('Replacement/spoken text mismatch: ' + key);
          if (!unit.replacements.length && override.spokenText !== sourceText && !override.evidence && !override.segments) throw Error('Unexplained spoken text override: ' + key);
          spokenText = override.spokenText;
        }
        const segments = (override?.segments || [{text:spokenText,language:'ja'}]).flatMap(segment => {
          if (!['ja','zh-CN','en'].includes(segment.language) || typeof segment.text !== 'string' || !segment.text.trim()) throw Error('Invalid speech segment: ' + key);
          return segmentAtNaturalBoundaries(segment.text,segment.language);
        });
        if (segments.map(segment => segment.text).join('') !== spokenText) throw Error('Segments do not preserve full spoken text: ' + key);
        unit.spokenText = spokenText;
        unit.segments = segments;
        const signature = JSON.stringify(segments);
        const id = 'J-' + digest(signature).slice(0,16);
        unit.audioId = id;
        const voice = voices.get(id) || {id,spokenText,segments,sourceRefs:[]};
        if (JSON.stringify(voice.segments) !== signature) throw Error('Audio ID collision');
        voice.sourceRefs.push({bookId,lessonId:lesson.id,sentenceId:sentence.id,sourceText});
        voices.set(id,voice);
      }
      lessonSummary.sentenceIds.push(sentence.id);
      units.push(unit);
    }
    book.lessons.push(lessonSummary);
  }
  books.push(book);
}
if (matchedOverrides.size !== overrides.size) throw Error('Unknown sentence override IDs: ' + [...overrides.keys()].filter(key => !matchedOverrides.has(key)).join(', '));
const plan = [...voices.values()];
const counts = {books:books.length,lessons:books.reduce((sum,book) => sum + book.lessons.length,0),sourceUnits:units.length,speechUnits:units.filter(unit => unit.kind === 'speech').length,nonSpeechUnits:units.filter(unit => unit.kind !== 'speech').length,uniqueAudio:plan.length,overriddenUnits:matchedOverrides.size,multiSegmentAudio:plan.filter(voice => voice.segments.length > 1).length};
for (const [file,value] of [['source/utterances.json',{schemaVersion:1,counts,books,units}],['source/audio-plan.json',plan]]) {
  const serialized = JSON.stringify(value,null,2) + '\n';
  if (process.argv.includes('--indexes-only')) {
    if (fs.readFileSync(path.join(root,file),'utf8') !== serialized) throw Error('Frozen audio plan differs: ' + file);
  } else fs.writeFileSync(path.join(root,file),serialized);
}
const manifestFile = path.join(root,'audio/manifest.json');
const manifest = fs.existsSync(manifestFile) ? readJSON(manifestFile) : {items:[]};
const available = new Map(manifest.items.map(item => [item.id,item]));
// During a resumable generation run the manifest keeps counters only. Publish
// verified completed receipts without touching its owner process or frozen plan.
if (process.argv.includes('--from-receipts')) for (const voice of plan) {
  const file = path.join(root,'audio/.receipts',voice.id + '.json');
  if (!fs.existsSync(file)) continue;
  const receipt = readJSON(file);
  const item = receipt.item;
  if (receipt.generatorId !== 'newconcept-planned-sentence-audio-v1' || receipt.kind !== 'sentence' || receipt.status !== 'complete' || !item?.fullyDecodedAndNonSilent) continue;
  if (item.id !== voice.id || item.spokenText !== voice.spokenText || JSON.stringify(item.segments.map(({text,language}) => ({text,language}))) !== JSON.stringify(voice.segments)) throw Error('Receipt does not match frozen voice: ' + voice.id);
  available.set(voice.id,item);
}
let availableUnits = 0;
for (const book of books) {
  const entries = {};
  for (const unit of units.filter(unit => unit.bookId === book.bookId)) {
    const entry = {sentenceId:unit.sentenceId,lessonId:unit.lessonId,sourceText:unit.sourceText,spokenText:unit.spokenText,kind:unit.kind,notes:unit.notes};
    const item = available.get(unit.audioId);
    if (unit.kind === 'speech' && item) {
      if (item.spokenText !== unit.spokenText || item.file !== item.id + '.mp3') throw Error('Audio metadata mismatch: ' + unit.audioId);
      const file = path.join(root,'audio',item.file);
      if (digest(fs.readFileSync(file)) !== item.sha256) throw Error('Audio bytes changed: ' + unit.audioId);
      Object.assign(entry,{audioId:item.id,path:'../sentence-audio/audio/' + item.file,type:'synthesis',label:item.label || 'Google 合成朗读',duration:item.duration});
      availableUnits++;
    }
    entries[unit.sentenceId] = entry;
  }
  const bundle = {schemaVersion:1,bookId:book.bookId,entries};
  if (process.argv.includes('--require-complete') && Object.values(entries).some(entry => entry.kind === 'speech' && !entry.path)) throw Error('Book has incomplete sentence audio: ' + book.bookId);
  fs.writeFileSync(path.join(japanese,book.bookId,'audio-index.js'),`window.JP_SENTENCE_AUDIO = ${JSON.stringify(bundle)};\n`);
}
console.log(JSON.stringify({...counts,availableAudio:available.size,availableUnits}));
