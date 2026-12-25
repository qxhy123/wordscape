import {readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

// Builds per-lesson vocabulary files for all 6 Standard Japanese books under japanese/vocab/data/lessons/.
const root = fileURLToPath(new URL('../', import.meta.url));
const jpRoot = path.join(root, 'japanese');
const vocabData = path.join(jpRoot, 'vocab/data');
const outDir = path.join(vocabData, 'lessons');
mkdirSync(outDir, {recursive: true});

const loadGlobal = (file, name) => {
  const sb = {window: {}};
  vm.runInNewContext(readFileSync(file, 'utf8'), sb, {timeout: 5000});
  return sb.window[name];
};

const allWords = [];
const byId = new Map();
const bySurface = new Map();
for (const level of ['N1', 'N2', 'N3', 'N4', 'N5']) {
  const list = loadGlobal(path.join(vocabData, `${level.toLowerCase()}.js`), 'JP_VOCAB')?.[level] || [];
  for (const item of list) {
    allWords.push(item);
    byId.set(item.id, item);
    for (const key of [item.word, item.reading]) {
      if (!key || key.length < 2) continue;
      if (!bySurface.has(key)) bySurface.set(key, item);
    }
  }
}

const examples = loadGlobal(path.join(vocabData, 'examples.js'), 'JP_VOCAB_EXAMPLES') || {};
const audioEntries = loadGlobal(path.join(vocabData, 'audio.js'), 'JP_VOCAB_AUDIO')?.entries || {};
const imageEntries = existsSync(path.join(vocabData, 'images.js'))
  ? (loadGlobal(path.join(vocabData, 'images.js'), 'JP_VOCAB_IMAGES') || {})
  : {};

// Invert examples.js -> per (book|lesson) set of wordIds
const byBookLesson = new Map();
for (const [wordId, list] of Object.entries(examples)) {
  if (!byId.has(wordId) || !Array.isArray(list)) continue;
  for (const ex of list) {
    if (!ex?.b || !ex?.l) continue;
    const key = `${ex.b}|${ex.l}`;
    if (!byBookLesson.has(key)) byBookLesson.set(key, new Map());
    const map = byBookLesson.get(key);
    if (!map.has(wordId)) map.set(wordId, new Set());
    if (ex.s) map.get(wordId).add(ex.s);
  }
}

const books = ['beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2', 'advanced-1', 'advanced-2'];
const LEVEL_RANK = {N1: 5, N2: 4, N3: 3, N4: 2, N5: 1};
let lessonCount = 0;
let totalLinks = 0;

for (const bookId of books) {
  const dir = path.join(jpRoot, bookId, 'lessons');
  if (!existsSync(dir)) continue;
  const files = readdirSync(dir).filter(n => /^[LR]\d+\.js$/.test(n)).sort();
  for (const file of files) {
    const lessonId = file.replace(/\.js$/, '');
    const lesson = loadGlobal(path.join(dir, file), 'JP_LESSONS')?.[lessonId];
    if (!lesson) continue;
    lessonCount++;
    const key = `${bookId}|${lessonId}`;
    const wordMap = new Map(); // id -> {sentences: Set, forms: Set, core: boolean}
    const ensure = id => {
      if (!wordMap.has(id)) wordMap.set(id, {sentences: new Set(), forms: new Set(), core: false});
      return wordMap.get(id);
    };

    // 1. Seed from examples.js exact textbook matches
    const seeded = byBookLesson.get(key);
    if (seeded) {
      for (const [wordId, sids] of seeded) {
        const rec = ensure(wordId);
        for (const sid of sids) rec.sentences.add(sid);
      }
    }

    // 2. Supplement from sentence.forms (dictionary/surface) & deepDive.wording
    for (const para of lesson.paragraphs || []) {
      for (const sent of para.sentences || []) {
        const text = String(sent.japanese || '');
        for (const f of sent.forms || []) {
          const hit = bySurface.get(f.dictionary) || bySurface.get(f.surface);
          if (!hit) continue;
          const rec = ensure(hit.id);
          rec.sentences.add(sent.id);
          if (f.surface && f.surface !== hit.word) rec.forms.add(f.surface);
        }
        for (const w of sent.deepDive?.wording || []) {
          const expr = String(w.expression || '').trim();
          const cleaned = expr.replace(/[（(][^）)]*[）)]/g, '').trim();
          const hit = bySurface.get(cleaned) || bySurface.get(expr);
          if (hit) {
            const rec = ensure(hit.id);
            rec.core = true;
            rec.sentences.add(sent.id);
          } else {
            // Mark any already-matched word that appears inside this wording expression as core
            for (const [wid, rec] of wordMap) {
              const item = byId.get(wid);
              if (item && item.word.length >= 2 && cleaned.includes(item.word)) rec.core = true;
            }
          }
        }
        // Check if seeded words have exact substring presence in this sentence
        for (const [wid, rec] of wordMap) {
          const item = byId.get(wid);
          if (item && text.includes(item.word)) rec.sentences.add(sent.id);
        }
      }
    }

    const words = [...wordMap].map(([id, rec]) => {
      const item = byId.get(id);
      const rawAudio = audioEntries[id]?.path || '';
      // audio.js paths are relative to japanese/vocab/ (e.g., ../kanji/audio/...), so from japanese/<book>/ it is the exact same ../kanji/audio/...
      const out = {
        id,
        w: item.word,
        r: item.reading || '',
        zh: (item.meanings || []).slice(0, 2).join('；'),
        lv: item.level,
        pos: item.pos || '',
        a: rawAudio,
        s: [...rec.sentences]
      };
      if (rec.core) out.core = 1;
      if (rec.forms.size) out.f = [...rec.forms].slice(0, 6);
      if (imageEntries[id]) out.i = imageEntries[id];
      return out;
    }).sort((a, b) => {
      const lvDiff = (LEVEL_RANK[b.lv] || 0) - (LEVEL_RANK[a.lv] || 0);
      if (lvDiff !== 0) return lvDiff;
      return (b.core ? 1 : 0) - (a.core ? 1 : 0);
    });

    totalLinks += words.length;
    writeFileSync(
      path.join(outDir, `${bookId}-${lessonId}.js`),
      `// 由 scripts/build-jp-lesson-vocab.mjs 生成。\nwindow.JP_LESSON_VOCAB = ${JSON.stringify({book: bookId, lesson: lessonId, words})};\n`
    );
  }
}

console.log(JSON.stringify({lessons: lessonCount, totalWordLinks: totalLinks}, null, 2));
