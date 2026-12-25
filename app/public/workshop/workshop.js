(() => {
  'use strict';

  const LEGACY_STAGE_KEYS = ['spine', 'damage', 'rebuild', 'transform', 'interrogate'];
  const REVIEW_DAYS = [1, 3, 7, 14, 30];

  const RANKS = [
    {minStars: 0, icon: '🌱', title: '见习牌手'},
    {minStars: 6, icon: '🃏', title: '词块法师'},
    {minStars: 18, icon: '🛡️', title: '尖塔骑士'},
    {minStars: 40, icon: '⚡', title: '奥术宗师'},
    {minStars: 80, icon: '🔥', title: '传说统帅'},
    {minStars: 140, icon: '👑', title: ''}
  ];

  const BOSS_THEMES = [
    {re: /puma|cat|lion|tiger|animal|dog|bear|wolf|monkey|動物|パンダ|猫|犬|ペット/i, icon: '🐆', name: '暗影猛兽王', color: '#c96f2d', taunt: '敢踏入森林牌桌？亮出你的词块！'},
    {re: /sea|ship|titanic|island|ocean|water|swim|boat|harbour|海|船|島|水|津波|高瀬舟/i, icon: '🐙', name: '深海触手领主', color: '#2b7a8c', taunt: '惊涛之下，残缺的语法终将沉没！'},
    {re: /clock|time|thirteen|midnight|hour|year|history|ancient|fossil|時|歴史|昔|懐かしい|久しぶり/i, icon: '🕰️', name: '时之沙守卫', color: '#8f69cc', taunt: '指针转动，你的手牌能跟上时间吗？'},
    {re: /ghost|dead|murder|crime|thief|police|smash|guilty|jail|prison|事件|警察|泥棒|地震|夜/i, icon: '👻', name: '迷案幽灵王', color: '#5c72a8', taunt: '真相藏在牌组深处，找得出吗？'},
    {re: /fly|plane|bird|sky|balloon|rocket|space|moon|star|mountain|alps|飛行機|空|山|鳥|星|銀河|スカイツリー|富士/i, icon: '🐉', name: '风暴赤龙', color: '#c94c4c', taunt: '用你的语序风暴击穿我的龙鳞！'},
    {re: /spider|insect|bee|ant|snake|bug|rat|mouse|虫|蛇|インフルエンザ|発熱/i, icon: '🕷️', name: '剧毒织网蛛皇', color: '#9c4274', taunt: '小心我塞进你手牌里的伪词陷阱！'},
    {re: /money|gold|bank|diamond|treasure|rich|fortune|coin|pay|buy|お金|銀行|円|買|売り込み|求人|就職/i, icon: '🐲', name: '贪婪黄金龙', color: '#c48a1c', taunt: '想赢走金币？打出剧情共鸣给我看！'},
    {re: /goddess|monastery|temple|palace|king|queen|prince|castle|寺|神社|城|塔|着物|七五三/i, icon: '🗿', name: '远古石像魔', color: '#787e66', taunt: '千年长句的威压，你能挡住几回合？'}
  ];

  const FALLBACK_BOSSES = [
    {icon: '🐉', name: '句法赤龙', color: '#c94c4c', taunt: '用精准词块击碎我的鳞甲！'},
    {icon: '🐆', name: '迷雾猎豹', color: '#c96f2d', taunt: '别被伪词骗了，听清原声再出牌！'},
    {icon: '🕰️', name: '发条先知', color: '#8f69cc', taunt: '你的法力值够破除我的护甲吗？'},
    {icon: '👻', name: '遗忘幽灵', color: '#5c72a8', taunt: '合上课文后，这些词块你还认识吗？'},
    {icon: '🗿', name: '符文巨像', color: '#6b7e76', taunt: '准备好承受下一回合的重击吧！'}
  ];

  const RELICS = [
    {id: 'mana', icon: '💎', name: '蓝宝石之心', desc: '每回合最大法力 +1（立刻 +1 💎），连招更丝滑！'},
    {id: 'ink', icon: '⚔️', name: '共鸣圣典', desc: '每次「🌟 剧情共鸣」伤害额外 +45%，极速秒杀 Boss！'},
    {id: 'wall', icon: '🛡️', name: '铁壁文法', desc: '每回合开始自动获得 +8 护甲，稳如泰山！'},
    {id: 'quill', icon: '🃏', name: '预言羽毛', desc: '每次打出共鸣牌额外抽 1 张牌，且本局金币 ×2！'}
  ];

  const POTIONS = {
    clarify: {id: 'clarify', icon: '🧪', name: '洞察药水', desc: '0费：烧毁1张伪词干扰牌 + 播放原声 + 驱散迷雾'},
    mana: {id: 'mana', icon: '⚡', name: '魔力药水', desc: '0费：立刻回复 +2 💎 法力'},
    rage: {id: 'rage', icon: '🔥', name: '狂暴药水', desc: '0费：立刻进入 2 回合 1.65× 暴走状态！'}
  };

  const SHOP_UPGRADES = [
    {id: 'start_mana', icon: '💎', name: '开局魔泉', cost: 120, desc: '所有牌局第 1 回合额外 +1 💎 法力，开局即可连招'},
    {id: 'potion_belt', icon: '🧪', name: '炼金腰带扩容', cost: 100, desc: '每局开局自带全部 3 瓶满载药水（原 2 瓶）'},
    {id: 'blade', icon: '⚔️', name: '语法锋刃', cost: 150, desc: '所有剧情共鸣牌基础伤害永久 +6'},
    {id: 'aegis', icon: '🛡️', name: '守护圣盾', cost: 120, desc: '每局开局自动获得 +12 🛡️ 护甲'},
    {id: 'fever_core', icon: '🔥', name: '狂热充能核', cost: 180, desc: '暴走充能速度 +35%，更快进入 1.65× 暴走模式'},
    {id: 'blind_master', icon: '🎓', name: '盲拼大师印', cost: 160, desc: '键盘盲拼暴击倍率从 1.5× 提升至 1.8×！'}
  ];

  const ACHIEVEMENTS = [
    {id: 'first_blood', icon: '🗡️', title: '首战告捷', desc: '在 3D 牌桌击败任意 1 个课文 Boss', check: m => m.cleared >= 1},
    {id: 'combo_6', icon: '🔥', title: '共鸣大师', desc: '单局达成 6 次以上连续共鸣', check: m => m.bestCombo >= 6},
    {id: 'no_damage', icon: '🛡️', title: '金身不破', desc: '满血无伤击败任意 Boss', check: m => m.perfectWins >= 1},
    {id: 's_rank', icon: '⚡', title: 'S 级牌王', desc: '获得任意 1 次 S 级讨伐评价', check: m => m.sRanks >= 1},
    {id: 'fever_3', icon: '💥', title: '奥术暴走', desc: '累计触发 3 次暴走模式', check: m => m.feverCount >= 3},
    {id: 'endless_300', icon: '♾️', title: '尖塔勇者', desc: '无尽尖塔模式突破 300 分', check: m => m.bestEndless >= 300},
    {id: 'blitz_400', icon: '⚡', title: '顺风耳闪电手', desc: '60 秒听音快打模式突破 400 分', check: m => m.bestBlitz >= 400},
    {id: 'gauntlet_win', icon: '🏰', title: '尖塔征服者', desc: '通关任意 1 次 5 层肉鸽尖塔远征', check: m => m.gauntletClears >= 1},
    {id: 'bug_hunter', icon: '🔎', title: '语法纠错官', desc: '累计成功打出 3 次「语法捉虫」并眩晕 Boss', check: m => m.bugFixes >= 3},
    {id: 'shop_2', icon: '🏪', title: '圣物收藏家', desc: '在圣物商店购买至少 2 件永久强化', check: m => m.upgradesCount >= 2},
    {id: 'clear_5', icon: '📚', title: '五课征服者', desc: '本册累计击败 5 个 Boss', check: m => m.cleared >= 5},
    {id: 'clear_15', icon: '👑', title: '牌桌传奇', desc: '本册累计击败 15 个 Boss', check: m => m.cleared >= 15}
  ];

  const DIFFICULTIES = {
    easy: {id: 'easy', icon: '🌱', label: '轻松', decoyCount: 1, showZh: true, arcaneTraps: 0, arcaneTarget: 5, bossHp: 145, dmgScale: 0.9, blindDefault: false, coinMult: 1},
    normal: {id: 'normal', icon: '⚔️', label: '进阶', decoyCount: 2, showZh: false, arcaneTraps: 1, arcaneTarget: 8, bossHp: 180, dmgScale: 1.0, blindDefault: false, coinMult: 1.25},
    hard: {id: 'hard', icon: '🔥', label: '硬核盲拼', decoyCount: 2, showZh: false, arcaneTraps: 2, arcaneTarget: 10, bossHp: 215, dmgScale: 1.22, blindDefault: true, coinMult: 1.6}
  };

  const PROFILES = {
    en: {
      code: 'en', questionLang: 'en', name: '英文', speech: 'en-US', voice: '原句美音', brand: 'NCE Spire 3D', king: '新概念牌王',
      sep: '. ', join: ' ', unit: '词', hint: '首字母线索', trapHint: '留意时态、语态与介词搭配', exportPrefix: 'nce',
      typeLabel: {connective: '逻辑连接', chunk: '核心词块', verb: '动词形式', clause: '从句结构'}
    },
    ja: {
      code: 'ja', questionLang: 'zh-CN', name: '日语', speech: 'ja-JP', voice: '原句朗读', brand: '标日 Spire 3D', king: '标日牌王',
      sep: ' · ', join: '', unit: '字', hint: '首字线索', trapHint: '留意助词、活用与接续', exportPrefix: 'jp',
      typeLabel: {connective: '接续表达', chunk: '核心词块', verb: '活用形式', clause: '句法结构', usage: '语气表达'}
    }
  };
  let P = PROFILES.en;

  const CONNECTIVE_TRAPS = {
    when: ['unless', 'although', 'before', 'until'],
    while: ['unless', 'until', 'because', 'therefore'],
    however: ['therefore', 'moreover', 'otherwise', 'meanwhile'],
    therefore: ['however', 'otherwise', 'although', 'nevertheless'],
    although: ['because', 'unless', 'therefore', 'until'],
    though: ['because', 'unless', 'therefore', 'until'],
    because: ['although', 'unless', 'until', 'whereas'],
    for: ['yet', 'nor', 'so', 'unless'],
    unless: ['if', 'although', 'because', 'until'],
    until: ['unless', 'since', 'although', 'while'],
    till: ['unless', 'since', 'although', 'while'],
    since: ['until', 'unless', 'although', 'before'],
    if: ['unless', 'although', 'until', 'whereas'],
    but: ['so', 'for', 'unless', 'or'],
    so: ['yet', 'for', 'although', 'nor'],
    yet: ['so', 'therefore', 'because', 'if'],
    and: ['but', 'or', 'yet', 'nor'],
    or: ['nor', 'yet', 'so', 'for'],
    before: ['after', 'until', 'unless', 'since'],
    after: ['before', 'until', 'unless', 'while'],
    as: ['unless', 'until', 'than', 'though'],
    than: ['then', 'that', 'as', 'from'],
    where: ['which', 'when', 'what', 'whose'],
    which: ['where', 'what', 'who', 'whose'],
    who: ['which', 'whom', 'whose', 'what'],
    whose: ['who', 'which', 'whom', 'where'],
    that: ['what', 'which', 'where', 'whose'],
    what: ['that', 'which', 'how', 'who'],
    nevertheless: ['consequently', 'furthermore', 'otherwise', 'likewise'],
    nonetheless: ['consequently', 'furthermore', 'otherwise', 'likewise'],
    moreover: ['however', 'otherwise', 'instead', 'nevertheless'],
    furthermore: ['however', 'otherwise', 'instead', 'nevertheless'],
    otherwise: ['moreover', 'therefore', 'meanwhile', 'however'],
    instead: ['besides', 'therefore', 'meanwhile', 'furthermore'],
    meanwhile: ['otherwise', 'therefore', 'nonetheless', 'instead']
  };

  const IRREG_PAST = {
    went: ['go', 'gone', 'going'], saw: ['see', 'seen', 'seeing'], took: ['take', 'taken', 'taking'],
    came: ['come', 'come', 'coming'], got: ['get', 'got', 'getting'], felt: ['feel', 'felt', 'feeling'],
    found: ['find', 'found', 'finding'], left: ['leave', 'left', 'leaving'], sat: ['sit', 'sat', 'sitting'],
    ran: ['run', 'run', 'running'], heard: ['hear', 'heard', 'hearing'], knew: ['know', 'known', 'knowing'],
    told: ['tell', 'told', 'telling'], said: ['say', 'said', 'saying'], made: ['make', 'made', 'making'],
    gave: ['give', 'given', 'giving'], kept: ['keep', 'kept', 'keeping'], began: ['begin', 'begun', 'beginning'],
    spoke: ['speak', 'spoken', 'speaking'], wrote: ['write', 'written', 'writing'], broke: ['break', 'broken', 'breaking'],
    caught: ['catch', 'caught', 'catching'], bought: ['buy', 'bought', 'buying'], brought: ['bring', 'brought', 'bringing'],
    thought: ['think', 'thought', 'thinking'], stood: ['stand', 'stood', 'standing'], held: ['hold', 'held', 'holding'],
    met: ['meet', 'met', 'meeting'], paid: ['pay', 'paid', 'paying'], sent: ['send', 'sent', 'sending'],
    spent: ['spend', 'spent', 'spending'], won: ['win', 'won', 'winning'], lost: ['lose', 'lost', 'losing'],
    fell: ['fall', 'fallen', 'falling'], flew: ['fly', 'flown', 'flying'], grew: ['grow', 'grown', 'growing'],
    drove: ['drive', 'driven', 'driving'], chose: ['choose', 'chosen', 'choosing'], drank: ['drink', 'drunk', 'drinking'],
    ate: ['eat', 'eaten', 'eating'], forgot: ['forget', 'forgotten', 'forgetting'], hid: ['hide', 'hidden', 'hiding'],
    lay: ['lie', 'lain', 'lying'], rose: ['rise', 'risen', 'rising'], sang: ['sing', 'sung', 'singing'],
    sank: ['sink', 'sunk', 'sinking'], swam: ['swim', 'swum', 'swimming'], threw: ['throw', 'thrown', 'throwing'],
    wore: ['wear', 'worn', 'wearing'], woke: ['wake', 'woken', 'waking']
  };

  const PREP_SWAPS = {
    at: ['for', 'into', 'on', 'after'],
    in: ['on', 'at', 'into', 'by'],
    on: ['in', 'at', 'over', 'upon'],
    to: ['for', 'at', 'on', 'with'],
    for: ['to', 'at', 'of', 'with'],
    of: ['for', 'from', 'to', 'with'],
    from: ['of', 'by', 'with', 'into'],
    with: ['by', 'for', 'to', 'about'],
    by: ['with', 'from', 'at', 'for'],
    round: ['out', 'down', 'over', 'up'],
    around: ['out', 'down', 'over', 'up'],
    out: ['up', 'off', 'down', 'over'],
    up: ['out', 'down', 'off', 'over'],
    down: ['up', 'out', 'off', 'over'],
    off: ['out', 'away', 'down', 'up'],
    over: ['out', 'up', 'down', 'off'],
    into: ['in', 'onto', 'through', 'at'],
    about: ['for', 'with', 'over', 'at'],
    after: ['for', 'into', 'at', 'over'],
    away: ['off', 'out', 'back', 'down'],
    back: ['away', 'out', 'down', 'off'],
    through: ['across', 'over', 'into', 'along'],
    front: ['spite', 'charge', 'case', 'favour'],
    large: ['least', 'once', 'last', 'first']
  };

  const ADJ_TRAP_PAIRS = {
    interesting: ['interested', 'interestingly'], interested: ['interesting', 'interestingly'],
    exciting: ['excited', 'excitedly'], excited: ['exciting', 'excitedly'],
    frightening: ['frightened', 'frighten'], frightened: ['frightening', 'frighten'],
    surprising: ['surprised', 'surprisingly'], surprised: ['surprising', 'surprisingly'],
    boring: ['bored', 'boredom'], bored: ['boring', 'boredom'],
    annoying: ['annoyed', 'annoyance'], annoyed: ['annoying', 'annoyance'],
    tiring: ['tired', 'tiredly'], tired: ['tiring', 'tiredly'],
    amazing: ['amazed', 'amazingly'], amazed: ['amazing', 'amazingly'],
    convincing: ['convinced', 'convince'], convinced: ['convincing', 'convince'],
    disappointing: ['disappointed', 'disappointment'], disappointed: ['disappointing', 'disappointment'],
    worrying: ['worried', 'worry'], worried: ['worrying', 'worry'],
    angry: ['angrily', 'anger'], angrily: ['angry', 'anger'],
    loud: ['loudly', 'aloud'], loudly: ['loud', 'aloud'],
    rude: ['rudely', 'rudeness'], rudely: ['rude', 'rudeness'],
    serious: ['seriously', 'seriousness'], seriously: ['serious', 'seriousness'],
    seat: ['sit', 'chair', 'place'], sit: ['seat', 'sat', 'sitting'],
    private: ['privately', 'privacy'], privately: ['private', 'privacy'],
    quiet: ['quietly', 'quite'], quietly: ['quiet', 'quite']
  };

  const FALLBACK_DECOYS = {
    en: [
      'in the end', 'at the same time', 'by mistake', 'on the way',
      'however', 'although', 'therefore', 'meanwhile',
      'had been taken', 'was found', 'turned out', 'took place',
      'in front of', 'at once', 'as a result', 'even though'
    ],
    ja: [
      'それから', 'でも', 'ですから', 'ところが', 'について', 'によって', 'のために', 'かもしれません',
      'ています', 'ていました', 'ませんでした', 'でしょう', 'までに', 'ばかり', 'ながら', 'ようです'
    ]
  };

  // Japanese gaps are swapped at particles and at the polite/plain ending, the two places learners actually slip.
  const JA_PARTICLE_SWAPS = {
    から: ['まで', 'より', 'ので'], まで: ['から', 'までに'], より: ['から', 'ほど'], ので: ['のに', 'から'], のに: ['ので', 'けど'],
    けど: ['から', 'ので'], は: ['が', 'を', 'も'], が: ['は', 'を', 'に'], を: ['が', 'に', 'で'], に: ['で', 'へ', 'を'],
    で: ['に', 'を', 'が'], へ: ['に', 'を'], と: ['や', 'に', 'も'], も: ['は', 'が'], の: ['が', 'に'], や: ['と', 'も']
  };
  const JA_PARTICLES = Object.keys(JA_PARTICLE_SWAPS).sort((a, b) => b.length - a.length);
  const JA_ENDING_SWAPS = [
    ['ませんでした', ['ました', 'ません']], ['ていました', ['ています', 'ていません']], ['ています', ['ていました', 'てあります']],
    ['ました', ['ます', 'ませんでした', 'ましょう']], ['ません', ['ます', 'ませんでした']], ['ましょう', ['ます', 'ませんか']],
    ['ます', ['ました', 'ません', 'ましょう']], ['でした', ['です', 'ではありません']], ['です', ['でした', 'ではありません']],
    ['ている', ['ていた', 'てある']], ['ていた', ['ている', 'てあった']], ['なかった', ['ない', 'かった']], ['くない', ['い', 'かった']],
    ['かった', ['い', 'くなかった']], ['たい', ['たくない', 'たかった']], ['ない', ['なかった', 'ます']], ['だった', ['だ', 'です']]
  ];

  let ctx;
  let state = {lessons: {}, meta: defaultMeta()};
  let storageAvailable = true;
  let audioCtx = null;
  let indexTab = 'map';
  let indexFilter = 'all';
  let fullscreenFocus = false;

  const cardAudio = document.createElement('audio');
  cardAudio.preload = 'none';

  let session = null;
  let dragState = null;
  let blitzSession = null;
  let blitzTimer = null;
  let gauntletRun = null;
  let H = '#workshop';

  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));

  function defaultMeta() {
    return {
      sound: true, difficulty: 'normal', xp: 0, coins: 0, bestCombo: 0, bestEndless: 0,
      bestBlitz: 0, gauntletClears: 0, bugFixes: 0, upgrades: [],
      perfectWins: 0, sRanks: 0, feverCount: 0, lastLesson: ''
    };
  }

  function hasUpgrade(id) {
    return Array.isArray(state.meta?.upgrades) && state.meta.upgrades.includes(id);
  }

  function currentDifficulty() {
    return DIFFICULTIES[state.meta?.difficulty] || DIFFICULTIES.normal;
  }

  function bookKey() { return ctx.bookKey ?? ctx.book.volume; }
  function storageKey() { return ctx.storageKey || `nce-workshop-v1-book-${ctx.book.volume}`; }
  function artBase() { return ctx.artBase; }
  function rankTitle(rank) { return rank.title || P.king; }
  function sentText(sentence) { return sentence?.english ?? sentence?.japanese ?? ''; }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey()) || '{}');
      if (parsed && typeof parsed === 'object' && parsed.lessons && typeof parsed.lessons === 'object') {
        parsed.meta = {...defaultMeta(), ...(parsed.meta || {})};
        return parsed;
      }
    } catch { storageAvailable = false; }
    return {lessons: {}, meta: defaultMeta()};
  }

  function saveState() {
    if (!storageAvailable) return;
    try { localStorage.setItem(storageKey(), JSON.stringify(state)); }
    catch {
      storageAvailable = false;
      document.querySelectorAll('[data-workshop-storage]').forEach(n => { n.textContent = '当前浏览器无法保存记录。'; });
    }
  }

  function ensureLesson(id) {
    state.lessons ||= {};
    state.meta ||= defaultMeta();
    const cur = state.lessons[id] || {};
    const merged = {
      ...cur,
      completed: {...(cur.completed || {})},
      review: {step: null, due: '', ...(cur.review || {})},
      arcade: {bestStars: 0, bestRank: '', bestAccuracy: 0, bestCombo: 0, runs: 0, lastPlayed: '', ...(cur.arcade || {})}
    };
    state.lessons[id] = merged;
    return merged;
  }

  function dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function addDays(date, days) { const c = new Date(date.getTime()); c.setDate(c.getDate() + days); return dateKey(c); }
  function today() { return dateKey(new Date()); }
  function normalize(text) {
    if (P.code === 'ja') return String(text ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
    return String(text ?? '').toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/(^| )'+|'+(?= |$)/g, '$1').replace(/\s+/g, ' ').trim();
  }

  // Bunsetsu-like chunks: a new chunk starts where kanji/katakana/digits follow hiragana, or after 、.
  function jaChunks(text) {
    const out = [];
    let cur = '';
    let prevHira = false;
    for (const ch of String(text || '').trim()) {
      if (/\s/.test(ch)) { if (cur) out.push(cur); cur = ''; prevHira = false; continue; }
      const punct = /[\p{P}\p{S}]/u.test(ch) && ch !== 'ー';
      const opening = /[「『（(【〈《“]/.test(ch);
      const hira = ch === 'ー' ? prevHira : /\p{Script=Hiragana}/u.test(ch);
      if (cur && (opening || (!punct && !hira && prevHira))) { out.push(cur); cur = ''; }
      cur += ch;
      if (/[、，,]/.test(ch)) { out.push(cur); cur = ''; prevHira = false; continue; }
      if (!punct) prevHira = hira;
    }
    if (cur) out.push(cur);
    return out;
  }

  function textUnits(text) {
    return P.code === 'ja' ? jaChunks(text) : String(text || '').trim().split(/\s+/).filter(Boolean);
  }

  // Size of an answer in "words": Japanese has no spaces, so three characters count as one unit.
  function answerUnits(answer) {
    if (P.code === 'ja') return Math.max(1, Math.ceil(normalize(answer).length / 3));
    return String(answer || '').trim().split(/\s+/).filter(Boolean).length;
  }

  function jaVariants(text) {
    const src = String(text || '');
    const tail = src.match(/(?:(?<=ます|ません|ました|ましょう|です|でした)か)?[。！？!?、]*$/)[0];
    const body = src.slice(0, src.length - tail.length);
    const out = [];
    for (const [ending, swaps] of JA_ENDING_SWAPS) {
      if (body.endsWith(ending) && body.length > ending.length) {
        for (const swap of swaps) out.push(body.slice(0, -ending.length) + swap + tail);
        break;
      }
    }
    if (JA_PARTICLE_SWAPS[body]) for (const swap of JA_PARTICLE_SWAPS[body]) out.push(swap + tail);
    // Particles only count after a non-hiragana character (時に, 森さんは won't match inside はい or ありがとう).
    for (let i = body.length - 1; i > 0; i -= 1) {
      if (/\p{Script=Hiragana}/u.test(body[i - 1]) && !/さん|くん|ちゃん|たち/.test(body.slice(Math.max(0, i - 3), i))) continue;
      const particle = JA_PARTICLES.find(p => body.startsWith(p, i));
      if (!particle) continue;
      for (const swap of JA_PARTICLE_SWAPS[particle].slice(0, 2)) out.push(body.slice(0, i) + swap + body.slice(i + particle.length) + tail);
      if (out.length >= 6) break;
    }
    return out;
  }

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function seededShuffle(list, seedStr) {
    const arr = [...list];
    let s = hashSeed(seedStr) || 1;
    for (let i = arr.length - 1; i > 0; i -= 1) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = s % (i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function artPath(file) {
    return `${artBase()}${file}`;
  }

  function bossArtFile(icon = '') {
    if (/🐆|🦁/.test(icon)) return 'boss-beast.jpg';
    if (/🐉|🐲|🦅/.test(icon)) return 'boss-dragon.jpg';
    if (/🐙|🕷️/.test(icon)) return 'boss-kraken.jpg';
    if (/🕰️/.test(icon)) return 'boss-clock.jpg';
    if (/👻|🧙/.test(icon)) return 'boss-ghost.jpg';
    return 'boss-golem.jpg';
  }

  function boardArtFile(title = '', icon = '') {
    const th = window.NCEWorkshop3D?.resolveTheme?.(title, icon) || 'ancient';
    return `table-${th}.jpg`;
  }

  function bossForLesson(lesson) {
    const title = String(lesson?.title || '');
    for (const t of BOSS_THEMES) { if (t.re.test(title)) return {...t, id: lesson.id, art: artPath(bossArtFile(t.icon))}; }
    const idx = hashSeed(`${bookKey()}-${lesson?.id || 'L01'}`) % FALLBACK_BOSSES.length;
    const fb = FALLBACK_BOSSES[idx];
    return {...fb, id: lesson?.id || 'L01', art: artPath(bossArtFile(fb.icon))};
  }

  function lessonStars(id) {
    const rec = state.lessons?.[id];
    if (!rec) return 0;
    if (rec.arcade?.bestStars) return Math.min(3, Number(rec.arcade.bestStars));
    const n = LEGACY_STAGE_KEYS.filter(k => rec.completed?.[k]).length;
    return n >= 5 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0;
  }

  function isLessonCleared(id) {
    const rec = state.lessons?.[id];
    return Boolean(rec && (rec.arcade?.runs > 0 || LEGACY_STAGE_KEYS.every(k => rec.completed?.[k])));
  }

  function bookStats() {
    let totalStars = 0, cleared = 0, dueCount = 0;
    const nowKey = today();
    for (const lesson of ctx.catalog) {
      totalStars += lessonStars(lesson.id);
      if (isLessonCleared(lesson.id)) cleared += 1;
      const due = state.lessons?.[lesson.id]?.review?.due;
      if (due && due <= nowKey) dueCount += 1;
    }
    const maxStars = ctx.catalog.length * 3;
    const xp = Math.max(Number(state.meta?.xp || 0), totalStars * 40);
    const coins = Number(state.meta?.coins || 0);
    const metaMetrics = {
      cleared,
      bestCombo: Number(state.meta?.bestCombo || 0),
      bestEndless: Number(state.meta?.bestEndless || 0),
      bestBlitz: Number(state.meta?.bestBlitz || 0),
      gauntletClears: Number(state.meta?.gauntletClears || 0),
      bugFixes: Number(state.meta?.bugFixes || 0),
      upgradesCount: Array.isArray(state.meta?.upgrades) ? state.meta.upgrades.length : 0,
      perfectWins: Number(state.meta?.perfectWins || 0),
      sRanks: Number(state.meta?.sRanks || 0),
      feverCount: Number(state.meta?.feverCount || 0)
    };
    const unlockedAch = ACHIEVEMENTS.filter(a => a.check(metaMetrics)).length;
    let rank = RANKS[0];
    for (const r of RANKS) { if (totalStars >= r.minStars) rank = r; }
    const nextRank = RANKS.find(r => r.minStars > totalStars) || null;
    return {totalStars, maxStars, cleared, dueCount, xp, coins, rank, nextRank, unlockedAch, metaMetrics};
  }

  function starsHTML(count, max = 3) {
    let out = '';
    for (let i = 1; i <= max; i += 1) out += `<span class="ws-star${i <= count ? ' lit' : ''}" aria-hidden="true">${i <= count ? '★' : '☆'}</span>`;
    return `<span class="ws-stars" aria-label="${count}/${max} 星">${out}</span>`;
  }

  // --- Synth SFX ---
  function playSfx(type, combo = 0) {
    if (state.meta?.sound === false) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      audioCtx ||= new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const tone = (freq, start, dur, peak = 0.08, wave = 'sine') => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(peak, now + start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(now + start); osc.stop(now + start + dur + 0.02);
      };
      if (type === 'card') { tone(440, 0, 0.05, 0.04, 'triangle'); tone(660, 0.03, 0.06, 0.04, 'sine'); }
      else if (type === 'resonance') {
        const b = Math.min(combo, 10) * 30;
        tone(560 + b, 0, 0.08, 0.075, 'triangle');
        tone(840 + b, 0.06, 0.10, 0.08, 'sine');
        tone(1120 + b, 0.12, 0.22, 0.085, 'sine');
      } else if (type === 'shield') { tone(390, 0, 0.09, 0.065, 'sine'); tone(585, 0.06, 0.15, 0.07, 'sine'); }
      else if (type === 'miss') { tone(195, 0, 0.12, 0.075, 'sawtooth'); tone(145, 0.08, 0.16, 0.065, 'triangle'); }
      else if (type === 'turn') { tone(330, 0, 0.07, 0.05, 'triangle'); tone(440, 0.06, 0.09, 0.05, 'triangle'); }
      else if (type === 'ko') {
        tone(523, 0, 0.1, 0.08, 'triangle'); tone(659, 0.09, 0.1, 0.08, 'triangle');
        tone(784, 0.18, 0.12, 0.085, 'triangle'); tone(1046, 0.28, 0.42, 0.1, 'sine');
      }
    } catch {}
  }

  function burstConfetti(host, count = 28) {
    if (!host || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const wrap = document.createElement('div');
    wrap.className = 'ws-confetti';
    wrap.setAttribute('aria-hidden', 'true');
    const colors = ['#2b7a6b', '#f0a52b', '#4d82c4', '#e04f5f', '#9b67d9', '#38b27b'];
    for (let i = 0; i < count; i += 1) {
      const p = document.createElement('span');
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const d = 60 + Math.random() * 105;
      p.style.setProperty('--dx', `${Math.round(Math.cos(a) * d)}px`);
      p.style.setProperty('--dy', `${Math.round(Math.sin(a) * d - 34)}px`);
      p.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 400)}deg`);
      p.style.background = colors[i % colors.length];
      wrap.append(p);
    }
    host.append(wrap);
    setTimeout(() => wrap.remove(), 1100);
  }

  // --- Real Sentence MP3 Audio ---
  function audioPathFor(sentence) {
    return sentence?.id ? ctx.audioFor(sentence) : null;
  }

  function stopCardAudio() {
    try { cardAudio.pause(); cardAudio.currentTime = 0; } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
  }

  function playSentenceAudio(sentence, rate = 1) {
    if (!sentence) return;
    stopCardAudio();
    const path = audioPathFor(sentence);
    if (path) {
      try {
        cardAudio.src = path;
        cardAudio.playbackRate = rate;
        cardAudio.onerror = () => speakFallback(sentText(sentence), rate);
        const p = cardAudio.play();
        if (p?.catch) p.catch(err => { if (err?.name !== 'AbortError') speakFallback(sentText(sentence), rate); });
        return;
      } catch {}
    }
    speakFallback(sentText(sentence), rate);
  }

  function speakFallback(text, rate = 1) {
    if (!text || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = P.speech; u.rate = rate;
      window.speechSynthesis.speak(u);
    } catch {}
  }

  // --- Text / Story Beat / Card Builders ---
  function locateSubstring(text, answer, occurrence = 0) {
    let from = 0;
    for (let i = 0; i <= occurrence; i += 1) {
      const idx = text.indexOf(answer, from);
      if (idx < 0) return null;
      if (i === occurrence) return {start: idx, end: idx + answer.length};
      from = idx + answer.length;
    }
    return null;
  }

  function matchCase(source, target) {
    if (!source || !target) return target;
    if (/^[A-Z]/.test(source)) return target[0].toUpperCase() + target.slice(1);
    return target[0].toLowerCase() + target.slice(1);
  }

  function maskAnswerHint(answer) {
    if (P.code === 'ja') {
      const chars = [...String(answer || '').trim()];
      return `${chars[0] || ''}${'○'.repeat(Math.min(10, Math.max(0, chars.length - 1)))}（${chars.length} 字）`;
    }
    const words = String(answer || '').trim().split(/\s+/).filter(Boolean);
    const masked = words.map(w => (w.length <= 2 ? `${w[0]}_` : `${w[0]}${'_'.repeat(Math.min(7, w.length - 1))}`)).join(' ');
    return `${masked}（${words.length} 词）`;
  }

  function splitSentenceToTiles(text, targetOverride = 0) {
    if (P.code === 'ja') {
      const tiles = jaChunks(text);
      const target = Math.max(2, targetOverride || 6);
      // Merge the shortest neighbouring pair until the tray fits the difficulty's tile budget.
      while (tiles.length > target) {
        let best = 0;
        for (let i = 1; i < tiles.length - 1; i += 1) if (tiles[i].length + tiles[i + 1].length < tiles[best].length + tiles[best + 1].length) best = i;
        tiles.splice(best, 2, tiles[best] + tiles[best + 1]);
      }
      return tiles;
    }
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (words.length <= 6) return words;
    const breakBefore = new Set(['that', 'which', 'when', 'where', 'who', 'whose', 'and', 'but', 'or', 'because', 'if', 'although', 'while', 'to', 'into', 'from', 'with', 'without', 'for', 'of', 'at', 'by', 'on', 'in', 'as', 'than', 'was', 'were', 'had', 'have', 'has', 'is', 'are', 'not']);
    const targetTiles = targetOverride || (words.length >= 16 ? 8 : words.length >= 10 ? 7 : 6);
    if (targetTiles >= words.length) return words;
    const idealLen = Math.max(1, Math.round(words.length / targetTiles));
    const tiles = [];
    let cur = [];
    for (let i = 0; i < words.length; i += 1) {
      const w = words[i];
      const clean = w.toLowerCase().replace(/[^a-z]/g, '');
      const rem = words.length - i;
      const minLen = idealLen <= 1 ? 1 : 2;
      if (cur.length >= minLen && rem >= 1 && (cur.length >= idealLen + 1 || (cur.length >= idealLen && (breakBefore.has(clean) || /[,;:]$/.test(cur[cur.length - 1]))))) {
        tiles.push(cur.join(' ')); cur = [w];
      } else cur.push(w);
    }
    if (cur.length) {
      if (cur.length === 1 && tiles.length && idealLen >= 2 && tiles.length >= targetTiles) tiles[tiles.length - 1] += ` ${cur[0]}`;
      else tiles.push(cur.join(' '));
    }
    return tiles;
  }

  // Generate grammatically plausible trap tiles for Arcane Tile-Forge!
  function makeArcaneTraps(tiles, count, seed) {
    if (!count || !tiles.length) return [];
    const existing = new Set(tiles.map(normalize));
    const cands = [];
    const push = txt => {
      const clean = String(txt || '').trim();
      const norm = normalize(clean);
      if (clean && norm && !existing.has(norm)) { existing.add(norm); cands.push(clean); }
    };
    if (P.code === 'ja') {
      for (const tile of seededShuffle(tiles, `${seed}-tr`)) {
        for (const variant of jaVariants(tile).slice(0, 2)) push(variant);
        if (cands.length >= count * 2) break;
      }
      for (const fb of seededShuffle(['は', 'が', 'を', 'に', 'で', 'ました', 'ません'], `${seed}-trfb`)) {
        if (cands.length >= count) break;
        push(fb);
      }
      return seededShuffle(cands, `${seed}-trpick`).slice(0, count);
    }
    const swaps = [
      [/\bhad been\b/i, 'was being'], [/\bhad been\b/i, 'has been'],
      [/\bwere not\b/i, 'did not'], [/\bwas not\b/i, 'did not'],
      [/\bwas\b/i, 'were'], [/\bwere\b/i, 'was'],
      [/\bhave\b/i, 'has'], [/\bhas\b/i, 'have'],
      [/\bhad\b/i, 'have'], [/\bto have\b/i, 'having'],
      [/\bwhich\b/i, 'what'], [/\bthat\b/i, 'what'], [/\bwhere\b/i, 'which'],
      [/\bwhen\b/i, 'unless'], [/\balthough\b/i, 'because'],
      [/\binto\b/i, 'onto'], [/\bfrom\b/i, 'by'], [/\bwith\b/i, 'by'], [/\bfor\b/i, 'to'],
      [/\bin\b/i, 'on'], [/\bon\b/i, 'at'], [/\bat\b/i, 'in']
    ];
    for (const tile of seededShuffle(tiles, `${seed}-tr`)) {
      for (const [re, rep] of swaps) {
        if (re.test(tile)) {
          push(tile.replace(re, m => matchCase(m, rep)));
          if (cands.length >= count * 2) break;
        }
      }
      if (cands.length >= count * 2) break;
    }
    if (cands.length < count) {
      for (const fb of seededShuffle(['had been', 'did not', 'what', 'unless', 'onto', 'being'], `${seed}-trfb`)) {
        push(fb);
        if (cands.length >= count) break;
      }
    }
    return seededShuffle(cands, `${seed}-trpick`).slice(0, count);
  }

  // Generate SMART grammatically confusable distractors tailored to the exact beat answer!
  function generateSmartDecoys(beat, pool, count, seed) {
    const answer = String(beat?.answer || '').trim();
    const alts = Array.isArray(beat?.alternatives) ? beat.alternatives : [];
    const sentenceEn = sentText(beat?.sentence);
    const seen = new Set([answer, ...alts, ...(beat?.readings || [])].map(normalize).filter(Boolean));
    // Also ban British/American round<->around exact equivalents
    if (/\bround\b/i.test(answer)) seen.add(normalize(answer.replace(/\bround\b/ig, 'around')));
    if (/\baround\b/i.test(answer)) seen.add(normalize(answer.replace(/\baround\b/ig, 'round')));

    const smart = [];
    const addCand = raw => {
      const text = String(raw || '').replace(/\s+/g, ' ').trim();
      const norm = normalize(text);
      if (!text || !norm || seen.has(norm)) return;
      // Reject ungrammatical double-auxiliary artifacts
      if (/\b(am|is|are|was|were|has|have|had|do|does|did)\s+(had|has|have|was|were|is|are|did|do|does)\b/i.test(text)) return;
      if (/\b(had|has|have)\s+\w+ing\b/i.test(text)) return;
      if (sentenceEn && beat?.before !== undefined && beat?.after !== undefined) {
        if (normalize(beat.before + text + beat.after) === normalize(sentenceEn)) return;
      }
      seen.add(norm);
      smart.push(text);
    };

    const lower = answer.toLowerCase();
    const words = answer.split(/\s+/).filter(Boolean);
    // The English rules below only match Latin text, so Japanese answers get particle/ending swaps instead.
    if (P.code === 'ja') for (const variant of jaVariants(answer)) addCand(variant);

    // 1. Connective / Discourse Marker traps (strict case match!)
    if (words.length === 1 && CONNECTIVE_TRAPS[lower]) {
      for (const t of CONNECTIVE_TRAPS[lower]) addCand(matchCase(answer, t));
    }

    // 2. High-frequency Adjective / Adverb / Noun traps (interesting <-> interested <-> interestingly)
    if (words.length === 1 && ADJ_TRAP_PAIRS[lower]) {
      for (const t of ADJ_TRAP_PAIRS[lower]) addCand(matchCase(answer, t));
    } else {
      for (let i = 0; i < words.length; i += 1) {
        const wLow = words[i].toLowerCase();
        if (ADJ_TRAP_PAIRS[wLow]) {
          for (const rep of ADJ_TRAP_PAIRS[wLow]) {
            const copy = [...words];
            copy[i] = matchCase(words[i], rep);
            addCand(copy.join(' '));
          }
        }
      }
    }

    // 3. Auxiliary / Passive / Tense / Perfect-Infinitive / Participle grammar traps
    if (/\bhad\s+(not\s+)?been\s+(\w+)/i.test(answer)) {
      addCand(answer.replace(/\bhad\s+(not\s+)?been\b/i, (_, n) => (n ? 'had not' : 'had')));
      addCand(answer.replace(/\bhad\s+(not\s+)?been\b/i, (_, n) => (n ? 'was not' : 'was')));
      addCand(answer.replace(/\bhad\s+(not\s+)?been\b/i, (_, n) => (n ? 'has not been' : 'has been')));
    }
    if (/\b(has|have)\s+(not\s+)?been\s+(\w+)/i.test(answer)) {
      addCand(answer.replace(/\b(has|have)\s+(not\s+)?been\b/i, (_, _a, n) => (n ? 'had not been' : 'had been')));
      addCand(answer.replace(/\b(has|have)\s+(not\s+)?been\b/i, (_, a, n) => `${a} ${n || ''}`.trim()));
    }
    if (/\b(was|were|is|are)\s+(not\s+)?(\w+(?:ed|en|wn|nt|pt|lt|de|id|ld|nd|ht))\b/i.test(answer)) {
      addCand(answer.replace(/\b(was|were)\s+(not\s+)?/i, (_, _a, n) => (n ? 'did not ' : 'had been ')));
      addCand(answer.replace(/\b(is|are)\s+(not\s+)?/i, (_, a, n) => `${a === 'is' ? 'was' : 'were'} ${n || ''}`));
      addCand(answer.replace(/\b(was|were|is|are)\s+(not\s+)?(\w+?)ed\b/i, (_, a, n, stem) => `${a} ${n || ''}${stem}ing`));
      addCand(answer.replace(/\b(is|are)\s+(not\s+)?found\b/i, (_, a, n) => `${a} ${n || ''}finding`));
      addCand(answer.replace(/\b(is|are)\s+(not\s+)?found\b/i, (_, _a, n) => `have ${n || ''}found`));
      addCand(answer.replace(/\b(was|were)\s+(not\s+)?taken\b/i, (_, a, n) => `${a} ${n || ''}taking`));
    }
    if (/\bto\s+have\s+(\w+)/i.test(answer)) {
      addCand(answer.replace(/\bto\s+have\s+seen\b/i, 'to see'));
      addCand(answer.replace(/\bto\s+have\s+been\b/i, 'to be'));
      addCand(answer.replace(/\bto\s+have\s+(\w+)/i, 'having $1'));
      addCand(answer.replace(/\bto\s+have\s+(\w+)ed\b/i, 'to $1'));
    }
    if (/\b(\w+ed)\s+to\s+(\w+)\b/i.test(answer)) {
      addCand(answer.replace(/\b(\w+?)ed\s+to\s+(\w+)\b/i, '$1ing to $2'));
      addCand(answer.replace(/\bto\s+(\w+?)(e?)\b/i, (_, stem) => `${stem}ing`));
    }
    // Irregular past tense verbs inside the phrase (skip if preceded by auxiliary/modal/to!)
    const auxBefore = /^(am|is|are|was|were|be|been|being|has|have|had|do|does|did|will|would|can|could|may|might|must|shall|should|not|to)$/i;
    for (let i = 0; i < words.length; i += 1) {
      if (i > 0 && auxBefore.test(words[i - 1])) continue;
      const wLow = words[i].toLowerCase();
      if (IRREG_PAST[wLow]) {
        const [base, pp, ing] = IRREG_PAST[wLow];
        const c1 = [...words]; c1[i] = matchCase(words[i], base); addCand(c1.join(' '));
        const c2 = [...words]; c2[i] = `${matchCase(words[i], 'had')} ${pp}`; addCand(c2.join(' '));
        const c3 = [...words]; c3[i] = `${matchCase(words[i], 'was')} ${ing}`; addCand(c3.join(' '));
      }
    }
    // Leading -ing participle phrase (e.g. "picking blackberries", "clinging to")
    if (/^[a-z]{3,}ing\b/i.test(words[0])) {
      const stem = words[0].replace(/ing$/i, '');
      const rest = words.slice(1).join(' ');
      addCand(`${stem}ed${rest ? ` ${rest}` : ''}`);
      addCand(`to ${stem}${rest ? ` ${rest}` : ''}`);
      addCand(`having ${stem}ed${rest ? ` ${rest}` : ''}`);
    }
    // Regular -ed verb/participle (e.g. "turned round", "looked at", "spotted")
    if (/^[a-z]{3,}ed$/i.test(words[0])) {
      const stem = words[0].replace(/ed$/i, '');
      const rest = words.slice(1).join(' ');
      addCand(`${stem}ing${rest ? ` ${rest}` : ''}`);
      addCand(`has ${words[0].toLowerCase()}${rest ? ` ${rest}` : ''}`);
    }
    // -ly adverb <-> adjective
    if (words.length === 1 && /^[a-z]{4,}ly$/i.test(answer)) {
      const base = answer.replace(/ily$/i, 'y').replace(/ly$/i, '');
      addCand(base);
      addCand(`${base}ness`);
    }

    // 4. Preposition / Particle collocation swaps (turned round -> turned out/down; looked at -> looked for/into)
    if (words.length >= 2) {
      for (let i = words.length - 1; i >= 0; i -= 1) {
        const wLow = words[i].toLowerCase();
        if (PREP_SWAPS[wLow]) {
          for (const rep of PREP_SWAPS[wLow]) {
            const copy = [...words];
            copy[i] = matchCase(words[i], rep);
            addCand(copy.join(' '));
          }
          break;
        }
      }
    }

    const picked = seededShuffle(smart, `${seed}-smart`).slice(0, count);
    if (picked.length >= count) return picked;

    // 5. Fallback: strictly prefer SAME word-count & SAME capitalization from pool!
    const wantCap = /^[A-Z]/.test(answer);
    const wc = answerUnits(answer);
    const poolUnique = [];
    for (const item of [...pool, ...FALLBACK_DECOYS[P.code]]) {
      const text = String(item || '').trim();
      const norm = normalize(text);
      if (!text || !norm || seen.has(norm)) continue;
      seen.add(norm);
      const itemWc = answerUnits(text);
      // Japanese: prefer decoys of the same kind (kanji noun vs kana particle/ending) so the trap is not given away.
      const kindGap = P.code === 'ja' && /\p{Script=Han}/u.test(text) !== /\p{Script=Han}/u.test(answer) ? 12 : 0;
      const score = Math.abs(itemWc - wc) * 10 + kindGap + (wantCap === /^[A-Z]/.test(text) ? 0 : 4) + Math.abs(text.length - answer.length) * 0.2;
      poolUnique.push({text: wantCap ? matchCase(answer, text) : text, score});
    }
    poolUnique.sort((a, b) => a.score - b.score);
    const extra = seededShuffle(poolUnique.slice(0, Math.max(count * 3, 6)), `${seed}-fb`).map(x => x.text);
    return [...picked, ...extra].slice(0, count);
  }

  function extractKeywords(sentence, pack) {
    const spineHit = (pack?.spine || []).find(n => n.sentenceIds?.includes(sentence.id));
    if (spineHit?.keywords?.length) return spineHit.keywords.slice(0, 4);
    if (P.code === 'ja') return [...new Set(jaChunks(sentText(sentence)).map(chunk => chunk.replace(/[\p{P}\p{S}]+/gu, '')).filter(chunk => chunk.length >= 2))].slice(0, 4);
    const stop = new Set(['the', 'and', 'for', 'that', 'this', 'with', 'from', 'was', 'were', 'have', 'has', 'had', 'are', 'not', 'but', 'they', 'their', 'into', 'when', 'where', 'what', 'there', 'which', 'would', 'could', 'been', 'will', 'about', 'after', 'before', 'very', 'some', 'more', 'most', 'only', 'then', 'than']);
    return [...new Set(normalize(sentence.english).split(' ').filter(w => w.length >= 3 && !stop.has(w)))].slice(0, 4);
  }

  // Build Chronological Lesson Story Acts (prioritizing high-value verb/connective/multi-word drills!)
  function buildStoryBeats(lesson, pack, maxBeats = 6) {
    const sentences = lesson.paragraphs.filter(p => p.kind !== 'pattern').flatMap(p => p.sentences).filter(s => sentText(s).trim());
    const sentIndex = new Map(sentences.map((s, i) => [s.id, i]));
    const sentMap = new Map(sentences.map(s => [s.id, s]));
    const drillScore = d => {
      const wc = answerUnits(d.answer);
      const typeW = d.type === 'verb' ? 4 : d.type === 'connective' ? 3 : d.type === 'chunk' && wc >= 2 ? 3 : 1;
      return typeW * 10 + Math.min(4, wc);
    };
    const shortDrills = (pack?.drills || [])
      .filter(d => sentMap.has(d.sentenceId) && answerUnits(d.answer) <= 5)
      .sort((a, b) => drillScore(b) - drillScore(a) || (sentIndex.get(a.sentenceId) ?? 0) - (sentIndex.get(b.sentenceId) ?? 0));

    const chosen = [];
    const seenSent = new Set();
    for (const d of shortDrills) {
      if (chosen.length >= maxBeats) break;
      if (seenSent.has(d.sentenceId) && shortDrills.length > maxBeats) continue;
      const s = sentMap.get(d.sentenceId);
      const pos = locateSubstring(sentText(s), d.answer, d.occurrence || 0);
      if (!pos) continue;
      seenSent.add(d.sentenceId);
      chosen.push({d, s, pos, order: sentIndex.get(d.sentenceId) ?? 0});
    }
    // Keep story strictly chronological from Act 1 -> Act N!
    chosen.sort((a, b) => a.order - b.order);
    const beats = chosen.map(({d, s, pos}, idx) => {
      const spineMatch = (pack?.spine || []).find(n => n.sentenceIds?.includes(s.id));
      return {
        id: `${lesson.id}-${d.id}`,
        sentence: s,
        actTitle: spineMatch?.label || '',
        before: sentText(s).slice(0, pos.start),
        after: sentText(s).slice(pos.end),
        answer: d.answer,
        alternatives: d.alternatives || [],
        readings: d.readings || [],
        type: d.type || 'chunk',
        cue: d.cue || P.typeLabel[d.type] || '核心词块',
        note: d.note || ''
      };
    });
    return {beats, sentences, pool: [...shortDrills.map(d => d.answer), ...(pack?.rebuild?.chunkBank || [])]};
  }

  // Build Boss Intents named after the lesson's ACTUAL story nodes (pack.spine)!
  function buildBossIntents(pack, wave = 1, dmgScale = 1) {
    const labels = (pack?.spine || []).map(n => n.label).filter(Boolean);
    const shortName = (idx, fallback) => {
      const raw = labels[idx % Math.max(1, labels.length)] || fallback;
      const stripped = raw.replace(/^[^：:]{1,5}[：:]\s*/, '');
      const clean = stripped.split(/[，。！？]/)[0]?.trim() || raw;
      return clean.length > 12 ? `${clean.slice(0, 11)}…` : clean;
    };
    const scale = (1 + (wave - 1) * 0.2) * dmgScale;
    return [
      {kind: 'attack', dmg: Math.round(14 * scale), name: shortName(0, '重爪突袭')},
      {kind: 'armor', armor: Math.round(14 * scale), dmg: Math.round(8 * scale), name: shortName(1, '坚甲固守')},
      {kind: 'heavy', dmg: Math.round(20 * scale), name: shortName(2, '狂怒猛击')},
      {kind: 'curse', dmg: Math.round(11 * scale), name: shortName(3, '迷雾伪词干扰')},
      {kind: 'heavy', dmg: Math.round(22 * scale), name: shortName(4, '终幕暴袭')}
    ];
  }

  function pickMultiWordSentence(sess, offset = 0) {
    const multi = (sess.sentences || []).filter(s => textUnits(sentText(s)).length >= 3);
    const list = multi.length ? multi : (sess.sentences || []).filter(s => textUnits(sentText(s)).length >= 2);
    if (!list.length) return sess.beats[sess.beatIdx % sess.beats.length]?.sentence;
    return list[Math.abs(offset) % list.length];
  }

  function buildInterrogateChallenge(sess, offset = 0) {
    const qs = (sess.interrogations || []).filter(q => q?.question && (q.modelPoints?.length || q.expectedStructures?.length));
    if (qs.length < 2) return null;
    const q = qs[Math.abs(offset) % qs.length];
    const seed = `${sess.id}-int-${offset}-${Date.now() % 97}`;
    const truePool = [...(q.modelPoints || []), ...(q.expectedStructures || [])].filter(Boolean);
    const trues = truePool.slice(0, 2);
    if (!trues.length) return null;
    const seen = new Set(trues.map(normalize));
    const falsePool = [];
    for (const other of qs) {
      if (other === q) continue;
      for (const pt of [...(other.modelPoints || []), ...(other.expectedStructures || [])]) {
        const n = normalize(pt);
        if (pt && n && !seen.has(n)) { seen.add(n); falsePool.push(pt); }
      }
    }
    const falses = seededShuffle(falsePool, `${seed}-f`).slice(0, Math.max(2, 4 - trues.length));
    if (!falses.length) return null;
    const options = seededShuffle([
      ...trues.map((text, i) => ({id: `t${i}`, text, correct: true})),
      ...falses.map((text, i) => ({id: `f${i}`, text, correct: false}))
    ], `${seed}-opt`);
    return {question: q.question, options, targetCount: trues.length, expectedStructures: q.expectedStructures || []};
  }

  function buildBugfixChallenge(sess, offset = 0) {
    if (!sess.beats?.length) return null;
    const beat = sess.beats[Math.abs(offset) % sess.beats.length];
    const seed = `${sess.id}-bug-${offset}-${Date.now() % 97}`;
    const decoys = generateSmartDecoys(beat, sess.phrasePool, 2, `${seed}-d`);
    const bugText = decoys[0];
    if (!bugText) return null;
    // Build 3-4 clickable segments around the corrupted phrase!
    const segs = [];
    const beforeWords = textUnits(beat.before);
    const afterWords = textUnits(beat.after);
    if (beforeWords.length >= 4) {
      const mid = Math.ceil(beforeWords.length / 2);
      segs.push({id: 'b1', text: beforeWords.slice(0, mid).join(P.join), isBug: false});
      segs.push({id: 'b2', text: beforeWords.slice(mid).join(P.join), isBug: false});
    } else if (beforeWords.length) {
      segs.push({id: 'b1', text: beat.before.trim(), isBug: false});
    }
    segs.push({id: 'bug', text: bugText, isBug: true});
    if (afterWords.length >= 4) {
      const mid = Math.ceil(afterWords.length / 2);
      segs.push({id: 'a1', text: afterWords.slice(0, mid).join(P.join), isBug: false});
      segs.push({id: 'a2', text: afterWords.slice(mid).join(P.join), isBug: false});
    } else if (afterWords.length) {
      segs.push({id: 'a1', text: beat.after.trim(), isBug: false});
    }
    if (segs.length < 2) return null;
    const spare = decoys[1] || FALLBACK_DECOYS[P.code].find(text => normalize(text) !== normalize(beat.answer) && text !== bugText);
    const fixChoices = seededShuffle([beat.answer, bugText, spare].filter((v, i, a) => v && a.indexOf(v) === i), `${seed}-fx`);
    return {beat, bugText, segments: segs, fixChoices, answer: beat.answer, note: beat.note || ''};
  }

  function buildOrderChallenge(sess, offset = 0) {
    const sentMap = new Map((sess.sentences || []).map(s => [s.id, s]));
    let list = [];
    const ordIds = sess.pack?.order?.sentenceIds || [];
    if (ordIds.length >= 4) {
      const start = Math.abs(offset) % Math.max(1, ordIds.length - 3);
      list = ordIds.slice(start, start + 4).map(id => sentMap.get(id)).filter(Boolean);
    }
    if (list.length < 4 && (sess.sentences?.length || 0) >= 4) {
      const start = Math.abs(offset) % Math.max(1, sess.sentences.length - 3);
      list = sess.sentences.slice(start, start + 4);
    }
    if (list.length < 3) return null;
    const items = list.map((s, idx) => ({idx, id: s.id, text: sentText(s), meaning: s.meaning || ''}));
    let shuffled = seededShuffle(items, `${sess.id}-ord-${offset}-${Date.now() % 97}`);
    if (shuffled.every((x, i) => x.idx === i) && shuffled.length > 1) [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    return {items, shuffled};
  }

  let cardSeq = 1;
  function makeHandForTurn(sess) {
    const diff = sess.diff || DIFFICULTIES.normal;
    const beat = sess.beats[sess.beatIdx % sess.beats.length];
    const seed = `${sess.id}-t${sess.turn}-${sess.beatIdx}-${Date.now() % 97}`;
    const decoyNeed = diff.decoyCount + (sess.cursedNextTurn && diff.id === 'easy' ? 1 : 0);
    const decoys = generateSmartDecoys(beat, sess.phrasePool, decoyNeed, `${seed}-dec`);
    const baseDmg = 32 + (hasUpgrade('blade') ? 6 : 0) + Number(sess.bonusDmg || 0);
    const hand = [];

    // 1. TRUE Lesson Phrase Card (triggers 🌟 STORY RESONANCE!)
    hand.push({
      cid: `c${cardSeq++}`,
      kind: 'phrase',
      cost: 1,
      phrase: beat.answer,
      isMatch: true,
      dmg: baseDmg,
      sub: P.typeLabel[beat.type] || '核心词块',
      desc: '拖入剧情槽触发 🌟共鸣：暴击 + 返还 1💎 + 推进剧情',
      rarity: 'rare'
    });

    // 2. Smart Grammatically Confusable Decoy Phrase Cards!
    for (const dec of decoys.slice(0, decoyNeed)) {
      hand.push({
        cid: `c${cardSeq++}`,
        kind: 'phrase',
        cost: 1,
        phrase: dec,
        isMatch: false,
        dmg: baseDmg,
        sub: P.typeLabel[beat.type] || '核心词块',
        desc: '拖入剧情槽触发 🌟共鸣：暴击 + 返还 1💎 + 推进剧情',
        rarity: 'rare'
      });
    }
    sess.cursedNextTurn = false;

    // 3. 🛡️ Tactical Shield Card (Block Boss Intent!)
    hand.push({
      cid: `c${cardSeq++}`,
      kind: 'shield',
      cost: 1,
      armor: 15,
      draws: true,
      title: '句法壁垒',
      sub: '战术防御',
      desc: '获得 +15 🛡️ 护甲抵挡 Boss 攻击，并抽 1 张补盾牌',
      rarity: 'common'
    });

    // 4. 🎧 0-Mana Audio Scout Card (Hear real sentence MP3 + Gain +1 Mana!)
    hand.push({
      cid: `c${cardSeq++}`,
      kind: 'scout',
      cost: 0,
      title: '原声洞察',
      sub: '零费侦察',
      desc: `播放${P.voice}并解除中文迷雾！额外 +1 💎 法力`,
      rarity: 'uncommon'
    });

    // 5. High-Impact Spell Slot: rotates across 5 rich spell archetypes!
    // Turn 1: Arcane Tile-Forge | Turn 2: Speak Ultimate (combo>=2) or Interrogate | Turn 3: Grammar Bugfix (Stun!) | Turn 4: Paragraph Order (Heal+50!)
    const canUltimate = sess.combo >= 2 || sess.beatIdx >= sess.beats.length - 1;
    const challenge = buildInterrogateChallenge(sess, sess.turn + sess.beatIdx);
    const bugfix = buildBugfixChallenge(sess, sess.turn + sess.beatIdx + 1);
    const orderCh = buildOrderChallenge(sess, sess.turn + sess.beatIdx);
    const slot = sess.turn % 4;
    if (canUltimate && slot === 2) {
      const spkSent = textUnits(sentText(beat.sentence)).length >= 3 ? beat.sentence : pickMultiWordSentence(sess, sess.turn + sess.beatIdx);
      hand.push({
        cid: `c${cardSeq++}`,
        kind: 'ultimate',
        cost: 1,
        title: '口语绝杀奥义',
        sub: '金色传说',
        sentence: spkSent,
        keywords: extractKeywords(spkSent, sess.pack),
        desc: '看中文开口说出原句对照原声 → 释放 55 点穿透终结暴击！',
        rarity: 'legend'
      });
    } else if (slot === 2 && challenge) {
      hand.push({
        cid: `c${cardSeq++}`,
        kind: 'interrogate',
        cost: 2,
        title: '深度审讯',
        sub: '逻辑反击',
        challenge,
        desc: '回答 Boss 追问并选出正确论据 → 46 点破甲穿透暴击！',
        rarity: 'epic'
      });
    } else if (slot === 3 && bugfix) {
      hand.push({
        cid: `c${cardSeq++}`,
        kind: 'bugfix',
        cost: 1,
        title: '语法捉虫',
        sub: '眩晕控制',
        bugfix,
        desc: '揪出 Boss 篡改的语法病句并修复 → 38 暴击 + 💫 眩晕 Boss（攻击减半）！',
        rarity: 'epic'
      });
    } else if (slot === 0 && orderCh) {
      hand.push({
        cid: `c${cardSeq++}`,
        kind: 'order',
        cost: 2,
        title: '段落重构',
        sub: '剧情洪流',
        orderCh,
        desc: '按剧情先后重排 4 句课文 → 50 穿透暴击 + 回血 +12 ❤️！',
        rarity: 'epic'
      });
    } else {
      const tileSent = pickMultiWordSentence(sess, sess.turn + sess.beatIdx);
      hand.push({
        cid: `c${cardSeq++}`,
        kind: 'arcane',
        cost: 2,
        title: '语序风暴',
        sub: '奥术拼句',
        sentence: tileSent,
        desc: diff.arcaneTraps ? `拼出原句并识破 ${diff.arcaneTraps} 个伪块 → 44 点破甲暴击！` : '用词块拼出本课原句 → 造成 44 点暴击并粉碎 Boss 全部护甲！',
        rarity: 'epic'
      });
    }

    return seededShuffle(hand, `${seed}-hand`);
  }

  // =========================================================================
  // VIEW 0: RPG HUB (#workshop — Map / Bestiary / Achievements)
  // =========================================================================
  function difficultyPillsHTML(compact = false) {
    const cur = currentDifficulty().id;
    return `<div class="ws-diff-group${compact ? ' compact' : ''}" role="group" aria-label="牌桌难度">${Object.values(DIFFICULTIES).map(d =>
      `<button type="button" class="${compact ? 'ws-tbl-pill' : 'ws-chip-btn'} ws-diff-btn${cur === d.id ? ' active' : ''}" data-ws-diff="${d.id}" title="${d.id === 'easy' ? '2选1 · 显示中文 · 无伪块' : d.id === 'normal' ? '3选1语法混淆 · 隐藏中文 · 拼句含伪块 · 可盲拼1.5×' : '默认键盘盲拼 · 2个拼句伪块 · 强化Boss · 1.6×金币'}">${d.icon} ${d.label}</button>`
    ).join('')}</div>`;
  }

  function soundButtonHTML() {
    const on = state.meta?.sound !== false;
    return `<button type="button" class="ws-chip-btn" data-ws-sound aria-pressed="${on}">${on ? '🔊 音效' : '🔇 静音'}</button>`;
  }

  function pickContinueTarget() {
    const last = state.meta?.lastLesson;
    if (last && ctx.catalog.some(l => l.id === last) && !isLessonCleared(last)) return {id: last, label: `进入 ${last} 3D 牌桌`};
    const firstNew = ctx.catalog.find(l => !isLessonCleared(l.id)) || ctx.catalog[0];
    return {id: firstNew.id, label: `挑战 ${ctx.lessonLabel(firstNew)} Boss`};
  }

  function indexView() {
    const stats = bookStats();
    const unit = ctx.book.volume === 1 ? '组' : '课';
    const cont = pickContinueTarget();
    const pct = stats.maxStars ? Math.round((stats.totalStars / stats.maxStars) * 100) : 0;

    let bodyHTML = '';
    if (indexTab === 'map') {
      const nowKey = today();
      const items = ctx.catalog.map(lesson => {
        const stars = lessonStars(lesson.id);
        const cleared = isLessonCleared(lesson.id);
        const boss = bossForLesson(lesson);
        const bestRank = state.lessons?.[lesson.id]?.arcade?.bestRank || '';
        const review = state.lessons?.[lesson.id]?.review;
        const isDue = Boolean(review?.due && review.due <= nowKey);
        const status = isDue ? 'due' : cleared ? 'done' : 'new';
        const numbers = (lesson.lessonNumbers || [lesson.number]).join(' ');
        const words = `${ctx.lessonLabel(lesson)} ${lesson.id} ${lesson.title} ${boss.name} ${lesson.pairedLessonTitle || ''}`.toLowerCase();
        const badge = isDue ? '<span class="ws-badge due">⏰ Boss 复活</span>'
          : cleared ? `<span class="ws-badge done">🏆 ${bestRank ? `${bestRank} 级` : '已讨伐'}</span>`
          : '<span class="ws-badge new">🃏 3D 牌桌</span>';
        return `<a class="ws-quest-card${cleared ? ' cleared' : ''}${isDue ? ' is-due' : ''}" href="${H}/${escape(lesson.id)}" data-workshop-lesson="${escape(lesson.id)}" data-workshop-status="${status}" data-workshop-numbers="${escape(numbers)}" data-workshop-search="${escape(words)}">
          <div class="ws-quest-row">
            <span class="ws-boss-mini" style="--boss-c:${boss.color}"><img src="${escape(boss.art)}" alt="" loading="lazy"></span>
            <div class="ws-quest-main">
              <div class="ws-quest-head"><span class="ws-quest-title">${ctx.lessonLabel(lesson)}${P.sep}<span lang="${P.code}">${escape(lesson.title)}</span></span>${badge}</div>
              <div class="ws-quest-foot"><span>${escape(boss.name)}</span>${starsHTML(stars)}</div>
            </div>
          </div>
        </a>`;
      }).join('');

      const filters = [
        {id: 'all', label: `全部 (${ctx.catalog.length})`},
        {id: 'new', label: `未讨伐 (${ctx.catalog.length - stats.cleared})`},
        {id: 'done', label: `已击败 (${stats.cleared})`},
        {id: 'due', label: `今日复习 (${stats.dueCount})`}
      ];
      bodyHTML = `<div class="ws-filter-bar">
          <div class="ws-filter-pills">${filters.map(f => `<button type="button" class="ws-filter-pill${indexFilter === f.id ? ' active' : ''}" data-ws-filter="${f.id}">${f.label}</button>`).join('')}</div>
          <label class="ws-index-search" for="ws-lesson-search"><span class="ws-sr-only">搜索</span><input id="ws-lesson-search" type="search" placeholder="🔍 搜课号、标题或 Boss 名…" autocomplete="off"></label>
        </div>
        <p class="muted" data-workshop-empty role="status" hidden>没有找到符合条件的关卡。</p>
        <section class="ws-index">${items}</section>`;
    } else if (indexTab === 'bestiary') {
      const cards = ctx.catalog.map(lesson => {
        const boss = bossForLesson(lesson);
        const cleared = isLessonCleared(lesson.id);
        const stars = lessonStars(lesson.id);
        return `<a class="ws-bestiary-card${cleared ? ' unlocked' : ' locked'}" href="${H}/${escape(lesson.id)}">
          <div class="ws-bestiary-avatar" style="--boss-c:${boss.color}"><img src="${escape(boss.art)}" alt="" loading="lazy"></div>
          <strong>${cleared ? escape(boss.name) : '？？？'}</strong>
          <small>${ctx.lessonLabel(lesson)}${P.sep}${escape(lesson.title)}</small>
          ${cleared ? starsHTML(stars) : '<span class="ws-badge new">未收服</span>'}
        </a>`;
      }).join('');
      bodyHTML = `<p class="muted" style="margin:8px 0 12px">已收服 <strong>${stats.cleared}/${ctx.catalog.length}</strong> 座 3D 课文 Boss 雕像！</p><section class="ws-bestiary-grid">${cards}</section>`;
    } else if (indexTab === 'shop') {
      const cards = SHOP_UPGRADES.map(u => {
        const owned = hasUpgrade(u.id);
        const canBuy = !owned && stats.coins >= u.cost;
        return `<div class="ws-shop-card${owned ? ' owned' : ''}">
          <span class="ws-shop-icon">${u.icon}</span>
          <div class="ws-shop-main">
            <strong>${escape(u.name)}</strong>
            <p class="muted">${escape(u.desc)}</p>
          </div>
          ${owned ? '<span class="ws-badge done">✓ 已永久装备</span>'
            : `<button type="button" class="ws-button${canBuy ? ' ws-cta-glow' : ' secondary'}" data-buy-upgrade="${escape(u.id)}"${canBuy ? '' : ' disabled'}>${canBuy ? `🪙 ${u.cost} 购买` : `🪙 金币不足 (${u.cost})`}</button>`}
        </div>`;
      }).join('');
      bodyHTML = `<p class="muted" style="margin:8px 0 12px">当前拥有 <strong>🪙 ${stats.coins}</strong> 战利品金币 · 购买的圣物将在本册所有牌局、无尽尖塔与 5 层远征中永久生效！</p><section class="ws-shop-grid">${cards}</section>`;
    } else {
      const cards = ACHIEVEMENTS.map(a => {
        const ok = a.check(stats.metaMetrics);
        return `<div class="ws-ach-card${ok ? ' unlocked' : ''}"><span class="ws-ach-icon">${a.icon}</span><div><strong>${escape(a.title)}</strong><p class="muted">${escape(a.desc)}</p></div><span class="ws-badge ${ok ? 'done' : 'new'}">${ok ? '✓ 已解锁' : '未解锁'}</span></div>`;
      }).join('');
      bodyHTML = `<p class="muted" style="margin:8px 0 12px">已解锁 <strong>${stats.unlockedAch}/${ACHIEVEMENTS.length}</strong> 枚牌桌勋章！</p><section class="ws-ach-grid">${cards}</section>`;
    }

    return `<section class="ws-hero-hud">
        <div class="ws-hud-main">
          <div class="ws-rank-badge">
            <span class="ws-rank-icon">${stats.rank.icon}</span>
            <div>
              <div class="ws-rank-title">${rankTitle(stats.rank)} · ${P.brand}</div>
              <div class="ws-rank-sub">${stats.nextRank ? `再获 ${stats.nextRank.minStars - stats.totalStars}★ 晋升「${rankTitle(stats.nextRank)}」` : '已达本册最高段位！'}</div>
            </div>
          </div>
          <div class="ws-hud-kpis">
            <div class="ws-kpi"><strong>★ ${stats.totalStars}</strong><span>星数 / ${stats.maxStars}</span></div>
            <div class="ws-kpi"><strong>🪙 ${stats.coins}</strong><span>战利品金币</span></div>
            <div class="ws-kpi"><strong>⚡ ${stats.metaMetrics.bestBlitz}</strong><span>快打最高分</span></div>
            <div class="ws-kpi"><strong>🏆 ${stats.metaMetrics.bestEndless}</strong><span>尖塔最高分</span></div>
            <div class="ws-kpi"><strong>${stats.cleared}/${ctx.catalog.length}</strong><span>已讨伐${unit}</span></div>
          </div>
        </div>
        <div class="ws-hud-bar"><span style="width:${pct}%"></span></div>
        <div class="ws-hud-actions">
          <a class="ws-button ws-cta-glow" href="${H}/${escape(cont.id)}">🃏 ${escape(cont.label)}</a>
          <a class="ws-button secondary ws-gauntlet-btn" href="${H}/gauntlet">🏰 5层尖塔远征${stats.metaMetrics.gauntletClears ? ` (${stats.metaMetrics.gauntletClears}冠)` : ''}</a>
          <a class="ws-button secondary ws-blitz-btn" href="${H}/blitz">⚡ 60秒听音快打</a>
          <a class="ws-button secondary ws-endless-btn" href="${H}/endless">♾️ 无尽尖塔</a>
          <button type="button" class="ws-button secondary" data-ws-random>🎲 随机开桌</button>
          <a class="ws-button secondary${stats.dueCount ? ' ws-due-pulse' : ''}" href="${H}/review">📅 今日复习${stats.dueCount ? ` (${stats.dueCount})` : ''}</a>
          <div class="ws-hud-spacer"></div>
          ${difficultyPillsHTML(false)}
          ${soundButtonHTML()}
          <button type="button" class="ws-chip-btn" data-workshop-export>导出</button>
          <label class="ws-chip-btn">导入<input type="file" accept="application/json" data-workshop-import hidden></label>
        </div>
        <p class="ws-hud-tip" data-workshop-storage>${storageAvailable ? '🃏 五大 3D 玩法：课文 Boss 战、5 层肉鸽尖塔远征、60 秒听音快打、无尽生存、间隔复习！牌局内置药水腰带、盲拼暴击、语法捉虫眩晕与段落重构！' : '当前浏览器无法保存记录。'}</p>
      </section>
      <div class="ws-hub-tabs">
        <button type="button" class="ws-hub-tab${indexTab === 'map' ? ' active' : ''}" data-hub-tab="map">🗺 讨伐地图</button>
        <button type="button" class="ws-hub-tab${indexTab === 'shop' ? ' active' : ''}" data-hub-tab="shop">🏪 圣物商店 (${stats.metaMetrics.upgradesCount}/${SHOP_UPGRADES.length})</button>
        <button type="button" class="ws-hub-tab${indexTab === 'bestiary' ? ' active' : ''}" data-hub-tab="bestiary">👾 雕像图鉴 (${stats.cleared}/${ctx.catalog.length})</button>
        <button type="button" class="ws-hub-tab${indexTab === 'achievements' ? ' active' : ''}" data-hub-tab="achievements">🏅 成就勋章 (${stats.unlockedAch}/${ACHIEVEMENTS.length})</button>
      </div>
      ${bodyHTML}`;
  }

  function applyIndexFilter() {
    if (indexTab !== 'map') return;
    const input = document.getElementById('ws-lesson-search');
    const query = (input?.value || '').trim().toLowerCase();
    const number = /^\d+$/.test(query) ? String(Number(query)) : '';
    let found = false;
    for (const link of ctx.content.querySelectorAll('[data-workshop-lesson]')) {
      const matchQuery = !query || (number ? link.dataset.workshopNumbers.split(' ').includes(number) : link.dataset.workshopSearch.includes(query));
      const matchFilter = indexFilter === 'all' || link.dataset.workshopStatus === indexFilter;
      link.hidden = !(matchQuery && matchFilter);
      if (!link.hidden) found = true;
    }
    const empty = ctx.content.querySelector('[data-workshop-empty]');
    if (empty) empty.hidden = found;
  }

  function reviewView() {
    const rows = ctx.catalog.map(lesson => ({lesson, st: state.lessons?.[lesson.id]})).filter(({st}) => st?.review?.due && st.review.due <= today());
    return `<div class="ws-topbar"><nav class="ws-crumbs"><a href="${H}">🗺 讨伐地图</a><span>/</span><span>今日复习</span></nav>${soundButtonHTML()}</div>
      <section class="ws-hero-hud"><h1>📅 Boss 复活 · 3D 牌桌冷召回</h1><p class="muted" style="margin:6px 0 0">3 幕极速 3D 牌局，击败复活 Boss 即可推进至下一轮 D1/D3/D7/D14/D30！</p></section>
      ${rows.length ? `<section class="ws-index">${rows.map(({lesson, st}) => {
        const boss = bossForLesson(lesson);
        return `<div class="ws-quest-card is-due"><div class="ws-quest-row"><span class="ws-boss-mini" style="--boss-c:${boss.color}"><img src="${escape(boss.art)}" alt="" loading="lazy"></span><div class="ws-quest-main"><div class="ws-quest-head"><span class="ws-quest-title">${ctx.lessonLabel(lesson)}${P.sep}<span lang="${P.code}">${escape(lesson.title)}</span></span><span class="ws-badge due">第 ${Number(st.review.step) + 1} 轮</span></div><p class="muted" style="margin:4px 0 8px">${escape(boss.name)} 复活！到期 ${escape(st.review.due)}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><a class="ws-button ws-cta-glow" href="${H}/${escape(lesson.id)}?stage=review">🃏 开局再战</a><button type="button" class="ws-button secondary" data-review-done="${escape(lesson.id)}">✓ 标记完成</button></div></div></div></div>`;
      }).join('')}</section>`
      : `<section class="card ws-empty-card"><p style="font-size:38px;margin:0 0 8px">🛡️</p><h2>牌桌今日暂无复战！</h2><p class="muted">每讨伐一课 Boss，系统会自动排好 D1 / D3 / D7 / D14 / D30 间隔复习。</p><p><a class="ws-button" href="${H}">返回讨伐地图</a></p></section>`}`;
  }

  // =========================================================================
  // FULL-SCREEN 3D CARD BATTLE ENGINE (NCE Spire 3D)
  // =========================================================================
  function sceneSnapshot() {
    if (!session) return {};
    return {
      artBase: artBase(),
      boardFile: boardArtFile(session.lesson?.title || '', session.boss.icon),
      bossFile: bossArtFile(session.boss.icon),
      lessonTitle: session.lesson?.title || '',
      bossIcon: session.boss.icon,
      bossColor: session.boss.color,
      bossHpPct: session.bossHp / Math.max(1, session.bossMaxHp),
      bossDead: session.mode !== 'endless' && session.bossHp <= 0,
      bossStunned: Boolean(session.bossStunned),
      bossArmor: session.bossArmor,
      heroArmor: session.heroArmor,
      fever: session.feverTurns > 0
    };
  }

  function startCardBattle(lesson, pack, mode = 'standard', extra = {}) {
    stopCardAudio();
    stopBlitzTimer();
    cleanupRecorder();
    const {beats, sentences, pool} = buildStoryBeats(lesson, pack, mode === 'review' ? 3 : 6);
    const boss = extra.boss || bossForLesson(lesson);
    const diff = currentDifficulty();
    const maxHp = extra.bossMaxHp || (mode === 'review' ? Math.round(diff.bossHp * 0.65) : diff.bossHp);
    const intents = buildBossIntents(pack, extra.wave || 1, diff.dmgScale * (extra.dmgScale || 1));
    const initRelics = new Set(extra.relics || []);
    const baseMana = 3 + Number(extra.bonusMaxMana || 0) + (initRelics.has('mana') ? 1 : 0);
    const initPotions = Array.isArray(extra.potions) ? [...extra.potions]
      : (hasUpgrade('potion_belt') ? ['clarify', 'mana', 'rage'] : ['clarify', 'mana']);

    session = {
      id: lesson.id,
      lesson,
      pack,
      boss,
      diff,
      mode,
      gauntletFloor: extra.gauntletFloor || 0,
      bonusDmg: Number(extra.bonusDmg || 0),
      beats: beats.length ? beats : [{id: 'fallback', sentence: sentences[0], actTitle: lesson.title, before: '', after: '', answer: sentText(sentences[0]) || 'OK', type: 'chunk', cue: '原句', note: ''}],
      sentences,
      phrasePool: pool,
      interrogations: pack?.interrogation || [],
      beatIdx: 0,
      turn: 1,
      heroMaxHp: extra.heroMaxHp || 60,
      heroHp: extra.heroHp || 60,
      heroArmor: (hasUpgrade('aegis') ? 12 : 0) + (initRelics.has('wall') ? 8 : 0),
      maxMana: 3 + Number(extra.bonusMaxMana || 0),
      mana: baseMana + (hasUpgrade('start_mana') ? 1 : 0),
      bossMaxHp: maxHp,
      bossHp: maxHp,
      bossArmor: Number(extra.bossArmor || 0),
      bossStunned: false,
      potions: initPotions,
      intents,
      intentIdx: 0,
      bossLine: boss.taunt,
      cursedNextTurn: false,
      fogLocked: false,
      zhRevealed: diff.showZh,
      typingOpen: diff.blindDefault,
      cardsRevealed: !diff.blindDefault,
      typingDraft: '',
      typingHint: '',
      combo: 0,
      bestCombo: 0,
      fever: 0,
      feverTurns: 0,
      relics: initRelics,
      relicOffered: mode === 'gauntlet',
      pickingRelic: false,
      relicChoices: [],
      hand: [],
      discardCount: 0,
      modal: null,
      battleLog: mode === 'gauntlet'
        ? `🏰 第 ${extra.gauntletFloor} 层远征战！「${boss.name}」拦截在前！合理使用药水与圣物！`
        : diff.blindDefault
        ? `🔥 硬核盲拼开启！直接键入缺失词块触发 ${hasUpgrade('blind_master') ? '1.8×' : '1.5×'} 暴击，或点「翻牌」查看 3 张语法陷阱牌！`
        : `⚔️ 「${boss.name}」现身（${diff.icon} ${diff.label}）！识破 3 选 1 语法陷阱，善用 🧪 药水腰带与 ⌨️ 盲拼暴击！`,
      floatFx: null, // {text, tone}
      tookDamage: false,
      revived: false,
      hits: 0,
      attempts: 0,
      coinsEarned: 0,
      xpEarned: 0,
      score: 0,
      wave: 1,
      startedAt: Date.now(),
      finished: false,
      recorder: null,
      recordingUrl: ''
    };

    session.hand = makeHandForTurn(session);
    state.meta.lastLesson = lesson.id;
    saveState();
    window.NCEWorkshop3D?.resetScene(sceneSnapshot());
    renderTableScreen();
  }

  async function startEndlessSpire() {
    stopCardAudio();
    stopBlitzTimer();
    cleanupRecorder();
    ctx.content.innerHTML = '<div class="ws-hub-wrap"><section class="card ws-empty-card"><p style="font-size:34px;margin:0">♾️</p><h2>正在布置无尽 3D 尖塔牌桌…</h2></section></div>';
    const picked = seededShuffle(ctx.catalog, `spire-${Date.now()}`).slice(0, 3);
    const loaded = await Promise.all(picked.map(async l => ({lesson: await ctx.loadLesson(l.id), pack: await ctx.loadWorkshop(l.id)})));
    const allBeats = [], allSentences = [], allPool = [], allInterrogations = [];
    for (const {lesson, pack} of loaded) {
      const b = buildStoryBeats(lesson, pack, 4);
      allBeats.push(...b.beats);
      allSentences.push(...b.sentences);
      allPool.push(...b.pool);
      allInterrogations.push(...(pack?.interrogation || []));
    }
    const diff = currentDifficulty();
    const boss = {icon: '👹', name: '无尽尖塔魔将 · Wave 1', color: '#9c3d68', art: artPath('boss-dragon.jpg'), taunt: '在无尽 3D 尖塔，你能赢下几波？'};
    session = {
      id: 'endless',
      lesson: {id: 'endless', title: 'Endless 3D Spire'},
      pack: loaded[0].pack,
      boss,
      diff,
      mode: 'endless',
      beats: seededShuffle(allBeats, `eb-${Date.now()}`),
      sentences: allSentences,
      phrasePool: allPool,
      interrogations: allInterrogations,
      beatIdx: 0,
      turn: 1,
      heroMaxHp: 65,
      heroHp: 65,
      heroArmor: hasUpgrade('aegis') ? 12 : 0,
      maxMana: 3,
      mana: 3 + (hasUpgrade('start_mana') ? 1 : 0),
      bossMaxHp: Math.round(120 * (diff.id === 'hard' ? 1.2 : 1)),
      bossHp: Math.round(120 * (diff.id === 'hard' ? 1.2 : 1)),
      bossArmor: 0,
      bossStunned: false,
      potions: hasUpgrade('potion_belt') ? ['clarify', 'mana', 'rage'] : ['clarify', 'mana'],
      bonusDmg: 0,
      intents: buildBossIntents(loaded[0].pack, 1, diff.dmgScale),
      intentIdx: 0,
      bossLine: boss.taunt,
      cursedNextTurn: false,
      fogLocked: false,
      zhRevealed: diff.showZh,
      typingOpen: diff.blindDefault,
      cardsRevealed: !diff.blindDefault,
      typingDraft: '',
      typingHint: '',
      combo: 0,
      bestCombo: 0,
      fever: 0,
      feverTurns: 0,
      relics: new Set(),
      relicOffered: false,
      pickingRelic: false,
      relicChoices: [],
      hand: [],
      discardCount: 0,
      modal: null,
      battleLog: '♾️ 无尽 3D 尖塔开启！合理分配法力、护甲与剧情共鸣连招！',
      floatFx: null,
      tookDamage: false,
      revived: false,
      hits: 0,
      attempts: 0,
      coinsEarned: 0,
      xpEarned: 0,
      score: 0,
      wave: 1,
      startedAt: Date.now(),
      finished: false,
      recorder: null,
      recordingUrl: ''
    };
    session.hand = makeHandForTurn(session);
    window.NCEWorkshop3D?.resetScene(sceneSnapshot());
    renderTableScreen();
  }

  function cleanupRecorder() {
    if (!session) return;
    try { if (session.recorder && session.recorder.state !== 'inactive') session.recorder.stop(); } catch {}
    session.recorder = null;
    if (session.recordingUrl) { URL.revokeObjectURL(session.recordingUrl); session.recordingUrl = ''; }
  }

  function applyDamageToBoss(rawDmg, {pierce = false, crit = false, spellType = 'attack', originX = null, originY = null} = {}) {
    let dmg = rawDmg;
    if (session.feverTurns > 0) dmg = Math.round(dmg * 1.65);
    let absorbed = 0;
    if (!pierce && session.bossArmor > 0) {
      absorbed = Math.min(session.bossArmor, dmg);
      session.bossArmor -= absorbed;
      dmg -= absorbed;
    }
    session.bossHp = Math.max(0, session.bossHp - dmg);
    const coinMult = (session.relics.has('quill') ? 2 : 1) * (session.diff?.coinMult || 1);
    session.coinsEarned += Math.round((crit ? 18 : 10) * coinMult);
    session.score += dmg + absorbed;
    session.xpEarned += crit ? 28 : 16;

    // Charge Fever
    if (session.feverTurns > 0) {
      session.feverTurns -= 1;
      if (session.feverTurns === 0) session.fever = 0;
    } else {
      const feverGain = Math.round((crit ? 35 : 22) * (hasUpgrade('fever_core') ? 1.35 : 1));
      session.fever = Math.min(100, session.fever + feverGain);
      if (session.fever >= 100) {
        session.feverTurns = 2;
        state.meta.feverCount = Number(state.meta.feverCount || 0) + 1;
      }
    }

    window.NCEWorkshop3D?.triggerCardPlay({crit: crit || session.feverTurns > 0, type: spellType, originX, originY});
    session.floatFx = {text: `${crit ? '💥 CRIT ' : '⚔️ '}-${dmg}${absorbed ? ` (破甲${absorbed})` : ''}`, tone: crit ? 'crit' : 'hit'};

    if (session.bossHp <= 0) {
      if (session.mode === 'endless') {
        session.wave += 1;
        session.bossMaxHp = 100 + session.wave * 30;
        session.bossHp = session.bossMaxHp;
        session.bossArmor = 0;
        session.heroHp = Math.min(session.heroMaxHp, session.heroHp + 15);
        session.score += 200;
        const nb = FALLBACK_BOSSES[session.wave % FALLBACK_BOSSES.length];
        session.boss = {...nb, name: `${nb.name} · Wave ${session.wave}`, art: artPath(bossArtFile(nb.icon))};
        session.bossLine = `Wave ${session.wave} 降临！`;
        session.battleLog = `🏆 击败 Wave ${session.wave - 1} Boss！回血 +15，新 Boss 降临！`;
        playSfx('ko');
      } else {
        session.bossLine = '不——竟然在牌桌上被彻底击溃了！';
        window.NCEWorkshop3D?.triggerBossKO();
        playSfx('ko');
        setTimeout(() => { if (session && !session.finished && session.bossHp <= 0) finishBattle(); }, 650);
      }
    }
    return dmg;
  }

  function resetActViewState(sess) {
    if (!sess) return;
    const diff = sess.diff || DIFFICULTIES.normal;
    sess.zhRevealed = diff.showZh && !sess.fogLocked;
    sess.typingOpen = diff.blindDefault;
    sess.cardsRevealed = !diff.blindDefault;
    sess.typingDraft = '';
    sess.typingHint = '';
  }

  function refreshPhrasesForCurrentBeat(sess) {
    if (!sess || sess.bossHp <= 0) return;
    const nextBeat = sess.beats[sess.beatIdx % sess.beats.length];
    if (!nextBeat) return;
    const diff = sess.diff || DIFFICULTIES.normal;
    const nonPhrase = sess.hand.filter(c => c.kind !== 'phrase');
    const nextDecoys = generateSmartDecoys(nextBeat, sess.phrasePool, diff.decoyCount, `chain-${sess.beatIdx}-${Date.now()}`);
    const baseDmg = 32 + (hasUpgrade('blade') ? 6 : 0) + Number(sess.bonusDmg || 0);
    const freshPhrases = seededShuffle([
      {cid: `c${cardSeq++}`, kind: 'phrase', cost: 1, phrase: nextBeat.answer, isMatch: true, dmg: baseDmg, sub: P.typeLabel[nextBeat.type] || '核心词块', desc: '拖入剧情槽触发 🌟共鸣：暴击 + 返还 1💎 + 推进剧情', rarity: 'rare'},
      ...nextDecoys.map(dec => ({cid: `c${cardSeq++}`, kind: 'phrase', cost: 1, phrase: dec, isMatch: false, dmg: baseDmg, sub: P.typeLabel[nextBeat.type] || '核心词块', desc: '拖入剧情槽触发 🌟共鸣：暴击 + 返还 1💎 + 推进剧情', rarity: 'rare'}))
    ], `fp-${sess.beatIdx}-${Date.now()}`);
    sess.hand = [...freshPhrases, ...nonPhrase];
  }

  function usePotion(pIdx) {
    if (!session || session.finished || session.pickingRelic || session.modal || session.heroHp <= 0 || session.bossHp <= 0) return;
    const pid = session.potions?.[pIdx];
    if (!pid) return;
    const pot = POTIONS[pid];
    if (!pot) return;
    session.potions.splice(pIdx, 1);

    if (pid === 'clarify') {
      const decIdx = session.hand.findIndex(c => c.kind === 'phrase' && !c.isMatch);
      let burned = '';
      if (decIdx >= 0) { burned = session.hand[decIdx].phrase; session.hand.splice(decIdx, 1); session.discardCount += 1; }
      const beat = session.beats[session.beatIdx % session.beats.length];
      if (beat) playSentenceAudio(beat.sentence, 1);
      session.fogLocked = false;
      session.zhRevealed = true;
      session.cardsRevealed = true;
      playSfx('resonance', 2);
      session.floatFx = {text: burned ? `🧪 烧毁伪词「${burned}」` : '🧪 迷雾驱散！', tone: 'shield'};
      session.battleLog = burned ? `🧪 饮下洞察药水！直接烧毁伪词牌「${burned}」，播放原声并驱散迷雾！` : '🧪 饮下洞察药水！原声播放并驱散迷雾！';
    } else if (pid === 'mana') {
      session.mana = Math.min(session.maxMana + 4, session.mana + 2);
      playSfx('shield');
      window.NCEWorkshop3D?.triggerCardPlay({type: 'shield'});
      session.floatFx = {text: '⚡ 魔力药水 +2 💎！', tone: 'shield'};
      session.battleLog = '⚡ 饮下魔力药水！立刻回复 +2 💎 法力，尽情释放法术连招！';
    } else if (pid === 'rage') {
      session.fever = 100;
      session.feverTurns = 2;
      state.meta.feverCount = Number(state.meta.feverCount || 0) + 1;
      playSfx('resonance', 4);
      window.NCEWorkshop3D?.triggerCardPlay({crit: true, type: 'arcane'});
      session.floatFx = {text: '🔥 狂暴药水 · 1.65× 暴走！', tone: 'crit'};
      session.battleLog = '🔥 饮下狂暴药水！立刻进入 2 回合 1.65× 暴走状态！';
    }
    renderTableScreen();
  }

  function submitBlindTyping(rawInput) {
    if (!session || session.finished || session.pickingRelic || session.modal || session.heroHp <= 0 || session.bossHp <= 0) return;
    const typed = String(rawInput || '').trim();
    if (!typed) return;
    if (session.mana < 1) {
      playSfx('miss');
      session.floatFx = {text: '💎 法力不足！请点「结束回合」', tone: 'miss'};
      renderTableScreen();
      return;
    }
    session.mana -= 1;
    session.attempts += 1;
    const beat = session.beats[session.beatIdx % session.beats.length];
    const valid = [beat.answer, ...(beat.alternatives || []), ...(beat.readings || [])].map(normalize);
    if (valid.includes(normalize(typed))) {
      session.hits += 1;
      session.combo += 1;
      session.bestCombo = Math.max(session.bestCombo, session.combo);
      const blindMult = hasUpgrade('blind_master') ? 1.8 : 1.5;
      const bonusMult = (session.relics.has('ink') ? 1.45 : 1) * blindMult;
      const baseDmg = 32 + (hasUpgrade('blade') ? 6 : 0) + Number(session.bonusDmg || 0);
      const raw = Math.round((baseDmg + Math.min(18, session.combo * 3)) * bonusMult);
      const dealt = applyDamageToBoss(raw, {crit: true, spellType: 'attack'});
      session.mana = Math.min(session.maxMana + 2, session.mana + 1);
      playSfx('resonance', session.combo + 1);
      playSentenceAudio(beat.sentence, 1);
      session.battleLog = `⌨️ 盲拼绝杀 ${blindMult}×！「${beat.answer}」轰出 -${dealt} HP，返还 +1💎！${beat.note ? `（${beat.note}）` : ''}`;
      session.bossLine = session.bossHp <= 0 ? '连看都不看牌就秒杀了我——！！' : '居然直接盲拼出来？！这伤害太离谱了！';
      if (session.bossHp > 0) {
        session.beatIdx += 1;
        resetActViewState(session);
        refreshPhrasesForCurrentBeat(session);
        checkMidRunRelic();
      }
    } else {
      session.combo = 0;
      session.bossArmor += 6;
      session.typingDraft = typed;
      session.typingHint = maskAnswerHint(beat.answer);
      playSfx('miss');
      window.NCEWorkshop3D?.triggerBossAttack({blocked: true});
      session.floatFx = {text: '⌨️ 拼写偏差！Boss +6 护甲', tone: 'miss'};
      session.battleLog = `拼写「${typed}」未命中！线索：${session.typingHint}（可点 🎧 原声洞察 或直接改写重试）`;
    }
    renderTableScreen();
  }

  function ensureBeatMatchInHand(sess) {
    if (!sess || sess.bossHp <= 0 || sess.finished) return;
    const beat = sess.beats[sess.beatIdx % sess.beats.length];
    if (!beat) return;
    const hasMatch = sess.hand.some(c => c.kind === 'phrase' && c.isMatch && normalize(c.phrase) === normalize(beat.answer));
    if (!hasMatch) refreshPhrasesForCurrentBeat(sess);
  }

  function playHandCard(cid, origin = null) {
    if (!session || session.finished || session.pickingRelic || session.modal || session.heroHp <= 0 || session.bossHp <= 0) return;
    const idx = session.hand.findIndex(c => c.cid === cid);
    if (idx < 0) return;
    const cardEl = ctx.content.querySelector(`[data-hand-card="${cid}"]`);
    const rect = cardEl?.getBoundingClientRect();
    const ox = origin?.x ?? (rect ? rect.left + rect.width / 2 : null);
    const oy = origin?.y ?? (rect ? rect.top + rect.height * 0.35 : null);
    const card = session.hand[idx];
    if (card.kind === 'phrase' && !session.cardsRevealed) {
      session.cardsRevealed = true;
      playSfx('card');
      session.battleLog = '👀 已翻开 3 张语法陷阱牌！（硬核模式翻牌出招伤害 -30%，盲拼可打满暴击）';
      renderTableScreen();
      return;
    }
    if (card.cost > session.mana) {
      playSfx('miss');
      session.floatFx = {text: '💎 法力不足！请点「结束回合」', tone: 'miss'};
      renderTableScreen();
      return;
    }

    session.mana -= card.cost;

    if (card.kind === 'shield') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      session.heroArmor += card.armor;
      playSfx('shield');
      window.NCEWorkshop3D?.triggerCardPlay({type: 'shield', originX: ox, originY: oy});
      session.floatFx = {text: `🛡️ 护甲 +${card.armor}`, tone: 'shield'};
      session.battleLog = `🛡️ 打出「${card.title}」，获得 +${card.armor} 护甲！`;
      // Draw 1 bonus shield ONLY for cards that explicitly have draws:true (prevent infinite loop!)
      if (card.draws && session.hand.length < 7) {
        session.hand.push({cid: `c${cardSeq++}`, kind: 'shield', cost: 1, armor: 10, draws: false, title: '快速格挡', sub: '补盾', desc: '获得 +10 🛡️ 护甲', rarity: 'common'});
      }
      renderTableScreen();
      return;
    }

    if (card.kind === 'scout') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      const beat = session.beats[session.beatIdx % session.beats.length];
      playSentenceAudio(beat.sentence, 1);
      session.mana = Math.min(session.maxMana + 2, session.mana + 1);
      session.fogLocked = false;
      session.zhRevealed = true;
      playSfx('card');
      session.floatFx = {text: '🎧 原声侦察 · 迷雾驱散 · +1💎', tone: 'shield'};
      session.battleLog = `🎧 聆听${P.voice}、驱散中文迷雾，并回复 +1 💎 法力！`;
      renderTableScreen();
      return;
    }

    if (card.kind === 'phrase') {
      session.attempts += 1;
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      const beat = session.beats[session.beatIdx % session.beats.length];
      if (card.isMatch) {
        session.hits += 1;
        session.combo += 1;
        session.bestCombo = Math.max(session.bestCombo, session.combo);
        const hardPenalty = session.diff?.blindDefault ? 0.7 : 1;
        const bonusMult = (session.relics.has('ink') ? 1.45 : 1) * hardPenalty;
        const raw = Math.round((card.dmg + Math.min(18, session.combo * 3)) * bonusMult);
        const dealt = applyDamageToBoss(raw, {crit: true, spellType: 'attack', originX: ox, originY: oy});
        // Refund +1 mana for Story Resonance!
        session.mana = Math.min(session.maxMana + 2, session.mana + 1);
        playSfx('resonance', session.combo);
        playSentenceAudio(beat.sentence, 1);
        session.battleLog = `🌟 剧情共鸣！「${card.phrase}」精准命中 -${dealt} HP，返还 +1💎！${beat.note ? `（${beat.note}）` : ''}`;
        session.bossLine = session.bossHp <= 0 ? '不可能——！！' : '呃啊！竟然识破了我的语法陷阱！';

        // Advance Story to next Act & ALWAYS refresh phrase cards for the new Act (even if Relic triggers!)
        if (session.bossHp > 0) {
          session.beatIdx += 1;
          resetActViewState(session);
          refreshPhrasesForCurrentBeat(session);
          if (session.relics.has('quill') && session.hand.length < 7) {
            session.hand.push({cid: `c${cardSeq++}`, kind: 'shield', cost: 1, armor: 12, draws: false, title: '羽翼护盾', sub: '圣物抽牌', desc: '获得 +12 🛡️ 护甲', rarity: 'common'});
          }
          checkMidRunRelic();
        }
      } else {
        // Decoy Backfire!
        session.combo = 0;
        session.bossArmor += 8;
        playSfx('miss');
        window.NCEWorkshop3D?.triggerBossAttack({blocked: true});
        session.floatFx = {text: '☠️ 语法陷阱反噬！Boss +8 护甲', tone: 'miss'};
        session.bossLine = `哈哈！「${card.phrase}」是语法伪词，我获得 +8 护甲！`;
        session.battleLog = `☠️ 「${card.phrase}」语法或搭配不匹配！${P.trapHint}，或点 🎧 听原声！`;
      }
      renderTableScreen();
      return;
    }

    if (card.kind === 'arcane') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      const diff = session.diff || DIFFICULTIES.normal;
      const rawTiles = splitSentenceToTiles(sentText(card.sentence), diff.arcaneTarget);
      const tiles = rawTiles.map((text, i) => ({idx: i, text, trap: false}));
      const traps = makeArcaneTraps(rawTiles, diff.arcaneTraps, `tr-${card.cid}-${Date.now()}`).map((text, j) => ({idx: 100 + j, text, trap: true}));
      let bank = seededShuffle([...tiles, ...traps], `arc-${card.cid}-${Date.now()}`);
      if (bank.slice(0, tiles.length).every((x, i) => x.idx === i) && bank.length > 1) [bank[0], bank[1]] = [bank[1], bank[0]];
      session.modal = {type: 'arcane', card, tiles, traps, bank, picks: []};
      playSfx('card');
      renderTableScreen();
      return;
    }

    if (card.kind === 'interrogate') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      session.modal = {type: 'interrogate', card, challenge: card.challenge, selected: new Set()};
      playSfx('card');
      renderTableScreen();
      return;
    }

    if (card.kind === 'bugfix') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      session.modal = {type: 'bugfix', card, bugfix: card.bugfix, pickedSeg: '', pickedFix: ''};
      playSfx('card');
      renderTableScreen();
      return;
    }

    if (card.kind === 'order') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      session.modal = {type: 'order', card, orderCh: card.orderCh, picks: []};
      playSfx('card');
      renderTableScreen();
      return;
    }

    if (card.kind === 'ultimate') {
      session.hand.splice(idx, 1);
      session.discardCount += 1;
      session.modal = {type: 'ultimate', card, revealed: false};
      playSfx('card');
      renderTableScreen();
    }
  }

  function checkMidRunRelic() {
    if (!session.relicOffered && session.bossHp > 0 && session.bossHp / session.bossMaxHp <= 0.58) {
      session.relicOffered = true;
      session.pickingRelic = true;
      session.relicChoices = seededShuffle(RELICS, `${session.id}-rel-${Date.now()}`).slice(0, 3);
      playSfx('resonance', 3);
      return true;
    }
    return false;
  }

  function endPlayerTurn() {
    if (!session || session.finished || session.pickingRelic || session.modal || session.heroHp <= 0 || session.bossHp <= 0) return;
    stopCardAudio();

    // Boss executes its telegraphed Intent!
    const intent = session.intents[session.intentIdx % session.intents.length];
    let msg = '';
    if (intent.armor) {
      session.bossArmor += intent.armor;
      msg += `Boss 施放「${intent.name}」获得 +${intent.armor} 护甲；`;
    }
    if (intent.dmg) {
      const effectiveDmg = session.bossStunned ? Math.max(1, Math.floor(intent.dmg / 2)) : intent.dmg;
      const wasStunned = session.bossStunned;
      session.bossStunned = false;
      const blocked = Math.min(session.heroArmor, effectiveDmg);
      const hpDmg = effectiveDmg - blocked;
      session.heroArmor = Math.max(0, session.heroArmor - blocked);
      if (hpDmg > 0) {
        session.heroHp = Math.max(0, session.heroHp - hpDmg);
        session.tookDamage = true;
        window.NCEWorkshop3D?.triggerBossAttack({blocked: false});
        playSfx('miss');
        session.floatFx = {text: `💢 Boss 攻击 -${hpDmg} HP${wasStunned ? ' (眩晕减半)' : ''}`, tone: 'miss'};
        msg += `「${intent.name}」${wasStunned ? '因眩晕伤害减半，' : ''}造成 ${hpDmg} 伤害${blocked ? `（护甲格挡 ${blocked}）` : ''}！`;
      } else {
        window.NCEWorkshop3D?.triggerBossAttack({blocked: true});
        playSfx('shield');
        session.floatFx = {text: `🛡️ 完美格挡 ${blocked} 伤！`, tone: 'shield'};
        msg += `🛡️ 你的护甲完美挡下了「${intent.name}」（${blocked} 伤）！`;
      }
    } else {
      session.bossStunned = false;
    }
    if (intent.kind === 'curse') {
      session.cursedNextTurn = true;
      session.fogLocked = true;
      session.zhRevealed = false;
      msg += session.diff?.id === 'easy' ? ' 下回合手牌将混入额外伪词！' : ' 下回合中文提示被迷雾封锁（需用原声洞察驱散）！';
    } else {
      session.fogLocked = false;
    }

    if (session.heroHp <= 0) {
      if (session.mode === 'endless') finishBattle();
      else renderDefeatScreen();
      return;
    }

    // Start Next Player Turn!
    session.turn += 1;
    session.intentIdx += 1;
    session.discardCount += session.hand.length;
    session.mana = session.maxMana + (session.relics.has('mana') ? 1 : 0);
    session.heroArmor = session.relics.has('wall') ? 8 : 0;
    session.hand = makeHandForTurn(session);
    session.battleLog = msg || '新回合开始！法力已回满，挑选你的出牌连招！';
    playSfx('turn');
    renderTableScreen();
  }

  // =========================================================================
  // FULL-SCREEN 3D CARD TABLE RENDERER
  // =========================================================================
  function cardHTML(card, idx, total) {
    const mid = (total - 1) / 2;
    const offset = idx - mid;
    const rot = (offset * (total >= 6 ? 2.5 : 3.1)).toFixed(1);
    const ty = Math.round(Math.abs(offset) * Math.abs(offset) * (total >= 6 ? 1.2 : 1.6));
    const faceDown = card.kind === 'phrase' && !session.cardsRevealed;
    const unplayable = !faceDown && card.cost > session.mana;
    const icon = faceDown ? '🔒'
      : card.kind === 'phrase' ? '⚔️'
      : card.kind === 'shield' ? '🛡️'
      : card.kind === 'scout' ? '🎧'
      : card.kind === 'arcane' ? '✨'
      : card.kind === 'interrogate' ? '⚖️'
      : card.kind === 'bugfix' ? '🔎'
      : card.kind === 'order' ? '🧩'
      : '🎙';
    const headline = faceDown ? '点此翻牌' : (card.kind === 'phrase' ? card.phrase : card.title);
    const desc = faceDown ? '硬核盲拼中 · 点击可翻开3张陷阱牌（-30%伤）' : card.desc;
    return `<button type="button" class="ws-tcard kind-${card.kind} rarity-${card.rarity}${unplayable ? ' cant-play' : ''}${faceDown ? ' face-down' : ''}" data-hand-card="${escape(card.cid)}" style="--rot:${rot}deg;--ty:${ty}px;--z:${idx + 1}"${unplayable ? ' aria-disabled="true"' : ''}>
      <span class="ws-tcard-cost" aria-label="法力消耗 ${card.cost}">${card.cost}</span>
      <span class="ws-tcard-key">${idx + 1}</span>
      <span class="ws-tcard-art" aria-hidden="true">${icon}</span>
      <span class="ws-tcard-sub">${escape(faceDown ? '硬核遮蔽' : card.sub)}</span>
      <strong class="ws-tcard-name"${card.kind === 'phrase' && !faceDown ? ` lang="${P.code}"` : ''}>${escape(headline)}</strong>
      <span class="ws-tcard-desc">${escape(desc)}</span>
    </button>`;
  }

  function renderTableOverlayHTML() {
    const beat = session.beats[session.beatIdx % session.beats.length];
    const intent = session.intents[session.intentIdx % session.intents.length];
    const bossPct = Math.round((session.bossHp / Math.max(1, session.bossMaxHp)) * 100);
    const heroPct = Math.round((session.heroHp / Math.max(1, session.heroMaxHp)) * 100);
    const feverOn = session.feverTurns > 0;
    const isEndless = session.mode === 'endless';
    const isGauntlet = session.mode === 'gauntlet';
    const actNum = (session.beatIdx % session.beats.length) + 1;
    const effDmg = session.bossStunned ? Math.max(1, Math.floor((intent.dmg || 0) / 2)) : intent.dmg;

    const intentText = session.bossStunned
      ? `💫 已眩晕 · ⚔️ 攻 ${effDmg}（原 ${intent.dmg} 减半）`
      : intent.kind === 'armor'
      ? `🛡️ 护甲 +${intent.armor} · ⚔️ 攻 ${intent.dmg}`
      : intent.kind === 'curse'
      ? `☠️ 伪词干扰 · ⚔️ 攻 ${intent.dmg}`
      : `⚔️ 准备攻击 ${intent.dmg}`;

    const modalHTML = session.modal ? renderTableModalHTML(session.modal)
      : session.pickingRelic ? renderRelicOverlayHTML() : '';

    return `<div class="ws-tbl-top">
        <div class="ws-tbl-nav">
          ${isGauntlet ? '<button type="button" class="ws-tbl-pill" data-g-back title="返回远征地图">✕ 回远征图</button>' : `<a class="ws-tbl-pill" href="${H}" title="返回地图">✕ 退出</a>`}
          <span class="ws-tbl-lesson">${isEndless ? `♾️ 无尽尖塔 Wave ${session.wave} · ${session.score}分` : isGauntlet ? `🏰 尖塔远征 第 ${session.gauntletFloor}/5 层 · ${escape(session.lesson.title)}` : `${ctx.lessonLabel(session.lesson)}${P.sep}${escape(session.lesson.title)}`}</span>
          ${!isGauntlet ? difficultyPillsHTML(true) : ''}
          <button type="button" class="ws-tbl-pill" data-toggle-focus title="切换沉浸全屏">${fullscreenFocus ? '🗗 退出全屏' : '⛶ 沉浸全屏'}</button>
          ${!isEndless && !isGauntlet ? `<a class="ws-tbl-pill" href="${ctx.lessonURL(session.id)}">📖 精读</a>` : ''}
          <button type="button" class="ws-tbl-pill" data-ws-sound>${state.meta?.sound !== false ? '🔊' : '🔇'}</button>
        </div>

        <div class="ws-boss-plate">
          <div class="ws-boss-intent ${intent.kind}${session.bossStunned ? ' stunned' : ''}" title="点击结束回合后 Boss 将执行此行动！">
            <strong>${intentText}</strong>
            <small>「${escape(intent.name)}」</small>
          </div>
          <div class="ws-boss-medallion${session.bossArmor ? ' armored' : ''}${bossPct <= 52 && session.bossHp > 0 ? ' enraged' : ''}${session.bossHp <= 0 ? ' dead' : ''}" style="--boss-c:${session.boss.color}">
            <div class="ws-boss-frame">
              <img src="${escape(session.boss.art || artPath(bossArtFile(session.boss.icon)))}" alt="${escape(session.boss.name)}">
              <span class="ws-boss-sheen" aria-hidden="true"></span>
            </div>
            <div class="ws-boss-plaque">
              <span class="ws-boss-plaque-name">${escape(session.boss.name)}</span>
              <span class="ws-boss-plaque-hp">${session.bossArmor ? `<em class="ws-armor-badge">🛡️${session.bossArmor}</em> ` : ''}<strong>${session.bossHp}</strong>/${session.bossMaxHp}</span>
            </div>
            <div class="ws-boss-hp-bar"><span style="width:${bossPct}%"></span></div>
          </div>
          <div class="ws-boss-quote">“${escape(session.bossLine)}”</div>
        </div>
      </div>

      <div class="ws-tbl-mid">
        ${session.floatFx ? `<div class="ws-big-fx ${session.floatFx.tone}">${escape(session.floatFx.text)}</div>` : ''}
        <div class="ws-story-scroll" data-drop-zone>
          <div class="ws-scroll-head">
            <span class="ws-act-badge">📖 课文第 ${actNum}/${session.beats.length} 幕 · ${escape(beat.actTitle || (session.zhRevealed && beat.sentence.meaning ? (beat.sentence.meaning.length > 20 ? `${beat.sentence.meaning.slice(0, 19)}…` : beat.sentence.meaning) : P.typeLabel[beat.type] || '核心词块'))}</span>
            <div class="ws-scroll-audio">
              <button type="button" class="ws-tbl-pill${session.typingOpen ? ' active' : ''}" data-toggle-typing title="快捷键 T：直接键盘盲拼触发 1.5× 暴击">⌨️ ${session.typingOpen ? '收起盲拼' : '盲拼 1.5×'}</button>
              ${beat.sentence.meaning ? `<button type="button" class="ws-tbl-pill" data-toggle-zh${session.fogLocked ? ' disabled title="Boss 迷雾封锁中，打出原声洞察可驱散"' : ''}>${session.fogLocked ? '🌫 迷雾封锁' : session.zhRevealed ? '🙈 隐中文' : '👁 中文'}</button>` : ''}
              <button type="button" class="ws-tbl-pill" data-play-beat="1" title="快捷键 R">🔊 听原句</button>
              <button type="button" class="ws-tbl-pill" data-play-beat="0.78" title="快捷键 S">🐢 0.8×</button>
            </div>
          </div>
          <p class="ws-scroll-en" lang="${P.code}">${escape(beat.before)}<button type="button" class="ws-rune-slot" data-toggle-typing title="点击开启或收起键盘盲拼">${session.typingOpen ? '键入缺失词块 → 1.5× 暴击' : '拖入/点选共鸣词块牌'}</button>${escape(beat.after)}</p>
          ${session.typingOpen ? `<form class="ws-blind-form" data-blind-form>
            <input type="text" class="ws-blind-input" data-blind-input lang="${P.code}" autocomplete="off" spellcheck="false" value="${escape(session.typingDraft)}" placeholder="盲拼输入${P.name}词块（${P.code === 'ja' ? [...beat.answer.trim()].length : answerUnits(beat.answer)} ${P.unit}）… 回车暴击">
            <button type="button" class="ws-tbl-pill" data-blind-hint title="显示${P.hint}">💡 线索</button>
            <button type="submit" class="ws-blind-submit">⚡ 1.5× 暴击</button>
          </form>${session.typingHint ? `<p class="ws-blind-hint-line">💡 ${P.hint}：<code>${escape(session.typingHint)}</code></p>` : ''}` : ''}
          ${beat.sentence.meaning && session.zhRevealed ? `<p class="ws-scroll-zh">${escape(beat.sentence.meaning)}</p>` : ''}
        </div>
        <div class="ws-battle-toast">${escape(session.battleLog)}</div>
      </div>

      <div class="ws-tbl-bot">
        <div class="ws-player-dock left">
          <div class="ws-mana-orb" title="当前可用法力 / 每回合最大法力">
            <strong>${session.mana}</strong><small>/${session.maxMana + (session.relics.has('mana') ? 1 : 0)}</small>
            <span>💎 法力</span>
          </div>
          <div class="ws-hero-stack">
            ${session.potions?.length ? `<div class="ws-potion-belt" aria-label="战斗药水腰带">${session.potions.map((pid, pi) => {
              const p = POTIONS[pid];
              return p ? `<button type="button" class="ws-potion-btn" data-use-potion="${pi}" title="${escape(p.name)}：${escape(p.desc)}">${p.icon}</button>` : '';
            }).join('')}</div>` : ''}
            <div class="ws-hero-plate">
              <div class="ws-hero-hp-row">
                <span>❤️ <strong>${session.heroHp}</strong>/${session.heroMaxHp}</span>
                ${session.heroArmor ? `<span class="ws-armor-badge">🛡️ ${session.heroArmor}</span>` : ''}
                ${session.combo >= 2 ? `<span class="ws-combo-pill hot">🔥 ${session.combo}</span>` : ''}
              </div>
              <div class="ws-hero-hp-bar"><span style="width:${heroPct}%"></span></div>
              <div class="ws-mini-meta">
                <span class="${feverOn ? 'fever-txt' : ''}">${feverOn ? `🔥 暴走 (${session.feverTurns})` : `⚡ 暴走 ${session.fever}%`}</span>
                <span>🪙 ${session.coinsEarned}</span>
                ${[...session.relics].map(id => RELICS.find(r => r.id === id)?.icon || '').join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="ws-hand-fan" data-hand-fan aria-label="手牌区">${session.hand.map((c, i) => cardHTML(c, i, session.hand.length)).join('')}</div>

        <div class="ws-player-dock right">
          <button type="button" class="ws-end-turn-btn${session.hand.every(c => c.cost > session.mana) ? ' pulse-ready' : ''}" data-end-turn title="快捷键 Space">
            <strong>结束回合</strong>
            <small>${session.hand.every(c => c.cost > session.mana) ? '法力用尽 · 点此续费 ⏭' : `Turn ${session.turn} ⏭`}</small>
          </button>
          <span class="ws-pile-meta">🗑️ 弃牌 ${session.discardCount}</span>
        </div>
      </div>
      <svg class="ws-target-svg" data-target-svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
      ${modalHTML}`;
  }

  function renderTableModalHTML(modal) {
    if (modal.type === 'arcane') {
      const lookup = idx => modal.bank.find(item => item.idx === idx)?.text || '';
      const trapCount = modal.traps?.length || 0;
      const placed = modal.picks.map((ti, pos) => `<button type="button" class="ws-tile placed" data-arc-pop="${pos}" lang="${P.code}">${escape(lookup(ti))}</button>`).join('');
      const bank = modal.bank.map(item => {
        const used = modal.picks.includes(item.idx);
        const full = !used && modal.picks.length >= modal.tiles.length;
        return `<button type="button" class="ws-tile${used ? ' used' : ''}" data-arc-push="${item.idx}" lang="${P.code}"${used || full ? ' disabled' : ''}>${escape(item.text)}</button>`;
      }).join('');
      return `<div class="ws-tbl-modal-backdrop"><section class="ws-tbl-modal">
        <span class="ws-card-badge">✨ 奥术拼句 · 语序风暴（已选 ${modal.picks.length}/${modal.tiles.length} 块${trapCount ? ` · 含 ${trapCount} 个语法伪块` : ''}）</span>
        <h2>按中文意思重构原句${trapCount ? `，识破并弃用 ${trapCount} 个语法陷阱块` : ''}！</h2>
        <p class="ws-modal-zh">${escape(modal.card.sentence.meaning || '请按正确语序点击词块')}</p>
        <div class="ws-tile-tray">${placed || '<span class="ws-tray-placeholder">👇 点击下方词块拼句…</span>'}</div>
        <div class="ws-tile-bank">${bank}</div>
        <div class="ws-tile-tools">
          <button type="button" class="ws-chip-btn" data-arc-cancel>✕ 取消（退还法力）</button>
          <button type="button" class="ws-chip-btn" data-arc-hint>💡 提示一块</button>
          <button type="button" class="ws-chip-btn" data-arc-audio>🔊 听原音</button>
          <button type="button" class="ws-button ws-cta-glow" data-arc-cast${modal.picks.length === modal.tiles.length ? '' : ' disabled'}>${modal.picks.length === modal.tiles.length ? '⚡ 释放风暴！' : `⚡ 还差 ${modal.tiles.length - modal.picks.length} 块`}</button>
        </div>
      </section></div>`;
    }

    if (modal.type === 'interrogate') {
      const ch = modal.challenge;
      const optsHTML = ch.options.map(o => {
        const picked = modal.selected.has(o.id);
        return `<button type="button" class="ws-int-opt${picked ? ' selected' : ''}" data-int-opt="${escape(o.id)}"><span class="ws-int-check">${picked ? '✓' : ''}</span><span>${escape(o.text)}</span></button>`;
      }).join('');
      return `<div class="ws-tbl-modal-backdrop"><section class="ws-tbl-modal interrogate">
        <span class="ws-card-badge">⚖️ 深度审讯 · 逻辑反击（请选出 ${ch.targetCount} 项准确论据）</span>
        <h2 lang="${P.questionLang}">“${escape(ch.question)}”</h2>
        <p class="ws-modal-zh">Boss 抛出课文核心追问！选出本问对应的 ${ch.targetCount} 条关键事实/结构，轰出 46 点穿透暴击！</p>
        <div class="ws-int-grid">${optsHTML}</div>
        <div class="ws-tile-tools">
          <button type="button" class="ws-chip-btn" data-int-cancel>✕ 取消（退还法力）</button>
          <button type="button" class="ws-button ws-cta-glow" data-int-cast${modal.selected.size === ch.targetCount ? '' : ' disabled'}>${modal.selected.size === ch.targetCount ? '⚖️ 逻辑反击！' : `⚖️ 请再选 ${ch.targetCount - modal.selected.size} 项`}</button>
        </div>
      </section></div>`;
    }

    if (modal.type === 'bugfix') {
      const bf = modal.bugfix;
      const segsHTML = bf.segments.map(seg => {
        const active = modal.pickedSeg === seg.id;
        return `<button type="button" class="ws-bug-seg${active ? ' selected' : ''}" data-bug-seg="${escape(seg.id)}" lang="${P.code}">${escape(seg.text)}</button>`;
      }).join(' ');
      const fixHTML = bf.fixChoices.map(ch => {
        const active = modal.pickedFix === ch;
        return `<button type="button" class="ws-bug-fix${active ? ' selected' : ''}" data-bug-fix="${escape(ch)}" lang="${P.code}">${escape(ch)}</button>`;
      }).join('');
      const ready = Boolean(modal.pickedSeg && modal.pickedFix);
      return `<div class="ws-tbl-modal-backdrop"><section class="ws-tbl-modal bugfix">
        <span class="ws-card-badge">🔎 语法捉虫 · 纠错眩晕（命中使 Boss 下回合伤害减半！）</span>
        <h2>第 1 步点选病句片段 → 第 2 步选出正确替换词块！</h2>
        <div class="ws-bug-sentence">${segsHTML}</div>
        <div class="ws-bug-fixes">${fixHTML}</div>
        <div class="ws-tile-tools">
          <button type="button" class="ws-chip-btn" data-bug-cancel>✕ 取消（退还法力）</button>
          <button type="button" class="ws-button ws-cta-glow" data-bug-cast${ready ? '' : ' disabled'}>${ready ? '🔎 纠错眩晕 Boss！' : !modal.pickedSeg ? '🔎 请先点上方病句片段' : '🔎 请再选下方正确替换词'}</button>
        </div>
      </section></div>`;
    }

    if (modal.type === 'order') {
      const oc = modal.orderCh;
      const placed = modal.picks.map((idx, pos) => {
        const item = oc.items[idx];
        return `<button type="button" class="ws-ord-item placed" data-ord-pop="${pos}"><strong>#${pos + 1}</strong><span lang="${P.code}">${escape(item?.text || '')}</span></button>`;
      }).join('');
      const bank = oc.shuffled.map(item => {
        const used = modal.picks.includes(item.idx);
        return `<button type="button" class="ws-ord-item${used ? ' used' : ''}" data-ord-pick="${item.idx}"${used ? ' disabled' : ''}><span lang="${P.code}">${escape(item.text)}</span></button>`;
      }).join('');
      return `<div class="ws-tbl-modal-backdrop"><section class="ws-tbl-modal order">
        <span class="ws-card-badge">🧩 段落重构 · 剧情洪流（${modal.picks.length}/${oc.items.length}）</span>
        <h2>按课文剧情先后重排句子 → 50 点穿透暴击 + 回血 +12 ❤️！</h2>
        <div class="ws-ord-tray">${placed || '<span class="ws-tray-placeholder">👇 按故事发展先后顺序点击下方句子…</span>'}</div>
        <div class="ws-ord-bank">${bank}</div>
        <div class="ws-tile-tools">
          <button type="button" class="ws-chip-btn" data-ord-cancel>✕ 取消（退还法力）</button>
          <button type="button" class="ws-chip-btn" data-ord-hint>💡 提示一句</button>
          <button type="button" class="ws-button ws-cta-glow" data-ord-cast${modal.picks.length === oc.items.length ? '' : ' disabled'}>${modal.picks.length === oc.items.length ? '🌊 释放剧情洪流！' : `🌊 还差 ${oc.items.length - modal.picks.length} 句`}</button>
        </div>
      </section></div>`;
    }

    if (modal.type === 'ultimate') {
      const canRec = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
      const isRec = Boolean(session.recorder && session.recorder.state === 'recording');
      return `<div class="ws-tbl-modal-backdrop"><section class="ws-tbl-modal legend">
        <span class="ws-card-badge">🎙 金色传说 · 口语绝杀奥义</span>
        <h2>先开口说出这句${P.name}，掀牌对照原声释放 55 点穿透暴击！</h2>
        <p class="ws-modal-zh">${escape(modal.card.sentence.meaning)}</p>
        <div class="ws-kw-row" style="justify-content:center;margin-bottom:14px">${modal.card.keywords.map(k => `<span class="ws-kw-chip" lang="${P.code}">${escape(k)}</span>`).join('')}</div>
        ${!modal.revealed ? `<div class="ws-speak-actions">
          ${canRec ? `<button type="button" class="ws-button secondary${isRec ? ' recording' : ''}" data-ult-mic>${isRec ? '⏹ 停止录音' : '🎙 录下口语（可选）'}</button>` : ''}
          <button type="button" class="ws-button ws-cta-glow" data-ult-reveal>👀 掀牌 & 听原声对照</button>
        </div>` : `<div>
          <p class="ws-reveal-en" lang="${P.code}">${escape(sentText(modal.card.sentence))}</p>
          ${session.recordingUrl ? `<div class="ws-rec-playback" style="justify-content:center"><audio controls src="${session.recordingUrl}"></audio></div>` : ''}
          <div class="ws-speak-rate" style="margin-top:12px">
            <button type="button" class="ws-rate-btn great" data-ult-rate="great">💥 流畅说出<small>55 点穿透绝杀！</small></button>
            <button type="button" class="ws-rate-btn ok" data-ult-rate="ok">⚔️ 略卡但说出了<small>32 点伤害</small></button>
            <button type="button" class="ws-rate-btn miss" data-ult-rate="miss">😅 没想起来<small>退还 1💎 法力</small></button>
          </div>
        </div>`}
      </section></div>`;
    }
    return '';
  }

  function renderRelicOverlayHTML() {
    return `<div class="ws-tbl-modal-backdrop"><section class="ws-tbl-modal legend">
      <div style="font-size:40px;line-height:1">🎁</div>
      <span class="ws-card-badge">半程奇遇 · 尖塔宝箱开启</span>
      <h2>Boss 血量过半！选 1 件圣物永久强化本局</h2>
      <div class="ws-relic-grid">${session.relicChoices.map(r => `<button type="button" class="ws-relic-card" data-pick-relic="${escape(r.id)}"><span class="ws-relic-icon">${r.icon}</span><strong>${escape(r.name)}</strong><p>${escape(r.desc)}</p><span class="ws-relic-cta">装备圣物 →</span></button>`).join('')}</div>
    </section></div>`;
  }

  function renderTableScreen() {
    if (!session) return;
    document.body.classList.toggle('ws-focus-mode', fullscreenFocus);
    if (session.finished) { renderVictoryScreen(); return; }
    ensureBeatMatchInHand(session);

    const boardUrl = artPath(boardArtFile(session.lesson?.title || '', session.boss.icon));
    const existing = ctx.content.querySelector('[data-ws-table-shell]');
    if (existing) {
      const bg = existing.querySelector('[data-ws-board-bg]');
      if (bg && bg.dataset.src !== boardUrl) { bg.src = boardUrl; bg.dataset.src = boardUrl; }
      const ui = existing.querySelector('[data-ws-table-ui]');
      if (ui) ui.innerHTML = renderTableOverlayHTML();
      existing.classList.toggle('fever-on', session.feverTurns > 0);
      // mount 幂等：画布已在宿主里只同步场景；若重开牌局时已 unmount，则重新启动渲染循环。
      window.NCEWorkshop3D?.mount(existing.querySelector('[data-ws-3d-host]'), sceneSnapshot());
    } else {
      ctx.content.innerHTML = `<section class="ws-3d-table-shell${session.feverTurns > 0 ? ' fever-on' : ''}" data-ws-table-shell>
        <div class="ws-3d-board-layer" aria-hidden="true">
          <img class="ws-3d-board-img" data-ws-board-bg data-src="${escape(boardUrl)}" src="${escape(boardUrl)}" alt="">
          <div class="ws-3d-vignette"></div>
        </div>
        <div class="ws-3d-table-canvas-host" data-ws-3d-host></div>
        <div class="ws-3d-table-ui" data-ws-table-ui>${renderTableOverlayHTML()}</div>
      </section>`;
      const host = ctx.content.querySelector('[data-ws-3d-host]');
      const okGL = window.NCEWorkshop3D?.mount(host, sceneSnapshot());
      if (okGL) ctx.content.querySelector('[data-ws-table-shell]')?.setAttribute('data-webgl-live', '1');
    }
  }

  function renderDefeatScreen() {
    window.NCEWorkshop3D?.unmount();
    document.body.classList.remove('ws-focus-mode');
    if (session.mode === 'gauntlet' && gauntletRun) {
      const fl = session.gauntletFloor;
      gauntletRun = null;
      ctx.content.innerHTML = `<div class="ws-hub-wrap"><section class="ws-victory-card hearts-out">
        <div class="ws-victory-portrait"><img src="${escape(session.boss.art || artPath(bossArtFile(session.boss.icon)))}" alt=""></div>
        <h1>尖塔远征止步于第 ${fl}/5 层！</h1>
        <p class="muted">Boss 还剩 ${session.bossHp} HP · 已获得本场金币与经验，整顿卡组再来登顶！</p>
        <div class="ws-victory-btns">
          <button type="button" class="ws-button ws-cta-glow" data-gauntlet-restart>🏰 重新开启 5 层远征</button>
          <a class="ws-button secondary" href="${H}">🗺 返回讨伐地图</a>
        </div>
      </section></div>`;
      return;
    }
    ctx.content.innerHTML = `<div class="ws-hub-wrap"><section class="ws-victory-card hearts-out">
      <div class="ws-victory-portrait"><img src="${escape(session.boss.art || artPath(bossArtFile(session.boss.icon)))}" alt=""></div>
      <h1>牌局落败！Boss 还剩 ${session.bossHp} HP</h1>
      <p class="muted">小技巧：看清 Boss 顶部意图，出 🛡️ 护盾牌抵挡重击，并用 🧪 药水腰带与 🎧「原声洞察」扭转战局！</p>
      <div class="ws-victory-btns">
        <button type="button" class="ws-button ws-cta-glow" data-revive>💖 满血复活再战</button>
        <button type="button" class="ws-button secondary" data-replay-run>↺ 重新开桌</button>
        <a class="ws-button secondary" href="${H}">返回讨伐地图</a>
      </div>
    </section></div>`;
  }

  function finishBattle() {
    stopCardAudio();
    cleanupRecorder();
    window.NCEWorkshop3D?.unmount();
    document.body.classList.remove('ws-focus-mode');
    session.finished = true;

    const accuracy = session.attempts ? Math.round((session.hits / session.attempts) * 100) : 100;
    const elapsedSec = Math.max(1, Math.round((Date.now() - session.startedAt) / 1000));
    const isEndless = session.mode === 'endless';

    if (session.mode === 'gauntlet' && gauntletRun) {
      handleGauntletFloorWin(accuracy, elapsedSec);
      return;
    }

    if (isEndless) {
      const prevBest = Number(state.meta.bestEndless || 0);
      state.meta.bestEndless = Math.max(prevBest, session.score);
      state.meta.coins = Number(state.meta.coins || 0) + session.coinsEarned;
      state.meta.xp = Number(state.meta.xp || 0) + session.xpEarned;
      state.meta.bestCombo = Math.max(Number(state.meta.bestCombo || 0), session.bestCombo);
      saveState();
      session.summary = {isEndless: true, isNewRecord: session.score > prevBest, score: session.score, wave: session.wave, accuracy, elapsedSec};
      renderVictoryScreen();
      return;
    }

    const rank = (!session.revived && accuracy >= 88 && !session.tookDamage) ? 'S'
      : (!session.revived && accuracy >= 75) ? 'A' : 'B';
    const stars = rank === 'S' ? 3 : rank === 'A' ? 2 : 1;
    const totalCoins = session.coinsEarned + (rank === 'S' ? 70 : rank === 'A' ? 40 : 25);

    const st = ensureLesson(session.id);
    for (const k of LEGACY_STAGE_KEYS) st.completed[k] = true;
    st.arcade.runs = Number(st.arcade.runs || 0) + 1;
    st.arcade.bestStars = Math.max(Number(st.arcade.bestStars || 0), stars);
    const ro = {'': 0, B: 1, A: 2, S: 3};
    if ((ro[rank] || 0) > (ro[st.arcade.bestRank] || 0)) st.arcade.bestRank = rank;
    st.arcade.bestAccuracy = Math.max(Number(st.arcade.bestAccuracy || 0), accuracy);
    st.arcade.bestCombo = Math.max(Number(st.arcade.bestCombo || 0), session.bestCombo);
    st.arcade.lastPlayed = today();

    if (session.mode === 'review' && st.review?.due && st.review.due <= today()) {
      const next = Number(st.review.step ?? 0) + 1;
      st.review = next >= REVIEW_DAYS.length ? {step: REVIEW_DAYS.length, due: ''} : {step: next, due: addDays(new Date(), REVIEW_DAYS[next])};
    } else if (!st.review?.due && st.review?.step === null) {
      st.review = {step: 0, due: addDays(new Date(), REVIEW_DAYS[0])};
    }

    state.meta.xp = Number(state.meta.xp || 0) + session.xpEarned + stars * 35;
    state.meta.coins = Number(state.meta.coins || 0) + totalCoins;
    state.meta.bestCombo = Math.max(Number(state.meta.bestCombo || 0), session.bestCombo);
    if (!session.tookDamage && !session.revived) state.meta.perfectWins = Number(state.meta.perfectWins || 0) + 1;
    if (rank === 'S') state.meta.sRanks = Number(state.meta.sRanks || 0) + 1;
    saveState();

    session.summary = {isEndless: false, rank, stars, accuracy, elapsedSec, totalCoins, nextDue: st.review?.due || ''};
    renderVictoryScreen();
  }

  function renderVictoryScreen() {
    const sum = session.summary;
    const mins = Math.floor(sum.elapsedSec / 60);
    const secs = String(sum.elapsedSec % 60).padStart(2, '0');

    if (sum.isEndless) {
      ctx.content.innerHTML = `<div class="ws-hub-wrap"><section class="ws-victory-card" data-victory-card>
        <div class="ws-victory-emoji">♾️</div>
        ${sum.isNewRecord ? '<span class="ws-badge done">🎉 刷新个人最高分！</span>' : ''}
        <h1>无尽 3D 尖塔战报 · 得分 ${sum.score}</h1>
        <div class="ws-victory-stats">
          <div class="ws-vstat"><strong>Wave ${sum.wave}</strong><span>到达波次</span></div>
          <div class="ws-vstat"><strong>🔥 ${session.bestCombo}</strong><span>最高共鸣</span></div>
          <div class="ws-vstat"><strong>${sum.accuracy}%</strong><span>出牌精准率</span></div>
          <div class="ws-vstat"><strong>🪙 +${session.coinsEarned}</strong><span>战利品</span></div>
        </div>
        <div class="ws-victory-btns">
          <button type="button" class="ws-button ws-cta-glow" data-restart-endless>♾️ 再战一局</button>
          <a class="ws-button secondary" href="${H}">🗺 返回讨伐地图</a>
        </div>
      </section></div>`;
      burstConfetti(ctx.content.querySelector('[data-victory-card]'));
      return;
    }

    const idx = ctx.catalog.findIndex(item => item.id === session.id);
    const nextLesson = idx >= 0 && idx + 1 < ctx.catalog.length ? ctx.catalog[idx + 1] : null;
    ctx.content.innerHTML = `<div class="ws-hub-wrap"><section class="ws-victory-card" data-victory-card>
      <div class="ws-rank-stamp rank-${sum.rank}">${sum.rank}</div>
      <div class="ws-victory-portrait"><img src="${escape(session.boss.art || artPath(bossArtFile(session.boss.icon)))}" alt=""></div>
      <div class="ws-victory-stars">${starsHTML(sum.stars)}</div>
      <h1>牌桌凯旋！击败「${escape(session.boss.name)}」</h1>
      <p class="muted">${ctx.lessonLabel(session.lesson)}${P.sep}${escape(session.lesson.title)} · 3D 雕像已收录图鉴！</p>
      <div class="ws-victory-stats">
        <div class="ws-vstat"><strong>${sum.accuracy}%</strong><span>出牌精准率</span></div>
        <div class="ws-vstat"><strong>🔥 ${session.bestCombo}</strong><span>最高连击</span></div>
        <div class="ws-vstat"><strong>🪙 +${sum.totalCoins}</strong><span>金币战利品</span></div>
        <div class="ws-vstat"><strong>${mins}:${secs}</strong><span>用时 (${session.turn}回合)</span></div>
      </div>
      <p class="ws-review-note">${sum.nextDue ? `📅 Boss 将于 <strong>${escape(sum.nextDue)}</strong> 复活邀你再战（D1/D3/D7/D14/D30）` : '👑 本课五轮复习已全部圆满通关！'}</p>
      <div class="ws-victory-btns">
        ${nextLesson ? `<a class="ws-button ws-cta-glow" href="${H}/${escape(nextLesson.id)}">🃏 挑战下一课：${ctx.lessonLabel(nextLesson)} →</a>` : `<a class="ws-button ws-cta-glow" href="${H}">👑 返回讨伐地图</a>`}
        <button type="button" class="ws-button secondary" data-replay-run>↺ 再战一局刷 S 级</button>
        <a class="ws-button secondary" href="${H}">👾 查看 3D 图鉴</a>
      </div>
    </section></div>`;
    burstConfetti(ctx.content.querySelector('[data-victory-card]'));
  }

  // =========================================================================
  // HEARTHSTONE DRAG-TO-PLAY TARGETING ARROW
  // =========================================================================
  function onPointerDown(event) {
    const cardBtn = event.target.closest('[data-hand-card]');
    if (!cardBtn || !session || session.finished || session.modal || session.pickingRelic || session.heroHp <= 0 || session.bossHp <= 0 || cardBtn.getAttribute('aria-disabled') === 'true') return;
    const rect = cardBtn.getBoundingClientRect();
    dragState = {
      cid: cardBtn.dataset.handCard,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left + rect.width / 2,
      originY: rect.top + rect.height * 0.3,
      moved: false,
      el: cardBtn
    };
  }

  function onPointerMove(event) {
    if (!dragState) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    // Only engage drag-targeting arrow on intentional upward drag or wide drag (prevents swallowing trackpad jitter clicks!)
    if (!dragState.moved && (dy < -36 || Math.hypot(dx, dy) > 48)) {
      dragState.moved = true;
      dragState.el.classList.add('dragging');
      ctx.content.querySelector('[data-drop-zone]')?.classList.add('drop-ready');
    }
    if (!dragState.moved) return;
    window.NCEWorkshop3D?.setDragging(true, event.clientX, event.clientY);
    const shell = ctx.content.querySelector('[data-ws-table-shell]');
    const svg = shell?.querySelector('[data-target-svg]');
    if (!shell || !svg) return;
    const sr = shell.getBoundingClientRect();
    const x1 = ((dragState.originX - sr.left) / sr.width) * 100;
    const y1 = ((dragState.originY - sr.top) / sr.height) * 100;
    const x2 = ((event.clientX - sr.left) / sr.width) * 100;
    const y2 = ((event.clientY - sr.top) / sr.height) * 100;
    const cx = (x1 + x2) / 2;
    const cy = Math.min(y1, y2) - 18;
    svg.innerHTML = `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="#ffd166" stroke-width="0.9" stroke-dasharray="2 1.2" stroke-linecap="round"/><circle cx="${x2}" cy="${y2}" r="1.6" fill="#ffd166"/>`;
  }

  function onPointerUp(event) {
    if (!dragState) return;
    const st = dragState;
    dragState = null;
    window.NCEWorkshop3D?.setDragging(false);
    st.el?.classList.remove('dragging');
    ctx.content.querySelector('[data-drop-zone]')?.classList.remove('drop-ready');
    const svg = ctx.content.querySelector('[data-target-svg]');
    if (svg) svg.innerHTML = '';
    if (st.moved) {
      const shell = ctx.content.querySelector('[data-ws-table-shell]');
      const sr = shell?.getBoundingClientRect();
      // Released over upper 82% of the 3D card table -> play the dragged card!
      if (sr && event.clientY < sr.top + sr.height * 0.82) {
        playHandCard(st.cid, {x: event.clientX, y: event.clientY});
      }
      // Suppress trailing click event after intentional drag
      window._wsSuppressClick = Date.now() + 80;
    }
  }

  // =========================================================================
  // SPEAK ULTIMATE LOCAL RECORDER
  // =========================================================================
  async function toggleUltMic() {
    if (!session || session.modal?.type !== 'ultimate') return;
    if (session.recorder && session.recorder.state === 'recording') { session.recorder.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const chunks = [];
      const mr = new MediaRecorder(stream);
      session.recorder = mr;
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, {type: mr.mimeType || 'audio/webm'});
        if (session.recordingUrl) URL.revokeObjectURL(session.recordingUrl);
        session.recordingUrl = URL.createObjectURL(blob);
        session.recorder = null;
        if (session?.modal?.type === 'ultimate') { session.modal.revealed = true; renderTableScreen(); }
      };
      mr.start();
      const btn = ctx.content.querySelector('[data-ult-mic]');
      if (btn) { btn.classList.add('recording'); btn.textContent = '⏹ 停止录音'; }
    } catch {
      const btn = ctx.content.querySelector('[data-ult-mic]');
      if (btn) btn.textContent = '直接开口说，然后点右侧掀牌';
    }
  }

  // =========================================================================
  // NEW MODE A: ⚡ 60s AUDIO BLITZ ARENA (#workshop/blitz)
  // =========================================================================
  function stopBlitzTimer() {
    if (blitzTimer) { clearInterval(blitzTimer); blitzTimer = null; }
  }

  function buildBlitzRound(bs) {
    const beat = bs.beats[bs.idx % bs.beats.length];
    const decoys = generateSmartDecoys(beat, bs.pool, 2, `blz-${bs.idx}-${Date.now()}`);
    const choices = seededShuffle([
      {id: 'ok', text: beat.answer, isMatch: true},
      ...decoys.slice(0, 2).map((d, i) => ({id: `d${i}`, text: d, isMatch: false}))
    ], `blzc-${bs.idx}-${Date.now()}`);
    bs.current = {beat, choices};
    playSentenceAudio(beat.sentence, 1);
  }

  async function startBlitzArena() {
    stopCardAudio();
    stopBlitzTimer();
    cleanupRecorder();
    window.NCEWorkshop3D?.unmount();
    session = null;
    ctx.content.innerHTML = '<div class="ws-hub-wrap"><section class="card ws-empty-card"><p style="font-size:34px;margin:0">⚡</p><h2>正在预热 60 秒听音快打竞技场…</h2></section></div>';
    const picked = seededShuffle(ctx.catalog, `blitz-${Date.now()}`).slice(0, 4);
    const loaded = await Promise.all(picked.map(async l => ({lesson: await ctx.loadLesson(l.id), pack: await ctx.loadWorkshop(l.id)})));
    const beats = [], pool = [];
    for (const {lesson, pack} of loaded) {
      const b = buildStoryBeats(lesson, pack, 5);
      beats.push(...b.beats);
      pool.push(...b.pool);
    }
    blitzSession = {
      beats: seededShuffle(beats, `bb-${Date.now()}`),
      pool,
      idx: 0,
      timeLeft: 60.0,
      score: 0,
      combo: 0,
      bestCombo: 0,
      hits: 0,
      attempts: 0,
      blindAudio: false,
      feedback: null, // {text, tone}
      finished: false,
      current: null
    };
    buildBlitzRound(blitzSession);
    renderBlitzScreen();
    blitzTimer = setInterval(() => {
      if (!blitzSession || blitzSession.finished) { stopBlitzTimer(); return; }
      blitzSession.timeLeft = Math.max(0, +(blitzSession.timeLeft - 0.2).toFixed(1));
      const bar = ctx.content.querySelector('[data-blitz-bar]');
      const clk = ctx.content.querySelector('[data-blitz-clock]');
      if (bar) bar.style.width = `${Math.min(100, (blitzSession.timeLeft / 60) * 100)}%`;
      if (clk) clk.textContent = `${blitzSession.timeLeft.toFixed(1)}s`;
      if (blitzSession.timeLeft <= 0) finishBlitz();
    }, 200);
  }

  function answerBlitz(cid) {
    if (!blitzSession || blitzSession.finished || !blitzSession.current) return;
    const ch = blitzSession.current.choices.find(c => c.id === cid);
    if (!ch) return;
    blitzSession.attempts += 1;
    if (ch.isMatch) {
      blitzSession.hits += 1;
      blitzSession.combo += 1;
      blitzSession.bestCombo = Math.max(blitzSession.bestCombo, blitzSession.combo);
      const mult = blitzSession.combo >= 8 ? 5 : blitzSession.combo >= 5 ? 3 : blitzSession.combo >= 2 ? 2 : 1;
      const pts = 40 * mult * (blitzSession.blindAudio ? 2 : 1);
      blitzSession.score += pts;
      blitzSession.timeLeft = Math.min(60, +(blitzSession.timeLeft + 3).toFixed(1));
      blitzSession.feedback = {text: `⚡ +${pts} 分 · +3s！（×${mult} 连击）`, tone: 'crit'};
      playSfx('resonance', blitzSession.combo);
      window.NCEWorkshop3D?.triggerCardPlay({crit: mult >= 3, type: 'attack'});
    } else {
      blitzSession.combo = 0;
      blitzSession.timeLeft = Math.max(0, +(blitzSession.timeLeft - 4).toFixed(1));
      blitzSession.feedback = {text: `💢 错失！正解：${blitzSession.current.beat.answer}（-4s）`, tone: 'miss'};
      playSfx('miss');
      window.NCEWorkshop3D?.triggerBossAttack({blocked: false});
      if (blitzSession.timeLeft <= 0) { finishBlitz(); return; }
    }
    blitzSession.idx += 1;
    buildBlitzRound(blitzSession);
    renderBlitzScreen();
  }

  function finishBlitz() {
    stopBlitzTimer();
    stopCardAudio();
    window.NCEWorkshop3D?.unmount();
    if (!blitzSession) return;
    blitzSession.finished = true;
    const prev = Number(state.meta.bestBlitz || 0);
    const isNew = blitzSession.score > prev;
    const coins = Math.max(15, Math.round(blitzSession.score / 8));
    state.meta.bestBlitz = Math.max(prev, blitzSession.score);
    state.meta.coins = Number(state.meta.coins || 0) + coins;
    state.meta.xp = Number(state.meta.xp || 0) + Math.round(blitzSession.score / 4);
    state.meta.bestCombo = Math.max(Number(state.meta.bestCombo || 0), blitzSession.bestCombo);
    saveState();
    const acc = blitzSession.attempts ? Math.round((blitzSession.hits / blitzSession.attempts) * 100) : 0;
    ctx.content.innerHTML = `<div class="ws-hub-wrap"><section class="ws-victory-card" data-victory-card>
      <div class="ws-victory-emoji">⚡</div>
      ${isNew ? '<span class="ws-badge done">🎉 刷新 60 秒听音快打最高分！</span>' : ''}
      <h1>60 秒听音快打战报 · ${blitzSession.score} 分</h1>
      <div class="ws-victory-stats">
        <div class="ws-vstat"><strong>${blitzSession.hits}/${blitzSession.attempts}</strong><span>命中题数 (${acc}%)</span></div>
        <div class="ws-vstat"><strong>🔥 ${blitzSession.bestCombo}</strong><span>最高连击</span></div>
        <div class="ws-vstat"><strong>🪙 +${coins}</strong><span>战利品金币</span></div>
        <div class="ws-vstat"><strong>⚡ ${state.meta.bestBlitz}</strong><span>历史最高</span></div>
      </div>
      <div class="ws-victory-btns">
        <button type="button" class="ws-button ws-cta-glow" data-blitz-restart>⚡ 再冲 60 秒</button>
        <a class="ws-button secondary" href="${H}">🗺 返回讨伐地图</a>
      </div>
    </section></div>`;
    burstConfetti(ctx.content.querySelector('[data-victory-card]'));
  }

  function renderBlitzScreen() {
    if (!blitzSession || blitzSession.finished) return;
    const {beat, choices} = blitzSession.current;
    const mult = blitzSession.combo >= 8 ? 5 : blitzSession.combo >= 5 ? 3 : blitzSession.combo >= 2 ? 2 : 1;
    const pct = Math.min(100, (blitzSession.timeLeft / 60) * 100);
    const boardUrl = artPath('table-city.jpg');
    const overlayHTML = `<div class="ws-tbl-top">
        <div class="ws-tbl-nav">
          <a class="ws-tbl-pill" href="${H}">✕ 退出快打</a>
          <span class="ws-tbl-lesson">⚡ 60 秒听音快打 · 得分 <strong>${blitzSession.score}</strong> · ×${mult}${blitzSession.combo >= 5 ? ' 🔥FEVER' : ''}</span>
          <button type="button" class="ws-tbl-pill${blitzSession.blindAudio ? ' active' : ''}" data-blitz-blind title="隐藏${P.name}语境纯听原声，每题双倍得分！">🎧 ${blitzSession.blindAudio ? '纯盲听 2× 开启中' : '开启纯盲听 2×'}</button>
          <button type="button" class="ws-tbl-pill" data-blitz-replay>🔊 重播原音 (R)</button>
        </div>
        <div class="ws-blitz-timer-wrap">
          <div class="ws-blitz-timer-bar"><span data-blitz-bar style="width:${pct}%"></span></div>
          <strong class="ws-blitz-clock" data-blitz-clock>${blitzSession.timeLeft.toFixed(1)}s</strong>
        </div>
      </div>
      <div class="ws-tbl-mid">
        ${blitzSession.feedback ? `<div class="ws-big-fx ${blitzSession.feedback.tone}">${escape(blitzSession.feedback.text)}</div>` : ''}
        <div class="ws-story-scroll">
          <div class="ws-scroll-head">
            <span class="ws-act-badge">⚡ 第 ${blitzSession.idx + 1} 题 · 连击 ${blitzSession.combo} · 命中 +3s / 失误 -4s</span>
            <span class="ws-act-badge">${P.typeLabel[beat.type] || '核心词块'}</span>
          </div>
          ${blitzSession.blindAudio
            ? '<p class="ws-scroll-en" style="text-align:center">🎧 <strong>纯盲听双倍模式</strong>：仔细聆听原声，选出听到的准确语法词块！</p>'
            : `<p class="ws-scroll-en" lang="${P.code}">${escape(beat.before)}<span class="ws-rune-slot">？</span>${escape(beat.after)}</p>`}
        </div>
      </div>
      <div class="ws-blitz-choices">
        ${choices.map((c, i) => `<button type="button" class="ws-tcard kind-phrase rarity-rare ws-blitz-card" data-blitz-pick="${c.id}">
          <span class="ws-tcard-key">${i + 1}</span>
          <span class="ws-tcard-art">⚡</span>
          <strong class="ws-tcard-name" lang="${P.code}">${escape(c.text)}</strong>
          <span class="ws-tcard-desc">按 ${i + 1} 或点击极速锁定</span>
        </button>`).join('')}
      </div>`;

    const existing = ctx.content.querySelector('[data-ws-blitz-shell]');
    if (existing) {
      const ui = existing.querySelector('[data-ws-table-ui]');
      if (ui) ui.innerHTML = overlayHTML;
      existing.classList.toggle('fever-on', mult >= 3);
      window.NCEWorkshop3D?.mount(existing.querySelector('[data-ws-3d-host]'));
    } else {
      ctx.content.innerHTML = `<section class="ws-3d-table-shell${mult >= 3 ? ' fever-on' : ''}" data-ws-blitz-shell>
        <div class="ws-3d-board-layer" aria-hidden="true">
          <img class="ws-3d-board-img" src="${escape(boardUrl)}" alt="">
          <div class="ws-3d-vignette"></div>
        </div>
        <div class="ws-3d-table-canvas-host" data-ws-3d-host></div>
        <div class="ws-3d-table-ui" data-ws-table-ui>${overlayHTML}</div>
      </section>`;
      const okGL = window.NCEWorkshop3D?.mount(ctx.content.querySelector('[data-ws-3d-host]'), {
        artBase: artBase(),
        boardFile: 'table-city.jpg',
        bossFile: '',
        lessonTitle: 'Blitz',
        bossIcon: '⚡',
        bossColor: '#f59e0b',
        bossHpPct: 1
      });
      if (okGL) ctx.content.querySelector('[data-ws-blitz-shell]')?.setAttribute('data-webgl-live', '1');
    }
  }

  // =========================================================================
  // NEW MODE B: 🏰 5-FLOOR ROGUELIKE SPIRE EXPEDITION (#workshop/gauntlet)
  // =========================================================================
  async function startGauntletRun() {
    stopCardAudio();
    stopBlitzTimer();
    cleanupRecorder();
    window.NCEWorkshop3D?.unmount();
    session = null;
    ctx.content.innerHTML = '<div class="ws-hub-wrap"><section class="card ws-empty-card"><p style="font-size:34px;margin:0">🏰</p><h2>正在生成 5 层肉鸽尖塔远征地图…</h2></section></div>';
    const picked = seededShuffle(ctx.catalog, `gauntlet-${Date.now()}`).slice(0, 3);
    const loaded = await Promise.all(picked.map(async l => ({lesson: await ctx.loadLesson(l.id), pack: await ctx.loadWorkshop(l.id)})));
    gauntletRun = {
      floor: 1, // 1..5
      heroMaxHp: 65,
      heroHp: 65,
      gold: 40,
      bonusDmg: 0,
      bonusMaxMana: 0,
      relics: new Set(),
      potions: hasUpgrade('potion_belt') ? ['clarify', 'mana', 'rage'] : ['clarify', 'mana'],
      shopBought: new Set(),
      eventDone: false,
      lastLog: '🏰 踏入 5 层 3D 尖塔！血量、金币、圣物与药水将在全 5 层继承，登顶击败终极魔王！',
      floors: [
        {num: 1, type: 'battle', title: '🌲 第 1 层 · 森林斥候战', lesson: loaded[0].lesson, pack: loaded[0].pack, bossHp: 135, bossArmor: 0, dmgScale: 0.9, rewardGold: 65},
        {num: 2, type: 'fork', title: '⛺ 第 2 层 · 尖塔奇遇双叉路'},
        {num: 3, type: 'elite', title: '🌊 第 3 层 · 深海精英守卫', lesson: loaded[1].lesson, pack: loaded[1].pack, bossHp: 175, bossArmor: 16, dmgScale: 1.05, rewardGold: 95},
        {num: 4, type: 'shop', title: '🏪 第 4 层 · 尖塔黑市商人'},
        {num: 5, type: 'boss', title: '👑 第 5 层 · 尖塔终极魔王', lesson: loaded[2].lesson, pack: loaded[2].pack, bossHp: 235, bossArmor: 20, dmgScale: 1.2, rewardGold: 160}
      ]
    };
    renderGauntletMap();
  }

  function renderGauntletMap() {
    if (!gauntletRun) { startGauntletRun(); return; }
    window.NCEWorkshop3D?.unmount();
    const g = gauntletRun;
    const cur = g.floors[g.floor - 1];
    let actionHTML = '';
    if (cur.type === 'fork') {
      actionHTML = `<section class="ws-gauntlet-panel">
        <h2>⛺ 第 2 层 · 选择你的前进路线</h2>
        <div class="ws-fork-grid">
          <button type="button" class="ws-relic-card" data-g-event="heal"><span class="ws-relic-icon">🏕</span><strong>篝火营地 · 休整</strong><p>恢复 +30 ❤️ 生命值，并补充 1 瓶 ⚡ 魔力药水</p><span class="ws-relic-cta">扎营休整 →</span></button>
          <button type="button" class="ws-relic-card" data-g-event="forge"><span class="ws-relic-icon">⚒️</span><strong>符文铁砧 · 锻造</strong><p>本趟远征所有词块牌永久 +8 攻击伤害！</p><span class="ws-relic-cta">锻造牌组 →</span></button>
          <button type="button" class="ws-relic-card" data-g-event="chest"><span class="ws-relic-icon">🎁</span><strong>远古遗迹宝箱</strong><p>随机获得 1 件强力圣物 + 55 远征金币！</p><span class="ws-relic-cta">开启宝箱 →</span></button>
        </div>
      </section>`;
    } else if (cur.type === 'shop') {
      const stock = [
        {id: 'relic_ink', icon: '⚔️', name: '共鸣圣典（圣物）', cost: 75, desc: '所有剧情共鸣伤害 +45%'},
        {id: 'relic_wall', icon: '🛡️', name: '铁壁文法（圣物）', cost: 65, desc: '每回合自动 +8 护甲'},
        {id: 'max_mana', icon: '💎', name: '永久法力水晶', cost: 85, desc: '第 5 层决战每回合 +1 最大法力'},
        {id: 'forge_10', icon: '🔥', name: '龙焰附魔 +10 伤', cost: 60, desc: '所有词块共鸣基础伤害 +10'},
        {id: 'full_heal', icon: '💖', name: '圣泉全恢复 + 狂暴药水', cost: 45, desc: '回满生命值并补 1 瓶 🔥 狂暴药水'}
      ];
      actionHTML = `<section class="ws-gauntlet-panel">
        <h2>🏪 第 4 层 · 尖塔黑市商人（远征金币：🪙 ${g.gold}）</h2>
        <div class="ws-shop-grid">${stock.map(it => {
          const bought = g.shopBought.has(it.id);
          const ok = !bought && g.gold >= it.cost;
          return `<div class="ws-shop-card${bought ? ' owned' : ''}"><span class="ws-shop-icon">${it.icon}</span><div class="ws-shop-main"><strong>${it.name}</strong><p class="muted">${it.desc}</p></div>${bought ? '<span class="ws-badge done">✓ 已购</span>' : `<button type="button" class="ws-button${ok ? ' ws-cta-glow' : ' secondary'}" data-g-buy="${it.id}" data-g-cost="${it.cost}"${ok ? '' : ' disabled'}>${ok ? `🪙 ${it.cost}` : `金币不足 (${it.cost})`}</button>`}</div>`;
        }).join('')}</div>
        <div style="text-align:center;margin-top:16px"><button type="button" class="ws-button ws-cta-glow" data-g-next>离开黑市，迎战第 5 层终极魔王 👑 →</button></div>
      </section>`;
    } else {
      const boss = bossForLesson(cur.lesson);
      actionHTML = `<section class="ws-gauntlet-panel">
        <div class="ws-gauntlet-encounter">
          <div class="ws-victory-portrait" style="margin:0"><img src="${escape(boss.art)}" alt=""></div>
          <div>
            <span class="ws-badge ${cur.type === 'boss' ? 'due' : 'new'}">${escape(cur.title)}</span>
            <h2 style="margin:6px 0 4px">${escape(boss.name)} · ${cur.bossHp} HP${cur.bossArmor ? ` + 🛡️${cur.bossArmor}` : ''}</h2>
            <p class="muted" style="margin:0 0 12px">关卡课文：${ctx.lessonLabel(cur.lesson)}${P.sep}<span lang="${P.code}">${escape(cur.lesson.title)}</span> · 胜利奖励 🪙 +${cur.rewardGold} 远征金币</p>
            <button type="button" class="ws-button ws-cta-glow" data-g-fight>⚔️ 踏入第 ${cur.num} 层 3D 牌桌开战！</button>
          </div>
        </div>
      </section>`;
    }

    ctx.content.innerHTML = `<div class="ws-hub-wrap">
      <div class="ws-topbar"><nav class="ws-crumbs"><a href="${H}">🗺 讨伐地图</a><span>/</span><span>🏰 5 层尖塔远征</span></nav><button type="button" class="ws-chip-btn" data-gauntlet-restart>↺ 重开远征</button></div>
      <section class="ws-hero-hud">
        <div class="ws-hud-main">
          <div><div class="ws-rank-title">🏰 5 层肉鸽尖塔远征 · 第 ${g.floor}/5 层</div><div class="ws-rank-sub">${escape(g.lastLog)}</div></div>
          <div class="ws-hud-kpis">
            <div class="ws-kpi"><strong>❤️ ${g.heroHp}/${g.heroMaxHp}</strong><span>远征血量</span></div>
            <div class="ws-kpi"><strong>🪙 ${g.gold}</strong><span>远征金币</span></div>
            <div class="ws-kpi"><strong>⚔️ +${g.bonusDmg}</strong><span>牌组锻造</span></div>
            <div class="ws-kpi"><strong>🧪 ${g.potions.length}</strong><span>携带药水</span></div>
          </div>
        </div>
        <div class="ws-spire-track">${g.floors.map(fl => {
          const st = fl.num < g.floor ? 'done' : fl.num === g.floor ? 'current' : 'locked';
          return `<div class="ws-spire-node ${st}"><strong>${fl.num}F</strong><span>${fl.title.replace(/^[^\s]+\s*第\s*\d\s*层\s*·\s*/, '')}</span></div>`;
        }).join('')}</div>
      </section>
      ${actionHTML}
    </div>`;
  }

  function enterGauntletFloor() {
    if (!gauntletRun) return;
    const g = gauntletRun;
    const cur = g.floors[g.floor - 1];
    if (!cur || !cur.lesson) return;
    startCardBattle(cur.lesson, cur.pack, 'gauntlet', {
      gauntletFloor: cur.num,
      bossMaxHp: cur.bossHp,
      bossArmor: cur.bossArmor,
      dmgScale: cur.dmgScale,
      heroHp: g.heroHp,
      heroMaxHp: g.heroMaxHp,
      bonusDmg: g.bonusDmg,
      bonusMaxMana: g.bonusMaxMana,
      relics: [...g.relics],
      potions: [...g.potions]
    });
  }

  function handleGauntletFloorWin(accuracy, elapsedSec) {
    const g = gauntletRun;
    const cur = g.floors[g.floor - 1];
    g.heroHp = Math.min(g.heroMaxHp, session.heroHp + 10);
    g.gold += cur.rewardGold + Math.round(session.coinsEarned * 0.4);
    g.potions = [...(session.potions || [])];
    for (const r of session.relics) g.relics.add(r);
    state.meta.coins = Number(state.meta.coins || 0) + session.coinsEarned;
    state.meta.xp = Number(state.meta.xp || 0) + session.xpEarned;
    state.meta.bestCombo = Math.max(Number(state.meta.bestCombo || 0), session.bestCombo);

    if (g.floor >= 5) {
      state.meta.gauntletClears = Number(state.meta.gauntletClears || 0) + 1;
      state.meta.coins += 150;
      saveState();
      const totalRelics = g.relics.size;
      gauntletRun = null;
      ctx.content.innerHTML = `<div class="ws-hub-wrap"><section class="ws-victory-card" data-victory-card>
        <div class="ws-rank-stamp rank-S">S</div>
        <div class="ws-victory-emoji">👑</div>
        <h1>5 层尖塔远征登顶通关！</h1>
        <p class="muted">横扫森林斥候、深海精英与终极魔王！永久入账 🪙 +150 冠冕金币！</p>
        <div class="ws-victory-stats">
          <div class="ws-vstat"><strong>5/5 层</strong><span>全层通关</span></div>
          <div class="ws-vstat"><strong>${accuracy}%</strong><span>决战精准率</span></div>
          <div class="ws-vstat"><strong>🎁 ${totalRelics}</strong><span>携带圣物</span></div>
          <div class="ws-vstat"><strong>🏆 ${state.meta.gauntletClears}</strong><span>累计夺冠</span></div>
        </div>
        <div class="ws-victory-btns">
          <button type="button" class="ws-button ws-cta-glow" data-gauntlet-restart>🏰 开启新一轮远征</button>
          <a class="ws-button secondary" href="${H}">🗺 返回讨伐地图</a>
        </div>
      </section></div>`;
      burstConfetti(ctx.content.querySelector('[data-victory-card]'));
      return;
    }

    saveState();
    g.floor += 1;
    g.lastLog = `🏆 击败第 ${cur.num} 层强敌！回血 +10，获得 🪙 +${cur.rewardGold} 远征金币，挺进第 ${g.floor} 层！`;
    session = null;
    renderGauntletMap();
  }

  // =========================================================================
  // ROUTER / RENDER
  // =========================================================================
  async function render({id, stage = 'overview', isCurrent} = {}) {
    stopCardAudio();
    stopBlitzTimer();
    cleanupRecorder();
    window.NCEWorkshop3D?.unmount();
    fullscreenFocus = false;
    document.body.classList.remove('ws-focus-mode');
    session = null;
    blitzSession = null;
    state = loadState();

    if (!id) {
      ctx.content.innerHTML = `<div class="ws-hub-wrap">${indexView()}</div>`;
      applyIndexFilter();
      document.title = `${ctx.book.title} · 整课工坊 3D`;
      window.scrollTo(0, 0);
      return;
    }
    if (id === 'review') {
      ctx.content.innerHTML = `<div class="ws-hub-wrap">${reviewView()}</div>`;
      document.title = `${ctx.book.title} · 今日复习`;
      window.scrollTo(0, 0);
      return;
    }
    if (id === 'blitz') {
      document.title = `${ctx.book.title} · 60秒听音快打`;
      await startBlitzArena();
      window.scrollTo(0, 0);
      return;
    }
    if (id === 'gauntlet') {
      document.title = `${ctx.book.title} · 5层肉鸽尖塔远征`;
      if (gauntletRun) renderGauntletMap();
      else await startGauntletRun();
      window.scrollTo(0, 0);
      return;
    }
    if (id === 'endless') {
      document.title = `${ctx.book.title} · 无尽 3D 尖塔`;
      await startEndlessSpire();
      window.scrollTo(0, 0);
      return;
    }
    try {
      const [lesson, pack] = await Promise.all([ctx.loadLesson(id), ctx.loadWorkshop(id)]);
      if (isCurrent && !isCurrent()) return;
      const mode = stage === 'review' ? 'review' : 'standard';
      document.title = `${ctx.book.title} · ${ctx.lessonLabel(lesson)}${P.sep}${lesson.title} · 3D 牌桌`;
      startCardBattle(lesson, pack, mode);
      window.scrollTo(0, 0);
    } catch (error) {
      ctx.content.innerHTML = `<div class="ws-hub-wrap"><h1>整课工坊读取失败</h1><p class="error">${escape(error.message)}</p><p><a href="${H}">返回讨伐地图</a></p></div>`;
    }
  }

  // =========================================================================
  // CLICK & KEYBOARD HANDLERS
  // =========================================================================
  function onClick(event) {
    if (window._wsSuppressClick && Date.now() < window._wsSuppressClick) return;

    const diffBtn = event.target.closest('[data-ws-diff]');
    if (diffBtn) {
      const nextId = diffBtn.dataset.wsDiff;
      if (DIFFICULTIES[nextId] && state.meta.difficulty !== nextId) {
        state.meta.difficulty = nextId;
        saveState();
        playSfx('card');
        if (session && !session.finished && session.heroHp > 0) {
          if (session.mode === 'endless') startEndlessSpire();
          else startCardBattle(session.lesson, session.pack, session.mode);
        } else if (!session && !blitzSession && !gauntletRun && !location.hash.startsWith(`${H}/review`)) {
          ctx.content.innerHTML = `<div class="ws-hub-wrap">${indexView()}</div>`;
          applyIndexFilter();
        }
      } else if (DIFFICULTIES[nextId] && session && !session.finished) {
        playSfx('card');
        session.battleLog = `当前已处于「${DIFFICULTIES[nextId].icon} ${DIFFICULTIES[nextId].label}」难度，点击其他档位可实时切换！`;
        renderTableScreen();
      }
      return;
    }

    const soundBtn = event.target.closest('[data-ws-sound]');
    if (soundBtn) {
      state.meta.sound = state.meta.sound === false;
      saveState();
      if (state.meta.sound) playSfx('card');
      if (session && !session.finished && session.heroHp > 0) renderTableScreen();
      else if (blitzSession && !blitzSession.finished) renderBlitzScreen();
      else if (gauntletRun && !session) renderGauntletMap();
      else if (location.hash.startsWith(`${H}/review`)) ctx.content.innerHTML = `<div class="ws-hub-wrap">${reviewView()}</div>`;
      else if (!session) { ctx.content.innerHTML = `<div class="ws-hub-wrap">${indexView()}</div>`; applyIndexFilter(); }
      return;
    }
    const hubTab = event.target.closest('[data-hub-tab]');
    if (hubTab) {
      indexTab = hubTab.dataset.hubTab;
      playSfx('card');
      ctx.content.innerHTML = `<div class="ws-hub-wrap">${indexView()}</div>`;
      applyIndexFilter();
      return;
    }
    const filterBtn = event.target.closest('[data-ws-filter]');
    if (filterBtn) {
      indexFilter = filterBtn.dataset.wsFilter;
      ctx.content.querySelectorAll('[data-ws-filter]').forEach(b => b.classList.toggle('active', b.dataset.wsFilter === indexFilter));
      applyIndexFilter();
      return;
    }
    if (event.target.closest('[data-ws-random]')) {
      const pool = ctx.catalog.filter(l => !isLessonCleared(l.id));
      const list = pool.length ? pool : ctx.catalog;
      const chosen = list[Math.floor(Math.random() * list.length)];
      if (chosen) { playSfx('card'); location.hash = `${H}/${chosen.id}`; }
      return;
    }
    const reviewDone = event.target.closest('[data-review-done]');
    if (reviewDone) {
      const id = reviewDone.dataset.reviewDone;
      const st = ensureLesson(id);
      if (st.review?.due && st.review.due <= today()) {
        const next = Number(st.review.step ?? 0) + 1;
        st.review = next >= REVIEW_DAYS.length ? {step: REVIEW_DAYS.length, due: ''} : {step: next, due: addDays(new Date(), REVIEW_DAYS[next])};
        state.meta.xp = Number(state.meta.xp || 0) + 40;
        saveState();
        render({id: 'review', isCurrent: () => true});
      }
      return;
    }
    if (event.target.closest('[data-workshop-export]')) {
      const blob = new Blob([JSON.stringify({volume: bookKey(), lessons: state.lessons, meta: state.meta}, null, 2)], {type: 'application/json'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${P.exportPrefix}-workshop-book-${bookKey()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return;
    }

    const buyUp = event.target.closest('[data-buy-upgrade]');
    if (buyUp) {
      const uid = buyUp.dataset.buyUpgrade;
      const item = SHOP_UPGRADES.find(u => u.id === uid);
      if (item && !hasUpgrade(uid) && Number(state.meta.coins || 0) >= item.cost) {
        state.meta.coins = Number(state.meta.coins || 0) - item.cost;
        state.meta.upgrades = [...(state.meta.upgrades || []), uid];
        saveState();
        playSfx('resonance', 3);
        ctx.content.innerHTML = `<div class="ws-hub-wrap">${indexView()}</div>`;
      }
      return;
    }

    // Blitz mode clicks
    const blitzPick = event.target.closest('[data-blitz-pick]');
    if (blitzPick && blitzSession) { answerBlitz(blitzPick.dataset.blitzPick); return; }
    if (event.target.closest('[data-blitz-blind]') && blitzSession) {
      blitzSession.blindAudio = !blitzSession.blindAudio;
      playSfx('card');
      renderBlitzScreen();
      return;
    }
    if (event.target.closest('[data-blitz-replay]') && blitzSession?.current) {
      playSentenceAudio(blitzSession.current.beat.sentence, 1);
      return;
    }
    if (event.target.closest('[data-blitz-restart]')) { startBlitzArena(); return; }

    // Gauntlet 5-floor roguelike map clicks
    if (event.target.closest('[data-gauntlet-restart]')) { startGauntletRun(); return; }
    if (event.target.closest('[data-g-back]') && gauntletRun) {
      stopCardAudio(); cleanupRecorder(); window.NCEWorkshop3D?.unmount();
      fullscreenFocus = false; document.body.classList.remove('ws-focus-mode');
      session = null;
      playSfx('card');
      renderGauntletMap();
      return;
    }
    if (event.target.closest('[data-g-fight]') && gauntletRun) { enterGauntletFloor(); return; }
    const gEv = event.target.closest('[data-g-event]');
    if (gEv && gauntletRun) {
      const kind = gEv.dataset.gEvent;
      if (kind === 'heal') {
        gauntletRun.heroHp = Math.min(gauntletRun.heroMaxHp, gauntletRun.heroHp + 30);
        if (gauntletRun.potions.length < 3) gauntletRun.potions.push('mana');
        gauntletRun.lastLog = '🏕 篝火休整完毕！生命 +30，补充 ⚡ 魔力药水！';
      } else if (kind === 'forge') {
        gauntletRun.bonusDmg += 8;
        gauntletRun.lastLog = '⚒️ 符文锻造成功！本趟远征所有词块牌永久 +8 伤害！';
      } else if (kind === 'chest') {
        const pool = RELICS.filter(r => !gauntletRun.relics.has(r.id));
        const pick = pool[Math.floor(Math.random() * pool.length)] || RELICS[0];
        gauntletRun.relics.add(pick.id);
        gauntletRun.gold += 55;
        gauntletRun.lastLog = `🎁 开启遗迹宝箱！获得圣物「${pick.name}」与 🪙 +55 远征金币！`;
      }
      playSfx('resonance', 2);
      gauntletRun.floor += 1;
      renderGauntletMap();
      return;
    }
    const gBuy = event.target.closest('[data-g-buy]');
    if (gBuy && gauntletRun) {
      const id = gBuy.dataset.gBuy;
      const cost = Number(gBuy.dataset.gCost || 0);
      if (!gauntletRun.shopBought.has(id) && gauntletRun.gold >= cost) {
        gauntletRun.gold -= cost;
        gauntletRun.shopBought.add(id);
        if (id === 'relic_ink') gauntletRun.relics.add('ink');
        else if (id === 'relic_wall') gauntletRun.relics.add('wall');
        else if (id === 'max_mana') gauntletRun.bonusMaxMana += 1;
        else if (id === 'forge_10') gauntletRun.bonusDmg += 10;
        else if (id === 'full_heal') { gauntletRun.heroHp = gauntletRun.heroMaxHp; if (gauntletRun.potions.length < 3) gauntletRun.potions.push('rage'); }
        playSfx('resonance', 2);
        gauntletRun.lastLog = '🏪 黑市强化装备完成！继续选购或直面第 5 层终极魔王！';
        renderGauntletMap();
      }
      return;
    }
    if (event.target.closest('[data-g-next]') && gauntletRun) {
      gauntletRun.floor += 1;
      gauntletRun.lastLog = '👑 终极决战来临！运用整趟远征积攒的圣物、药水与锻造牌组击溃魔王！';
      playSfx('card');
      renderGauntletMap();
      return;
    }

    if (!session) return;

    const potBtn = event.target.closest('[data-use-potion]');
    if (potBtn) { usePotion(Number(potBtn.dataset.usePotion)); return; }

    if (event.target.closest('[data-toggle-focus]')) {
      fullscreenFocus = !fullscreenFocus;
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-toggle-typing]')) {
      session.typingOpen = !session.typingOpen;
      renderTableScreen();
      if (session.typingOpen) ctx.content.querySelector('[data-blind-input]')?.focus();
      return;
    }
    if (event.target.closest('[data-toggle-zh]') && !session.fogLocked) {
      session.zhRevealed = !session.zhRevealed;
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-blind-hint]')) {
      const beat = session.beats[session.beatIdx % session.beats.length];
      session.typingHint = maskAnswerHint(beat.answer);
      playSfx('card');
      renderTableScreen();
      ctx.content.querySelector('[data-blind-input]')?.focus();
      return;
    }
    const playBeat = event.target.closest('[data-play-beat]');
    if (playBeat) {
      const rate = Number(playBeat.dataset.playBeat) || 1;
      const beat = session.beats[session.beatIdx % session.beats.length];
      playSentenceAudio(beat.sentence, rate);
      session.battleLog = rate < 1 ? '🐢 正在 0.8× 慢速朗读本幕原句…' : `🔊 正在播放本幕${P.voice}…`;
      renderTableScreen();
      return;
    }
    const handCard = event.target.closest('[data-hand-card]');
    if (handCard) { playHandCard(handCard.dataset.handCard); return; }
    if (event.target.closest('[data-end-turn]')) { endPlayerTurn(); return; }

    // Relic pick
    const relicBtn = event.target.closest('[data-pick-relic]');
    if (relicBtn && session.pickingRelic) {
      const rid = relicBtn.dataset.pickRelic;
      session.relics.add(rid);
      if (rid === 'mana') session.mana += 1;
      if (rid === 'wall') session.heroArmor += 8;
      session.pickingRelic = false;
      playSfx('resonance', 2);
      session.battleLog = `🎁 装备圣物「${RELICS.find(r => r.id === rid)?.name || ''}」，继续进攻！`;
      renderTableScreen();
      return;
    }

    // Arcane Tile-Forge Modal
    const arcPush = event.target.closest('[data-arc-push]');
    if (arcPush && session.modal?.type === 'arcane') {
      const ti = Number(arcPush.dataset.arcPush);
      if (!session.modal.picks.includes(ti) && session.modal.picks.length < session.modal.tiles.length) {
        session.modal.picks.push(ti); playSfx('card'); renderTableScreen();
      }
      return;
    }
    const arcPop = event.target.closest('[data-arc-pop]');
    if (arcPop && session.modal?.type === 'arcane') {
      session.modal.picks.splice(Number(arcPop.dataset.arcPop), 1); playSfx('card'); renderTableScreen(); return;
    }
    if (event.target.closest('[data-arc-cancel]') && session.modal?.type === 'arcane') {
      const m = session.modal;
      session.modal = null;
      session.mana += m.card.cost;
      session.discardCount = Math.max(0, session.discardCount - 1);
      session.hand.push(m.card);
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-arc-hint]') && session.modal?.type === 'arcane') {
      const m = session.modal;
      let good = [];
      for (let i = 0; i < m.picks.length; i += 1) { if (m.picks[i] === i) good.push(i); else break; }
      if (good.length < m.tiles.length) good.push(good.length);
      m.picks = good;
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-arc-audio]') && session.modal?.type === 'arcane') {
      playSentenceAudio(session.modal.card.sentence, 1);
      return;
    }
    if (event.target.closest('[data-arc-cast]') && session.modal?.type === 'arcane') {
      const m = session.modal;
      const lookup = idx => m.bank.find(item => item.idx === idx);
      const pickedItems = m.picks.map(lookup);
      const noTrap = pickedItems.every(it => it && !it.trap);
      const built = pickedItems.map(it => it?.text || '').join(P.join);
      const ok = noTrap && normalize(built) === normalize(sentText(m.card.sentence));
      session.modal = null;
      session.attempts += 1;
      if (ok) {
        session.hits += 1;
        session.combo += 1;
        session.bestCombo = Math.max(session.bestCombo, session.combo);
        session.bossArmor = 0;
        const dealt = applyDamageToBoss(44, {pierce: true, crit: true, spellType: 'arcane'});
        playSfx('resonance', session.combo);
        playSentenceAudio(m.card.sentence, 1);
        session.battleLog = `✨ 语序风暴爆发！识破伪块并粉碎 Boss 护甲，造成 ${dealt} 点奥术暴击！`;
        checkMidRunRelic();
      } else {
        session.combo = 0;
        playSfx('miss');
        session.floatFx = {text: noTrap ? '✨ 语序有误！' : '☠️ 误选了语法伪块！', tone: 'miss'};
        session.battleLog = `${noTrap ? '语序有误' : '误选了语法陷阱词块'}，正确原句：${sentText(m.card.sentence)}`;
      }
      renderTableScreen();
      return;
    }

    // Boss Interrogation Modal (pack.interrogation)
    const intOpt = event.target.closest('[data-int-opt]');
    if (intOpt && session.modal?.type === 'interrogate') {
      const oid = intOpt.dataset.intOpt;
      const m = session.modal;
      if (m.selected.has(oid)) m.selected.delete(oid);
      else if (m.selected.size < m.challenge.targetCount) m.selected.add(oid);
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-int-cancel]') && session.modal?.type === 'interrogate') {
      const m = session.modal;
      session.modal = null;
      session.mana += m.card.cost;
      session.discardCount = Math.max(0, session.discardCount - 1);
      session.hand.push(m.card);
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-int-cast]') && session.modal?.type === 'interrogate') {
      const m = session.modal;
      const ch = m.challenge;
      const correctIds = ch.options.filter(o => o.correct).map(o => o.id);
      const ok = m.selected.size === correctIds.length && correctIds.every(id => m.selected.has(id));
      session.modal = null;
      session.attempts += 1;
      if (ok) {
        session.hits += 1;
        session.combo += 1;
        session.bestCombo = Math.max(session.bestCombo, session.combo);
        session.bossArmor = 0;
        const dealt = applyDamageToBoss(46, {pierce: true, crit: true, spellType: 'arcane'});
        playSfx('resonance', session.combo + 1);
        session.battleLog = `⚖️ 审讯反击命中！论据精准无误，粉碎护甲并造成 ${dealt} 点穿透暴击！`;
        checkMidRunRelic();
      } else {
        session.combo = 0;
        playSfx('miss');
        session.floatFx = {text: '⚖️ 论据偏差！', tone: 'miss'};
        session.battleLog = `论据偏差！正确要点：${ch.options.filter(o => o.correct).map(o => o.text).join('；')}`;
      }
      renderTableScreen();
      return;
    }

    // Grammar Bugfix Modal (Spot & Fix -> Stun Boss!)
    const bugSeg = event.target.closest('[data-bug-seg]');
    if (bugSeg && session.modal?.type === 'bugfix') {
      session.modal.pickedSeg = bugSeg.dataset.bugSeg;
      playSfx('card');
      renderTableScreen();
      return;
    }
    const bugFix = event.target.closest('[data-bug-fix]');
    if (bugFix && session.modal?.type === 'bugfix') {
      session.modal.pickedFix = bugFix.dataset.bugFix;
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-bug-cancel]') && session.modal?.type === 'bugfix') {
      const m = session.modal;
      session.modal = null;
      session.mana += m.card.cost;
      session.discardCount = Math.max(0, session.discardCount - 1);
      session.hand.push(m.card);
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-bug-cast]') && session.modal?.type === 'bugfix') {
      const m = session.modal;
      const bf = m.bugfix;
      const segOk = m.pickedSeg === 'bug';
      const fixOk = normalize(m.pickedFix) === normalize(bf.answer);
      session.modal = null;
      session.attempts += 1;
      if (segOk && fixOk) {
        session.hits += 1;
        session.combo += 1;
        session.bestCombo = Math.max(session.bestCombo, session.combo);
        session.bossStunned = true;
        state.meta.bugFixes = Number(state.meta.bugFixes || 0) + 1;
        saveState();
        const dealt = applyDamageToBoss(38, {pierce: false, crit: true, spellType: 'arcane'});
        playSfx('resonance', session.combo + 1);
        session.battleLog = `🔎 语法捉虫命中！「${bf.bugText}」→「${bf.answer}」轰出 -${dealt} HP 并 💫 眩晕 Boss（下回合攻击减半）！`;
        session.bossLine = '呜哇！我的语法漏洞被看穿了，头晕目眩！';
        checkMidRunRelic();
      } else {
        session.combo = 0;
        playSfx('miss');
        session.floatFx = {text: '🔎 病句定位偏差！', tone: 'miss'};
        session.battleLog = `病句陷阱实为「${bf.bugText}」，应改为「${bf.answer}」！`;
      }
      renderTableScreen();
      return;
    }

    // Paragraph Order Modal (pack.order -> 50 pierce + Heal 12!)
    const ordPick = event.target.closest('[data-ord-pick]');
    if (ordPick && session.modal?.type === 'order') {
      const oi = Number(ordPick.dataset.ordPick);
      if (!session.modal.picks.includes(oi)) { session.modal.picks.push(oi); playSfx('card'); renderTableScreen(); }
      return;
    }
    const ordPop = event.target.closest('[data-ord-pop]');
    if (ordPop && session.modal?.type === 'order') {
      session.modal.picks.splice(Number(ordPop.dataset.ordPop), 1); playSfx('card'); renderTableScreen(); return;
    }
    if (event.target.closest('[data-ord-cancel]') && session.modal?.type === 'order') {
      const m = session.modal;
      session.modal = null;
      session.mana += m.card.cost;
      session.discardCount = Math.max(0, session.discardCount - 1);
      session.hand.push(m.card);
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-ord-hint]') && session.modal?.type === 'order') {
      const m = session.modal;
      let good = [];
      for (let i = 0; i < m.picks.length; i += 1) { if (m.picks[i] === i) good.push(i); else break; }
      if (good.length < m.orderCh.items.length) good.push(good.length);
      m.picks = good;
      playSfx('card');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-ord-cast]') && session.modal?.type === 'order') {
      const m = session.modal;
      const ok = m.picks.length === m.orderCh.items.length && m.picks.every((v, i) => v === i);
      session.modal = null;
      session.attempts += 1;
      if (ok) {
        session.hits += 1;
        session.combo += 1;
        session.bestCombo = Math.max(session.bestCombo, session.combo);
        session.bossArmor = 0;
        session.heroHp = Math.min(session.heroMaxHp, session.heroHp + 12);
        const dealt = applyDamageToBoss(50, {pierce: true, crit: true, spellType: 'arcane'});
        playSfx('resonance', session.combo + 2);
        session.battleLog = `🧩 段落重构成功！剧情洪流轰出 -${dealt} 穿透暴击，并为你回复 +12 ❤️ 生命！`;
        checkMidRunRelic();
      } else {
        session.combo = 0;
        playSfx('miss');
        session.floatFx = {text: '🧩 剧情顺序有误！', tone: 'miss'};
        session.battleLog = '剧情顺序有误！留意句子间的因果与时间推进关系！';
      }
      renderTableScreen();
      return;
    }

    // Ultimate Speak Modal
    if (event.target.closest('[data-ult-mic]')) { toggleUltMic(); return; }
    if (event.target.closest('[data-ult-reveal]') && session.modal?.type === 'ultimate') {
      if (session.recorder && session.recorder.state === 'recording') { session.recorder.stop(); return; }
      session.modal.revealed = true;
      playSentenceAudio(session.modal.card.sentence, 1);
      renderTableScreen();
      return;
    }
    const ultRate = event.target.closest('[data-ult-rate]');
    if (ultRate && session.modal?.type === 'ultimate') {
      const r = ultRate.dataset.ultRate;
      session.modal = null;
      cleanupRecorder();
      if (r === 'great') {
        session.combo += 1;
        session.bestCombo = Math.max(session.bestCombo, session.combo);
        const dealt = applyDamageToBoss(55, {pierce: true, crit: true, spellType: 'attack'});
        playSfx('resonance', 5);
        session.battleLog = `🎙 金色口语绝杀！穿透护甲轰出 ${dealt} 点天降终结暴击！`;
        checkMidRunRelic();
      } else if (r === 'ok') {
        const dealt = applyDamageToBoss(32, {pierce: false, crit: false, spellType: 'attack'});
        playSfx('resonance', 2);
        session.battleLog = `🎙 成功口头输出，造成 ${dealt} 点伤害！`;
        checkMidRunRelic();
      } else {
        session.mana += 1;
        session.battleLog = '没关系，已返还 1💎 法力，记下原句语感下次再绝杀！';
      }
      renderTableScreen();
      return;
    }

    // Revive / Replay
    if (event.target.closest('[data-revive]')) {
      session.heroHp = session.heroMaxHp;
      session.heroArmor = 12;
      session.revived = true;
      playSfx('shield');
      renderTableScreen();
      return;
    }
    if (event.target.closest('[data-replay-run]')) { startCardBattle(session.lesson, session.pack, session.mode); return; }
    if (event.target.closest('[data-restart-endless]')) { startEndlessSpire(); }
  }

  function onKeydown(event) {
    if (blitzSession && !blitzSession.finished) {
      if (event.target?.matches?.('input, textarea, select')) return;
      const k = event.key.toLowerCase();
      if (k === 'r' && blitzSession.current) { event.preventDefault(); playSentenceAudio(blitzSession.current.beat.sentence, 1); return; }
      if (/^[1-3]$/.test(event.key) && blitzSession.current) {
        const ch = blitzSession.current.choices[Number(event.key) - 1];
        if (ch) { event.preventDefault(); answerBlitz(ch.id); }
      }
      return;
    }
    if (!session || session.finished || session.pickingRelic || session.heroHp <= 0 || session.bossHp <= 0) return;
    if (event.target?.matches?.('input, textarea, select')) {
      if (event.key === 'Escape' && session.typingOpen && !session.diff?.blindDefault) {
        event.preventDefault(); session.typingOpen = false; renderTableScreen();
      }
      return;
    }
    if (session.modal?.type === 'arcane') {
      if (event.key === 'Escape') { event.preventDefault(); ctx.content.querySelector('[data-arc-cancel]')?.click(); return; }
      if (event.key === 'Backspace' && session.modal.picks.length) { event.preventDefault(); session.modal.picks.pop(); playSfx('card'); renderTableScreen(); return; }
      if (event.key === 'Enter' && session.modal.picks.length === session.modal.tiles.length) { event.preventDefault(); ctx.content.querySelector('[data-arc-cast]')?.click(); }
      return;
    }
    if (session.modal?.type === 'interrogate') {
      if (event.key === 'Escape') { event.preventDefault(); ctx.content.querySelector('[data-int-cancel]')?.click(); }
      return;
    }
    if (session.modal?.type === 'bugfix') {
      if (event.key === 'Escape') { event.preventDefault(); ctx.content.querySelector('[data-bug-cancel]')?.click(); }
      return;
    }
    if (session.modal?.type === 'order') {
      if (event.key === 'Escape') { event.preventDefault(); ctx.content.querySelector('[data-ord-cancel]')?.click(); }
      return;
    }
    if (session.modal) return;
    const k = event.key.toLowerCase();
    if (k === 't') { event.preventDefault(); session.typingOpen = !session.typingOpen; renderTableScreen(); if (session.typingOpen) ctx.content.querySelector('[data-blind-input]')?.focus(); return; }
    if (k === 'r') { event.preventDefault(); playSentenceAudio(session.beats[session.beatIdx % session.beats.length].sentence, 1); return; }
    if (k === 's') { event.preventDefault(); playSentenceAudio(session.beats[session.beatIdx % session.beats.length].sentence, 0.78); return; }
    if (k === ' ' || k === 'e') { event.preventDefault(); endPlayerTurn(); return; }
    if (/^[1-7]$/.test(event.key)) {
      const card = session.hand[Number(event.key) - 1];
      if (card) { event.preventDefault(); playHandCard(card.cid); }
    }
  }

  function onImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const {volume, lessons, meta} = JSON.parse(String(reader.result)) || {};
        if (!lessons || typeof lessons !== 'object' || Array.isArray(lessons)) throw new Error('文件不是工坊记录。');
        if (volume !== bookKey() && !(volume === undefined && ctx.book.volume === 3)) throw new Error('这份记录不属于当前册。');
        const ids = new Set(ctx.catalog.map(l => l.id));
        if (Object.entries(lessons).some(([id, r]) => !ids.has(id) || !r || typeof r !== 'object' || Array.isArray(r))) throw new Error('无效记录。');
        if (!confirm('用导入文件替换当前册的工坊记录？')) return;
        state = {lessons, meta: {...defaultMeta(), ...(meta || {})}};
        storageAvailable = true;
        saveState();
        render({id: null});
      } catch (e) { alert(`导入失败：${e.message}`); }
      finally { event.target.value = ''; }
    };
    reader.readAsText(file);
  }

  function teardown() {
    stopCardAudio(); stopBlitzTimer(); cleanupRecorder(); window.NCEWorkshop3D?.unmount();
    fullscreenFocus = false; document.body.classList.remove('ws-focus-mode'); session = null; blitzSession = null;
  }

  // 可多次调用：同一 content 宿主只绑定一次事件，之后只切换册别上下文（言洲前端在各册之间复用同一宿主）。
  function init(options) {
    const host = ctx?.content;
    ctx = options;
    H = ctx.hashBase;
    P = PROFILES[ctx.lang] || PROFILES.en;
    state = loadState();
    if (host) {
      if (host !== ctx.content) throw new Error('NCEWorkshop.init: content host must not change');
      teardown(); gauntletRun = null;
      return;
    }
    ctx.content.addEventListener('click', onClick);
    ctx.content.addEventListener('pointerdown', onPointerDown);
    // Live 3D holographic tilt & specular foil sheen on hovered hand cards!
    ctx.content.addEventListener('pointermove', event => {
      const card = event.target.closest?.('.ws-tcard:not(.cant-play)');
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = Math.max(0, Math.min(1, (event.clientX - r.left) / r.width));
      const py = Math.max(0, Math.min(1, (event.clientY - r.top) / r.height));
      card.style.setProperty('--card-rx', `${((0.5 - py) * 18).toFixed(1)}deg`);
      card.style.setProperty('--card-ry', `${((px - 0.5) * 22).toFixed(1)}deg`);
      card.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
    }, {passive: true});
    ctx.content.addEventListener('pointerout', event => {
      const card = event.target.closest?.('.ws-tcard');
      if (card && !card.contains(event.relatedTarget)) {
        card.style.setProperty('--card-rx', '0deg');
        card.style.setProperty('--card-ry', '0deg');
      }
    }, {passive: true});
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    ctx.content.addEventListener('input', event => {
      if (event.target.id === 'ws-lesson-search') applyIndexFilter();
      else if (event.target.matches('[data-blind-input]') && session) session.typingDraft = event.target.value;
    });
    ctx.content.addEventListener('submit', event => {
      const form = event.target.closest('[data-blind-form]');
      if (!form || !session) return;
      event.preventDefault();
      submitBlindTyping(form.querySelector('[data-blind-input]')?.value || '');
    });
    ctx.content.addEventListener('change', event => { if (event.target.matches('[data-workshop-import]')) onImport(event); });
    document.addEventListener('keydown', onKeydown);
    window.addEventListener('hashchange', () => {
      if (!location.hash.startsWith(H)) teardown();
    });
  }

  window.NCEWorkshop = {init, render, teardown};
})();
