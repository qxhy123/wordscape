import {existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {jpWorkshopBooks, loadScript, occurrences, root} from './workshop-books.mjs';

const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };
const KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;
const core = text => String(text || '').replace(/[\s\p{P}\p{S}]+/gu, '');

function validatePack(bookId, lesson, pack) {
  const label = `${bookId}/${lesson.id}`;
  const sentences = lesson.paragraphs.flatMap(paragraph => paragraph.sentences);
  const byId = new Map(sentences.map(sentence => [sentence.id, sentence]));
  const sectionOf = new Map(lesson.paragraphs.flatMap(paragraph => paragraph.sentences.map(sentence => [sentence.id, paragraph.sectionId])));
  const inLesson = chunk => typeof chunk === 'string' && chunk.trim() && sentences.some(sentence => sentence.japanese.includes(chunk));

  check(pack.lessonId === lesson.id, `${label}: lessonId mismatch`);
  check(Number.isInteger(pack.version) && pack.version >= 1, `${label}: invalid version`);
  check(['auto', 'reviewed'].includes(pack.status), `${label}: invalid status`);

  check(Array.isArray(pack.spine) && pack.spine.length === 5, `${label}: expected five spine nodes`);
  check(new Set((pack.spine || []).map(node => node.sentenceIds?.[0])).size === 5, `${label}: expected five distinct anchors`);
  for (const [index, node] of (pack.spine || []).entries()) {
    const where = `${label}/spine[${index}]`;
    check(node.id === `${lesson.id}-K${index + 1}`, `${where}: id ${node.id}`);
    check(typeof node.label === 'string' && node.label.trim(), `${where}: empty label`);
    check(node.sentenceIds?.length && node.sentenceIds.every(id => byId.has(id)), `${where}: unknown sentence`);
    check(node.keywords?.length && node.keywords.every(keyword => node.sentenceIds.some(id => byId.get(id)?.japanese.includes(keyword))), `${where}: keyword not in anchor`);
  }

  check(Array.isArray(pack.drills) && pack.drills.length >= 6 && pack.drills.length <= 12, `${label}: drill count ${pack.drills?.length}`);
  const ranges = new Map();
  for (const [index, drill] of (pack.drills || []).entries()) {
    const where = `${label}/drills[${index}]`;
    check(drill.id === `${lesson.id}-D${String(index + 1).padStart(2, '0')}`, `${where}: id ${drill.id}`);
    check(['connective', 'clause', 'verb', 'chunk', 'usage'].includes(drill.type), `${where}: invalid type`);
    check(typeof drill.cue === 'string' && drill.cue.trim(), `${where}: empty cue`);
    const sentence = byId.get(drill.sentenceId);
    check(Boolean(sentence), `${where}: unknown sentence ${drill.sentenceId}`);
    if (!sentence) continue;
    const start = occurrences(sentence.japanese, drill.answer)[drill.occurrence];
    check(Number.isInteger(drill.occurrence) && start !== undefined, `${where}: answer is not occurrence ${drill.occurrence}`);
    check(core(drill.answer) && core(drill.answer) !== core(sentence.japanese), `${where}: answer must be a real gap`);
    check(drill.answer.length <= 14, `${where}: answer too long for a card`);
    if (start !== undefined) {
      const end = start + drill.answer.length;
      const earlier = ranges.get(drill.sentenceId) || [];
      check(!earlier.some(([from, to]) => from < end && start < to), `${where}: overlapping gap`);
      ranges.set(drill.sentenceId, [...earlier, [start, end]]);
    }
    for (const reading of drill.readings || []) check(KANA.test(reading), `${where}: reading must be kana: ${reading}`);
  }

  if (pack.order) {
    const where = `${label}/order`;
    const ids = pack.order.sentenceIds || [];
    check(ids.length >= 4 && ids.length <= 8, `${where}: expected 4-8 sentences`);
    check(ids.every(id => sectionOf.get(id) === pack.order.sectionId), `${where}: sentences must share section ${pack.order.sectionId}`);
    const positions = ids.map(id => sentences.findIndex(sentence => sentence.id === id));
    check(positions.every((position, index) => !index || position === positions[index - 1] + 1), `${where}: sentences must be consecutive`);
    check(new Set(ids.map(id => core(byId.get(id)?.japanese))).size === ids.length, `${where}: duplicate sentence text makes the order ambiguous`);
    const shuffled = pack.order.shuffledIds || [];
    check(shuffled.length === ids.length && [...shuffled].sort().join() === [...ids].sort().join(), `${where}: shuffledIds is not a permutation`);
    check(shuffled.some((id, index) => id !== ids[index]), `${where}: shuffledIds is not shuffled`);
  }

  const bank = pack.rebuild?.chunkBank || [];
  check(bank.length >= 5, `${label}: chunk bank ${bank.length}`);
  for (const chunk of bank) check(inLesson(chunk), `${label}: chunk not in lesson: ${chunk}`);

  check(Array.isArray(pack.interrogation) && pack.interrogation.length >= 2, `${label}: need at least two questions`);
  for (const [index, item] of (pack.interrogation || []).entries()) {
    const where = `${label}/interrogation[${index}]`;
    check(typeof item.question === 'string' && item.question.trim(), `${where}: empty question`);
    check(item.modelPoints?.length >= 1, `${where}: missing model points`);
    for (const structure of item.expectedStructures || []) check(inLesson(structure), `${where}: structure not in lesson: ${structure}`);
  }
}

let lessons = 0;
for (const bookId of jpWorkshopBooks()) {
  const prefix = `japanese/${bookId}/`;
  const catalog = loadScript(`${prefix}lessons/catalog.js`, 'JP_CATALOG');
  const ids = new Set(catalog.map(item => item.id));
  const dir = path.join(root, prefix, 'workshops');
  for (const file of existsSync(dir) ? readdirSync(dir) : []) {
    check(ids.has(file.replace(/\.js$/, '')), `${bookId}: stray workshop file ${file}`);
  }
  for (const {id} of catalog) {
    const file = `${prefix}workshops/${id}.js`;
    if (!existsSync(path.join(root, file))) { errors.push(`${bookId}/${id}: missing ${file}`); continue; }
    const lesson = loadScript(`${prefix}lessons/${id}.js`, 'JP_LESSONS')[id];
    validatePack(bookId, lesson, loadScript(file, 'JP_WORKSHOPS')[id]);
    lessons += 1;
  }
}

console.log(JSON.stringify({lessons, errors: errors.length}, null, 2));
if (errors.length) {
  console.error(errors.slice(0, 50).join('\n'));
  process.exitCode = 1;
}
