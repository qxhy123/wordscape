import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const jp = path.dirname(root);
const hash = text => createHash('sha256').update(text).digest('hex');
const bookNames = [['beginner-1', '初级上册'], ['beginner-2', '初级下册'], ['intermediate-1', '中级上册'], ['intermediate-2', '中级下册'], ['advanced-1', '高级上册'], ['advanced-2', '高级下册']];
const books = [];
const source = [];
const katakanaToHiragana = value => String(value).normalize('NFKC').replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
for (const [id, title] of bookNames) {
  const raw = fs.readFileSync(path.join(jp, id, 'source/lessons.json'), 'utf8');
  const frozen = JSON.parse(raw);
  books.push({ id, title, sourceSHA256: hash(raw) });
  for (const lesson of frozen.lessons) {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(jp, id, `lessons/${lesson.id}.js`), 'utf8'), context);
    const authored = context.window.JP_LESSONS[lesson.id];
    const words = new Map(authored.paragraphs.flatMap(paragraph => paragraph.sentences.map(sentence => [sentence.id, sentence.deepDive?.wording || []])));
    for (const sentence of lesson.sentences) source.push({ bookId: id, lessonId: lesson.id, lessonLabel: lesson.label || `第${lesson.number}课`, sentenceId: sentence.id, text: sentence.text, wording: words.get(sentence.id) || [] });
  }
}
const sourceMap = new Map(source.map(item => [`${item.bookId}/${item.sentenceId}`, item]));
const categoryIds = new Set();
const entryIds = new Set();
const categories = [];
const authorSources = [];
const requiredText = (value, label) => {
  if (typeof value !== 'string' || !value.trim() || value !== value.normalize('NFC')) throw Error(`Missing/non-NFC ${label}`);
};
function checkExample(example, label) {
  for (const key of ['japanese', 'reading', 'chinese']) requiredText(example?.[key], `${label}.${key}`);
  if (/[\u3400-\u9fff]/u.test(example.reading)) throw Error(`Reading still has kanji: ${label}`);
}
function anchorMatches(item, entry, anchor) {
  if (entry.sourceMatch?.requirePattern && !new RegExp(entry.sourceMatch.requirePattern, 'u').test(item.text)) return false;
  if (entry.sourceMatch?.excludePattern && new RegExp(entry.sourceMatch.excludePattern, 'u').test(item.text)) return false;
  let offset = -1;
  while ((offset = item.text.indexOf(anchor, offset + 1)) !== -1) {
    if (/^[0-9０-９]/u.test(anchor) && /[0-9０-９]/u.test(item.text[offset - 1] || '')) continue;
    if (/^[一二三四五六七八九十百千万]/u.test(anchor) && /[一二三四五六七八九十百千万]/u.test(item.text[offset - 1] || '')) continue;
    // A lone character can be part of an unrelated compound or a person's name.
    // Require an existing manually explained word with the same reading.
    if ([...anchor].length === 1 && !item.wording.some(word => word.expression === anchor && katakanaToHiragana(word.reading) === katakanaToHiragana(entry.reading))) continue;
    return true;
  }
  return false;
}
function resolveRefs(entry) {
  const matches = [];
  const seen = new Set();
  const add = (item, anchor) => {
    const key = `${item.bookId}/${item.sentenceId}`;
    if (seen.has(key)) return;
    seen.add(key);
    const { wording, ...ref } = item;
    matches.push({ ...ref, anchor });
  };
  if (entry.sourceRefs !== undefined) {
    for (const ref of entry.sourceRefs) {
      const item = sourceMap.get(`${ref.bookId}/${ref.sentenceId}`);
      if (!item || item.lessonId !== ref.lessonId || !ref.anchor || !item.text.includes(ref.anchor)) throw Error(`Unverified explicit reference: ${entry.id}`);
      add(item, ref.anchor);
    }
  } else {
    for (const item of source) {
      const anchor = entry.anchors.find(value => anchorMatches(item, entry, value));
      if (anchor) add(item, anchor);
    }
  }
  return matches;
}
for (const file of ['source/core.json', 'source/daily.json']) {
  const raw = fs.readFileSync(path.join(root, file), 'utf8');
  authorSources.push({ file, sha256: hash(raw) });
  const fragment = JSON.parse(raw);
  for (const category of fragment.categories) {
    if (!/^[a-z][a-z0-9-]+$/.test(category.id) || categoryIds.has(category.id)) throw Error(`Duplicate/unsafe category: ${category.id}`);
    categoryIds.add(category.id);
    for (const key of ['title', 'description']) requiredText(category[key], `${category.id}.${key}`);
    if (!Array.isArray(category.guide) || category.guide.length < 2) throw Error(`Needs useful category guide: ${category.id}`);
    for (const guide of category.guide) for (const key of ['title', 'text']) requiredText(guide[key], `${category.id}.guide.${key}`);
    if (category.production?.checks?.length !== 3) throw Error(`Needs 3 production checks: ${category.id}`);
    requiredText(category.production.prompt, `${category.id}.production.prompt`);
    category.production.checks.forEach(check => requiredText(check, `${category.id}.production.check`));
    checkExample(category.production.model, `${category.id}.model`);
    if (!Array.isArray(category.entries) || !category.entries.length) throw Error(`Empty category: ${category.id}`);
    const entries = category.entries.map(entry => {
      if (!/^[a-z][a-z0-9-]+$/.test(entry.id) || entryIds.has(entry.id)) throw Error(`Duplicate/unsafe entry: ${entry.id}`);
      entryIds.add(entry.id);
      for (const key of ['expression', 'reading', 'meaning', 'wordClass', 'usage', 'contrast', 'politeness']) requiredText(entry[key], `${entry.id}.${key}`);
      if (/[\u3400-\u9fff]/u.test(entry.reading)) throw Error(`Word reading still has kanji: ${entry.id}`);
      checkExample(entry.example, `${entry.id}.example`);
      if (!Array.isArray(entry.anchors) || entry.anchors.some(anchor => typeof anchor !== 'string' || !anchor.trim())) throw Error(`Invalid anchors: ${entry.id}`);
      const references = resolveRefs(entry);
      const { anchors, sourceMatch, sourceRefs, ...display } = entry;
      return { ...display, references, coverage: references.length ? 'course-linked' : 'supplement' };
    });
    categories.push({ ...category, entries });
  }
}
const entries = categories.flatMap(category => category.entries);
const bundle = { schemaVersion: 1, books, authorSources, counts: { categories: categories.length, entries: entries.length, courseLinkedEntries: entries.filter(entry => entry.references.length).length, supplementaryEntries: entries.filter(entry => !entry.references.length).length, references: entries.reduce((count, entry) => count + entry.references.length, 0) }, categories };
fs.writeFileSync(path.join(root, 'data.js'), `window.JP_EXPRESSIONS = ${JSON.stringify(bundle, null, 2)};\n`);
const verification = path.join(jp, 'verification/expressions');
fs.mkdirSync(verification, { recursive: true });
fs.writeFileSync(path.join(verification, 'content-build.json'), JSON.stringify({ checkedAt: new Date().toISOString(), ...bundle.counts, categories: categories.map(category => ({ id: category.id, title: category.title, entries: category.entries.length, linked: category.entries.filter(entry => entry.references.length).length })), supplementary: entries.filter(entry => !entry.references.length).map(entry => ({ id: entry.id, expression: entry.expression })), books, authorSources }, null, 2) + '\n');
console.log(bundle.counts);
