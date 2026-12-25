import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const schema = JSON.parse(readFileSync(path.join(root, 'grammar/schema.json'), 'utf8'));
const selectedBooks = process.argv.find(value => value.startsWith('--books='))?.slice(8).split(',').map(Number);
const selectedLessons = process.argv.find(value => value.startsWith('--lessons='))?.slice(10).split(',');
const dataOnly = process.argv.includes('--data-only');
const output = process.argv.find(value => value.startsWith('--output='))?.slice(9);
const errors = [];
const report = {checkedAt: new Date().toISOString(), scope: dataOnly ? 'lesson-data-with-deep-grammar-and-wording' : 'lesson-data-with-deep-grammar-wording-and-production-practice', partial: Boolean(selectedLessons), books: [], errors};
const check = (condition, message) => { if (!condition) errors.push(message); };
function load(relative, globalName) {
  const filename = path.join(root, relative);
  const context = vm.createContext({window: {}});
  vm.runInContext(readFileSync(filename, 'utf8'), context, {filename, timeout: 1000});
  return JSON.parse(JSON.stringify(context.window[globalName]));
}
function validate(value, rule, location) {
  if (rule.$ref) rule = rule.$ref.slice(2).split('/').reduce((node, key) => node[key], schema);
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const accepted = Array.isArray(rule.type) ? rule.type : [rule.type];
  if (!accepted.some(item => item === type || item === 'integer' && Number.isInteger(value))) {
    errors.push(`${location}: expected ${accepted.join('|')}, got ${type}`);
    return;
  }
  if (rule.enum) check(rule.enum.includes(value), `${location}: unexpected enum value`);
  if (type === 'object') {
    for (const key of rule.required || []) check(Object.hasOwn(value, key), `${location}: missing ${key}`);
    for (const [key, child] of Object.entries(value)) {
      if (rule.properties?.[key]) validate(child, rule.properties[key], `${location}.${key}`);
      else check(rule.additionalProperties !== false, `${location}: unexpected ${key}`);
    }
  } else if (type === 'array') {
    if (rule.maxItems !== undefined) check(value.length <= rule.maxItems, `${location}: too many items`);
    check(value.length >= (rule.minItems || 0), `${location}: too few items`);
    if (rule.uniqueItems) check(new Set(value.map(item => JSON.stringify(item))).size === value.length, `${location}: duplicate items`);
    value.forEach((item, index) => validate(item, rule.items, `${location}[${index}]`));
  } else if (type === 'string') {
    check(value.trim().length >= (rule.minLength || 0), `${location}: expected at least ${rule.minLength || 0} characters, got ${value.trim().length}`);
    if (rule.pattern) check(new RegExp(rule.pattern).test(value), `${location}: invalid pattern`);
  } else if (type === 'number') {
    if (rule.minimum !== undefined) check(value >= rule.minimum, `${location}: below minimum`);
    if (rule.maximum !== undefined) check(value <= rule.maximum, `${location}: above maximum`);
  }
}
function equal(actual, expected, message) {
  try { assert.deepEqual(actual, expected); } catch { errors.push(message); }
}
function checkReadableLanguage(value, location) {
  if (typeof value === 'string') {
    const opaque = value.match(/受事|施事|配价|统摄|论元|矩阵|零形|空位/);
    check(!opaque, `${location}: explain the concrete words and actions instead of ${opaque?.[0] || 'opaque terminology'}`);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) checkReadableLanguage(child, `${location}.${key}`);
  }
}
function isWordFragment(text, fragment) {
  let from = 0;
  while (fragment && from <= text.length) {
    const index = text.indexOf(fragment,from);
    if (index < 0) return false;
    const left = !/\p{L}|\p{N}/u.test(fragment[0]) || !/\p{L}|\p{N}/u.test(text[index-1] || '');
    const right = !/\p{L}|\p{N}/u.test(fragment.at(-1)) || !/\p{L}|\p{N}/u.test(text[index+fragment.length] || '');
    if (left && right) return true;
    from = index+1;
  }
  return false;
}
for (const [volume, prefix, expectedLessons, expectedSentences] of [[1, 'book1/', 72, 2237], [2, 'book2/', 96, 1055], [3, '', 60, 1302], [4, 'book4/', 48, 752]]) {
  if (selectedBooks && !selectedBooks.includes(volume)) continue;
  const sourceText = readFileSync(path.join(root, prefix, 'source/lessons.json'), 'utf8');
  const allSource = JSON.parse(sourceText).lessons;
  const source = selectedLessons ? allSource.filter(lesson => selectedLessons.includes(lesson.id)) : allSource;
  if (selectedLessons) for (const id of selectedLessons) check(source.some(lesson => lesson.id === id), `Book ${volume}: requested lesson ${id} missing from source`);
  const catalog = load(`${prefix}lessons/catalog.js`, 'NCE_CATALOG');
  checkReadableLanguage(load(`${prefix}book-config.js`, 'NCE_BOOK').guideHTML, `Book ${volume}/guide`);
  const book = {volume, lessons: [], sentenceCount: 0, contextNoteCount: 0, usageNoteCount: 0, deepDiveCount: 0, grammarPointCount: 0, wordingCount: 0, exerciseCount: 0, sourceSHA256: createHash('sha256').update(sourceText).digest('hex')};
  report.books.push(book);
  if (!selectedLessons) check(source.length === expectedLessons, `Book ${volume}: unexpected source lesson count`);
  equal(catalog.filter(item => !selectedLessons || selectedLessons.includes(item.id)).map(item => item.id), source.map(item => item.id), `Book ${volume}: catalog IDs/order differ from source`);
  if (volume === 1 && !selectedLessons) {
    equal(source.map(lesson => lesson.number), Array.from({length:72}, (_, index) => index*2+1), 'Book 1: paired units must cover the original odd lesson numbers');
    for (const lesson of source) equal(lesson.lessonNumbers, [lesson.number,lesson.number+1], `Book 1/${lesson.id}: invalid original lesson pair`);
  }
  for (const original of source) {
    const label = `Book ${volume}/${original.id}`;
    try {
      const lesson = load(`${prefix}lessons/${original.id}.js`, 'NCE_LESSONS')[original.id];
      validate(lesson, schema, label);
      checkReadableLanguage(lesson, label);
      for (const key of ['id', 'number', 'title', 'pdf_pages', 'book_pages', 'lessonNumbers', 'pairedLessonTitle']) equal(lesson[key], original[key], `${label}: source ${key} mismatch`);
      equal(lesson.paragraphs.map(p => ({id: p.id, ...(p.kind ? {kind:p.kind} : {}), ...(p.speaker ? {speaker:p.speaker} : {}), text: p.text, sentence_ids: p.sentences.map(s => s.id)})), original.paragraphs, `${label}: paragraph content/order/membership mismatch`);
      const sentences = lesson.paragraphs.flatMap(p => p.sentences);
      for (const sentence of sentences) {
        const deep = sentence.deepDive;
        if (deep) {
          check(deep.structure.trim() !== sentence.english.trim(), `${label}/${sentence.id}: structure must explain the reading hierarchy`);
          for (const point of deep.grammar) {
            check(sentence.english.includes(point.segment), `${label}/${sentence.id}: grammar segment is not an exact source fragment`);
          }
          check(new Set(deep.wording.map(word => word.expression)).size === deep.wording.length, `${label}/${sentence.id}: repeated word expression`);
          for (const word of deep.wording) {
            check(isWordFragment(sentence.english,word.expression), `${label}/${sentence.id}: wording expression is not an exact word or phrase in the source`);
            check(!sentences.some(original => original.english === word.example.english), `${label}/${sentence.id}: word example copied from original lesson`);
          }
        }
        for (const part of sentence.main) {
          if (/^there\b/i.test(part.subject || '')) check(part.complement === null, `${label}/${sentence.id}: existential pivot must not be displayed as a predicative complement`);
        }
        for (const note of sentence.usageNotes || []) {
          check(sentence.english.includes(note.expression), `${label}/${sentence.id}: usage expression is not an exact source fragment`);
          check(new Set(note.examples.map(example => example.english)).size === note.examples.length, `${label}/${sentence.id}: duplicated usage examples`);
          check(note.examples.every(example => example.english !== sentence.english), `${label}/${sentence.id}: usage example copied from original sentence`);
        }
      }
      const contexts = sentences.filter(sentence => typeof sentence.contextNote === 'string' && sentence.contextNote.trim());
      const usageCount = sentences.reduce((count,sentence) => count+(sentence.usageNotes?.length || 0),0);
      check(contexts.length === sentences.length, `${label}: missing sentence-level context explanations`);
      check(new Set(contexts.map(sentence => sentence.contextNote)).size === contexts.length, `${label}: repeated generic context explanation`);
      check(usageCount >= 2, `${label}: insufficient in-depth usage coverage`);
      equal(sentences.map(s => ({id: s.id, text: s.english, ...(s.speaker ? {speaker:s.speaker} : {})})), original.sentences.map(s => ({id: s.id, text: s.text, ...(s.speaker ? {speaker:s.speaker} : {})})), `${label}: sentence IDs/order/English mismatch`);
      check(new Set(sentences.map(s => s.id)).size === sentences.length, `${label}: duplicate sentence ID`);
      const entry = catalog.find(item => item.id === lesson.id);
      for (const key of ['id', 'number', 'title', 'lessonNumbers', 'pairedLessonTitle']) equal(entry?.[key], lesson[key], `${label}: catalog ${key} mismatch`);
      check(entry?.sentenceCount === sentences.length, `${label}: catalog sentence count mismatch`);
      equal([...new Set(sentences.flatMap(s => s.grammarTags))].sort(), [...(entry?.grammarTags || [])].sort(), `${label}: catalog grammar tags mismatch`);
      const deepCount = sentences.filter(sentence => sentence.deepDive).length;
      const grammarCount = sentences.reduce((count,sentence) => count+(sentence.deepDive?.grammar.length || 0),0);
      const wordingCount = sentences.reduce((count,sentence) => count+(sentence.deepDive?.wording.length || 0),0);
      check(deepCount === sentences.length, `${label}: missing sentence-level grammar and word analysis`);
      const summary = {id: lesson.id, sentences: sentences.length, contextNotes: contexts.length, usageNotes: usageCount, deepDives: deepCount, grammarPoints: grammarCount, wordNotes: wordingCount, exercises: 0};
      book.lessons.push(summary);
      book.sentenceCount += sentences.length;
      book.contextNoteCount += contexts.length;
      book.usageNoteCount += usageCount;
      book.deepDiveCount += deepCount;
      book.grammarPointCount += grammarCount;
      book.wordingCount += wordingCount;
      if (dataOnly) continue;
      const exercisePath = `${prefix}exercises/${lesson.id}.js`;
      if (!existsSync(path.join(root, exercisePath))) {
        errors.push(`${label}: missing exercises`);
        continue;
      }
      const exercises = load(exercisePath, 'NCE_EXERCISES')[lesson.id];
      checkReadableLanguage(exercises, `${label}/practice`);
      check(exercises.lessonId === lesson.id, `${label}: exercise lessonId mismatch`);
      check(Array.isArray(exercises.items) && exercises.items.length === 3, `${label}: expected three sentence-production targets`);
      const ids = new Set();
      const focuses = new Set();
      const patterns = new Set();
      for (const item of exercises.items) {
        const question = `${label}/${item.id}`;
        check(new RegExp(`^${lesson.id}-W[0-9]{2}$`).test(item.id), `${question}: invalid production target ID`);
        check(!ids.has(item.id), `${question}: duplicate exercise ID`);
        ids.add(item.id);
        check(sentences.some(s => s.id === item.sentenceId), `${question}: unknown source sentence`);
        check(item.type === 'production', `${question}: expected original sentence production`);
        check(['syntax','collocation'].includes(item.focus), `${question}: invalid production focus`);
        focuses.add(item.focus);
        for (const key of ['title','pattern','usage','prompt','transfer']) check(typeof item[key] === 'string' && item[key].trim().length > 0, `${question}: empty ${key}`);
        check(!patterns.has(item.pattern), `${question}: duplicate target pattern in lesson`);
        patterns.add(item.pattern);
        check(/两句|2\s*句/.test(item.prompt) && /自己|个人|亲身/.test(item.prompt), `${question}: must ask for two original sentences with personal context`);
        for (const [key,minimum] of [['situations',2],['checklist',3]]) {
          check(Array.isArray(item[key]) && item[key].length >= minimum && item[key].every(text => typeof text === 'string' && text.trim()), `${question}: incomplete ${key}`);
          check(new Set(item[key]).size === item[key].length, `${question}: duplicate ${key}`);
        }
        check(Array.isArray(item.models) && item.models.length === 2, `${question}: expected two new model sentences`);
        const modelEnglish = [];
        for (const model of item.models) {
          for (const key of ['english','chinese']) check(typeof model[key] === 'string' && model[key].trim(), `${question}: empty model ${key}`);
          check(!sentences.some(sentence => sentence.english === model.english), `${question}: model copied from original lesson`);
          modelEnglish.push(model.english);
        }
        check(new Set(modelEnglish).size === modelEnglish.length, `${question}: repeated model sentence`);
        for (const key of ['options','answer','skill','explanation']) check(!Object.hasOwn(item,key), `${question}: obsolete recognition-question field ${key}`);
      }
      check(focuses.has('syntax') && focuses.has('collocation'), `${label}: expected both sentence patterns and collocations`);
      summary.exercises = exercises.items.length;
      book.exerciseCount += exercises.items.length;
    } catch (error) { errors.push(`${label}: ${error.message}`); }
  }
  if (!selectedLessons && expectedSentences !== null) check(book.sentenceCount === expectedSentences, `Book ${volume}: unexpected sentence total ${book.sentenceCount}`);
}
report.ok = errors.length === 0;
if (output) writeFileSync(path.resolve(root, output), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ok: report.ok, books: report.books.map(({volume, lessons, sentenceCount, contextNoteCount, usageNoteCount, deepDiveCount, grammarPointCount, wordingCount, exerciseCount}) => ({volume, lessons: lessons.length, sentenceCount, contextNoteCount, usageNoteCount, deepDiveCount, grammarPointCount, wordingCount, exerciseCount})), errors}, null, 2));
process.exitCode = report.ok ? 0 : 1;
