import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

// Generates assets/nce-search-index.js for cross-book Cmd+K search across NCE Books 1-4.
const root = fileURLToPath(new URL('../', import.meta.url));
const books = [
  {volume: 1, dir: 'book1'},
  {volume: 2, dir: 'book2'},
  {volume: 3, dir: '.'},
  {volume: 4, dir: 'book4'}
];

const lessons = {};
const tagMap = new Map();
const tags = [];
const items = [];

const tagIndex = tag => {
  if (!tagMap.has(tag)) {
    tagMap.set(tag, tags.length);
    tags.push(tag);
  }
  return tagMap.get(tag);
};

for (const book of books) {
  const lessonDir = path.join(root, book.dir, 'lessons');
  if (!existsSync(lessonDir)) continue;
  const files = readdirSync(lessonDir)
    .filter(name => /^L\d+\.js$/.test(name))
    .sort((a, b) => Number(a.slice(1, -3)) - Number(b.slice(1, -3)));
  for (const file of files) {
    const lessonId = file.replace(/\.js$/, '');
    const sandbox = {window: {}};
    vm.runInNewContext(readFileSync(path.join(lessonDir, file), 'utf8'), sandbox, {timeout: 2000});
    const lesson = sandbox.window.NCE_LESSONS?.[lessonId];
    if (!lesson) continue;
    lessons[`${book.volume}|${lessonId}`] = lesson.title || '';
    for (const paragraph of lesson.paragraphs || []) {
      for (const sentence of paragraph.sentences || []) {
        const t = (sentence.grammarTags || []).map(tagIndex);
        items.push([
          book.volume,
          lessonId,
          sentence.id,
          sentence.english || '',
          sentence.meaning || '',
          t
        ]);
      }
    }
  }
}

const outPath = path.join(root, 'assets/nce-search-index.js');
writeFileSync(
  outPath,
  `// 由 scripts/build-search-index.mjs 生成：新概念 1-4 册跨册检索索引。\nwindow.NCE_SEARCH_INDEX = ${JSON.stringify({lessons, tags, items})};\n`
);
console.log(JSON.stringify({lessons: Object.keys(lessons).length, tags: tags.length, sentences: items.length, bytes: readFileSync(outPath).length}, null, 2));
