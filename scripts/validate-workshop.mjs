import {readdirSync} from 'node:fs';
import path from 'node:path';
import {loadScript, occurrences, root, workshopBooks} from './workshop-books.mjs';

const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };

function normalize(text) {
  return String(text).toLowerCase().replace(/\s+/g, ' ').trim();
}

function validatePack(lesson, pack, volume, counts) {
  const {id} = lesson;
  const label = `Book ${volume}/${id}`;
  const legacy = volume === 3;
  const sentences = lesson.paragraphs.flatMap(paragraph => paragraph.sentences);
  const mainIds = new Set(lesson.paragraphs.filter(paragraph => paragraph.kind !== 'pattern').flatMap(paragraph => paragraph.sentences.map(sentence => sentence.id)));
  const sentenceById = new Map(sentences.map(sentence => [sentence.id, sentence]));
  const paragraphById = new Map(lesson.paragraphs.map(paragraph => [paragraph.id, paragraph]));
  const inSource = chunk => typeof chunk === 'string' && Boolean(chunk.trim()) && sentences.some(sentence => legacy
    ? normalize(sentence.english).includes(normalize(chunk)) : sentence.english.includes(chunk));
  check(pack.lessonId === id, `${label}: lessonId mismatch`);
  check(Number.isInteger(pack.version) && pack.version >= 1, `${label}: invalid version`);
  check(['auto', 'reviewed'].includes(pack.status), `${label}: invalid status`);
  if (pack.status === 'reviewed') counts.reviewed += 1;
  if (pack.status === 'auto') counts.auto += 1;

  check(Array.isArray(pack.spine) && pack.spine.length === 5, `${label}: expected five spine nodes`);
  check(new Set((pack.spine || []).map(node => node.sentenceIds?.[0])).size === 5, `${label}: expected five distinct anchor sentences`);
  for (const [index, node] of (pack.spine || []).entries()) {
    const where = `${label}/spine[${index}]`;
    check(typeof node.id === 'string' && node.id.trim(), `${where}: empty id`);
    check(typeof node.label === 'string' && node.label.trim(), `${where}: empty label`);
    check(Array.isArray(node.sentenceIds) && node.sentenceIds.length > 0, `${where}: missing sentenceIds`);
    for (const id of node.sentenceIds || []) check(mainIds.has(id), `${where}: anchor must be a main-text sentence: ${id}`);
    check(Array.isArray(node.keywords) && node.keywords.length > 0, `${where}: missing keywords`);
    if (!legacy) for (const keyword of node.keywords || []) {
      check(node.sentenceIds.some(id => normalize(sentenceById.get(id)?.english || '').includes(normalize(keyword))), `${where}: keyword not in anchor: ${keyword}`);
    }
  }

  check(Array.isArray(pack.drills) && pack.drills.length >= 6 && pack.drills.length <= 12, `${label}: drill count ${pack.drills?.length}`);
  const seenDrillIds = new Set();
  const ranges = new Map();
  for (const [index, drill] of (pack.drills || []).entries()) {
    const where = `${label}/drills[${index}]`;
    check(typeof drill.id === 'string' && drill.id.trim(), `${where}: empty id`);
    check(drill.id?.startsWith(`${id}-D`) && !seenDrillIds.has(drill.id), `${where}: wrong lesson or duplicate id ${drill.id}`);
    seenDrillIds.add(drill.id);
    check(['connective', 'clause', 'verb', 'chunk', 'usage'].includes(drill.type), `${where}: invalid type`);
    const sentence = sentenceById.get(drill.sentenceId);
    check(Boolean(sentence), `${where}: unknown sentence ${drill.sentenceId}`);
    if (!sentence) continue;
    const found = occurrences(sentence.english, drill.answer);
    const start = found[drill.occurrence];
    check(Number.isInteger(drill.occurrence) && start !== undefined, `${where}: answer is not occurrence ${drill.occurrence} of sentence ${drill.sentenceId}`);
    if (start !== undefined) {
      const end = start + drill.answer.length;
      const earlier = ranges.get(drill.sentenceId) || [];
      if (earlier.some(([from, to]) => from < end && start < to)) {
        if (legacy) counts.legacyOverlappingDrills += 1;
        else errors.push(`${where}: overlapping gap in ${drill.sentenceId}`);
      }
      ranges.set(drill.sentenceId, [...earlier, [start, end]]);
    }
    check((drill.answer || '').length < sentence.english.length, `${where}: answer must not be the whole sentence`);
    check(typeof drill.answer === 'string' && Boolean(drill.answer.trim()), `${where}: empty answer`);
    check(typeof drill.cue === 'string' && drill.cue.trim(), `${where}: empty cue`);
    for (const alternative of drill.alternatives || []) {
      check(sentence.english.includes(alternative), `${where}: alternative is not in source sentence`);
    }
  }

  if (pack.order) {
    const where = `${label}/order`;
    check(paragraphById.has(pack.order.paragraphId), `${where}: unknown paragraph`);
    const paragraph = paragraphById.get(pack.order.paragraphId);
    const correct = paragraph?.sentences.map(sentence => sentence.id) || [];
    check(pack.order.sentenceIds.length >= 4, `${where}: too few sentences`);
    if (!legacy) check(pack.order.sentenceIds.length <= 8, `${where}: order should contain at most eight sentences`);
    const expected = legacy ? correct : correct.slice(0, pack.order.sentenceIds.length);
    check(paragraph?.kind !== 'pattern' && pack.order.sentenceIds.join('|') === expected.join('|'), `${where}: order must follow the source text, not paired examples`);
    check([...pack.order.shuffledIds].sort().join('|') === [...expected].sort().join('|'), `${where}: shuffled IDs differ from source set`);
    check(pack.order.shuffledIds.join('|') !== pack.order.sentenceIds.join('|'), `${where}: sentence order is not shuffled`);
    if (!legacy) {
      const text = expected.map(id => normalize(sentenceById.get(id).english));
      check(new Set(text).size === text.length, `${where}: contains indistinguishable sentences`);
    }
  }

  const rebuild = pack.rebuild || {};
  check(Array.isArray(rebuild.infoUnits) && rebuild.infoUnits.length === 5, `${label}: need five info units`);
  for (const [index, unit] of (rebuild.infoUnits || []).entries()) {
    const where = `${label}/rebuild.infoUnits[${index}]`;
    check(typeof unit.id === 'string' && unit.id.trim(), `${where}: empty id`);
    check(typeof unit.label === 'string' && unit.label.trim(), `${where}: empty label`);
    check(Array.isArray(unit.sentenceIds) && unit.sentenceIds.length > 0, `${where}: missing sentenceIds`);
    for (const id of unit.sentenceIds || []) check(mainIds.has(id), `${where}: unknown main-text sentence ${id}`);
    check(Array.isArray(unit.keywords) && unit.keywords.length >= (volume === 1 ? 1 : 2), `${where}: not enough keywords`);
    if (!legacy) for (const keyword of unit.keywords || []) {
      check(unit.sentenceIds.some(id => normalize(sentenceById.get(id)?.english || '').includes(normalize(keyword))), `${where}: keyword not in anchor: ${keyword}`);
    }
  }
  check(Array.isArray(rebuild.targetStructures) && rebuild.targetStructures.length >= 1, `${label}: missing target structures`);
  for (const [index, structure] of (rebuild.targetStructures || []).entries()) {
    const where = `${label}/rebuild.targetStructures[${index}]`;
    check(typeof structure.id === 'string' && structure.id.trim(), `${where}: empty id`);
    check(typeof structure.label === 'string' && structure.label.trim(), `${where}: empty label`);
    if (structure.pattern) {
      try { new RegExp(structure.pattern, 'i'); } catch { errors.push(`${where}: invalid pattern`); }
    }
  }
  check(Array.isArray(rebuild.chunkBank) && rebuild.chunkBank.length >= 5, `${label}: need five chunks`);
  for (const chunk of rebuild.chunkBank || []) {
    check(inSource(chunk), `${label}: chunk not in lesson: ${chunk}`);
  }

  check(Array.isArray(pack.genres) && pack.genres.length >= 2, `${label}: need two genres`);
  for (const [index, genre] of (pack.genres || []).entries()) {
    const where = `${label}/genres[${index}]`;
    for (const key of ['id', 'title', 'role', 'audience', 'register', 'prompt']) {
      check(typeof genre[key] === 'string' && genre[key].trim(), `${where}: empty ${key}`);
    }
    check(Number.isInteger(genre.minWords) && genre.minWords >= (volume === 1 ? 14 : 60), `${where}: invalid minWords`);
    check(Array.isArray(genre.requiredChunks) && genre.requiredChunks.length >= 2, `${where}: need two required chunks`);
    for (const chunk of genre.requiredChunks || []) {
      check(inSource(chunk), `${where}: required chunk not in lesson: ${chunk}`);
    }
  }

  check(Array.isArray(pack.interrogation) && pack.interrogation.length >= 5, `${label}: need five questions`);
  for (const [index, question] of (pack.interrogation || []).entries()) {
    const where = `${label}/interrogation[${index}]`;
    check(typeof question.id === 'string' && question.id.trim(), `${where}: empty id`);
    check(typeof question.question === 'string' && question.question.trim(), `${where}: empty question`);
    check(Array.isArray(question.expectedStructures), `${where}: missing expectedStructures`);
    check(Array.isArray(question.modelPoints) && question.modelPoints.length >= 1, `${where}: missing modelPoints`);
  }
}

const expectedCounts = {1: 72, 2: 96, 3: 60, 4: 48};
const books = [];
for (const {volume, prefix} of workshopBooks()) {
  const label = `Book ${volume}`;
  const catalog = loadScript(`${prefix}lessons/catalog.js`, 'NCE_CATALOG');
  const counts = {volume, lessons: 0, reviewed: 0, auto: 0, ...(volume === 3 ? {legacyOverlappingDrills: 0} : {})};
  const files = new Set(readdirSync(path.join(root, prefix, 'workshops')).filter(name => /^L[0-9]{2,3}\.js$/.test(name)));
  check(catalog.length === expectedCounts[volume], `${label}: expected ${expectedCounts[volume]} lessons, found ${catalog.length}`);
  for (const {id} of catalog) {
    if (!files.delete(`${id}.js`)) {
      errors.push(`${label}/${id}: missing pack or duplicate catalog ID`);
      continue;
    }
    try {
      const lesson = loadScript(`${prefix}lessons/${id}.js`, 'NCE_LESSONS')[id];
      const pack = loadScript(`${prefix}workshops/${id}.js`, 'NCE_WORKSHOPS')?.[id];
      if (lesson.id !== id) throw new Error('lesson ID does not match catalog');
      if (!pack) throw new Error('missing workshop pack');
      validatePack(lesson, pack, volume, counts);
      counts.lessons += 1;
    } catch (error) {
      errors.push(`${label}/${id}: ${error.message}`);
    }
  }
  check(files.size === 0, `${label}: unexpected packs: ${[...files].join(', ')}`);
  books.push(counts);
}
const report = {
  checkedAt: new Date().toISOString(),
  lessons: books.reduce((sum, book) => sum + book.lessons, 0),
  reviewed: books.reduce((sum, book) => sum + book.reviewed, 0),
  auto: books.reduce((sum, book) => sum + book.auto, 0),
  books,
  errors
};
console.log(JSON.stringify({ok: errors.length === 0, ...report}, null, 2));
process.exitCode = errors.length ? 1 : 0;
