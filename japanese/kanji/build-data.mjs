import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

// Compile the browser bundle from frozen source evidence and reviewed selections.
const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const inventory = read('source/inventory.json');
const dictionary = read('source/kanjidic.json');
const selected = new Set(read('source/selected-course-word-ids.json'));
const supplementary = read('source/selected-supplementary-words.json');
const quoteCharacters = new Set([...'专东别动头权请车气偕']);
const shortTitles = ['初级上册', '初级下册', '中级上册', '中级下册', '高级上册', '高级下册'];
const han = text => [...new Set([...text].filter(character => /\p{Script=Han}/u.test(character)))];
const words = inventory.words.filter(word => selected.has(word.id)).map(word => ({
  id: word.id, expression: word.expression, reading: word.reading,
  chinese: word.senses[0]?.replace(/^(?:名词|动词|形容词|一类形容词|二类形容词|副词|专有名词|短语|表达|惯用表达|名词短语|动词短语)[：:]\s*/, '') || '',
  origin: 'course', kanji: word.kanji, audioId: word.id,
  courses: word.occurrences.map(item => ({bookId:item.bookId, lessonId:item.lessonId, sentenceId:item.sentenceId}))
}));
if (words.length !== selected.size) throw Error('Selected course IDs are missing or duplicated');
for (const word of supplementary.words) {
  words.push({id:word.id, expression:word.expression, reading:word.reading,
    acceptedReadings:word.acceptedReadings || [word.reading],
    chinese:word.chinese, meaningsEn:word.meaningsEn, origin:'dictionary',
    kanji:han(word.expression), courses:[], audioId:word.id,
    sourceUrl:`https://www.edrdg.org/jmdict/edict_doc.html`,
    dictionaryEntryId:word.entryId, note:word.note || ''});
}
// The source supplies no furigana for this person's surname. These are dictionary
// readings only; exclude them from all scored word exercises.
const references = ['ちょう', 'じょう', 'きょう'].map((reading, index) => ({
  id:`R-U8D99-on-${index + 1}`, expression:'趙', reading,
  chinese:'字典音读参照；不能据此确认课文中人物姓氏的实际读法。',
  origin:'dictionary', kanji:['趙'], courses:[], audioId:`R-U8D99-on-${index + 1}`,
  practiceEligible:false, sourceUrl:'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project'
}));
words.push(...references);
const characters = inventory.characters.map(character => {
  const literal = character.character;
  const entry = dictionary.characters[literal] || {};
  const kind = quoteCharacters.has(literal) ? 'chinese-quote' : literal === '々' ? 'iteration' : 'kanji';
  const related = kind === 'chinese-quote' ? [] : words.filter(word => word.kanji.includes(literal));
  const preferred = related.find(word => word.origin === 'course') || related.find(word => word.id === supplementary.characterWordIds[literal]) || related[0];
  const note = kind === 'chinese-quote' ? '这里出现在课文引用的中文表达中。保留原文字形，不把这段中文当作日语词语来注音或出题。'
    : literal === '趙' ? '本字出现在人物姓氏中，原文没有给出假名。字典列有チョウ、ジョウ、キョウ，下面可听字音参照；人物姓名读法需要本人或原书注音确认。'
    : literal === '々' ? '例如「人々」「時々」重复前一字，后一部分可能发生浊音变化。不要把这个符号固定读成一个音。' : '';
  return {
    character:literal, frequency:character.frequency, kind,
    on:kind === 'kanji' ? entry.on || [] : [],
    kun:kind === 'kanji' ? entry.kun || [] : [],
    nanori:kind === 'kanji' ? entry.nanori || [] : [],
    meaningsEn:kind === 'kanji' ? entry.meaningsEn || [] : [], note,
    bookIds:character.byBook.map(book => book.bookId),
    courses:character.byBook.flatMap(book => book.lessons.map(lesson => ({bookId:book.bookId, lessonId:lesson.lessonId}))),
    primaryWordId:preferred?.id || null, wordIds:related.map(word => word.id),
    examples:character.examples.map(example => ({bookId:example.bookId, lessonId:example.lessonId,
      lessonTitle:example.lessonTitle, sentenceId:example.sentenceId, japanese:example.japanese,
      chinese:example.meaning, pdfPages:example.pdfPages, pdfPageScope:example.pdfPageScope}))
  };
});
const data = {
  meta:{kanjiCount:characters.filter(character => character.kind !== 'iteration').length,
    symbolCount:1, courseCount:inventory.books.reduce((sum, book) => sum + book.lessons.length, 0),
    courseWordCount:selected.size, supplementaryWordCount:supplementary.words.length,
    readingReferenceCount:references.length, quoteCharacterCount:quoteCharacters.size,
    inventorySHA256:createHash('sha256').update(fs.readFileSync(path.join(root, 'source/inventory.json'))).digest('hex')},
  books:inventory.books.map((book, index) => ({id:book.id,title:shortTitles[index],
    lessons:book.lessons.map(lesson => ({id:lesson.id,title:`${lesson.label} · ${lesson.title}`}))})),
  characters, words
};
const uncovered = characters.filter(character => character.kind !== 'chinese-quote' && !character.wordIds.length);
if (uncovered.length) throw Error('Characters without a word/reference: ' + uncovered.map(item => item.character).join(''));
if (new Set(words.map(word => word.id)).size !== words.length) throw Error('Duplicate word IDs');
fs.writeFileSync(path.join(root, 'data.js'), `window.KANJI_DATA = ${JSON.stringify(data)};\n`);
fs.writeFileSync(path.join(root, 'source/audio-plan.json'), JSON.stringify(words.map(word => ({id:word.id,expression:word.expression,reading:word.reading})), null, 2) + '\n');
const manifestPath = path.join(root, 'audio/manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = read('audio/manifest.json');
  const sources = Object.fromEntries(manifest.items.filter(item => words.some(word => word.id === item.id)).map(item => {
    const bytes = fs.readFileSync(path.join(root, 'audio', item.file));
    if (createHash('sha256').update(bytes).digest('hex') !== item.sha256) throw Error('Audio SHA mismatch: ' + item.id);
    const word = words.find(word => word.id === item.id);
    if (word.reading !== item.reading) throw Error('Audio reading mismatch: ' + item.id);
    return [item.id, {type:item.type,label:item.label,url:item.sourceUrl,duration:item.duration,sha256:item.sha256}];
  }));
  fs.writeFileSync(path.join(root, 'audio-sources.js'), `window.KANJI_AUDIO_SOURCES = ${JSON.stringify(sources)};\n`);
  console.log(JSON.stringify({...data.meta, characters:characters.length, words:words.length, audioSources:Object.keys(sources).length, bytes:fs.statSync(path.join(root,'data.js')).size}));
}
