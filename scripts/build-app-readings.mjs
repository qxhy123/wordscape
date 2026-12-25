#!/usr/bin/env node
// Build app data for the Reading Room (公共短文库) and word→NCE sentence links (私有课文原句).
// Source stays in the legacy vocab/ tree so both sites read identical content.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const legacyDir = path.join(root, "vocab/data");
const readingsDir = path.join(legacyDir, "readings");
const publicOut = path.join(root, "app/public/data/readings");
const privateOut = path.join(root, "app/public/data/private/readings");

function readWindowFile(file, extra = "") {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(extra + fs.readFileSync(file, "utf8"), ctx, { filename: file });
  return ctx.window;
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
  return fs.statSync(file).size;
}

const indexFile = path.join(readingsDir, "index.js");
const index = readWindowFile(indexFile).NCE_READING_INDEX;
if (!index || !Array.isArray(index.items)) throw new Error("缺少 vocab/data/readings/index.js");

const items = index.items.map((item, i) => ({
  id: item.id,
  title: item.title,
  titleZh: item.titleZh,
  topic: item.topic,
  cefr: item.cefr,
  ids: item.ids || [],
  index: i,
}));

const chunkFiles = fs
  .readdirSync(readingsDir)
  .filter((f) => /^chunk-\d+\.js$/.test(f))
  .sort();

fs.rmSync(publicOut, { recursive: true, force: true });
const indexSize = writeJson(path.join(publicOut, "index.json"), {
  v: 1,
  count: items.length,
  items,
});

let articleCount = 0;
let chunkSize = 0;
for (const file of chunkFiles) {
  const name = file.replace(/\.js$/, "");
  const window = readWindowFile(path.join(readingsDir, file));
  const chunks = window.NCE_READING_CHUNKS || {};
  // Legacy files each declare one chunk index; find it instead of trusting the file name alone.
  const number = Object.keys(chunks).find((n) => file === `chunk-${String(Number(n)).padStart(2, "0")}.js`);
  if (number === undefined) throw new Error(`${file} 中没有匹配的分卷数据`);
  const chunk = chunks[number];
  articleCount += Object.keys(chunk).length;
  chunkSize += writeJson(path.join(publicOut, `${name}.json`), chunk);
}

// Private: word → NCE sentence links and the referenced textbook sentences.
const linksFile = path.join(legacyDir, "links.js");
const sentencesFile = path.join(legacyDir, "sentences.js");
if (!fs.existsSync(linksFile)) throw new Error("缺少 vocab/data/links.js");
if (!fs.existsSync(sentencesFile)) throw new Error("缺少 vocab/data/sentences.js");

const linkWindow = readWindowFile(linksFile);
const sentenceWindow = readWindowFile(sentencesFile);
const links = linkWindow.NCE_VOCAB_LINKS || {};
const lessons = linkWindow.NCE_VOCAB_LESSONS || {};
const sentences = sentenceWindow.NCE_VOCAB_SENTENCES || {};
const forms = sentenceWindow.NCE_VOCAB_FORMS || {};

fs.rmSync(privateOut, { recursive: true, force: true });
const linksSize = writeJson(path.join(privateOut, "links.json"), { links, lessons });
const sentencesSize = writeJson(path.join(privateOut, "sentences.json"), { sentences, forms });

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(
  `书房数据已生成：${items.length} 篇短文 / ${articleCount} 篇正文（${chunkFiles.length} 卷，索引 ${kb(indexSize)}，正文 ${kb(chunkSize)}）`,
);
console.log(`课文关联已生成：${Object.keys(links).length} 词 / ${Object.keys(sentences).length} 句（${kb(linksSize)} + ${kb(sentencesSize)}）`);
