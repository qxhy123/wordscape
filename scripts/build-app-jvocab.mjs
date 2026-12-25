// 为言洲前端生成标准日本语 N5–N1 词汇工具的数据（取代 japanese/vocab/data/*.js 的 window.* 脚本）。
//
//   公开（app/public/data/jvocab/）：
//     meta.json、n5.json…n1.json、images.json、kanji.json、audio.json
//     lessons/<book>-<lesson>.json（原 data/lessons/*.js：标日每课匹配到的 N5–N1 词条，只含词条与句号 id，
//     public-site.mjs 把 vocab/ 下的 lessons 视为公开）
//   私有（app/public/data/private/jvocab/，原 data/examples.js、data/reading.js 属于私有内容）：
//     examples.json、reading.json
//
// 词条音频路径统一改写为相对仓库根目录，前端用 contentUrl() 拼资源源地址：
//   ../kanji/audio/x.mp3 → japanese/kanji/audio/x.mp3；audio/x.mp3 → japanese/vocab/audio/x.mp3
import {mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const src = path.join(root, 'japanese/vocab/data');
const pub = path.join(root, 'app/public/data/jvocab');
const priv = path.join(root, 'app/public/data/private/jvocab');

function run(files) {
  const window = {};
  const context = vm.createContext({window});
  for (const file of files) vm.runInContext(readFileSync(file, 'utf8'), context);
  return window;
}
const write = (file, value) => {
  mkdirSync(path.dirname(file), {recursive: true});
  writeFileSync(file, JSON.stringify(value));
};

const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
const publicData = run([
  path.join(src, 'meta.js'),
  ...LEVELS.map(level => path.join(src, `${level.toLowerCase()}.js`)),
  path.join(src, 'images.js'),
  path.join(src, 'kanji.js'),
  path.join(src, 'audio.js')
]);
const vocab = publicData.JP_VOCAB || {};
const meta = publicData.JP_VOCAB_META || {total: 0, levels: LEVELS, counts: {}};
const audio = publicData.JP_VOCAB_AUDIO || {entries: {}};
const rebase = rel => (rel ? path.posix.normalize(path.posix.join('japanese/vocab', rel)) : rel);
const audioEntries = Object.fromEntries(
  Object.entries(audio.entries || {}).map(([id, entry]) => [id, entry.path ? {...entry, path: rebase(entry.path)} : entry])
);

write(path.join(pub, 'meta.json'), {...meta, levels: LEVELS});
const counts = {words: 0};
for (const level of LEVELS) {
  const words = vocab[level] || [];
  write(path.join(pub, `${level.toLowerCase()}.json`), words);
  counts[level] = words.length;
  counts.words += words.length;
}
write(path.join(pub, 'images.json'), publicData.JP_VOCAB_IMAGES || {});
write(path.join(pub, 'kanji.json'), publicData.JP_VOCAB_KANJI || {});
write(path.join(pub, 'audio.json'), {
  schemaVersion: audio.schemaVersion ?? 1,
  generatedAt: audio.generatedAt ?? '',
  counts: audio.counts ?? {},
  entries: audioEntries
});

// 每课词表：键名与原链接 #atlas?lesson=<book>-<lesson> 一致（如 beginner-1-L01）。
const lessonSrc = path.join(src, 'lessons');
const lessonOut = path.join(pub, 'lessons');
rmSync(lessonOut, {recursive: true, force: true});
let lessonFiles = 0;
for (const file of readdirSync(lessonSrc).filter(name => /^(beginner|intermediate|advanced)-[12]-[LR]\d+\.js$/.test(name)).sort()) {
  const data = run([path.join(lessonSrc, file)]).JP_LESSON_VOCAB;
  if (!data) continue;
  write(path.join(lessonOut, file.replace(/\.js$/, '.json')), {
    book: data.book,
    lesson: data.lesson,
    words: (data.words || []).map(word => (word.a ? {...word, a: rebase(word.a)} : word))
  });
  lessonFiles += 1;
}

const privData = run([path.join(src, 'examples.js'), path.join(src, 'reading.js')]);
const examples = privData.JP_VOCAB_EXAMPLES || {};
const reading = privData.JP_READING || {books: [], passages: []};
write(path.join(priv, 'examples.json'), examples);
write(path.join(priv, 'reading.json'), reading);

console.log(
  JSON.stringify(
    {
      out: {public: path.relative(root, pub), private: path.relative(root, priv)},
      levels: counts,
      metaTotal: meta.total ?? counts.words,
      images: Object.keys(publicData.JP_VOCAB_IMAGES || {}).length,
      kanji: Object.keys(publicData.JP_VOCAB_KANJI || {}).length,
      audio: Object.keys(audioEntries).length,
      lessons: lessonFiles,
      exampleWords: Object.keys(examples).length,
      passages: reading.passages?.length ?? 0
    },
    null,
    2
  )
);
