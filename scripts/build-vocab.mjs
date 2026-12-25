import {readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, readdirSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

// Builds the vocabulary data layer from the CC BY 4.0 Word Atlas dataset.
// Inputs:  --source <word-atlas.json>  --media <public/atlas dir> (optional)
// Outputs: vocab/data/*.js, vocab/data/entries/*.js, vocab/data/lessons/*.js, vocab/source/*

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const arg = name => {
  const position = args.indexOf(`--${name}`);
  return position >= 0 ? args[position + 1] : null;
};
const sourcePath = arg('source') || path.join(root, 'vocab/source/word-atlas.json');
const mediaRoot = arg('media');
const outRoot = path.join(root, 'vocab');
const ex2Dir = mediaRoot ? path.join(mediaRoot, 'audio/ex2') : path.join(outRoot, 'media/audio/ex2');

const dataset = JSON.parse(readFileSync(sourcePath, 'utf8'));
if (!Array.isArray(dataset) || !dataset.length) throw new Error('词库源文件应为非空数组。');
if (dataset.length !== 7298) console.warn(`词条数为 ${dataset.length}，与文档中的 7298 不同。`);

const topicPairs = [
  ['education','教育'],['work','职场'],['technology','科技'],['science','科学'],['environment','环境'],
  ['health','健康'],['society','社会'],['government','政法'],['economy','经济'],['media','媒体'],
  ['arts','艺术'],['travel','旅行'],['city','城市'],['nature','自然'],['daily','生活'],
  ['emotion','情感'],['thinking','思维'],['sport','运动'],['history','历史']
];
const topics = topicPairs.map(([key]) => key);
const world = {topics, cefr:['A1','A2','B1','B2','C1','C2']};

const ids = dataset.map(entry => entry.id);
const idSet = new Set(ids);
const byId = new Map(dataset.map(entry => [entry.id, entry]));
for (const id of ids) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`词条 id 不是 URL 安全格式：${id}`);
}
if (idSet.size !== dataset.length) throw new Error('词条 id 有重复。');

const cefrIndex = value => {
  const index = world.cefr.indexOf(value);
  if (index < 0) throw new Error(`未知 CEFR：${value}`);
  return index;
};
const topicIndex = value => {
  const index = topics.indexOf(value);
  if (index < 0) throw new Error(`未知话题：${value}`);
  return index;
};

const rows = dataset.map(entry => [
  entry.id,
  entry.w,
  entry.senses[0]?.zh || '',
  entry.uk,
  entry.us,
  cefrIndex(entry.cefr),
  topicIndex(entry.topic)
]);

mkdirSync(path.join(outRoot, 'data/entries'), {recursive: true});
mkdirSync(path.join(outRoot, 'data/lessons'), {recursive: true});
mkdirSync(path.join(outRoot, 'source'), {recursive: true});

const header = '// 由 scripts/build-vocab.mjs 生成。词库来源：Word Atlas contributors，CC BY 4.0。\n';
writeFileSync(path.join(outRoot, 'data/words.js'),
  `${header}window.NCE_VOCAB = ${JSON.stringify({
    meta: {count: dataset.length, chunk: 100, topics: topicPairs, cefr: world.cefr, source: 'Word Atlas contributors', license: 'CC BY 4.0'},
    words: rows
  })};\n`);

const entryFields = entry => ({
  id: entry.id,
  w: entry.w,
  uk: entry.uk,
  us: entry.us,
  senses: entry.senses,
  ex: entry.ex,
  col: entry.col,
  fam: entry.fam,
  syn: entry.syn,
  ant: entry.ant,
  tip: entry.tip,
  note: entry.note,
  cefr: entry.cefr,
  topic: entry.topic,
  x2: existsSync(path.join(ex2Dir, `${entry.id}.mp3`))
});

const chunkSize = 100;
let chunkCount = 0;
for (let offset = 0; offset < dataset.length; offset += chunkSize) {
  const chunk = dataset.slice(offset, offset + chunkSize).map(entryFields);
  writeFileSync(path.join(outRoot, `data/entries/${chunkCount}.js`),
    `${header}window.NCE_VOCAB_CHUNKS = window.NCE_VOCAB_CHUNKS || {};\nwindow.NCE_VOCAB_CHUNKS[${chunkCount}] = ${JSON.stringify(chunk)};\n`);
  chunkCount++;
}

// ---- lessons: scan every book and match words in the English text ----

const books = [
  {volume: 3, dir: '.'},
  {volume: 1, dir: 'book1'},
  {volume: 2, dir: 'book2'},
  {volume: 4, dir: 'book4'}
];

const irregularVerb = {
  was:'be', were:'be', is:'be', are:'be', am:'be', been:'be', being:'be',
  went:'go', gone:'go', did:'do', done:'do', said:'say', made:'make', took:'take', taken:'take',
  came:'come', saw:'see', seen:'see', got:'get', gotten:'get', gave:'give', given:'give', thought:'think',
  knew:'know', known:'know', found:'find', told:'tell', became:'become', left:'leave', leaves:'leave',
  felt:'feel', brought:'bring', began:'begin', begun:'begin', kept:'keep', held:'hold',
  wrote:'write', written:'write', stood:'stand', heard:'hear', meant:'mean', met:'meet',
  ran:'run', paid:'pay', sat:'sit', spoke:'speak', spoken:'speak', led:'lead', grew:'grow',
  grown:'grow', lost:'lose', fell:'fall', fallen:'fall', sent:'send', built:'build',
  understood:'understand', drew:'draw', drawn:'draw', broke:'break', broken:'break',
  spent:'spend', rose:'rise', risen:'rise', drove:'drive', driven:'drive', bought:'buy',
  wore:'wear', worn:'wear', chose:'choose', chosen:'choose',
  caught:'catch', taught:'teach', fought:'fight', sought:'seek', sold:'sell',
  slept:'sleep', swept:'sweep', wept:'weep', crept:'creep', leapt:'leap', dealt:'deal',
  learnt:'learn', burnt:'burn', dreamt:'dream', spelt:'spell', smelt:'smell',
  lent:'lend', bent:'bend', shot:'shoot', lit:'light', slid:'slide', laid:'lay',
  fed:'feed', bled:'bleed', bred:'breed', fled:'flee', sped:'speed',
  hung:'hang', dug:'dig', stuck:'stick', struck:'strike', won:'win',
  swam:'swim', swum:'swim', drank:'drink', drunk:'drink', sang:'sing', sung:'sing',
  rang:'ring', rung:'ring', sank:'sink', sunk:'sink', flew:'fly', flown:'fly',
  threw:'throw', thrown:'throw', blew:'blow', blown:'blow', hid:'hide', hidden:'hide',
  bit:'bite', bitten:'bite', rode:'ride', ridden:'ride', forgot:'forget', forgotten:'forget',
  forgave:'forgive', forgiven:'forgive', shook:'shake', shaken:'shake', stole:'steal', stolen:'steal',
  woke:'wake', woken:'wake', froze:'freeze', frozen:'freeze', tore:'tear', torn:'tear',
  swore:'swear', sworn:'swear', bore:'bear', borne:'bear', ate:'eat', eaten:'eat',
  forbade:'forbid', forbidden:'forbid', shrank:'shrink', shrunk:'shrink',
  sprang:'spring', sprung:'spring', wove:'weave', woven:'weave',
  clung:'cling', flung:'fling', swung:'swing', wrung:'wring', spun:'spin', stung:'sting'
};

const irregularOther = {
  children:'child', men:'man', women:'woman', feet:'foot', teeth:'tooth', mice:'mouse', geese:'goose',
  people:'person', lives:'life', wives:'wife', knives:'knife', leaves:'leaf', halves:'half',
  selves:'self', wolves:'wolf', thieves:'thief', shelves:'shelf', calves:'calf', loaves:'loaf',
  worse:'bad', worst:'bad', better:'good', best:'good', further:'far', farther:'far',
  eldest:'old', older:'old', phenomena:'phenomenon', criteria:'criterion', analyses:'analysis',
  crises:'crisis', theses:'thesis', hypotheses:'hypothesis'
};

const VERB_SKIP_TOKENS = new Set([
  'be','am','is','are','was','were','been','have','has','had','do','does','did',
  'will','would','shall','should','can','could','may','might','must',
  'to','not','never','always','still','ever','just','only','already','soon',
  'up','out','in','on','off','down','away','over','back','into','about','for','with','by','at','from','through',
  'and','or','but','it','he','she','they','we','you','i','one','there','here'
]);

const hasVerbSense = id => Boolean(byId.get(id)?.senses?.some(sense => /^v\b/i.test(sense.pos || '')));

const addStripped = (set, token, suffix, replacements, minStem = 3) => {
  if (!token.endsWith(suffix)) return;
  const stem = token.slice(0, -suffix.length);
  if (stem.length < minStem) return;
  for (const replacement of replacements) {
    const value = stem + replacement;
    if (value.length >= 3) set.add(value);
    if (stem.length > 3 && stem.at(-1) === stem.at(-2)) {
      const dedup = stem.slice(0, -1) + replacement;
      if (dedup.length >= 3) set.add(dedup);
    }
  }
};

const verbStripCandidates = token => {
  const set = new Set();
  addStripped(set, token, 'ied', ['y'], 2);
  addStripped(set, token, 'ying', ['ie'], 1);
  addStripped(set, token, 'ies', ['y'], 2);
  addStripped(set, token, 'ing', ['', 'e'], 2);
  addStripped(set, token, 'ed', ['', 'e'], 2);
  addStripped(set, token, 'es', ['', 'e'], 3);
  addStripped(set, token, 's', [''], 3);
  return [...set];
};

const candidates = token => {
  const set = new Set([token]);
  const add = value => { if (value && value.length >= 2) set.add(value); };
  if (token.endsWith("'s")) add(token.slice(0, -2));
  if (token.endsWith("s'")) add(token.slice(0, -2));
  if (irregularOther[token]) add(irregularOther[token]);
  if (irregularVerb[token]) add(irregularVerb[token]);
  addStripped(set, token, 'ily', ['y'], 3);
  addStripped(set, token, 'ier', ['y'], 3);
  addStripped(set, token, 'iest', ['y'], 3);
  addStripped(set, token, 'ying', ['ie'], 1);
  addStripped(set, token, 'ies', ['y'], 2);
  addStripped(set, token, 'ied', ['y'], 2);
  addStripped(set, token, 'ves', ['f','fe'], 3);
  addStripped(set, token, 'es', ['', 'e'], 3);
  addStripped(set, token, 's', [''], 3);
  addStripped(set, token, 'ing', ['', 'e'], 2);
  addStripped(set, token, 'ed', ['', 'e'], 2);
  addStripped(set, token, 'ly', [''], 3);
  addStripped(set, token, 'ally', ['al',''], 3);
  addStripped(set, token, 'est', ['', 'e'], 3);
  addStripped(set, token, 'er', ['', 'e'], 3);
  return [...set];
};

const buildVerbContext = sentence => {
  const map = new Map();
  const mark = (text, pastOrParticiple) => {
    const cleaned = String(text || '').replace(/[（(][^）)]*[）)]/g, ' ');
    const tokens = cleaned.toLowerCase().match(/[a-z]+/g) || [];
    for (const token of tokens) {
      if (VERB_SKIP_TOKENS.has(token)) continue;
      const prev = map.get(token);
      map.set(token, {pastOrParticiple: Boolean(prev?.pastOrParticiple || pastOrParticiple)});
    }
  };
  for (const vf of sentence.verbForms || []) {
    const form = String(vf.form || '');
    if (/系表|状态|形容词|系词/.test(form)) continue;
    mark(vf.text, /过去|被动|完成/.test(form));
  }
  for (const clause of sentence.main || []) {
    if (!clause.predicate) continue;
    mark(clause.predicate, true);
  }
  return map;
};

const NOUN_PREV = new Set(['a','an','the','this','that','these','those','my','your','his','her','its','our','their','some','any','no','each','every','one','new','old','sharp','hand','chain','electric','very','more','most']);
const MODAL_PREV = new Set(['to','will','would','shall','should','can','could','may','might','must','do','does','did']);

const matchWord = (token, verbInfo = null, prevToken = '') => {
  if (verbInfo) {
    const irr = irregularVerb[token];
    if (irr && idSet.has(irr) && (token !== 'found' || verbInfo.pastOrParticiple)) {
      return {id: irr, asVerb: true};
    }
    if (!idSet.has(token) || !hasVerbSense(token)) {
      for (const candidate of verbStripCandidates(token)) {
        if (idSet.has(candidate) && hasVerbSense(candidate)) {
          return {id: candidate, asVerb: true};
        }
      }
    }
    if (idSet.has(token)) return {id: token, asVerb: hasVerbSense(token)};
  }
  if (token === 'found' && !MODAL_PREV.has(prevToken) && idSet.has('find')) return {id: 'find', asVerb: true};
  if (token === 'saw' && !NOUN_PREV.has(prevToken) && idSet.has('see')) return {id: 'see', asVerb: true};
  if (token === 'decided' && !NOUN_PREV.has(prevToken) && idSet.has('decide')) return {id: 'decide', asVerb: true};
  for (const candidate of candidates(token)) {
    if (idSet.has(candidate)) return {id: candidate, asVerb: false};
  }
  return null;
};

const pickSenseZh = (entry, preferVerb) => {
  if (preferVerb) {
    const verbSense = entry.senses.find(sense => /^v\b/i.test(sense.pos || ''));
    if (verbSense?.zh) return verbSense.zh;
  }
  return entry.senses[0]?.zh || '';
};

const extractWordingIds = (sentence, verbContext) => {
  const core = new Set();
  for (const item of sentence.deepDive?.wording || []) {
    const tokens = String(item.expression || '').toLowerCase().match(/[a-z][a-z'’-]*/g) || [];
    let prev = '';
    for (let i = 0; i < tokens.length; i++) {
      const raw = tokens[i].replace(/^['’-]+|['’-]+$/g, '');
      if (!raw || raw === 'sb' || raw === 'sth') continue;
      let match = matchWord(raw, verbContext.get(raw) || null, prev);
      if (!match && i + 1 < tokens.length) {
        const next = tokens[i + 1].replace(/^['’-]+|['’-]+$/g, '');
        if (next && idSet.has(`${raw}-${next}`)) {
          match = {id: `${raw}-${next}`, asVerb: false};
          i++;
        }
      }
      if (match) core.add(match.id);
      prev = raw;
    }
  }
  return core;
};

let lessonsFound = 0;
let matchedOccurrences = 0;
const links = new Map();
const lessonTitles = {};
const sentenceStore = new Map();
const matchedForms = new Map();

const loadBookAudioIds = bookDir => {
  const map = new Map();
  const readIndex = (filename, globalName) => {
    const file = path.join(root, bookDir, filename);
    if (!existsSync(file)) return;
    const sandbox = {window: {}};
    vm.runInNewContext(readFileSync(file, 'utf8'), sandbox, {timeout: 3000});
    const entries = sandbox.window[globalName]?.entries || {};
    for (const [sentenceId, info] of Object.entries(entries)) {
      if (!map.has(sentenceId) && info?.kind === 'speech' && info.audioId) {
        map.set(sentenceId, info.audioId);
      }
    }
  };
  readIndex('natural-audio-index.js', 'NCE_NATURAL_AUDIO');
  readIndex('audio-index.js', 'NCE_SENTENCE_AUDIO');
  return map;
};

for (const book of books) {
  const lessonDir = path.join(root, book.dir, 'lessons');
  if (!existsSync(lessonDir)) continue;
  const audioIds = loadBookAudioIds(book.dir);
  for (const file of readdirSync(lessonDir).filter(name => /^L\d+\.js$/.test(name)).sort()) {
    const lessonId = file.replace(/\.js$/, '');
    const sandbox = {window:{}};
    vm.runInNewContext(readFileSync(path.join(lessonDir, file), 'utf8'), sandbox, {timeout: 2000});
    const lesson = sandbox.window.NCE_LESSONS?.[lessonId];
    if (!lesson) { console.warn(`跳过无法解析的课文：${book.dir}/${file}`); continue; }
    lessonsFound++;
    lessonTitles[`${book.volume}|${lessonId}`] = lesson.title || '';
    const found = new Map();
    for (const paragraph of lesson.paragraphs || []) {
      for (const sentence of paragraph.sentences || []) {
        const sentenceKey = `${book.volume}|${sentence.id}`;
        const audioId = audioIds.get(sentence.id) || '';
        const sentenceRecord = audioId
          ? [sentence.english || '', sentence.meaning || '', audioId]
          : [sentence.english || '', sentence.meaning || ''];
        const verbContext = buildVerbContext(sentence);
        const coreIds = extractWordingIds(sentence, verbContext);
        const tokens = String(sentence.english || '').toLowerCase().match(/[a-z][a-z'’-]*/g) || [];
        let prev = '';
        for (let i = 0; i < tokens.length; i++) {
          const raw = tokens[i].replace(/^['’-]+|['’-]+$/g, '');
          if (!raw) continue;
          let surface = raw;
          let match = matchWord(raw, verbContext.get(raw) || null, prev);
          if (!match && i + 1 < tokens.length) {
            const next = tokens[i + 1].replace(/^['’-]+|['’-]+$/g, '');
            if (next && idSet.has(`${raw}-${next}`)) {
              match = {id: `${raw}-${next}`, asVerb: false};
              surface = `${raw}-${next}`;
              i++;
            }
          }
          prev = raw;
          if (!match) continue;
          const {id, asVerb} = match;
          matchedOccurrences++;
          if (!found.has(id)) found.set(id, {sentences: [], verbHits: 0, totalHits: 0, core: false, forms: new Set()});
          const record = found.get(id);
          record.totalHits++;
          if (asVerb) record.verbHits++;
          if (coreIds.has(id)) record.core = true;
          if (surface !== id) record.forms.add(surface);
          if (!record.sentences.includes(sentence.id)) record.sentences.push(sentence.id);
          if (!links.has(id)) links.set(id, []);
          const linkKey = `${book.volume}|${lessonId}|${sentence.id}`;
          const linkList = links.get(id);
          if (!linkList.includes(linkKey)) linkList.push(linkKey);
          if (!sentenceStore.has(sentenceKey)) sentenceStore.set(sentenceKey, sentenceRecord);
          if (surface !== id) {
            if (!matchedForms.has(id)) matchedForms.set(id, new Set());
            matchedForms.get(id).add(surface);
          }
        }
      }
    }
    const words = [...found].map(([id, record]) => {
      const entry = byId.get(id);
      const item = {
        id,
        w: entry.w,
        zh: pickSenseZh(entry, record.verbHits > 0 && record.verbHits === record.totalHits),
        cefr: entry.cefr,
        topic: entry.topic,
        s: record.sentences
      };
      if (record.core) item.core = 1;
      if (record.forms.size) item.f = [...record.forms].sort();
      return item;
    });
    if (!words.length) continue;
    writeFileSync(path.join(outRoot, `data/lessons/${book.volume}-${lessonId}.js`),
      `${header}window.NCE_LESSON_VOCAB = ${JSON.stringify({book: book.volume, lesson: lessonId, words})};\n`);
  }
}

const linkObject = Object.fromEntries([...links].map(([id, list]) => [id, list.slice(0, 40)]));
writeFileSync(path.join(outRoot, 'data/links.js'),
  `${header}window.NCE_VOCAB_LINKS = ${JSON.stringify(linkObject)};\nwindow.NCE_VOCAB_LESSONS = ${JSON.stringify(lessonTitles)};\n`);

const referencedSentences = {};
for (const list of Object.values(linkObject)) {
  for (const occurrence of list) {
    const [book, , sentenceId] = occurrence.split('|');
    const key = `${book}|${sentenceId}`;
    if (!referencedSentences[key] && sentenceStore.has(key)) {
      referencedSentences[key] = sentenceStore.get(key);
    }
  }
}
const formObject = Object.fromEntries(
  [...matchedForms]
    .filter(([id]) => Object.hasOwn(linkObject, id))
    .map(([id, forms]) => [id, [...forms].sort()])
);
writeFileSync(path.join(outRoot, 'data/sentences.js'),
  `${header}window.NCE_VOCAB_SENTENCES = ${JSON.stringify(referencedSentences)};\nwindow.NCE_VOCAB_FORMS = ${JSON.stringify(formObject)};\n`);

// ---- optional media copy ----
let mediaStats = null;
if (mediaRoot) {
  for (const folder of ['img','thumb']) {
    const from = path.join(mediaRoot, folder);
    const to = path.join(outRoot, 'media', folder);
    if (!existsSync(from)) { console.warn(`缺少媒体目录：${from}`); continue; }
    mkdirSync(to, {recursive:true});
    cpSync(from, to, {recursive:true});
  }
  const audioFrom = path.join(mediaRoot, 'audio');
  if (existsSync(audioFrom)) {
    mkdirSync(path.join(outRoot, 'media'), {recursive:true});
    cpSync(audioFrom, path.join(outRoot, 'media', 'audio'), {recursive:true});
  }
  const count = (dir, pattern) => existsSync(dir) ? readdirSync(dir).filter(name => pattern.test(name)).length : 0;
  mediaStats = {
    img: count(path.join(outRoot,'media/img'), /\.webp$/),
    thumb: count(path.join(outRoot,'media/thumb'), /\.webp$/),
    uk: count(path.join(outRoot,'media/audio/uk'), /\.mp3$/),
    us: count(path.join(outRoot,'media/audio/us'), /\.mp3$/),
    ex: count(path.join(outRoot,'media/audio/ex'), /\.mp3$/),
    ex2: count(path.join(outRoot,'media/audio/ex2'), /\.mp3$/)
  };
}

writeFileSync(path.join(outRoot, 'source/README.md'),
`# 词库来源

- \`word-atlas.json\`：Word Atlas 开放词库（7,298 条），来自 https://github.com/designfuchen/word-atlas 的 \`data/word-atlas.json\`，许可见 \`CONTENT_LICENSE.md\`。
- 词库与插画、录音均按 CC BY 4.0 使用，署名 “Word Atlas contributors”。
- 生成脚本：\`scripts/build-vocab.mjs\`；生成结果在 \`vocab/data/\`，媒体在 \`vocab/media/\`。
`);

console.log(JSON.stringify({
  words: dataset.length,
  chunks: chunkCount,
  lessons: lessonsFound,
  lessonFiles: readdirSync(path.join(outRoot,'data/lessons')).length,
  matchedOccurrences,
  linkedWords: links.size,
  media: mediaStats
}, null, 1));
