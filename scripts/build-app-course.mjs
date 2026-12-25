// 为言洲前端生成精读器、造句、语法索引、难句收藏与日语工具所需的数据（取代原静态站点的 window.* 脚本）。
//
//   私有（app/public/data/private/，gitignored，经 sync-r2.sh 上传到资源源）：
//     b<册>/index.json      册信息、完整目录、导读、逐句录音索引、课文视频清单
//     b<册>/<课>.json       完整课文（逐句解析）、造句练习、视频时间轴
//     search-en.json / search-ja.json      语法索引用的逐句检索表
//     irregular-index.json / pronunciation.json / kanji.json / expressions.json
//   公开（app/public/data/）：
//     irregular-dict.json、kana.json、kana-audio.json、kanji-audio.json、kanji-reading-audio.json、expressions-audio.json
//
// 所有录音 / 视频路径统一改写为相对仓库根目录，前端用 contentUrl() 拼资源源地址。
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pub = path.join(root, 'app/public/data');
const priv = path.join(pub, 'private');

function run(files, seed = {}) {
  const window = structuredClone(seed);
  const context = vm.createContext({window});
  for (const file of files) vm.runInContext(readFileSync(path.join(root, file), 'utf8'), context);
  return window;
}
const write = (file, value) => {
  mkdirSync(path.dirname(file), {recursive: true});
  writeFileSync(file, JSON.stringify(value));
};
const rootPath = (dir, rel) => rel && path.posix.normalize(path.posix.join(dir || '.', rel));
const rebaseEntries = (dir, entries = {}) =>
  Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, e.path ? {...e, path: rootPath(dir, e.path)} : e]));
const rebaseVideo = (dir, v) => v && Object.fromEntries(Object.entries(v).map(([k, val]) => [k, typeof val === 'string' && /\.(mp4|jpg|webp|png|vtt)$/.test(val) ? rootPath(dir, val) : val]));

const NCE = [1, 2, 3, 4].map(id => ({id, dir: id === 3 ? '' : `book${id}/`, lang: 'en'}));
const JP = ['beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2', 'advanced-1', 'advanced-2']
  .map((key, i) => ({id: 5 + i, dir: `japanese/${key}/`, key, lang: 'ja'}));

const briefsEn = run(['assets/lesson-briefs.js']).NCE_LESSON_BRIEFS;
const briefsJa = run(['japanese/assets/lesson-briefs.js']).JP_LESSON_BRIEFS;

const stats = {};
for (const book of [...NCE, ...JP]) {
  const en = book.lang === 'en';
  const cfgKey = en ? 'NCE_BOOK' : 'JP_BOOK';
  const base = run([`${book.dir}book-config.js`]);
  const videosFile = `${book.dir}videos/index.js`;
  const withVideos = existsSync(path.join(root, videosFile)) ? run([videosFile], base) : base;
  const config = withVideos[cfgKey];
  const lessonVideos = config.lessonVideos || {};
  delete config.lessonVideos;
  const catalog = run([`${book.dir}lessons/catalog.js`])[en ? 'NCE_CATALOG' : 'JP_CATALOG'];
  const audio = en
    ? {
        natural: rebaseEntries(book.dir, run([`${book.dir}natural-audio-index.js`]).NCE_NATURAL_AUDIO.entries),
        classic: rebaseEntries(book.dir, run([`${book.dir}audio-index.js`]).NCE_SENTENCE_AUDIO.entries)
      }
    : {natural: rebaseEntries(book.dir, run([`${book.dir}audio-index.js`]).JP_SENTENCE_AUDIO.entries), classic: {}};
  const prefix = en ? `${book.id}/` : `${book.key}/`;
  const briefs = Object.fromEntries(Object.entries(en ? briefsEn : briefsJa)
    .filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));
  const videos = Object.fromEntries(Object.entries(lessonVideos).map(([lid, v]) => [lid, rebaseVideo(book.dir, v)]));
  write(path.join(priv, `b${book.id}/index.json`), {
    book: {...config, id: book.id, lang: book.lang, dir: book.dir, key: book.key ?? String(book.id)},
    catalog, briefs, audio, videos
  });

  const lessonKey = en ? 'NCE_LESSONS' : 'JP_LESSONS';
  const exKey = en ? 'NCE_EXERCISES' : 'JP_EXERCISES';
  for (const entry of catalog) {
    const lesson = run([`${book.dir}lessons/${entry.id}.js`])[lessonKey][entry.id];
    const exFile = `${book.dir}exercises/${entry.id}.js`;
    const exercise = existsSync(path.join(root, exFile)) ? run([exFile])[exKey]?.[entry.id] ?? null : null;
    const tlFile = `${book.dir}videos/${entry.id}.js`;
    let timeline = null;
    if (lessonVideos[entry.id] && existsSync(path.join(root, tlFile))) {
      const seed = {[cfgKey]: {lessonVideos: {[entry.id]: {}}}};
      timeline = run([tlFile], seed)[cfgKey].lessonVideos[entry.id].timeline ?? null;
    }
    write(path.join(priv, `b${book.id}/${entry.id}.json`), {lesson, exercise, timeline});
  }
  stats[book.id] = catalog.length;
}

const privGlobal = [
  ['assets/nce-search-index.js', 'NCE_SEARCH_INDEX', 'search-en.json'],
  ['japanese/assets/jp-search-index.js', 'JP_SEARCH_INDEX', 'search-ja.json'],
  ['assets/irregular-verbs-index.js', 'NCE_IRREGULAR_INDEX', 'irregular-index.json'],
  ['assets/pronunciation-coaching.js', 'NCE_PRONUNCIATION_TIPS', 'pronunciation.json'],
  ['japanese/kanji/data.js', 'KANJI_DATA', 'kanji.json'],
  ['japanese/expressions/data.js', 'JP_EXPRESSIONS', 'expressions.json']
];
for (const [file, key, out] of privGlobal) write(path.join(priv, out), run([file])[key]);

const pubGlobal = [
  ['assets/irregular-verbs-dict.js', 'NCE_IRREGULAR_DICT', 'irregular-dict.json'],
  ['japanese/kana/data.js', 'KANA_DATA', 'kana.json'],
  ['japanese/kana/audio-sources.js', 'KANA_AUDIO_SOURCES', 'kana-audio.json'],
  ['japanese/kanji/audio-sources.js', 'KANJI_AUDIO_SOURCES', 'kanji-audio.json'],
  ['japanese/kanji/reading-audio.js', 'KANJI_READING_AUDIO', 'kanji-reading-audio.json'],
  ['japanese/expressions/audio-index.js', 'JP_EXPRESSION_AUDIO', 'expressions-audio.json']
];
for (const [file, key, out] of pubGlobal) write(path.join(pub, out), run([file])[key]);

console.log(JSON.stringify({lessons: stats, private: privGlobal.length, public: pubGlobal.length}));
