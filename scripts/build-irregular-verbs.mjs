import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));

// Authoritative English irregular verb dictionary: [base, past(s), participle(s), zh, coreAux?]
// Forms separated by '/' represent valid variants (e.g. "was/were", "got/gotten", "burnt/burned").
const IRREGULAR_VERBS = [
  ['be', 'was/were', 'been', '是；存在', true],
  ['have', 'had', 'had', '有；进行', true],
  ['do', 'did', 'done', '做；助动词', true],
  ['arise', 'arose', 'arisen', '出现；产生'],
  ['awake', 'awoke', 'awoken/awoke', '醒来；唤醒'],
  ['bear', 'bore', 'borne/born', '忍受；生育；承担'],
  ['beat', 'beat', 'beaten', '打败；敲打'],
  ['become', 'became', 'become', '变成；成为'],
  ['befall', 'befell', 'befallen', '降临；发生于'],
  ['beget', 'begot', 'begotten', '引起；产生'],
  ['begin', 'began', 'begun', '开始'],
  ['behold', 'beheld', 'beheld', '看见；注视'],
  ['bend', 'bent', 'bent', '弯曲；屈服'],
  ['beset', 'beset', 'beset', '困扰；包围'],
  ['bet', 'bet', 'bet', '打赌'],
  ['bid', 'bade/bid', 'bidden/bid', '出价；吩咐'],
  ['bind', 'bound', 'bound', '捆绑；约束'],
  ['bite', 'bit', 'bitten', '咬'],
  ['bleed', 'bled', 'bled', '流血'],
  ['blow', 'blew', 'blown', '吹；刮风'],
  ['break', 'broke', 'broken', '打破；中断'],
  ['breed', 'bred', 'bred', '繁殖；培育'],
  ['bring', 'brought', 'brought', '带来'],
  ['broadcast', 'broadcast', 'broadcast', '广播；播送'],
  ['build', 'built', 'built', '建造'],
  ['burn', 'burnt', 'burnt', '燃烧；烧伤'],
  ['burst', 'burst', 'burst', '爆发；爆裂'],
  ['buy', 'bought', 'bought', '购买'],
  ['cast', 'cast', 'cast', '投掷；铸造'],
  ['catch', 'caught', 'caught', '抓住；赶上'],
  ['choose', 'chose', 'chosen', '选择'],
  ['cling', 'clung', 'clung', '紧抓；附着'],
  ['come', 'came', 'come', '来；到达'],
  ['cost', 'cost', 'cost', '花费；代价为'],
  ['creep', 'crept', 'crept', '匍匐；悄悄移动'],
  ['cut', 'cut', 'cut', '切；削减'],
  ['deal', 'dealt', 'dealt', '处理；交易'],
  ['dig', 'dug', 'dug', '挖掘'],
  ['draw', 'drew', 'drawn', '拉；画；吸引'],
  ['dream', 'dreamt', 'dreamt', '做梦；梦想'],
  ['drink', 'drank', 'drunk', '喝；饮'],
  ['drive', 'drove', 'driven', '驾驶；驱使'],
  ['dwell', 'dwelt', 'dwelt', '居住；细想'],
  ['eat', 'ate', 'eaten', '吃'],
  ['fall', 'fell', 'fallen', '落下；跌倒'],
  ['feed', 'fed', 'fed', '喂养；供给'],
  ['feel', 'felt', 'felt', '感觉；摸起来'],
  ['fight', 'fought', 'fought', '战斗；对抗'],
  ['find', 'found', 'found', '发现；找到'],
  ['flee', 'fled', 'fled', '逃离；逃跑'],
  ['fling', 'flung', 'flung', '猛扔；抛'],
  ['fly', 'flew', 'flown', '飞；飞行'],
  ['forbear', 'forbore', 'forborne', '克制；忍耐'],
  ['forbid', 'forbade/forbad', 'forbidden', '禁止'],
  ['forecast', 'forecast', 'forecast', '预测；预报'],
  ['foresee', 'foresaw', 'foreseen', '预见'],
  ['foretell', 'foretold', 'foretold', '预言'],
  ['forget', 'forgot', 'forgotten', '忘记'],
  ['forgive', 'forgave', 'forgiven', '原谅'],
  ['forsake', 'forsook', 'forsaken', '抛弃；放弃'],
  ['freeze', 'froze', 'frozen', '结冰；冻僵'],
  ['get', 'got', 'got/gotten', '得到；变得'],
  ['give', 'gave', 'given', '给；提供'],
  ['go', 'went', 'gone', '去；变得'],
  ['grind', 'ground', 'ground', '磨碎；碾压'],
  ['grow', 'grew', 'grown', '生长；变得'],
  ['hang', 'hung', 'hung', '悬挂；垂下'],
  ['hear', 'heard', 'heard', '听见；听说'],
  ['hide', 'hid', 'hidden', '隐藏；躲藏'],
  ['hit', 'hit', 'hit', '击打；命中'],
  ['hold', 'held', 'held', '握住；举行；认为'],
  ['hurt', 'hurt', 'hurt', '伤害；疼痛'],
  ['keep', 'kept', 'kept', '保持；保存'],
  ['kneel', 'knelt', 'knelt', '跪下'],
  ['knit', 'knit', 'knit', '编织；紧密结合'],
  ['know', 'knew', 'known', '知道；认识'],
  ['lay', 'laid', 'laid', '放置；产卵'],
  ['lead', 'led', 'led', '带领；导致'],
  ['lean', 'leant', 'leant', '倾斜；倚靠'],
  ['leap', 'leapt', 'leapt', '跳跃'],
  ['learn', 'learnt', 'learnt', '学习；得知'],
  ['leave', 'left', 'left', '离开；留下'],
  ['lend', 'lent', 'lent', '借出'],
  ['let', 'let', 'let', '让；允许'],
  ['lie', 'lay', 'lain', '躺；位于'],
  ['light', 'lit', 'lit', '点燃；照亮'],
  ['lose', 'lost', 'lost', '失去；迷失'],
  ['make', 'made', 'made', '制作；使……'],
  ['mean', 'meant', 'meant', '意思是；打算'],
  ['meet', 'met', 'met', '遇见；满足'],
  ['mislead', 'misled', 'misled', '误导'],
  ['mistake', 'mistook', 'mistaken', '误解；弄错'],
  ['misunderstand', 'misunderstood', 'misunderstood', '误解'],
  ['mow', 'mowed', 'mown', '割草'],
  ['outdo', 'outdid', 'outdone', '胜过；超越'],
  ['outgrow', 'outgrew', 'outgrown', '长得超出'],
  ['overcome', 'overcame', 'overcome', '克服；战胜'],
  ['overdo', 'overdid', 'overdone', '做得过分'],
  ['overhear', 'overheard', 'overheard', '无意中听到'],
  ['oversee', 'oversaw', 'overseen', '监督；监管'],
  ['overtake', 'overtook', 'overtaken', '追上；超过'],
  ['overthrow', 'overthrew', 'overthrown', '推翻'],
  ['partake', 'partook', 'partaken', '参与；分享'],
  ['pay', 'paid', 'paid', '支付；付出'],
  ['prove', 'proved', 'proven', '证明'],
  ['put', 'put', 'put', '放；表达'],
  ['quit', 'quit', 'quit', '退出；停止'],
  ['read', 'read', 'read', '读；阅读'],
  ['rebuild', 'rebuilt', 'rebuilt', '重建'],
  ['repay', 'repaid', 'repaid', '偿还；报答'],
  ['rewrite', 'rewrote', 'rewritten', '重写'],
  ['rid', 'rid', 'rid', '使摆脱；清除'],
  ['ride', 'rode', 'ridden', '骑；乘坐'],
  ['ring', 'rang', 'rung', '响铃；打电话'],
  ['rise', 'rose', 'risen', '上升；起身'],
  ['run', 'ran', 'run', '跑；经营；运转'],
  ['saw', 'sawed', 'sawn', '锯'],
  ['say', 'said', 'said', '说'],
  ['see', 'saw', 'seen', '看见；明白'],
  ['seek', 'sought', 'sought', '寻找；寻求'],
  ['sell', 'sold', 'sold', '出售；卖'],
  ['send', 'sent', 'sent', '发送；派遣'],
  ['set', 'set', 'set', '放置；设定；落日'],
  ['sew', 'sewed', 'sewn', '缝制'],
  ['shake', 'shook', 'shaken', '摇动；震惊'],
  ['shed', 'shed', 'shed', '脱落；流（泪/血）'],
  ['shine', 'shone', 'shone', '发光；照耀'],
  ['shoot', 'shot', 'shot', '射击；拍摄'],
  ['show', 'showed', 'shown', '展示；表明'],
  ['shrink', 'shrank/shrunk', 'shrunk', '缩小；退缩'],
  ['shut', 'shut', 'shut', '关闭'],
  ['sing', 'sang', 'sung', '唱；歌唱'],
  ['sink', 'sank', 'sunk/sunken', '下沉；陷入'],
  ['sit', 'sat', 'sat', '坐'],
  ['slay', 'slew', 'slain', '杀害'],
  ['sleep', 'slept', 'slept', '睡觉'],
  ['slide', 'slid', 'slid', '滑动'],
  ['sling', 'slung', 'slung', '投掷；吊挂'],
  ['slink', 'slunk', 'slunk', '溜走'],
  ['slit', 'slit', 'slit', '切开；割裂'],
  ['smell', 'smelt', 'smelt', '闻；散发气味'],
  ['sow', 'sowed', 'sown', '播种'],
  ['speak', 'spoke', 'spoken', '说；讲'],
  ['speed', 'sped', 'sped', '加速；飞驰'],
  ['spell', 'spelt', 'spelt', '拼写'],
  ['spend', 'spent', 'spent', '花费；度过'],
  ['spill', 'spilt', 'spilt', '溢出；洒出'],
  ['spin', 'spun', 'spun', '旋转；纺纱'],
  ['spit', 'spat', 'spat', '吐；喷出'],
  ['split', 'split', 'split', '分裂；劈开'],
  ['spoil', 'spoilt', 'spoilt', '宠坏；破坏'],
  ['spread', 'spread', 'spread', '传播；展开'],
  ['spring', 'sprang', 'sprung', '跳跃；涌现'],
  ['stand', 'stood', 'stood', '站立；忍受'],
  ['steal', 'stole', 'stolen', '偷窃；悄悄移动'],
  ['stick', 'stuck', 'stuck', '粘贴；刺入；卡住'],
  ['sting', 'stung', 'stung', '刺痛；叮蛰'],
  ['stink', 'stank/stunk', 'stunk', '发臭'],
  ['stride', 'strode', 'stridden', '大步走'],
  ['strike', 'struck', 'struck/stricken', '撞击；打动；罢工'],
  ['string', 'strung', 'strung', '串起；绷紧'],
  ['strive', 'strove', 'striven', '努力；奋斗'],
  ['swear', 'swore', 'sworn', '发誓；咒骂'],
  ['sweep', 'swept', 'swept', '清扫；席卷'],
  ['swell', 'swelled', 'swollen', '膨胀；肿胀'],
  ['swim', 'swam', 'swum', '游泳'],
  ['swing', 'swung', 'swung', '摇摆；挥动'],
  ['take', 'took', 'taken', '拿；花费；采取'],
  ['teach', 'taught', 'taught', '教；教导'],
  ['tear', 'tore', 'torn', '撕裂'],
  ['tell', 'told', 'told', '告诉；辨别'],
  ['think', 'thought', 'thought', '思考；认为'],
  ['throw', 'threw', 'thrown', '扔；投掷'],
  ['thrust', 'thrust', 'thrust', '猛推；刺入'],
  ['tread', 'trod', 'trodden', '踩；踏'],
  ['undergo', 'underwent', 'undergone', '经历；经受'],
  ['underlie', 'underlay', 'underlain', '构成……的基础'],
  ['understand', 'understood', 'understood', '理解；明白'],
  ['undertake', 'undertook', 'undertaken', '承担；着手做'],
  ['undo', 'undid', 'undone', '解开；撤销'],
  ['upset', 'upset', 'upset', '打翻；使心烦'],
  ['wake', 'woke', 'woken', '醒来；唤醒'],
  ['wear', 'wore', 'worn', '穿戴；磨损'],
  ['weave', 'wove', 'woven', '编织；穿行'],
  ['weep', 'wept', 'wept', '哭泣'],
  ['win', 'won', 'won', '赢得；获胜'],
  ['wind', 'wound', 'wound', '缠绕；蜿蜒'],
  ['withdraw', 'withdrew', 'withdrawn', '撤回；退出'],
  ['withhold', 'withheld', 'withheld', '扣留；隐瞒'],
  ['withstand', 'withstood', 'withstood', '抵挡；经受住'],
  ['wring', 'wrung', 'wrung', '拧；绞'],
  ['write', 'wrote', 'written', '写；写作']
];

function classifyPattern(base, past, part) {
  const p1 = past.split('/')[0];
  const p2 = part.split('/')[0];
  if (base === p1 && p1 === p2) return 'AAA';
  if (base === p1 && p1 !== p2) return 'AAB';
  if (base === p2 && base !== p1) return 'ABA';
  if (p1 === p2 && base !== p1) return 'ABB';
  return 'ABC';
}

// Build lookup from surface V2/V3 forms -> verb entry
const byBase = new Map();
const formToEntries = new Map(); // surface -> [{base, kind: 'past'|'part'|'both', isSameAsBase}]

for (const [base, past, part, zh, coreAux = false] of IRREGULAR_VERBS) {
  const pattern = classifyPattern(base, past, part);
  const entry = { base, past, part, zh, pattern, coreAux };
  byBase.set(base, entry);
  const pastSet = new Set(past.split('/'));
  const partSet = new Set(part.split('/'));
  const allForms = new Set([...pastSet, ...partSet]);
  for (const f of allForms) {
    // Skip regular -ed alternatives if any (e.g. proved/showed/mowed/sawed/sewed/sowed/swelled)
    if (f.endsWith('ed') && f !== 'fed' && f !== 'led' && f !== 'bled' && f !== 'bred' && f !== 'fled' && f !== 'sped' && f !== 'shed' && f !== 'wed' && f !== 'misled') continue;
    const inPast = pastSet.has(f);
    const inPart = partSet.has(f);
    const kind = inPast && inPart ? 'both' : inPast ? 'past' : 'part';
    if (!formToEntries.has(f)) formToEntries.set(f, []);
    formToEntries.get(f).push({ base, kind, isSameAsBase: f === base });
  }
}

// Disambiguate forms that belong to 2 verbs or equal base form (AAA/ABA):
// Only treat an isSameAsBase form (like put, cut, read, set, come, run, become) as irregular V2/V3
// when its verbForm description confirms past tense, perfect, passive, or past participle!
const PAST_OR_PART_DESC_RE = /(?:过去|完成|被动|分词)/;
const MODAL_OR_INF_RE = /\b(?:to|will|would|shall|should|can|could|may|might|must|do|does|did|don't|doesn't|didn't|won't|wouldn't|can't|couldn't|shouldn't|mustn't|let's)\s+(?:(?:not|never|also|just|even|still|really|ever|always|only|probably|certainly|hardly|scarcely|\.\.\.|…)\s+)*$|^(?:did|do|does|will|would|shall|should|can|could|may|might|must)\s+(?:not\s+)?(?:[a-z'….…]+\s+){1,3}$/i;
const PERF_OR_PASS_AUX_RE = /\b(?:has|have|had|'ve|'s|'d|is|are|was|were|be|been|being|get|gets|got|become|became)\s+(?:not\s+|never\s+|always\s+|already\s+|just\s+|often\s+|still\s+|also\s+|soon\s+|easily\s+|almost\s+|nearly\s+|really\s+|actually\s+|completely\s+|finally\s+|suddenly\s+|gradually\s+|simply\s+|even\s+|now\s+|then\s+)?$/i;

function pickEntryForToken(wordLower, vfTextLower, vfForm, tokenIndexInVf) {
  const cands = formToEntries.get(wordLower);
  if (!cands || !cands.length) return null;
  const before = vfTextLower.slice(0, tokenIndexInVf);
  const isPastOrPartContext = PAST_OR_PART_DESC_RE.test(vfForm || '');
  const precededByPerfOrPass = PERF_OR_PASS_AUX_RE.test(before);
  const precededByModalOrInf = MODAL_OR_INF_RE.test(before);

  // Special disambiguation: "lay" (past of lie vs base of lay)
  if (wordLower === 'lay') {
    if (precededByModalOrInf) return null;
    if (isPastOrPartContext && !precededByPerfOrPass) return { base: 'lie', kind: 'past' };
    return null;
  }
  // "found" is overwhelmingly past/part of "find" (unless preceded by "to/will/was founded" — note "founded" isn't "found")
  if (wordLower === 'found') {
    if (precededByModalOrInf) return null; // "to found a city"
    return { base: 'find', kind: precededByPerfOrPass ? 'part' : 'past' };
  }
  // "saw" is past of "see" (not base of "saw")
  if (wordLower === 'saw') {
    if (precededByModalOrInf) return null;
    return { base: 'see', kind: 'past' };
  }
  // "fell" is past of "fall" (not "to fell trees")
  if (wordLower === 'fell') {
    if (precededByModalOrInf) return null;
    return { base: 'fall', kind: 'past' };
  }
  // "bound" / "wound" / "ground": require verbForm context & not modal/infinitive
  if (['bound', 'wound', 'ground', 'left', 'rose', 'felt', 'thought', 'meant', 'lit', 'shot', 'bit'].includes(wordLower)) {
    if (precededByModalOrInf) return null;
  }

  // Pick candidate
  for (const c of cands) {
    if (c.isSameAsBase) {
      // AAA (put/cut/read/set/shut/cost/let/hit/hurt/spread/burst/cast/split/beat) or ABA participle (come/become/run/overcome)
      if (precededByModalOrInf) continue;
      if (c.kind === 'part' && !precededByPerfOrPass && !/过去分词|完成/.test(vfForm || '')) continue;
      if (!isPastOrPartContext && !precededByPerfOrPass) continue;
      return { base: c.base, kind: precededByPerfOrPass ? 'part' : (c.kind === 'both' ? 'past' : c.kind) };
    } else {
      // Distinct irregular V2/V3 form (went, gone, took, taken, began, begun, caught, etc.)
      if (precededByModalOrInf && !precededByPerfOrPass) continue;
      return { base: c.base, kind: c.kind === 'both' ? (precededByPerfOrPass ? 'part' : 'past') : c.kind };
    }
  }
  return null;
}

const BOOKS = [
  { vol: 1, dir: join(root, 'book1', 'lessons') },
  { vol: 2, dir: join(root, 'book2', 'lessons') },
  { vol: 3, dir: join(root, 'lessons') },
  { vol: 4, dir: join(root, 'book4', 'lessons') }
];

// Collect all real occurrences across Books 1-4
const verbOccurrences = new Map(); // base -> { byBook: {1:n,2:n,3:n,4:n}, forms: Set, examples: [] }

for (const b of BOOKS) {
  const files = readdirSync(b.dir).filter(f => /^L\d+\.js$/.test(f)).sort();
  for (const f of files) {
    const ctx = { window: { NCE_LESSONS: {} } };
    vm.runInContext(readFileSync(join(b.dir, f), 'utf8'), vm.createContext(ctx));
    for (const lesson of Object.values(ctx.window.NCE_LESSONS)) {
      for (const p of lesson.paragraphs || []) {
        for (const s of p.sentences || []) {
          const en = s.english || '';
          const seenInSentence = new Set();
          const vfList = [...(s.verbForms || [])];
          // Also scan main.predicate as fallback if sentence has no verbForms
          if (!vfList.length) {
            for (const m of s.main || []) {
              if (m.predicate) vfList.push({ text: m.predicate, form: '谓语' });
            }
          }
          for (const vf of vfList) {
            const vfText = String(vf.text || '').replace(/[’‘]/g, "'");
            const vfLower = vfText.toLowerCase();
            const vfForm = String(vf.form || '');
            const wordRe = /[a-z]+/g;
            let m;
            while ((m = wordRe.exec(vfLower))) {
              const tok = m[0];
              const picked = pickEntryForToken(tok, vfLower, vfForm, m.index);
              if (!picked) continue;
              // Confirm token actually exists as whole word in sentence.english
              const enRe = new RegExp(`\\b${tok}\\b`, 'i');
              if (!enRe.test(en)) continue;
              const key = `${picked.base}|${tok}`;
              if (seenInSentence.has(key)) continue;
              seenInSentence.add(key);

              if (!verbOccurrences.has(picked.base)) {
                verbOccurrences.set(picked.base, {
                  byBook: { 1: 0, 2: 0, 3: 0, 4: 0 },
                  forms: new Set(),
                  examples: []
                });
              }
              const rec = verbOccurrences.get(picked.base);
              rec.byBook[b.vol]++;
              rec.forms.add(tok);
              rec.examples.push([b.vol, lesson.id, s.id, tok, en, s.meaning || '']);
            }
          }
        }
      }
    }
  }
}

// Build compact runtime dictionary + full cross-book index
const dict = {};
for (const [base, past, part, zh, coreAux = false] of IRREGULAR_VERBS) {
  dict[base] = [past, part, zh, classifyPattern(base, past, part), coreAux ? 1 : 0];
}

const items = [];
for (const [base, rec] of verbOccurrences.entries()) {
  const meta = byBase.get(base);
  const total = rec.byBook[1] + rec.byBook[2] + rec.byBook[3] + rec.byBook[4];
  // Keep up to 6 diverse examples per book (max 24 per verb) so file stays compact & fast for offline file://
  const pickedExamples = [];
  const perBook = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const ex of rec.examples) {
    const v = ex[0];
    if (perBook[v] >= 6) continue;
    // Avoid duplicate lesson in same book when possible
    if (pickedExamples.some(e => e[0] === v && e[1] === ex[1]) && rec.byBook[v] > 6) continue;
    perBook[v]++;
    pickedExamples.push(ex);
  }
  items.push({
    base,
    past: meta.past,
    part: meta.part,
    zh: meta.zh,
    pattern: meta.pattern,
    coreAux: meta.coreAux ? 1 : 0,
    counts: [rec.byBook[1], rec.byBook[2], rec.byBook[3], rec.byBook[4]],
    total,
    forms: [...rec.forms],
    examples: pickedExamples
  });
}
items.sort((a, b) => b.total - a.total || a.base.localeCompare(b.base));

// 1. Write lightweight runtime dictionary for per-sentence coloring (loaded synchronously in all 4 books)
const runtimePayload = { dict };
const runtimeOut = `window.NCE_IRREGULAR_DICT=${JSON.stringify(runtimePayload)};\n`;
writeFileSync(join(root, 'assets', 'irregular-verbs-dict.js'), runtimeOut);

// 2. Write full cross-book summary index (lazy-loaded on #irregular-verbs view)
const indexPayload = { generatedAt: new Date().toISOString().slice(0, 10), totalVerbs: items.length, items };
const indexOut = `window.NCE_IRREGULAR_INDEX=${JSON.stringify(indexPayload)};\n`;
writeFileSync(join(root, 'assets', 'irregular-verbs-index.js'), indexOut);

const nonAuxVerbs = items.filter(x => !x.coreAux);
const totalHits = items.reduce((a, x) => a + x.total, 0);
const nonAuxHits = nonAuxVerbs.reduce((a, x) => a + x.total, 0);
console.log(`Built irregular verbs assets successfully!`);
console.log(`- Dictionary size: ${Object.keys(dict).length} verbs (${(runtimeOut.length / 1024).toFixed(1)} KB)`);
console.log(`- Found across Books 1-4: ${items.length} unique irregular verbs (${nonAuxVerbs.length} lexical + 3 aux), ${totalHits} total occurrences (${nonAuxHits} lexical)`);
console.log(`- Index size: ${(indexOut.length / 1024).toFixed(1)} KB`);
console.log(`- Top 20 lexical irregular verbs:`, nonAuxVerbs.slice(0, 20).map(x => `${x.base}(${x.total})`).join(', '));
