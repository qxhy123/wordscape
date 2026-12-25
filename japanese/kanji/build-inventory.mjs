import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const japaneseRoot = fileURLToPath(new URL('../', import.meta.url));
const repoRoot = path.dirname(japaneseRoot.replace(/\/$/, ''));
const bookIds = ['beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2', 'advanced-1', 'advanced-2'];
const hanPattern = /\p{Script=Han}/gu;
const hasHan = value => /\p{Script=Han}/u.test(value);
const hasKana = value => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value);
const kanaReading = /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Mark}ー\s・／/（）()「」『』〜～…。、]+$/u;
const han = value => value.match(hanPattern) || [];
const unique = values => [...new Set(values)];
const hash = value => createHash('sha256').update(value).digest('hex');
const relative = file => path.relative(repoRoot, file).split(path.sep).join('/');
const codePoint = character => `U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
const inputs = [];
const books = [];
const characterMap = new Map();
const wordMap = new Map();
const inputLessonFiles = [];
const annotatedReadingOccurrences = [];
const excludedWordOccurrences = [];
const sourcePageScopes = {paragraph: 0, lesson: 0};
const wordingSchemas = new Map();
let sourceSentenceCount = 0;
let hanOccurrenceCount = 0;
let wordingOccurrenceCount = 0;
let hanWordingOccurrenceCount = 0;
let recoveredParagraphIds = 0;

function readInput(file) {
  const bytes = fs.readFileSync(file);
  inputs.push({file, sha256: hash(bytes)});
  return bytes.toString();
}

function loadLesson(file, id) {
  const text = readInput(file);
  const context = {window: {}};
  vm.runInNewContext(text, context, {filename: file, timeout: 1000});
  const lesson = context.window.JP_LESSONS?.[id];
  assert(lesson, `Missing live lesson ${file}`);
  return JSON.parse(JSON.stringify(lesson));
}

function pageList(object, plural, singular) {
  if (Array.isArray(object[plural]) && object[plural].length) return [...object[plural]];
  return object[singular] == null ? [] : [object[singular]];
}

function sourceReference(book, lesson, paragraph, sentence, liveSentence) {
  const paragraphPages = pageList(paragraph, 'pdf_pages', 'pdf_page');
  const pageScope = paragraphPages.length ? 'paragraph' : 'lesson';
  return {
    bookId: book.id,
    bookTitle: book.title,
    lessonId: lesson.id,
    lessonLabel: lesson.label,
    lessonTitle: lesson.title,
    sectionId: paragraph.sectionId,
    sectionTitle: lesson.sections.find(section => section.id === paragraph.sectionId)?.title || '',
    paragraphId: paragraph.id,
    sentenceId: sentence.id,
    japanese: sentence.text,
    meaning: liveSentence.meaning,
    ...(sentence.speaker ? {speaker: sentence.speaker} : {}),
    pdfPages: paragraphPages.length ? paragraphPages : [...lesson.pdf_pages],
    bookPages: paragraphPages.length ? pageList(paragraph, 'book_pages', 'book_page') : [...lesson.book_pages],
    pdfPageScope: pageScope
  };
}

for (const bookId of bookIds) {
  const sourceFile = path.join(japaneseRoot, bookId, 'source/lessons.json');
  const sourceText = readInput(sourceFile);
  const source = JSON.parse(sourceText);
  const book = {
    id: bookId,
    title: source.title || source.book,
    sourceFile: relative(sourceFile),
    sourceSHA256: hash(sourceText),
    sourcePdf: source.sourcePdf || source.source_pdf,
    declaredPdfSHA256: source.sha256 || source.source_sha256,
    sourceScope: source.scope,
    sourceNormalization: source.normalization || source.scope?.normalization || null,
    sourceSentenceCount: 0,
    hanOccurrenceCount: 0,
    uniqueHanCount: 0,
    wordExpressionOccurrenceCount: 0,
    lessons: []
  };
  const bookCharacters = new Set();
  for (const lesson of source.lessons) {
    const liveFile = path.join(japaneseRoot, bookId, 'lessons', lesson.id + '.js');
    const live = loadLesson(liveFile, lesson.id);
    inputLessonFiles.push({bookId, lessonId: lesson.id, file: relative(liveFile), sha256: inputs.at(-1).sha256});
    const liveSentences = live.paragraphs.flatMap(paragraph => paragraph.sentences);
    assert.deepEqual(liveSentences.map(sentence => sentence.id), lesson.sentences.map(sentence => sentence.id), `${bookId}/${lesson.id}: sentence IDs/order`);
    const liveById = new Map(liveSentences.map(sentence => [sentence.id, sentence]));
    const paragraphBySentence = new Map();
    for (const paragraph of lesson.paragraphs) {
      for (const id of paragraph.sentence_ids) {
        assert(!paragraphBySentence.has(id), `${bookId}/${lesson.id}/${id}: duplicate paragraph membership`);
        paragraphBySentence.set(id, paragraph);
      }
      const byId = new Map(lesson.sentences.map(sentence => [sentence.id, sentence]));
      assert.equal(paragraph.sentence_ids.map(id => byId.get(id)?.text).join(''), paragraph.text, `${bookId}/${lesson.id}/${paragraph.id}: frozen paragraph reconstruction`);
    }
    const lessonCharacters = new Set();
    const lessonSummary = {
      id: lesson.id,
      number: lesson.number,
      label: lesson.label,
      title: lesson.title,
      pdfPages: [...lesson.pdf_pages],
      bookPages: [...lesson.book_pages],
      sourceSentenceCount: lesson.sentences.length,
      hanOccurrenceCount: 0,
      uniqueHanCount: 0,
      wordExpressionOccurrenceCount: 0
    };
    for (const sentence of lesson.sentences) {
      sourceSentenceCount++;
      book.sourceSentenceCount++;
      const liveSentence = liveById.get(sentence.id);
      assert.equal(liveSentence.japanese, sentence.text, `${bookId}/${lesson.id}/${sentence.id}: live Japanese differs from frozen source`);
      const paragraph = paragraphBySentence.get(sentence.id);
      assert(paragraph, `${bookId}/${lesson.id}/${sentence.id}: no source paragraph`);
      if (sentence.paragraph_id) assert.equal(sentence.paragraph_id, paragraph.id, `${bookId}/${lesson.id}/${sentence.id}: paragraph mismatch`);
      else recoveredParagraphIds++;
      const reference = sourceReference(book, lesson, paragraph, sentence, liveSentence);
      sourcePageScopes[reference.pdfPageScope]++;
      const characters = han(sentence.text);
      const sentenceCharacters = new Set(characters);
      const sentenceFrequencies = new Map();
      for (const character of characters) sentenceFrequencies.set(character, (sentenceFrequencies.get(character) || 0) + 1);
      hanOccurrenceCount += characters.length;
      book.hanOccurrenceCount += characters.length;
      lessonSummary.hanOccurrenceCount += characters.length;
      for (const character of sentenceCharacters) {
        bookCharacters.add(character);
        lessonCharacters.add(character);
        if (!characterMap.has(character)) characterMap.set(character, {
          id: codePoint(character).replace('+', ''),
          character,
          codePoint: codePoint(character),
          unicodeKind: /\p{Ideographic}/u.test(character) ? 'ideographic' : 'han-script-symbol',
          frequency: 0,
          sentenceCount: 0,
          byBook: new Map(),
          examples: [],
          wordEntryIds: [],
          unannotatedKanaWordEntryIds: []
        });
        const record = characterMap.get(character);
        const frequency = sentenceFrequencies.get(character);
        record.frequency += frequency;
        record.sentenceCount++;
        if (record.examples.length < 5) record.examples.push(reference);
        if (!record.byBook.has(bookId)) record.byBook.set(bookId, {bookId, frequency: 0, sentenceCount: 0, lessons: new Map()});
        const byBook = record.byBook.get(bookId);
        byBook.frequency += frequency;
        byBook.sentenceCount++;
        if (!byBook.lessons.has(lesson.id)) byBook.lessons.set(lesson.id, {lessonId: lesson.id, frequency: 0, sentenceCount: 0});
        const byLesson = byBook.lessons.get(lesson.id);
        byLesson.frequency += frequency;
        byLesson.sentenceCount++;
      }
      for (const [wordingIndex, word] of liveSentence.deepDive.wording.entries()) {
        wordingOccurrenceCount++;
        const schema = Object.keys(word).sort().join(',');
        wordingSchemas.set(schema, (wordingSchemas.get(schema) || 0) + 1);
        if (!hasHan(word.expression || '')) continue;
        hanWordingOccurrenceCount++;
        assert(sentence.text.includes(word.expression), `${bookId}/${lesson.id}/${sentence.id}: wording is not a frozen-source expression`);
        if (typeof word.reading !== 'string' || !word.reading.trim() || !hasKana(word.reading)) {
          excludedWordOccurrences.push({bookId, lessonId: lesson.id, sentenceId: sentence.id, wordingIndex, expression: word.expression, reading: word.reading ?? null, reason: 'No explicit kana-containing course reading'});
          continue;
        }
        const readingKind = kanaReading.test(word.reading) ? 'unannotated-kana' : 'annotated-course-reading';
        if (readingKind === 'annotated-course-reading') annotatedReadingOccurrences.push({bookId, lessonId: lesson.id, sentenceId: sentence.id, expression: word.expression, reading: word.reading, note: 'Preserved exactly; contains explanatory or foreign-language annotation and is not a clean kana-only answer.'});
        const key = JSON.stringify([word.expression, word.reading]);
        if (!wordMap.has(key)) wordMap.set(key, {
          id: 'W-' + hash(key).slice(0, 16),
          expression: word.expression,
          reading: word.reading,
          readingKind,
          kanji: unique(han(word.expression)),
          senses: [],
          occurrenceCount: 0,
          bookIds: [],
          lessonRefs: [],
          occurrences: []
        });
        const entry = wordMap.get(key);
        if (!entry.senses.includes(word.sense)) entry.senses.push(word.sense);
        if (!entry.bookIds.includes(bookId)) entry.bookIds.push(bookId);
        if (!entry.lessonRefs.some(ref => ref.bookId === bookId && ref.lessonId === lesson.id)) entry.lessonRefs.push({bookId, lessonId: lesson.id});
        entry.occurrenceCount++;
        entry.occurrences.push({
          ...reference,
          contextNote: liveSentence.contextNote,
          wordingIndex,
          word: {expression: word.expression, reading: word.reading, sense: word.sense, usage: word.usage, contrast: word.contrast}
        });
        book.wordExpressionOccurrenceCount++;
        lessonSummary.wordExpressionOccurrenceCount++;
      }
    }
    lessonSummary.uniqueHanCount = lessonCharacters.size;
    book.lessons.push(lessonSummary);
  }
  book.uniqueHanCount = bookCharacters.size;
  books.push(book);
}

const words = [...wordMap.values()];
assert.equal(new Set(words.map(word => word.id)).size, words.length, 'Word ID hash collision');
for (const word of words) {
  for (const character of word.kanji) {
    const record = characterMap.get(character);
    assert(record, `${word.id}: expression Han not found in frozen source`);
    record.wordEntryIds.push(word.id);
    if (word.readingKind === 'unannotated-kana') record.unannotatedKanaWordEntryIds.push(word.id);
  }
}
const characters = [...characterMap.values()].map(record => ({
  ...record,
  byBook: [...record.byBook.values()].map(book => ({...book, lessons: [...book.lessons.values()]})),
  hasCourseExpressionReading: record.wordEntryIds.length > 0,
  hasUnannotatedKanaExpressionReading: record.unannotatedKanaWordEntryIds.length > 0
}));
const frequencyOrder = [...characters].sort((a, b) => b.frequency - a.frequency || a.character.codePointAt(0) - b.character.codePointAt(0));
frequencyOrder.forEach((record, index) => { record.frequencyRank = index + 1; });
const missingCharacters = characters.filter(record => !record.hasCourseExpressionReading).map(record => record.character);
const missingUnannotatedKanaCharacters = characters.filter(record => !record.hasUnannotatedKanaExpressionReading).map(record => record.character);
const symbols = characters.filter(record => record.unicodeKind !== 'ideographic').map(({character, codePoint, frequency}) => ({character, codePoint, frequency}));
const wordOccurrenceCount = words.reduce((total, word) => total + word.occurrenceCount, 0);
const coverage = {
  interpretation: 'A character is covered when it occurs inside a literal course expression that has an explicit course reading. Coverage is not an inferred individual-character reading. Whole-word readings are stored only on word entries.',
  sourceHanCharacters: characters.length,
  withCourseExpressionReading: characters.length - missingCharacters.length,
  withoutCourseExpressionReading: missingCharacters.length,
  missingCharacters,
  withUnannotatedKanaExpressionReading: characters.length - missingUnannotatedKanaCharacters.length,
  withoutUnannotatedKanaExpressionReading: missingUnannotatedKanaCharacters.length,
  missingUnannotatedKanaCharacters
};
const checks = {
  sourceBooks: books.length,
  sourceLessons: books.reduce((count, book) => count + book.lessons.length, 0),
  sourceSentences: sourceSentenceCount,
  uniqueHanCharacters: characters.length,
  uniqueIdeographicCharacters: characters.length - symbols.length,
  hanScriptSymbols: symbols,
  hanOccurrences: hanOccurrenceCount,
  liveWordingOccurrences: wordingOccurrenceCount,
  hanWordingOccurrences: hanWordingOccurrenceCount,
  collectedWordOccurrences: wordOccurrenceCount,
  distinctExpressionReadingPairs: words.length,
  unannotatedKanaWordEntries: words.filter(word => word.readingKind === 'unannotated-kana').length,
  annotatedReadingWordEntries: words.filter(word => word.readingKind === 'annotated-course-reading').length,
  excludedWordOccurrences: excludedWordOccurrences.length,
  pageReferenceScopesBySourceSentence: sourcePageScopes,
  paragraphIdsRecoveredFromExplicitMembership: recoveredParagraphIds
};

assert.equal(characters.reduce((total, record) => total + record.frequency, 0), hanOccurrenceCount, 'Global character frequency total');
assert.equal(books.reduce((total, book) => total + book.hanOccurrenceCount, 0), hanOccurrenceCount, 'Book character frequency total');
assert.equal(books.reduce((total, book) => total + book.wordExpressionOccurrenceCount, 0), wordOccurrenceCount, 'Word occurrence total');
for (const record of characters) {
  assert(record.examples.length > 0 && record.examples.length <= 5, `${record.id}: example limit`);
  assert(record.examples.every(example => example.japanese.includes(record.character)), `${record.id}: source example target`);
  assert.equal(record.byBook.reduce((total, book) => total + book.frequency, 0), record.frequency, `${record.id}: by-book frequency`);
  assert.equal(record.byBook.reduce((total, book) => total + book.sentenceCount, 0), record.sentenceCount, `${record.id}: by-book sentence count`);
  for (const book of record.byBook) {
    assert.equal(book.lessons.reduce((total, lesson) => total + lesson.frequency, 0), book.frequency, `${record.id}/${book.bookId}: by-lesson frequency`);
    assert.equal(book.lessons.reduce((total, lesson) => total + lesson.sentenceCount, 0), book.sentenceCount, `${record.id}/${book.bookId}: by-lesson sentence count`);
  }
}
for (const input of inputs) assert.equal(hash(fs.readFileSync(input.file)), input.sha256, `Input changed while building: ${relative(input.file)}`);
const policy = {
  characterSource: 'Only frozen source/lessons.json -> lessons[].sentences[].text in the six books. Lesson titles, speaker labels, Chinese teaching notes and newly authored examples do not contribute characters or frequency.',
  characterExtraction: 'JavaScript Unicode property \\p{Script=Han} with u/g flags, iterating actual code points. No Unicode normalization, traditional/simplified conversion or variant merging is applied to source text.',
  hanSymbols: 'Unicode Script=Han includes the iteration mark 々. It remains in the complete inventory with unicodeKind=han-script-symbol and is counted separately from Ideographic characters.',
  frequency: 'Count every matching code point in frozen sentence text. sentenceCount counts each containing source sentence once. byBook and its lessons preserve all book/lesson frequencies.',
  examples: 'At most five distinct frozen source sentences per character, in the six-book source order; full Japanese, lesson title, sentence/paragraph IDs and the available PDF/printed-page provenance are retained.',
  pagePrecision: 'Use actual frozen paragraph pages where provided. Advanced-1 has only lesson-level page lists; these are marked pdfPageScope=lesson and are not claimed as exact sentence pages. Missing sentence.paragraph_id is recovered only from the explicit paragraph.sentence_ids membership.',
  wordSource: 'Only live lesson paragraphs[].sentences[].deepDive.wording entries whose expression contains Han, is a literal substring of its matching frozen sentence, and has a nonempty kana-containing reading. No grammar examples, usage examples or production examples are collected.',
  wordDeduplication: 'Exact expression + exact original reading, across books. Orthographic variants, inflections and alternate readings are not silently merged. Stable word IDs are derived from the full pair.',
  readings: 'Original whole-expression readings are preserved verbatim. No onyomi/kunyomi list, per-character segmentation or single-character reading is inferred, including for a compound or a counter.',
  annotatedReadings: 'Five existing readings contain explanatory/foreign-language annotation. They remain intact with readingKind=annotated-course-reading; separate unannotated-kana coverage is supplied. A clean quiz answer must not be guessed by stripping their notes.',
  meanings: 'Each word occurrence retains the original sentence meaning/contextNote and word.sense/usage/contrast separately. These Chinese explanations do not contribute to character extraction.',
  inputIntegrity: 'All six frozen JSON SHA-256 hashes and all 130 live lesson-file hashes are recorded. Inputs are re-hashed before outputs are written.'
};
const inventory = {
  schemaVersion: 1,
  title: '六册标准日本语原文汉字与课内读音表达清点',
  policy,
  counts: checks,
  coverage,
  books,
  liveLessonFiles: inputLessonFiles,
  characters,
  words,
  annotatedReadingOccurrences,
  excludedWordOccurrences
};
const report = {
  schemaVersion: 1,
  result: 'PASS',
  scope: 'Complete inventory of frozen Japanese source Han code points and existing live course wording readings; no new teaching text, individual-character readings, audio or UI authored.',
  command: 'node japanese/kanji/build-inventory.mjs',
  counts: checks,
  coverage,
  books: books.map(({lessons, ...book}) => ({...book, lessons: lessons.length})),
  observedWordingSchemas: [...wordingSchemas].map(([keys, occurrences]) => ({keys: keys.split(','), occurrences})),
  annotatedReadingOccurrences,
  excludedWordOccurrences,
  validations: {
    allSourceParagraphsReconstructExactly: true,
    allLiveSentenceIdsAndJapaneseMatchFrozenSources: true,
    everyCollectedExpressionIsLiteralSource: true,
    everyCollectedReadingIsOriginalAndContainsKana: true,
    wordPairsAndStableIdsUnique: true,
    characterFrequenciesAndBookLessonSubtotalsAgree: true,
    allCharacterExamplesContainTheTargetAndRespectFiveExampleLimit: true,
    completeMissingListsIncluded: true,
    noPerCharacterReadingInferred: true,
    sourceAndLessonHashesUnchangedDuringBuild: true
  },
  limitations: [
    'Coverage means a character occurs in a course expression with an existing reading, not that its own isolated or contextual character reading is established.',
    'Five raw reading strings contain explanatory or foreign-language annotation and require review before use as quiz answers.',
    'Advanced-1 page references have lesson-level precision because its frozen paragraphs have no page fields; no narrower page has been invented.',
    'The complete Script=Han scope includes literal quoted Chinese, names, old/variant forms and the iteration mark 々 exactly as present in frozen source text.'
  ],
  outputs: [
    'japanese/kanji/source/inventory.json',
    'japanese/verification/kanji/inventory-report.json'
  ],
  sourceOrTeachingChanges: []
};
const inventoryFile = path.join(japaneseRoot, 'kanji/source/inventory.json');
const reportFile = path.join(japaneseRoot, 'verification/kanji/inventory-report.json');
fs.mkdirSync(path.dirname(inventoryFile), {recursive: true});
fs.mkdirSync(path.dirname(reportFile), {recursive: true});
fs.writeFileSync(inventoryFile, JSON.stringify(inventory, null, 2) + '\n');
report.inventorySHA256 = hash(fs.readFileSync(inventoryFile));
report.inventoryBytes = fs.statSync(inventoryFile).size;
fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({result: report.result, ...checks, coverage: {
  withCourseExpressionReading: coverage.withCourseExpressionReading,
  withoutCourseExpressionReading: coverage.withoutCourseExpressionReading,
  withUnannotatedKanaExpressionReading: coverage.withUnannotatedKanaExpressionReading,
  withoutUnannotatedKanaExpressionReading: coverage.withoutUnannotatedKanaExpressionReading
}, inventoryBytes: report.inventoryBytes, inventorySHA256: report.inventorySHA256}, null, 2));
