import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {jpWorkshopBooks, loadScript, occurrences, root} from './workshop-books.mjs';

const CONNECTIVES = [
  'それにしても', 'そう言えば', 'それでは', 'ところで', 'ところが', 'けれども', 'それから', 'それなら', 'ですから',
  'したがって', 'そのため', 'それとも', 'もちろん', 'その後', 'それで', 'それに', 'それと', 'だから', 'しかし',
  'しかも', 'そして', 'そこで', 'すると', 'つまり', '例えば', 'たとえば', 'さらに', 'ただし', '一方', '実は',
  'やはり', 'じゃあ', 'でも', 'では', 'また', 'まず', 'なお'
];
const VERB_END = /(ます|ました|ません|ませんでした|ましょう|でした|ている|ていた|ています|ていました|てある|てください|たい|たかった|なかった|られる|させる)$/;
const VERB_SENSE = /动词|活用|助动词|ます形|て形|た形|ない形|可能形|被动|使役|敬语动词|授受/;
const PUNCT = /[\s、。，．！？!?「」『』（）()…・：:；;〜～—―\-“”"'’‘]/gu;
const KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;
const MAX_ANSWER = 14;

const core = text => String(text || '').replace(PUNCT, '');
const unique = values => [...new Set(values.filter(Boolean))];
const firstClause = (text, limit = 60) => {
  const clause = String(text || '').split(/(?<=[。；！？])/)[0].trim();
  return clause.length > limit ? `${clause.slice(0, limit - 1)}…` : clause;
};

function shuffle(values, seed) {
  const copy = [...values];
  let state = seed;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const swap = state % (index + 1);
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function spineLabel(sentence) {
  const clean = text => String(text || '').replace(/\s+/g, ' ').trim()
    .replace(/^[“”"‘’'「」『』]+|[“”"‘’'「」『』]+$/g, '')
    .replace(/^(?:嗯|哦|啊|好的|是的|对|不|没有|哎呀|天哪)[，、：:！!？?\s]*/, '')
    .trim();
  const meaning = String(sentence.meaning || '').replace(/\s+/g, ' ').trim();
  const context = clean(String(sentence.contextNote || '').split(/[。；;]/)[0]);
  const join = parts => parts.reduce((acc, part) => !acc ? part : `${acc}，${part}`.length <= 26 ? `${acc}，${part}` : acc, '');
  const first = clean(meaning.split(/[。；;！？!?]/)[0] || meaning);
  const built = join(first.split(/[，、]/).map(clean).filter(Boolean));
  const result = built.length >= 6 ? built : context.length >= 6 ? join(context.split(/[，、]/).map(clean).filter(Boolean)) : first || meaning;
  return result.length > 28 ? `${result.slice(0, 27)}…` : result;
}

function pickAnchors(sentences) {
  const seen = new Set();
  const candidates = [];
  let count = 0;
  for (const sentence of sentences) {
    const key = core(sentence.japanese);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const weight = key.length;
    candidates.push({sentence, middle: count + weight / 2});
    count += weight;
  }
  if (candidates.length < 5) return null;
  const first = candidates[0];
  const last = candidates.at(-1);
  let previous = 0;
  return [first.sentence, ...[1, 2, 3].map(index => {
    // Spread anchors by text length so long readings are not front-loaded.
    const target = first.middle + (last.middle - first.middle) * index / 4;
    let best = previous + 1;
    for (let at = best + 1; at <= candidates.length - 5 + index; at += 1) {
      if (Math.abs(candidates[at].middle - target) < Math.abs(candidates[best].middle - target)) best = at;
    }
    previous = best;
    return candidates[best].sentence;
  }), last.sentence];
}

function keywordsFor(sentence) {
  const fits = text => text && text.length >= 2 && text.length <= MAX_ANSWER && sentence.japanese.includes(text);
  const words = unique((sentence.deepDive?.wording || []).map(word => word.expression)).filter(fits);
  const segments = unique((sentence.deepDive?.grammar || []).map(item => item.segment)).filter(fits);
  const picked = unique([...words, ...segments]).slice(0, 4);
  return picked.length ? picked : [sentence.japanese.replace(/[。！？!?]+$/, '')];
}

function reading(word) {
  const raw = String(word.reading || '').split(/[／/、,，]/)[0].replace(/\s+/g, '');
  return raw && KANA.test(raw) && raw !== word.expression ? raw : '';
}

function candidates(sentence) {
  const text = sentence.japanese;
  const list = [];
  const add = (type, answer, cue, note, readings = []) => {
    if (!answer || answer !== answer.trim() || !text.includes(answer)) return;
    const body = core(answer);
    if (body.length < 1 || answer.length > MAX_ANSWER || body === core(text)) return;
    if (type !== 'connective' && answer.length < 2) return;
    list.push({type, answer, cue, note, readings: unique(readings)});
  };
  for (const marker of CONNECTIVES) {
    if (text.startsWith(`${marker}、`)) { add('connective', marker, '接续：补回前后句的逻辑关系', '去掉它，这句和上文的关系会变得模糊。'); break; }
  }
  for (const form of sentence.forms || []) add('verb', form.surface, `活用：${form.form}`, firstClause(form.meaning));
  for (const note of sentence.usageNotes || []) add('usage', note.expression, `语气：${note.meaning}`, firstClause(note.stance));
  for (const word of sentence.deepDive?.wording || []) {
    const type = word.expression.length >= 3 && (VERB_END.test(word.expression) || VERB_SENSE.test(word.sense || '')) ? 'verb' : 'chunk';
    add(type, word.expression, `${type === 'verb' ? '活用' : '词块'}：${firstClause(word.sense, 40)}`, firstClause(word.usage), [reading(word)]);
  }
  for (const item of sentence.deepDive?.grammar || []) {
    if (item.segment.length >= 4) add('clause', item.segment, `结构：${firstClause(item.explanation, 40)}`, firstClause(item.explanation));
  }
  const rank = {connective: 0, verb: 1, usage: 2, chunk: 3, clause: 4};
  const size = item => Math.abs(item.answer.length - 5);
  return list.sort((a, b) => rank[a.type] - rank[b.type] || size(a) - size(b));
}

function evenly(items, limit) {
  if (items.length <= limit) return items;
  if (limit <= 1) return items.slice(0, Math.max(0, limit));
  return Array.from({length: limit}, (_, index) => items[Math.round(index * (items.length - 1) / (limit - 1))]);
}

function buildDrills(lessonId, main, extra) {
  const drills = [];
  const ranges = new Map();
  const place = (sentence, item) => {
    const earlier = ranges.get(sentence.id) || [];
    const occurrence = occurrences(sentence.japanese, item.answer).findIndex(start => !earlier.some(([from, to]) => from < start + item.answer.length && start < to));
    if (occurrence < 0) return false;
    const start = occurrences(sentence.japanese, item.answer)[occurrence];
    ranges.set(sentence.id, [...earlier, [start, start + item.answer.length]]);
    drills.push({
      id: `${lessonId}-D${String(drills.length + 1).padStart(2, '0')}`,
      type: item.type,
      sentenceId: sentence.id,
      answer: item.answer,
      occurrence,
      cue: item.cue,
      ...(item.note ? {note: item.note} : {}),
      ...(item.readings.length ? {readings: item.readings} : {})
    });
    return true;
  };
  const pools = new Map([...main, ...extra].map(sentence => [sentence.id, candidates(sentence)]));
  // Pass 1: one gap per sentence across the whole main text; later passes fill short lessons.
  for (const group of [main, extra]) {
    for (let round = 0; round < 3 && drills.length < 6; round += 1) {
      const eligible = group.filter(sentence => pools.get(sentence.id)[round]);
      for (const sentence of evenly(eligible, 12 - drills.length)) {
        if (drills.length >= 12) break;
        const pool = pools.get(sentence.id);
        while (pool.length > round && !place(sentence, pool[round])) pool.splice(round, 1);
      }
    }
  }
  const order = new Map([...main, ...extra].map((sentence, index) => [sentence.id, index]));
  drills.sort((a, b) => order.get(a.sentenceId) - order.get(b.sentenceId) || a.id.localeCompare(b.id));
  return drills.map((drill, index) => ({...drill, id: `${lessonId}-D${String(index + 1).padStart(2, '0')}`}));
}

function buildOrder(lesson, sectionIds, seed) {
  const bySection = lesson.sections.filter(section => sectionIds.has(section.id)).map(section => lesson.paragraphs
    .filter(paragraph => paragraph.sectionId === section.id)
    .flatMap(paragraph => paragraph.sentences)
    .map(sentence => ({section, sentence})));
  for (const run of bySection.sort((a, b) => b.length - a.length)) {
    for (let start = 0; start + 4 <= run.length; start += 1) {
      const window = [];
      const seen = new Set();
      for (const {sentence} of run.slice(start, start + 8)) {
        const key = core(sentence.japanese);
        if (key.length < 3 || seen.has(key)) break;
        seen.add(key);
        window.push(sentence.id);
      }
      if (window.length < 4) continue;
      const shuffledIds = shuffle(window, seed);
      if (shuffledIds.every((id, index) => id === window[index])) shuffledIds.push(shuffledIds.shift());
      return {id: `${lesson.id}-O01`, sectionId: run[0].section.id, sentenceIds: window, shuffledIds};
    }
  }
  return null;
}

function buildPack(lesson) {
  const all = lesson.paragraphs.flatMap(paragraph => paragraph.sentences);
  const mainParagraphs = lesson.paragraphs.filter(paragraph => paragraph.kind !== 'model');
  let main = mainParagraphs.flatMap(paragraph => paragraph.sentences);
  let anchors = pickAnchors(main);
  if (!anchors) { main = all; anchors = pickAnchors(main); }
  if (!anchors) throw new Error('need five distinct sentences');
  const extra = all.filter(sentence => !main.includes(sentence));
  const spine = anchors.map((sentence, index) => ({
    id: `${lesson.id}-K${index + 1}`,
    label: spineLabel(sentence),
    sentenceIds: [sentence.id],
    keywords: keywordsFor(sentence)
  }));
  const drills = buildDrills(lesson.id, main, extra);
  const mainSections = new Set(main.map(sentence => lesson.paragraphs.find(paragraph => paragraph.sentences.includes(sentence)).sectionId));
  const order = buildOrder(lesson, mainSections, Number(lesson.number) || 1) || buildOrder(lesson, new Set(lesson.sections.map(section => section.id)), Number(lesson.number) || 1);
  const chunkBank = unique([
    ...drills.map(drill => drill.answer),
    ...main.flatMap(sentence => (sentence.deepDive?.wording || []).map(word => word.expression))
  ]).filter(chunk => chunk.length >= 2 && chunk.length <= MAX_ANSWER && all.some(sentence => sentence.japanese.includes(chunk))).slice(0, 16);
  const usage = main.flatMap(sentence => sentence.usageNotes || []).find(note => note.expression.length <= MAX_ANSWER && main.some(sentence => sentence.japanese.includes(note.expression)));
  const ask = (number, question, expectedStructures, ...modelPoints) => ({id: `${lesson.id}-Q${number}`, question, expectedStructures: unique(expectedStructures), modelPoints: unique(modelPoints)});
  const interrogation = [
    ask(1, '开头交代了什么人物、场合或话题？', spine[0].keywords.slice(0, 1), spine[0].label),
    ask(2, '接下来出现了哪条关键信息？', spine[1].keywords.slice(0, 1), spine[1].label),
    usage
      ? ask(3, `「${usage.expression}」在这里传达了怎样的语气或人际距离？`, [usage.expression], firstClause(usage.stance || usage.meaning, 40))
      : ask(3, '中段的重点是什么？', spine[2].keywords.slice(0, 1), spine[2].label),
    ask(4, '后段怎样推进或转折？', spine[3].keywords.slice(0, 1), spine[3].label),
    ask(5, '结尾落在哪里？', spine[4].keywords.slice(0, 1), spine[4].label)
  ];
  return {
    lessonId: lesson.id,
    version: 1,
    status: 'auto',
    spine,
    drills,
    ...(order ? {order} : {}),
    rebuild: {chunkBank},
    interrogation
  };
}

const report = {books: [], errors: []};
for (const bookId of jpWorkshopBooks()) {
  const prefix = `japanese/${bookId}/`;
  const catalog = loadScript(`${prefix}lessons/catalog.js`, 'JP_CATALOG');
  const packs = [];
  const errorCount = report.errors.length;
  for (const {id} of catalog) {
    try {
      const pack = buildPack(loadScript(`${prefix}lessons/${id}.js`, 'JP_LESSONS')[id]);
      if (pack.drills.length < 6) throw new Error(`drill count ${pack.drills.length}`);
      if (pack.rebuild.chunkBank.length < 5) throw new Error(`chunk bank ${pack.rebuild.chunkBank.length}`);
      packs.push(pack);
    } catch (error) {
      report.errors.push(`${bookId}/${id}: ${error.message}`);
    }
  }
  if (report.errors.length !== errorCount) continue;
  const outDir = path.join(root, prefix, 'workshops');
  mkdirSync(outDir, {recursive: true});
  for (const pack of packs) {
    writeFileSync(path.join(outDir, `${pack.lessonId}.js`), `window.JP_WORKSHOPS = window.JP_WORKSHOPS || {};\nwindow.JP_WORKSHOPS[${JSON.stringify(pack.lessonId)}] = ${JSON.stringify(pack, null, 2)};\n`);
  }
  report.books.push({bookId, lessons: packs.length, drills: packs.reduce((sum, pack) => sum + pack.drills.length, 0), withOrder: packs.filter(pack => pack.order).length});
}
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.errors.length ? 1 : 0;
