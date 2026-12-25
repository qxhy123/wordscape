import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'vocab/source/word-atlas-readings.json');
const outDir = resolve(process.argv[2] || resolve(root, 'vocab/data/readings'));
const CHUNK_SIZE = 100;
const ANSWERS = new Set(['T', 'F', 'NG']);

const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
if (!source || source.v !== 1 || !Array.isArray(source.items)) throw new Error('短文源文件格式不正确');
if (!Number.isInteger(source.count) || source.count !== source.items.length) throw new Error('短文数量与 count 不一致');

const seen = new Set();
const positionById = new Map(source.items.map((article, position) => [article.id, position]));
const items = source.items.map((article, position) => {
  const label = `第 ${position + 1} 篇`;
  if (!article || !/^r\d{4}$/.test(article.id)) throw new Error(`${label} 的 id 不正确`);
  if (seen.has(article.id)) throw new Error(`${label} 的 id 重复：${article.id}`);
  seen.add(article.id);
  if (!Array.isArray(article.ids) || article.ids.length === 0) throw new Error(`${label} 缺少重点词`);
  if (!Array.isArray(article.paras) || !Array.isArray(article.zh)) throw new Error(`${label} 缺少段落`);
  if (article.paras.length !== article.zh.length) throw new Error(`${label} 的中英段落数不一致`);
  if (!Array.isArray(article.q)) throw new Error(`${label} 缺少理解题`);
  for (const question of article.q) {
    if (!ANSWERS.has(question.a)) throw new Error(`${label} 的答案不在 T/F/NG 中`);
  }
  return {id: article.id, ids: article.ids, title: article.title, titleZh: article.titleZh, topic: article.topic, cefr: article.cefr};
});

const index = {v: 1, count: items.length, items};
const indexText = `window.NCE_READING_INDEX = ${JSON.stringify(index)};\n`;
const chunks = new Map();
for (const article of source.items) {
  const number = Math.floor(positionById.get(article.id) / CHUNK_SIZE);
  if (!chunks.has(number)) chunks.set(number, {});
  chunks.get(number)[article.id] = article;
}
mkdirSync(outDir, {recursive: true});
writeFileSync(resolve(outDir, 'index.js'), indexText);
for (const [number, chunk] of [...chunks].sort((a, b) => a[0] - b[0])) {
  const name = `chunk-${String(number).padStart(2, '0')}.js`;
  const text = 'window.NCE_READING_CHUNKS = window.NCE_READING_CHUNKS || {};\n'
    + `window.NCE_READING_CHUNKS[${number}] = ${JSON.stringify(chunk)};\n`;
  writeFileSync(resolve(outDir, name), text);
}
console.log(`短文数据已生成：${items.length} 篇，${chunks.size} 卷 → ${outDir}`);
