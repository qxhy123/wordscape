// 为 app/（言洲 Wordscape React 前端）生成课程数据：
//   app/public/data/books.json                公开：新概念 1–4 册 + 标日六册目录（课题、句数、时长、词表）
//   app/public/data/lessons/b<册>.json        私有：逐句原文、句意、录音路径与精讲笔记（gitignored，经 sync-r2.sh 上传）
//   app/public/data/lessons/w<册>.json        私有：整课工坊所需的目录、课文与工坊包（同上）
// 课文来自本仓库各册 lessons/，录音取各册自然朗读索引；新概念单元的词表与问题沿用 wordscape 原目录。
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = path.join(root, 'app/public/data');
const GAP = 0.35;

const load = (file, key) => {
  const context = vm.createContext({window: {}});
  vm.runInContext(readFileSync(path.join(root, file), 'utf8'), context);
  return context.window[key];
};
const loadLessons = (dir, key) => {
  const store = {};
  return id => {
    if (!store[id]) Object.assign(store, load(`${dir}lessons/${id}.js`, key));
    return store[id];
  };
};
// 录音索引里的路径相对各册入口目录，统一改为相对站点根目录。
const rootPath = (bookDir, rel) => path.posix.normalize(path.posix.join(bookDir || '.', rel));

const NCE = [
  {id: 1, dir: 'book1/'},
  {id: 2, dir: 'book2/'},
  {id: 3, dir: ''},
  {id: 4, dir: 'book4/'}
];
const JP = ['beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2', 'advanced-1', 'advanced-2'];

const base = JSON.parse(readFileSync(path.join(root, 'app/scripts/books.base.json'), 'utf8'));
const briefsEn = load('assets/lesson-briefs.js', 'NCE_LESSON_BRIEFS');
const briefsJa = load('japanese/assets/lesson-briefs.js', 'JP_LESSON_BRIEFS');

function timeline(sentences, audioOf) {
  let t = 0;
  return sentences.map(sentence => {
    const entry = audioOf(sentence.id);
    const audio = entry?.path ? entry : null;
    const dur = audio?.duration || Math.max(1.2, (sentence.english || sentence.japanese).length * 0.07);
    const line = {t: Number(t.toFixed(2)), end: Number((t + dur).toFixed(2))};
    t += dur + GAP;
    return {line, audio};
  });
}

function briefMarkdown(brief) {
  if (!brief) return '';
  const out = ['## 本课导读', '', brief.summary || ''];
  if (brief.flow?.length) out.push('', ...brief.flow.map(step => `- ${step}`));
  if (brief.goldSentences?.length) {
    out.push('', '## 黄金母句', '');
    for (const gold of brief.goldSentences) out.push(`- **${gold.pattern || gold.sentenceId}**：${gold.why || ''}`);
  }
  return out.join('\n');
}

function englishNotes(sentence, n) {
  const out = [`### ${n}. ${sentence.english}`, '', `**句意**：${sentence.meaning || ''}`];
  const main = (sentence.main || []).map(m => [m.subject, m.predicate, m.object, m.complement].filter(Boolean).join(' + ')).filter(Boolean);
  if (main.length) out.push('', `**主干**：${main.join('；')}`);
  for (const layer of sentence.layers || []) out.push(`- **${layer.text}**（${layer.kind}）：${layer.explanation}`);
  for (const form of sentence.verbForms || []) out.push(`- **${form.text}**（${form.form}）：${form.explanation}`);
  for (const note of sentence.notes || []) out.push(`- **${note.title}**：${note.explanation}`);
  return out.join('\n');
}

function japaneseNotes(sentence, n) {
  const out = [`### ${n}. ${sentence.japanese}`, '', `**句意**：${sentence.meaning || ''}`];
  const dive = sentence.deepDive || {};
  if (dive.structure) out.push('', `**结构**：${dive.structure}`);
  for (const g of dive.grammar || []) out.push(`- **${g.segment}**：${g.explanation}`);
  for (const w of dive.wording || []) out.push(`- **${w.expression}${w.reading ? `（${w.reading}）` : ''}**：${[w.sense, w.usage].filter(Boolean).join(' ')}`);
  if (sentence.contextNote) out.push(`- **语境**：${sentence.contextNote}`);
  return out.join('\n');
}

const books = [];
const units = [];
const payloads = {};
const workshops = {};

// 整课工坊引擎（assets/workshop.js）读取的课文形状：只保留段落、句子原文与句意。
const catalogEntry = ({id, number, lessonNumbers, label, title, pairedLessonTitle}) => ({id, number, lessonNumbers, label, title, pairedLessonTitle});
// book 与原精读器的 init 上下文一致（同一存储键，两边进度互通）。
function workshopPayload(book, catalog, lessonOf, packOf, audioOf) {
  const out = {book, catalog: catalog.map(catalogEntry), lessons: {}, packs: {}, audio: {}};
  for (const entry of catalog) {
    const lesson = lessonOf(entry.id);
    out.lessons[entry.id] = {
      ...catalogEntry(lesson),
      paragraphs: lesson.paragraphs.map(p => ({
        kind: p.kind,
        sentences: p.sentences.map(({id, english, japanese, meaning}) => ({id, english, japanese, meaning}))
      }))
    };
    out.packs[entry.id] = packOf(entry.id);
    for (const p of lesson.paragraphs) for (const s of p.sentences) {
      const audio = audioOf(s.id);
      if (audio) out.audio[s.id] = audio;
    }
  }
  return out;
}

for (const book of NCE) {
  const catalog = load(`${book.dir}lessons/catalog.js`, 'NCE_CATALOG');
  const lessonOf = loadLessons(book.dir, 'NCE_LESSONS');
  const audioIndex = load(`${book.dir}natural-audio-index.js`, 'NCE_NATURAL_AUDIO').entries;
  const baseUnits = base.units.filter(unit => unit.book === book.id);
  if (baseUnits.length !== catalog.length) throw new Error(`第${book.id}册单元数不一致：${baseUnits.length} ≠ ${catalog.length}`);
  books.push({...base.books.find(b => b.id === book.id), lang: 'en'});
  payloads[book.id] = {};
  const title = load(`${book.dir}book-config.js`, 'NCE_BOOK')?.title || `新概念英语第${book.id}册`;
  workshops[book.id] = workshopPayload({title, volume: book.id, lang: 'en', storageKey: `nce-workshop-v1-book-${book.id}`}, catalog, lessonOf, id => load(`${book.dir}workshops/${id}.js`, 'NCE_WORKSHOPS')[id],
    sid => audioIndex[sid]?.path && rootPath(book.dir, audioIndex[sid].path));
  catalog.forEach((entry, i) => {
    const lesson = lessonOf(entry.id);
    const sentences = lesson.paragraphs.flatMap(p => p.sentences.map(s => ({...s, pattern: p.kind === 'pattern'})));
    const timed = timeline(sentences, id => audioIndex[id]);
    const unit = baseUnits[i];
    const lines = sentences.map((sentence, k) => ({
      ...timed[k].line,
      en: sentence.english,
      zh: sentence.meaning || '',
      sid: sentence.id,
      ...(timed[k].audio ? {audio: rootPath(book.dir, timed[k].audio.path)} : {}),
      ...(sentence.pattern ? {pattern: true} : {})
    }));
    const notes = [briefMarkdown(briefsEn[`${book.id}/${entry.id}`]), '## 逐句精讲', ...sentences.map((s, k) => englishNotes(s, k + 1))].filter(Boolean).join('\n\n');
    payloads[book.id][unit.id] = {lines, notes};
    units.push({...unit, lessonId: entry.id, lineCount: lines.length, duration: lines.at(-1)?.end || 0, hasNotes: true, sentenceAudio: lines.every(line => line.audio), audio: ''});
  });
}

JP.forEach((bookKey, j) => {
  const id = 5 + j;
  const dir = `japanese/${bookKey}/`;
  const config = load(`${dir}book-config.js`, 'JP_BOOK');
  const catalog = load(`${dir}lessons/catalog.js`, 'JP_CATALOG');
  const lessonOf = loadLessons(dir, 'JP_LESSONS');
  const audioIndex = load(`${dir}audio-index.js`, 'JP_SENTENCE_AUDIO').entries;
  const bookUnits = [];
  payloads[id] = {};
  workshops[id] = workshopPayload({title: config.title, volume: id, bookKey, lang: 'ja', storageKey: `jp-workshop-v1-book-${bookKey}`}, catalog, lessonOf, wid => load(`${dir}workshops/${wid}.js`, 'JP_WORKSHOPS')[wid],
    sid => audioIndex[sid]?.path && rootPath(dir, audioIndex[sid].path));
  catalog.forEach((entry, i) => {
    const lesson = lessonOf(entry.id);
    const sentences = lesson.paragraphs.flatMap(p => p.sentences);
    const timed = timeline(sentences, sid => audioIndex[sid]);
    const unitId = `b${id}-${String(i + 1).padStart(2, '0')}`;
    const lines = sentences.map((sentence, k) => ({
      ...timed[k].line,
      en: sentence.japanese,
      zh: sentence.meaning || '',
      sid: sentence.id,
      ...(timed[k].audio ? {audio: rootPath(dir, timed[k].audio.path)} : {})
    }));
    const notes = [briefMarkdown(briefsJa[`${bookKey}/${entry.id}`]), '## 逐句精讲', ...sentences.map((s, k) => japaneseNotes(s, k + 1))].filter(Boolean).join('\n\n');
    payloads[id][unitId] = {lines, notes};
    bookUnits.push({
      id: unitId, book: id, num: i + 1, lessonLabel: entry.label || entry.id, lessonFrom: entry.number || i + 1, lessonTo: entry.number || i + 1,
      titleEn: entry.title, titleZh: entry.label && entry.label !== entry.title ? entry.label : '', lineCount: lines.length, duration: lines.at(-1)?.end || 0,
      vocab: [], hasNotes: true, audio: '', sentenceAudio: lines.every(line => line.audio), lessonId: entry.id, lang: 'ja'
    });
  });
  const groups = [];
  for (let from = 1; from <= bookUnits.length; from += 8) {
    const to = Math.min(bookUnits.length, from + 7);
    groups.push({id: `b${id}-g${groups.length + 1}`, title: `${bookUnits[from - 1].lessonLabel} – ${bookUnits[to - 1].lessonLabel}`, from, to});
  }
  books.push({
    id, title: config.title, enTitle: 'Standard Japanese', zhSubtitle: config.level || '', level: config.level || '', cefrBand: ['N5', 'N5–N4', 'N4–N3', 'N3', 'N2', 'N2–N1'][j],
    tagline: config.scope || '', description: config.scope || '', unitCount: bookUnits.length, lessonTotal: config.lessonCount || bookUnits.length, vocabCount: 0,
    groups, lang: 'ja'
  });
  units.push(...bookUnits);
});

mkdirSync(path.join(outDir, 'lessons'), {recursive: true});
writeFileSync(path.join(outDir, 'books.json'), JSON.stringify({...base, generatedAt: new Date().toISOString().slice(0, 10), books, units}));
for (const [id, payload] of Object.entries(payloads)) writeFileSync(path.join(outDir, `lessons/b${id}.json`), JSON.stringify(payload));
for (const [id, payload] of Object.entries(workshops)) writeFileSync(path.join(outDir, `lessons/w${id}.json`), JSON.stringify(payload));
console.log(JSON.stringify({books: books.length, units: units.length, lines: units.reduce((n, u) => n + u.lineCount, 0), withoutAudio: units.filter(u => !u.sentenceAudio).map(u => u.id).length}));
