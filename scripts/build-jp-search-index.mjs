import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

// Generates japanese/assets/jp-search-index.js for cross-book Cmd+K search across all 6 Standard Japanese books.
const root = fileURLToPath(new URL('../', import.meta.url));
const jpRoot = path.join(root, 'japanese');
const books = [
  {id: 'beginner-1', title: '初级上'},
  {id: 'beginner-2', title: '初级下'},
  {id: 'intermediate-1', title: '中级上'},
  {id: 'intermediate-2', title: '中级下'},
  {id: 'advanced-1', title: '高级上'},
  {id: 'advanced-2', title: '高级下'}
];

const lessons = {};
const tagMap = new Map();
const tags = [];
const items = [];
const tagIdx = t => {
  if (!tagMap.has(t)) { tagMap.set(t, tags.length); tags.push(t); }
  return tagMap.get(t);
};

for (const book of books) {
  const dir = path.join(jpRoot, book.id, 'lessons');
  if (!existsSync(dir)) continue;
  const files = readdirSync(dir).filter(n => /^[LR]\d+\.js$/.test(n)).sort();
  for (const file of files) {
    const lessonId = file.replace(/\.js$/, '');
    const sb = {window: {}};
    vm.runInNewContext(readFileSync(path.join(dir, file), 'utf8'), sb, {timeout: 2000});
    const lesson = sb.window.JP_LESSONS?.[lessonId];
    if (!lesson) continue;
    lessons[`${book.id}|${lessonId}`] = lesson.title || '';
    for (const para of lesson.paragraphs || []) {
      for (const sent of para.sentences || []) {
        items.push([
          book.id,
          lessonId,
          sent.id,
          sent.japanese || '',
          sent.meaning || '',
          (sent.grammarTags || []).map(tagIdx)
        ]);
      }
    }
  }
}

const outPath = path.join(jpRoot, 'assets/jp-search-index.js');
writeFileSync(outPath, `// 由 scripts/build-jp-search-index.mjs 生成：标日六册跨册检索索引。\nwindow.JP_SEARCH_INDEX = ${JSON.stringify({lessons, tags, items})};\n`);
console.log(JSON.stringify({lessons: Object.keys(lessons).length, tags: tags.length, sentences: items.length, bytes: readFileSync(outPath).length}, null, 2));
