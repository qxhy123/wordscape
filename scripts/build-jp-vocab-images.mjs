// 为标准日本语 N5–N1 全部 7,743 个词条生成离线图文映射表 japanese/vocab/data/images.js
// 优先级：1) 日语专属文化插画 (jp:*) -> 2) 人工/AI语义映射覆盖 -> 3) 词光 7,298 张本地水粉插画高精度词性+释义匹配 -> 4) 19 类主题水粉图兜底 (topic:*)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const jpVocabDir = path.join(root, 'japanese/vocab');
const enVocabDir = path.join(root, 'vocab');
const semanticOverridePath = path.join(jpVocabDir, 'source/image-overrides.json');
const dumpUnmatchedPath = process.argv.find(a => a.startsWith('--dump-unmatched='))?.slice(17) || '';

// 1. Scan available local assets (7,298 EN webps, 19 topic brand webps, custom JP webps)
const enImgDir = path.join(enVocabDir, 'media/img');
const enThumbDir = path.join(enVocabDir, 'media/thumb');
const enAvailable = new Set(
  fs.readdirSync(enImgDir)
    .filter(f => f.endsWith('.webp') && fs.existsSync(path.join(enThumbDir, f)))
    .map(f => f.slice(0, -5))
);

const brandDir = path.join(enVocabDir, 'media/brand');
const topicAvailable = new Set(
  fs.readdirSync(brandDir)
    .filter(f => /^topic-.*\.webp$/.test(f))
    .map(f => f.slice(6, -5))
);

const jpImgDir = path.join(jpVocabDir, 'media/img');
const jpThumbDir = path.join(jpVocabDir, 'media/thumb');
const jpAvailable = new Set(
  fs.existsSync(jpImgDir)
    ? fs.readdirSync(jpImgDir)
      .filter(f => f.endsWith('.webp') && fs.existsSync(path.join(jpThumbDir, f)))
      .map(f => f.slice(0, -5))
    : []
);

// 2. Load English Word Atlas words + detailed entries
const ectx = {window: {NCE_VOCAB_CHUNKS: {}}};
vm.runInNewContext(fs.readFileSync(path.join(enVocabDir, 'data/words.js'), 'utf8'), ectx);
const enRows = ectx.window.NCE_VOCAB.words;
const enTopics = ectx.window.NCE_VOCAB.meta.topics.map(t => t[0]);

const chunkFiles = fs.readdirSync(path.join(enVocabDir, 'data/entries')).filter(f => /^\d+\.js$/.test(f));
for (const f of chunkFiles) {
  vm.runInNewContext(fs.readFileSync(path.join(enVocabDir, 'data/entries', f), 'utf8'), ectx);
}
const entryById = new Map();
for (const arr of Object.values(ectx.window.NCE_VOCAB_CHUNKS)) {
  for (const e of arr) entryById.set(e.id, e);
}

const splitGloss = s => String(s || '')
  .replace(/（[^）]*）|\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, '')
  .split(/[；;，,、\/／]/)
  .map(x => x.trim().replace(/[?!？！。.~～]+$/g, '').replace(/^[~～]+/g, '').trim())
  .filter(Boolean);

const normZh = s => s.replace(/^的|的$|地$|了$|着$/g, '').trim();

// Core single-char / high-frequency Chinese->EN anchors so common N5 words never mismatch secondary glosses
const CORE_ZH_ANCHOR = {
  '红': 'red', '红色': 'red', '蓝': 'blue', '蓝色': 'blue', '白': 'white', '白色': 'white',
  '黑': 'black', '黑色': 'black', '黄': 'yellow', '黄色': 'yellow', '绿': 'green', '绿色': 'green',
  '茶色': 'brown', '棕色': 'brown', '灰': 'grey', '灰色': 'grey', '粉红': 'pink', '紫': 'purple',
  '你': 'you', '您': 'you', '我': 'me', '他': 'he', '她': 'she', '我们': 'we', '他们': 'they',
  '哥哥': 'brother', '兄长': 'brother', '弟弟': 'brother', '姐姐': 'sister', '妹妹': 'sister',
  '爸爸': 'father', '父亲': 'father', '妈妈': 'mother', '母亲': 'mother', '阿姨': 'aunt', '姑姑': 'aunt', '叔叔': 'uncle',
  '爷爷': 'grandfather', '奶奶': 'grandmother', '祖父': 'grandfather', '祖母': 'grandmother',
  '歌': 'song', '歌曲': 'song', '唱歌': 'sing', '糖': 'candy', '硬糖': 'candy', '糖果': 'candy',
  '洗': 'wash', '洗涤': 'wash', '淋浴': 'shower', '洗澡': 'bath', '沐浴': 'bath',
  '明天': 'tomorrow', '后天': 'tomorrow', '昨天': 'yesterday', '前天': 'yesterday', '今天': 'today',
  '今年': 'year', '去年': 'calendar', '明年': 'calendar', '前年': 'calendar', '今朝': 'morning', '今天早晨': 'morning',
  '早上好': 'morning', '你早': 'morning', '你好': 'hello', '再见': 'goodbye', '谢谢': 'thank', '对不起': 'sorry',
  '打开': 'open', '开': 'open', '关': 'close', '关闭': 'close', '推': 'push', '拉': 'pull',
  '慢': 'slow', '晚': 'late', '早': 'early', '快': 'fast', '大': 'big', '小': 'small', '高': 'tall', '低': 'low',
  '新': 'new', '旧': 'old', '好': 'good', '坏': 'bad', '多': 'many', '少': 'few', '长': 'long', '短': 'short',
  '重': 'heavy', '轻': 'light', '远': 'far', '近': 'near', '热': 'hot', '冷': 'cold', '暖和': 'warm', '凉快': 'cool',
  '见面': 'meet', '遇见': 'meet', '吃': 'eat', '喝': 'drink', '看': 'see', '听': 'listen', '说': 'speak', '写': 'write', '读': 'read',
  '买': 'buy', '卖': 'sell', '走': 'walk', '跑': 'run', '飞': 'fly', '游': 'swim', '睡': 'sleep', '起床': 'wake',
  '坐': 'sit', '站': 'stand', '等': 'wait', '住': 'live', '来': 'come', '去': 'go', '回': 'return', '给': 'give', '拿': 'take',
  '雨': 'rain', '雪': 'snow', '风': 'wind', '云': 'cloud', '阴天': 'cloud', '晴天': 'sun', '太阳': 'sun', '月亮': 'moon', '星星': 'star',
  '春': 'spring', '春天': 'spring', '夏': 'summer', '夏天': 'summer', '秋': 'autumn', '秋天': 'autumn', '冬': 'winter', '冬天': 'winter',
  '一': 'one', '二': 'two', '三': 'three', '四': 'four', '五': 'five', '六': 'six', '七': 'seven', '八': 'eight', '九': 'nine', '十': 'ten',
  '百': 'hundred', '千': 'thousand', '万': 'thousand', '零': 'zero', '半': 'half',
  '狗': 'dog', '猫': 'cat', '鸟': 'bird', '鱼': 'fish', '马': 'horse', '牛': 'cow', '猪': 'pig', '羊': 'sheep', '鸡': 'chicken',
  '花': 'flower', '树': 'tree', '山': 'mountain', '川': 'river', '河': 'river', '海': 'sea', '湖': 'lake', '森': 'forest', '林': 'forest',
  '家': 'house', '房间': 'room', '学校': 'school', '大学': 'university', '医院': 'hospital', '银行': 'bank', '邮局': 'post',
  '车站': 'station', '机场': 'airport', '公园': 'park', '图书馆': 'library', '餐厅': 'restaurant', '商店': 'shop', '超市': 'supermarket',
  '书': 'book', '字典': 'dictionary', '杂志': 'magazine', '报纸': 'newspaper', '信': 'letter', '照片': 'photo', '电影': 'film',
  '音乐': 'music', '电话': 'telephone', '电脑': 'computer', '电视': 'television', '相机': 'camera', '伞': 'umbrella', '钟': 'clock', '表': 'watch',
  '包': 'bag', '鞋': 'shoe', '帽子': 'hat', '眼镜': 'glasses', '衣服': 'clothes', '衬衫': 'shirt', '裤子': 'trousers',
  '车': 'car', '汽车': 'car', '自行车': 'bicycle', '公交车': 'bus', '出租车': 'taxi', '船': 'ship', '飞机': 'plane', '地铁': 'subway',
  '水': 'water', '牛奶': 'milk', '咖啡': 'coffee', '红茶': 'tea', '果汁': 'juice', '啤酒': 'beer', '酒': 'wine',
  '面包': 'bread', '米饭': 'rice', '肉': 'meat', '牛肉': 'beef', '猪肉': 'pork', '鸡肉': 'chicken', '鸡蛋': 'egg',
  '苹果': 'apple', '香蕉': 'banana', '橘子': 'orange', '草莓': 'strawberry', '西瓜': 'watermelon', '蔬菜': 'vegetable', '水果': 'fruit', '蛋糕': 'cake',
  '手': 'hand', '脚': 'foot', '腿': 'leg', '头': 'head', '脸': 'face', '眼睛': 'eye', '耳朵': 'ear', '鼻子': 'nose', '嘴': 'mouth', '牙': 'tooth',
  '医生': 'doctor', '护士': 'nurse', '老师': 'teacher', '教师': 'teacher', '学生': 'student', '朋友': 'friend', '警察': 'police'
};

// Custom Japanese cultural illustration routing (only used if the generated webp exists in japanese/vocab/media/img/)
const JP_CULTURAL_RULES = [
  {slug: 'sushi', re: /寿司|すし|鮨|刺身|さしみ|握りずし|巻きずし|回転ずし/},
  {slug: 'ramen', re: /ラーメン|らーめん|うどん|そば|蕎麦|焼きそば|麺類|カップ麺/},
  {slug: 'bento', re: /弁当|べんとう|おにぎり|おむすび|駅弁/},
  {slug: 'matcha', re: /抹茶|まっちゃ|茶道|緑茶|日本茶|お茶|煎茶|急須|茶碗/},
  {slug: 'onsen', re: /温泉|おんせん|露天風呂|銭湯|お風呂|風呂|入浴|湯船/},
  {slug: 'sakura', re: /桜|さくら|花見|はなみ|桜並木/},
  {slug: 'fuji', re: /富士山|ふじさん|富士/},
  {slug: 'shrine', re: /神社|じんじゃ|鳥居|とりい|初詣|お守り|参拝|お参り|神道|おみくじ/},
  {slug: 'temple', re: /お寺|寺院|仏教|五重塔|仏像|僧侶|参道|境内|^寺$/},
  {slug: 'kimono', re: /着物|きもの|浴衣|ゆかた|和服|わふく|振袖|帯|下駄|草履|足袋/},
  {slug: 'tatami', re: /畳|たたみ|和室|障子|しょうじ|ふすま|襖|座布団|床の間|縁側/},
  {slug: 'futon', re: /布団|ふとん|こたつ|炬燵|押し入れ|敷き布団|掛け布団/},
  {slug: 'shinkansen', re: /新幹線|しんかんせん|特急|電車|でんしゃ|山手線|改札|ホーム/},
  {slug: 'matsuri', re: /祭り|まつり|花火|盆踊り|神輿|屋台|縁日|七夕|正月|元日|初日の出/},
  {slug: 'tempura', re: /天ぷら|てんぷら|和食|定食|とんかつ|すき焼き|しゃぶしゃぶ|味噌汁|豆腐|納豆|醤油/},
  {slug: 'curry', re: /カレー|かれー/},
  {slug: 'izakaya', re: /居酒屋|いざかや|日本酒|焼き鳥|乾杯|おつまみ|清酒|燗/},
  {slug: 'kanji', re: /漢字|かんじ|書道|しょどう|習字|仮名|かな|ひらがな|カタカナ|平仮名|片仮名|毛筆|墨|硯/},
  {slug: 'origami', re: /折り紙|おりがみ|折鶴|千代紙/},
  {slug: 'bonsai', re: /盆栽|ぼんさい|生け花|華道|日本庭園|枯山水|竹林|紅葉|もみじ/}
];

const exactMap = new Map();
const stemMap = new Map();
const addTo = (map, key, item) => {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(item);
};

for (const row of enRows) {
  const [id, word, zh, , , cefrIdx, topicIdx] = row;
  if (!enAvailable.has(id)) continue;
  const entry = entryById.get(id);
  const posList = (entry?.senses || []).map(s => s.pos || '').filter(Boolean);
  const primaryParts = splitGloss(zh);
  primaryParts.forEach((p, idx) => {
    const score = (idx === 0 ? 22 : 13) + (p.length >= 2 ? 4 : 0) - cefrIdx * 0.5;
    addTo(exactMap, p, {id, word, zh, score, topicIdx, posList});
    const n = normZh(p);
    if (n && n !== p) addTo(stemMap, n, {id, word, zh, score: score - 1.5, topicIdx, posList});
  });
  for (const s of (entry?.senses || [])) {
    for (const p of splitGloss(s.zh || '')) {
      const score = 7 + (p.length >= 2 ? 3 : 0) - cefrIdx * 0.5;
      addTo(exactMap, p, {id, word, zh, score, topicIdx, posList: [s.pos || '']});
      const n = normZh(p);
      if (n && n !== p) addTo(stemMap, n, {id, word, zh, score: score - 1.5, topicIdx, posList: [s.pos || '']});
    }
  }
}

const jpPosBucket = pos => {
  if (/动词/.test(pos)) return 'v';
  if (/形容/.test(pos)) return 'adj';
  if (/副词/.test(pos)) return 'adv';
  if (/名词/.test(pos)) return 'n';
  return '';
};

const enPosMatch = (posList, jpBucket) => {
  if (!jpBucket || !posList?.length) return 0;
  const joined = posList.join(' ').toLowerCase();
  if (jpBucket === 'v' && /\bv\b|verb/.test(joined)) return 6;
  if (jpBucket === 'adj' && /\badj/.test(joined)) return 6;
  if (jpBucket === 'adv' && /\badv/.test(joined)) return 6;
  if (jpBucket === 'n' && /\bn\b|noun/.test(joined)) return 6;
  return 0;
};

const pickBest = (candidates, jpBucket) => {
  if (!candidates?.length) return null;
  let best = null;
  let bestScore = -1e9;
  for (const c of candidates) {
    const sc = c.score + enPosMatch(c.posList, jpBucket);
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  return best;
};

// Topic fallback classifier for abstract/grammatical words when no concrete word illustration matches
function inferTopic(word) {
  const txt = `${word.word} ${word.pos} ${(word.meanings || []).join(' ')}`;
  if (/学校|学习|学生|老师|考试|课|教育|大学|专业|知识|学术|读书|毕业|研究/.test(txt)) return 'education';
  if (/工作|公司|职员|社长|职场|雇|薪|工资|事业|职业|业务|会议|办公|行业|劳动/.test(txt)) return 'work';
  if (/经济|钱|圆|日元|价格|买|卖|金融|贸易|税|银行|市场|消费|商业|投资|预算|财产|收入|费用/.test(txt)) return 'economy';
  if (/政府|政治|法律|国家|选举|外交|政策|制度|权力|议会|法院|罪|行政|宪法|和平|战争|军/.test(txt)) return 'government';
  if (/医|病|药|健康|身体|痛|治疗|手术|饮食|营养|心理|睡眠|疲劳|伤|诊/.test(txt)) return 'health';
  if (/科学|实验|物理|化学|数学|生物|基因|宇宙|理论|研究|数据|原理|元素|分子|测量/.test(txt)) return 'science';
  if (/电脑|网络|技术|软件|机械|设备|电子|信息|手机|通信|能源|装置|系统|自动|数字/.test(txt)) return 'technology';
  if (/环境|污染|生态|气候|回收|节能|地球|自然保护|灾害|地震|台风|洪水/.test(txt)) return 'environment';
  if (/自然|山|海|河|花|树|鸟|动物|植物|天气|雨|雪|风|季节|太阳|月|星|森林|土地|水/.test(txt)) return 'nature';
  if (/旅行|旅游|酒店|机场|火车|电车|船|飞机|道路|地图|观光|外国|护照|出发|到达|交通/.test(txt)) return 'travel';
  if (/城市|街道|建筑|大楼|公园|车站|交通|广场|郊区|地区|乡村|社区|住所|商店/.test(txt)) return 'city';
  if (/艺术|音乐|画|电影|文学|小说|诗|戏剧|表演|设计|美|歌|舞蹈|摄影|文化|传统/.test(txt)) return 'arts';
  if (/新闻|媒体|电视|广播|报纸|杂志|出版|广告|报道|记者|节目|文章|写作/.test(txt)) return 'media';
  if (/历史|古代|时代|世纪|传统|遗产|文明|王朝|过去|近代|文物|纪念/.test(txt)) return 'history';
  if (/运动|体育|比赛|球|跑|游泳|锻炼|选手|胜|负|队|训练|健身/.test(txt)) return 'sport';
  if (/社会|人类|人口|家庭|结婚|关系|公共|市民|社区|风俗|礼仪|道德|责任|人权|团体/.test(txt)) return 'society';
  if (/高兴|悲伤|生气|害怕|爱|恨|心情|感情|感动|担心|安心|后悔|寂寞|幸福|痛苦|羡慕|喜|怒|哀|乐/.test(txt)) return 'emotion';
  if (/想|思考|认为|判断|决定|意见|想法|理由|原因|结果|目的|方法|计划|记忆|理解|意识|概念|逻辑|副词|接续|助词|叹词|连词|代词/.test(txt)) return 'thinking';
  return 'daily';
}

// 3. Load semantic overrides if present
let overrides = {};
if (fs.existsSync(semanticOverridePath)) {
  try { overrides = JSON.parse(fs.readFileSync(semanticOverridePath, 'utf8')); } catch {}
}

// 4. Load all 7,743 Japanese words
const jctx = {window: {}};
for (const lv of ['n5', 'n4', 'n3', 'n2', 'n1']) {
  vm.runInNewContext(fs.readFileSync(path.join(jpVocabDir, `data/${lv}.js`), 'utf8'), jctx);
}
const allWords = ['N5', 'N4', 'N3', 'N2', 'N1'].flatMap(lv => jctx.window.JP_VOCAB[lv] || []);

function isValidTarget(val) {
  if (!val || typeof val !== 'string') return false;
  if (val.startsWith('jp:')) return jpAvailable.has(val.slice(3));
  if (val.startsWith('topic:')) return topicAvailable.has(val.slice(6));
  return enAvailable.has(val);
}

const mapping = {};
const stats = {jpCustom: 0, override: 0, anchor: 0, exact: 0, cognate: 0, topicFallback: 0};
const unmatched = [];

for (const w of allWords) {
  let target = '';

  // 1) Custom JP cultural illustration
  const jpText = `${w.word} ${w.reading}`;
  for (const rule of JP_CULTURAL_RULES) {
    if (jpAvailable.has(rule.slug) && rule.re.test(jpText)) {
      target = `jp:${rule.slug}`;
      stats.jpCustom++;
      break;
    }
  }

  // 2) Semantic override file (LLM-verified or manual)
  if (!target && isValidTarget(overrides[w.id])) {
    target = overrides[w.id];
    stats.override++;
  }

  // 3) Core Chinese anchor (guards single-char & ultra-common N5 words)
  if (!target) {
    for (const m of (w.meanings || [])) {
      const parts = splitGloss(m);
      for (const p of parts) {
        const hit = CORE_ZH_ANCHOR[p] || CORE_ZH_ANCHOR[normZh(p)];
        if (hit && enAvailable.has(hit)) { target = hit; stats.anchor++; break; }
      }
      if (target) break;
    }
  }

  // 4) Pure function/interjection words go directly to semantic topic art instead of accidental homograph matches
  const isPureFunction = /^(感叹词|叹词|助词|接续词|连词|接尾词|接头词|代词)$/.test(w.pos || '');
  if (!target && isPureFunction && !CORE_ZH_ANCHOR[splitGloss(w.meanings?.[0] || '')[0]]) {
    target = `topic:${inferTopic(w)}`;
    stats.topicFallback++;
  }

  // 5) High-precision meaning-by-meaning exact/stem match against 7,298 EN Word Atlas illustrations
  if (!target) {
    const jpB = jpPosBucket(w.pos);
    let hit = null;
    for (const m of (w.meanings || [])) {
      const parts = splitGloss(m);
      for (const p of parts) {
        if (p.length < 2 && !CORE_ZH_ANCHOR[p]) continue; // prevent noisy 1-char false positives
        hit = pickBest(exactMap.get(p), jpB);
        if (hit) break;
      }
      if (hit) break;
      for (const p of parts) {
        const n = normZh(p);
        if (n.length < 2) continue;
        hit = pickBest(exactMap.get(n), jpB) || pickBest(stemMap.get(n), jpB);
        if (hit) break;
      }
      if (hit) break;
    }
    if (hit) { target = hit.id; stats.exact++; }
  }

  // 6) Japanese 2+ Kanji cognate check (e.g. 図書館, 電話, 音楽)
  if (!target && /^[\p{Script=Han}]{2,}$/u.test(w.word)) {
    const jpB = jpPosBucket(w.pos);
    const hit = pickBest(exactMap.get(w.word), jpB) || pickBest(stemMap.get(w.word), jpB);
    if (hit) { target = hit.id; stats.cognate++; }
  }

  // 7) Fallback to 19 thematic gouache artworks
  if (!target) {
    const topic = inferTopic(w);
    target = `topic:${topicAvailable.has(topic) ? topic : 'daily'}`;
    stats.topicFallback++;
    unmatched.push({id: w.id, level: w.level, word: w.word, reading: w.reading, pos: w.pos, meanings: (w.meanings || []).slice(0, 3), fallback: target});
  }

  mapping[w.id] = target;
}

if (dumpUnmatchedPath) {
  fs.mkdirSync(path.dirname(dumpUnmatchedPath), {recursive: true});
  fs.writeFileSync(dumpUnmatchedPath, JSON.stringify({
    enIds: [...enAvailable].sort(),
    topics: [...topicAvailable].sort(),
    unmatched
  }, null, 2));
}

const outPath = path.join(jpVocabDir, 'data/images.js');
const header = '// 由 scripts/build-jp-vocab-images.mjs 生成：标日 N5–N1 词汇离线插画索引（复用本地水粉插画 + 日语专属文化插画 + 主题插画）。\n';
fs.writeFileSync(outPath, `${header}window.JP_VOCAB_IMAGES = ${JSON.stringify(mapping)};\n`);

console.log(JSON.stringify({
  total: allWords.length,
  jpCustomFiles: jpAvailable.size,
  stats,
  specificIllustrationPct: (((allWords.length - stats.topicFallback) / allWords.length) * 100).toFixed(1) + '%',
  unmatchedCount: unmatched.length,
  bytes: fs.statSync(outPath).size
}, null, 2));
