import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(root,'../..');
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const profile = read(path.join(root,'source/voice-profile.json'));
const voice = Object.fromEntries(['provider','name','locale','outputFormat','rate','pitch','volume'].map(key => [key,profile[key]]));
if (voice.name !== 'en-US-AvaNeural' || voice.locale !== 'en-US') throw Error('The reviewed Ava US voice is required');
const old = read(path.join(repo,'sentence-audio/source/utterances.json'));
const oldUnits = new Map(old.units.map(unit => [unit.bookId + '/' + unit.sentenceId,unit]));
const books = [{bookId:'1',directory:'book1'},{bookId:'2',directory:'book2'},{bookId:'3',directory:''},{bookId:'4',directory:'book4'}];
const units = [];
const passages = [];
const inventoryBooks = [];
const voices = new Map();
const textKey = text => String(text).normalize('NFKC').toLowerCase().replace(/ß/g,'ss').replace(/ς/g,'σ').replace(/[^\p{L}\p{N}]/gu,'');
const escapedSize = text => Buffer.byteLength(text.replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])),'utf8');

function planAudio(spokenText,sourceRef) {
  if (!spokenText.trim() || [...spokenText].length > profile.maxSegmentCharacters || escapedSize(spokenText) >= profile.maxEscapedUTF8Bytes) throw Error('Context needs a reviewed natural split: ' + JSON.stringify(sourceRef));
  const segments = [{text:spokenText,language:'en-US'}];
  const id = 'N-' + hash(JSON.stringify({voice,segments})).slice(0,16);
  const item = voices.get(id) || {id,spokenText,voice,segments,sourceRefs:[]};
  if (item.spokenText !== spokenText) throw Error('Audio hash collision');
  item.sourceRefs.push(sourceRef);
  voices.set(id,item);
  return id;
}

for (const book of books) {
  const sourceBytes = fs.readFileSync(path.join(repo,book.directory,'source/lessons.json'));
  const source = JSON.parse(sourceBytes);
  const metadata = {...book,sourceSHA256:hash(sourceBytes),lessons:[]};
  for (const lesson of source.lessons) {
    const context = {window:{NCE_LESSONS:{}}};
    vm.runInNewContext(fs.readFileSync(path.join(repo,book.directory,'lessons',lesson.id + '.js'),'utf8'),context);
    const live = context.window.NCE_LESSONS[lesson.id];
    const liveUnits = live.paragraphs.flatMap(paragraph => paragraph.sentences);
    if (JSON.stringify(liveUnits.map(unit => unit.id)) !== JSON.stringify(lesson.sentences.map(unit => unit.id))) throw Error('Original sentence order changed');
    const lessonUnits = new Map();
    for (const sentence of lesson.sentences) {
      const legacy = oldUnits.get(book.bookId + '/' + sentence.id);
      if (!legacy || legacy.sourceText !== sentence.text || liveUnits.find(unit => unit.id === sentence.id)?.english !== sentence.text) throw Error('Original sentence differs: ' + book.bookId + '/' + sentence.id);
      const unit = {bookId:book.bookId,lessonId:lesson.id,sentenceId:sentence.id,paragraphId:sentence.paragraph_id,sourceText:sentence.text,spokenText:legacy.spokenText,kind:'speech',notes:legacy.notes,replacements:legacy.replacements};
      unit.audioId = planAudio(unit.spokenText,{kind:'sentence',bookId:book.bookId,lessonId:lesson.id,sentenceId:sentence.id,sourceText:sentence.text});
      units.push(unit);
      lessonUnits.set(sentence.id,unit);
    }
    const prepared = lesson.paragraphs.map((paragraph,index) => {
      if (live.paragraphs[index]?.text !== paragraph.text || live.paragraphs[index]?.id !== paragraph.id) throw Error('Original paragraph changed');
      let cursor = 0;
      let spokenText = '';
      const spans = [];
      for (const id of paragraph.sentence_ids) {
        const unit = lessonUnits.get(id);
        const at = paragraph.text.indexOf(unit.sourceText,cursor);
        if (at < 0) throw Error('Original sentence not found in paragraph');
        spokenText += paragraph.text.slice(cursor,at);
        const spokenStart = spokenText.length;
        spokenText += unit.spokenText;
        spans.push({sentenceId:id,sourceStart:at,sourceEnd:at + unit.sourceText.length,spokenStart,spokenEnd:spokenText.length});
        cursor = at + unit.sourceText.length;
      }
      spokenText += paragraph.text.slice(cursor);
      return {id:paragraph.id,kind:paragraph.kind || 'prose',sourceText:paragraph.text,spokenText,spans};
    });
    const groups = [];
    for (const paragraph of prepared) {
      const previous = groups.at(-1);
      const candidate = previous ? previous.parts.map(part => part.spokenText).concat(paragraph.spokenText).join('\n') : '';
      if (book.bookId === '1' && previous?.kind === paragraph.kind && [...candidate].length <= profile.maxSegmentCharacters && escapedSize(candidate) < profile.maxEscapedUTF8Bytes) previous.parts.push(paragraph);
      else groups.push({kind:paragraph.kind,parts:[paragraph]});
    }
    const passageIds = [];
    for (const [index,group] of groups.entries()) {
      const passageId = lesson.id + '-N' + String(index + 1).padStart(3,'0');
      let sourceText = '';
      let spokenText = '';
      const sentenceSpans = [];
      for (const part of group.parts) {
        if (sourceText) { sourceText += '\n'; spokenText += '\n'; }
        const sourceOffset = sourceText.length;
        const spokenOffset = spokenText.length;
        sourceText += part.sourceText;
        spokenText += part.spokenText;
        for (const span of part.spans) sentenceSpans.push({...span,sourceStart:span.sourceStart + sourceOffset,sourceEnd:span.sourceEnd + sourceOffset,spokenStart:span.spokenStart + spokenOffset,spokenEnd:span.spokenEnd + spokenOffset});
      }
      const label = ({dialogue:'对话',pattern:'句型示范',reading:'短文',prose:'自然段'}[group.kind] || '原文段落') + ' ' + (index + 1);
      const passage = {bookId:book.bookId,lessonId:lesson.id,passageId,kind:group.kind,label,paragraphIds:group.parts.map(part => part.id),sentenceIds:sentenceSpans.map(span => span.sentenceId),sourceText,spokenText,sentenceSpans};
      passage.audioId = planAudio(spokenText,{kind:'passage',bookId:book.bookId,lessonId:lesson.id,passageId,paragraphIds:passage.paragraphIds,sourceText});
      passages.push(passage);
      passageIds.push(passageId);
    }
    const passageOrder = passages.filter(passage => passage.bookId === book.bookId && passage.lessonId === lesson.id).flatMap(passage => passage.sentenceIds);
    if (JSON.stringify(passageOrder) !== JSON.stringify(lesson.sentences.map(sentence => sentence.id))) throw Error('Context omits/reorders source sentences');
    metadata.lessons.push({id:lesson.id,sentenceIds:lesson.sentences.map(sentence => sentence.id),passageIds});
  }
  inventoryBooks.push(metadata);
}
const plan = [...voices.values()];
const counts = {books:4,lessons:inventoryBooks.reduce((n,book) => n + book.lessons.length,0),sourceUnits:units.length,passages:passages.length,uniqueAudio:plan.length,maxCharacters:Math.max(...plan.map(item => [...item.spokenText].length)),maxEscapedUTF8Bytes:Math.max(...plan.map(item => escapedSize(item.spokenText)))};
for (const [file,value] of [['source/utterances.json',{schemaVersion:1,voice,counts,books:inventoryBooks,units,passages}],['source/audio-plan.json',plan]]) {
  const serialized = JSON.stringify(value,null,2) + '\n';
  if (process.argv.includes('--indexes-only')) {
    if (fs.readFileSync(path.join(root,file),'utf8') !== serialized) throw Error('Frozen natural plan differs: ' + file);
  } else fs.writeFileSync(path.join(root,file),serialized);
}
const manifestFile = path.join(root,'audio/manifest.json');
const manifest = fs.existsSync(manifestFile) ? read(manifestFile) : {items:[]};
const available = new Map((manifest.items || []).map(item => [item.id,item]));
if (process.argv.includes('--from-receipts')) for (const item of plan) {
  const file = path.join(root,'audio/.receipts',item.id + '.json');
  if (!fs.existsSync(file)) continue;
  const receipt = read(file);
  if (receipt.generatorId === 'newconcept-natural-us-audio-v1' && receipt.kind === 'sentence' && receipt.status === 'complete' && receipt.item?.fullyDecodedAndNonSilent) available.set(item.id,receipt.item);
}
const checkedAudio = new Map();
function readyAudio(id) {
  if (checkedAudio.has(id)) return checkedAudio.get(id);
  const item = available.get(id);
  if (item) {
    const approved = voices.get(id);
    if (!approved || item.file !== id + '.mp3' || item.id !== id || item.spokenText !== approved.spokenText || JSON.stringify(item.voice) !== JSON.stringify(voice) || JSON.stringify(item.segments.map(({text,language}) => ({text,language}))) !== JSON.stringify(approved.segments) || !item.fullyDecodedAndNonSilent || hash(fs.readFileSync(path.join(root,'audio',item.file))) !== item.sha256) throw Error('Wrong natural audio metadata or bytes: ' + id);
  }
  checkedAudio.set(id,item);
  return item;
}
function cueTimings(passage,item) {
  const evidence = item.segments[0].providerEvidence;
  let cursor = 0;
  const words = evidence.wordBoundaries.map(word => {
    const start = cursor;
    cursor += textKey(word.text).length;
    return {start,end:cursor,time:word.offset / 10000000,endTime:(word.offset + word.duration) / 10000000};
  });
  if (textKey(evidence.boundaryText) !== textKey(passage.spokenText)) throw Error('Context boundary content differs');
  return passage.sentenceSpans.map(span => {
    const startKey = textKey(passage.spokenText.slice(0,span.spokenStart)).length;
    const endKey = textKey(passage.spokenText.slice(0,span.spokenEnd)).length;
    const matches = words.filter(word => word.end > startKey && word.start < endKey);
    if (!matches.length) throw Error('A source sentence lacks timing words: ' + passage.passageId + '/' + span.sentenceId);
    const start = matches[0].time;
    const end = matches.at(-1).endTime;
    if (start < 0 || end <= start || end > item.duration + 0.15) throw Error('Context timing exceeds audio');
    return {sentenceId:span.sentenceId,start,end};
  });
}
let readyUnits = 0;
let readyPassages = 0;
for (const book of books) {
  const entries = {};
  const lessons = {};
  const audioPath = id => (book.directory ? '../' : '') + 'sentence-audio/natural/audio/' + id + '.mp3';
  for (const unit of units.filter(unit => unit.bookId === book.bookId)) {
    const entry = {sentenceId:unit.sentenceId,lessonId:unit.lessonId,sourceText:unit.sourceText,spokenText:unit.spokenText,kind:'speech',notes:unit.notes};
    const item = readyAudio(unit.audioId);
    if (item) { Object.assign(entry,{audioId:unit.audioId,path:audioPath(unit.audioId),type:'synthesis',label:profile.label,locale:'en-US',duration:item.duration}); readyUnits++; }
    entries[unit.sentenceId] = entry;
  }
  for (const lesson of inventoryBooks.find(item => item.bookId === book.bookId).lessons) {
    const output = passages.filter(passage => passage.bookId === book.bookId && passage.lessonId === lesson.id).map(passage => {
      const value = {id:passage.passageId,kind:passage.kind,label:passage.label,sourceText:passage.sourceText,spokenText:passage.spokenText,paragraphIds:passage.paragraphIds,sentenceIds:passage.sentenceIds};
      const item = readyAudio(passage.audioId);
      if (item) { Object.assign(value,{audioId:passage.audioId,path:audioPath(passage.audioId),duration:item.duration,timings:cueTimings(passage,item)}); readyPassages++; }
      return value;
    });
    lessons[lesson.id] = {passages:output};
  }
  if (process.argv.includes('--require-complete') && (Object.values(entries).some(entry => !entry.path) || Object.values(lessons).some(lesson => lesson.passages.some(passage => !passage.path)))) throw Error('Natural audio incomplete for book ' + book.bookId);
  fs.writeFileSync(path.join(repo,book.directory,'natural-audio-index.js'),'window.NCE_NATURAL_AUDIO = ' + JSON.stringify({schemaVersion:1,bookId:book.bookId,voiceLabel:profile.label,entries,lessons}) + ';\n');
}
console.log(JSON.stringify({...counts,readyUnits,readyPassages,availableAudio:[...voices.keys()].filter(id => available.has(id)).length}));
