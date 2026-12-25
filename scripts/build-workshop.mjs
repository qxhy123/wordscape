import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {loadScript, occurrences, root, workshopBooks} from './workshop-books.mjs';

const STOP = new Set('the a an and or but if when while as of to in on at by for with from that this these those it its is are was were be been being have has had do does did not no nor so than then there their they them he she his her him we our you your i me my which who whom whose what where why how all any both each few more most other some such only own same too very can could may might must shall should will would about after before because during into over under between through against without within upon'.split(' '));
const CONNECTIVES = [
  'on the other hand', 'in contrast', 'as a result', 'for example', 'for instance', 'even though', 'in spite of',
  'nevertheless', 'furthermore', 'moreover', 'therefore', 'meanwhile', 'consequently', 'however', 'although',
  'though', 'unless', 'wherever', 'because', 'since', 'instead', 'finally', 'but', 'yet', 'for', 'as', 'when',
  'while', 'after', 'before', 'until', 'once', 'if', 'so'
];
const STRUCTURE_PATTERNS = {
  '被动语态': '\\b(?:am|is|are|was|were|be|been|being)\\s+\\w+(?:ed|en)\\b',
  '过去完成时': '\\bhad\\s+\\w+(?:ed|en)\\b',
  '现在完成时': '\\b(?:have|has)\\s+\\w+(?:ed|en)\\b',
  '情态完成式': '\\b(?:must|might|may|could|should|would)\\s+have\\s+\\w+(?:ed|en)\\b',
  '关系从句': '\\b(?:who|which|that|where|when|whose)\\b',
  '条件状语从句': '\\bif\\b',
  '时间状语从句': '\\b(?:when|while|after|before|until|as soon as)\\b',
  '原因状语从句': '\\b(?:because|since|as)\\b',
  '让步': '\\b(?:although|though|even though|despite|in spite of)\\b',
  '不定式': '\\bto\\s+\\w+',
  '现在分词': '\\b\\w+ing\\b',
  '过去分词': '\\b\\w+(?:ed|en)\\b',
  '倒装': '^(?:Never|Hardly|Scarcely|Not only|Only|So|Such)\\b',
  '强调do': '\\b(?:do|does|did)\\s+\\w+',
  '比较结构': '\\b(?:more|less)\\b.*\\bthan\\b|\\bas\\b.*\\bas\\b',
  '形式主语': '\\bit\\s+(?:is|was)\\b',
  '存在句': '\\bthere\\s+(?:is|are|was|were)\\b',
  '直接引语': '["“]',
  '一般将来时': '\\b(?:will|shall|is going to|are going to)\\b',
  '现在进行时': '\\b(?:am|is|are)\\s+\\w+ing\\b',
  '过去进行时': '\\b(?:was|were)\\s+\\w+ing\\b',
  '现在完成进行时': '\\b(?:have|has)\\s+been\\s+\\w+ing\\b',
  '过去习惯': '\\bused to\\b',
  '名词性内容从句': '\\bthat\\b',
  '不定式主语': '^To\\s+\\w+',
  '不定式补足语': '\\b(?:want|ask|tell|expect|allow|force|oblige|persuade|beg|urge)\\b.*\\bto\\b',
  '系表结构': '\\b(?:is|are|was|were|be|been)\\s+\\w+',
  '一般现在时': '\\b(?:is|are|do|does|has|have)\\b',
  '一般过去时': '\\b\\w+ed\\b'
};

const CURATED = {
  L01: {
    status: 'reviewed',
    spine: [
      {id: 'L01-K1', label: '背景：美洲狮的分布', sentenceIds: ['L01-S001'], keywords: ['pumas', 'large', 'cat-like', 'America']},
      {id: 'L01-K2', label: '报告初到：不被重视', sentenceIds: ['L01-S002'], keywords: ['reports', 'London Zoo', 'spotted', 'taken seriously']},
      {id: 'L01-K3', label: '证据累积：被迫调查', sentenceIds: ['L01-S003'], keywords: ['evidence', 'accumulate', 'obliged', 'similar']},
      {id: 'L01-K4', label: '追踪确认：目击与痕迹', sentenceIds: ['L01-S007', 'L01-S008', 'L01-S009'], keywords: ['dead deer', 'paw prints', 'puma fur', 'noises']},
      {id: 'L01-K5', label: '来源成谜：仍未捕获', sentenceIds: ['L01-S011', 'L01-S012', 'L01-S013'], keywords: ['private collector', 'escaped', 'not caught', 'at large']}
    ],
    genres: [
      {
        id: 'L01-G1', title: '动物园新闻稿', role: '动物园新闻官', audience: '公众与媒体', register: '正式、谨慎',
        prompt: '确认调查进展，但不要把未经证实的目击写成定论。用被动语态和控制性措辞保持机构距离。',
        minWords: 120, requiredChunks: ['taken seriously', 'felt obliged to investigate', 'fully convinced that'],
        constraints: ['至少使用 5 个原文词块', '禁止连续照抄原文 8 词以上', '至少一处被动语态'],
        model: 'London Zoo has confirmed that it is investigating reports of a wild puma sighted forty-five miles south of London. Initial accounts were not taken seriously, but as descriptions accumulated, experts felt obliged to investigate. Paw prints, fur and a trail of dead deer have since been found. The experts are now fully convinced that the animal is a puma. It is believed to have escaped from a private collection, and it remains at large.'
      },
      {
        id: 'L01-G2', title: '村民日记', role: '目击者', audience: '朋友', register: '口语、具体',
        prompt: '以第一位目击者的口吻重述事件。保留时间顺序和关键证据，加入当时的感受。',
        minWords: 100, requiredChunks: ['only five yards away', 'ran away', 'cat-like noises'],
        constraints: ['用第一人称', '至少使用 3 个原文词块', '写出一个感官细节'],
        model: 'I was picking blackberries when I saw a large cat only five yards away. It ran away immediately. At first nobody took the reports seriously, but the evidence began to pile up: dead rabbits, paw prints, and cat-like noises at night. The experts finally admitted that a puma was out there. Where it came from, nobody can say.'
      },
      {
        id: 'L01-G3', title: '警方日志', role: '值班警官', audience: '内部记录', register: '客观、时间戳',
        prompt: '把事件写成一份值班日志。只写可核实的事实，按时间顺序排列。',
        minWords: 100, requiredChunks: ['only five yards away', 'paw prints', 'was not caught'],
        constraints: ['使用时间标记', '至少两处被动语态', '不写个人感受'],
        model: '14:20 — A woman reported seeing a large cat five yards from her in a small village south of London. The animal ran away. Over the following weeks, officers recorded dead deer, paw prints and puma fur. Experts confirmed the animal was a puma. No zoo has reported a missing puma; inquiries suggest it escaped from a private collector. The animal has not been caught.'
      },
      {
        id: 'L01-G4', title: '怀疑论社论', role: '报纸评论员', audience: '普通读者', register: '正式、带反讽',
        prompt: '评论当地部门和动物园的处理方式。承认证据，但追问责任与透明度。',
        minWords: 120, requiredChunks: ['at large', 'private collector', 'taken seriously'],
        constraints: ['至少一处让步', '至少一个反问', '不得把推测写成事实'],
        model: 'The reports from the countryside deserve more than amused dismissal. A wild puma is said to be at large, yet the initial sightings were not taken seriously. The evidence is now hard to ignore: dead deer, paw prints and fur. If the animal escaped from a private collection, the case raises serious questions about exotic pets. The public should be told what is being done.'
      }
    ],
    interrogation: [
      {id: 'L01-Q1', question: 'Why were the reports not taken seriously at first?', expectedStructures: ['were not taken seriously', 'had been spotted'], modelPoints: ['报告来自伦敦以南四十五英里的村民', '起初只是零散目击', '动物园没有立即核实']},
      {id: 'L01-Q2', question: 'What convinced the experts to investigate?', expectedStructures: ['felt obliged to investigate', 'fully convinced that'], modelPoints: ['证据开始累积', '目击描述高度相似', '死鹿、爪印和毛发等痕迹']},
      {id: 'L01-Q3', question: 'How do you explain where the puma came from?', expectedStructures: ['must have been in the possession of', 'managed to escape'], modelPoints: ['全国没有动物园报失', '因此推测为私人收藏者所有', '它设法逃了出来']},
      {id: 'L01-Q4', question: 'Which evidence showed that a puma was present?', expectedStructures: ['paw prints', 'puma fur', 'dead deer'], modelPoints: ['多个地点发现爪印', '灌木上发现美洲狮毛', '死鹿和小动物形成踪迹']},
      {id: 'L01-Q5', question: 'Is the countryside safe now?', expectedStructures: ['at large', 'will not attack a human being unless'], modelPoints: ['美洲狮仍未捕获', '专家称除非被逼入绝境否则不会攻击人', '但结尾仍表达不安']}
    ]
  }
};

function contentWords(text) {
  const tokens = String(text).toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
  return [...new Set(tokens.filter(token => token.length > 3 && !STOP.has(token)))];
}

function cleanSpineLabel(sentence) {
  const cleanQuotes = text => String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[“”"‘’'「」『』]+|[“”"‘’'「」『』]+$/g, '')
    .replace(/^(?:你知道|嗯|哦|啊|好的|是的|你看|我说|哎呀|天哪)[，、：:！!？?\s]*/, '')
    .trim();
  const meaningRaw = String(sentence.meaning || '').replace(/\s+/g, ' ').trim();
  const isDialogueQuote = /^[“"‘'「]/.test(meaningRaw) || meaningRaw.length < 10;
  const ctxClause = cleanQuotes(String(sentence.contextNote || '').split(/[。；;]/)[0] || '');
  if (isDialogueQuote && ctxClause.length >= 8) {
    const shortCtx = ctxClause.split(/[，、]/).reduce((acc, part) => {
      if (!acc) return part;
      return `${acc}，${part}`.length <= 26 ? `${acc}，${part}` : acc;
    }, '');
    return shortCtx.length > 28 ? `${shortCtx.slice(0, 27)}…` : shortCtx;
  }
  const fullFirst = cleanQuotes(meaningRaw.split(/[。；;！？!?]/)[0] || meaningRaw);
  const parts = fullFirst.split(/[，、]/).map(p => cleanQuotes(p)).filter(Boolean);
  let built = '';
  for (const part of parts) {
    if (!built) { built = part; continue; }
    if (`${built}，${part}`.length <= 26) built = `${built}，${part}`;
    else break;
  }
  const result = built.length >= 6 ? built : (ctxClause.length >= 6 ? ctxClause : fullFirst || meaningRaw);
  return result.length > 28 ? `${result.slice(0, 27)}…` : result;
}

function shortLabel(sentence) {
  return cleanSpineLabel(sentence);
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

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

function wordSpans(text) {
  return [...text.matchAll(/[a-z0-9]+(?:['’-][a-z0-9]+)*/gi)];
}

function sourceKeywords(text) {
  const tokens = unique(wordSpans(text).map(match => match[0].toLowerCase()).filter(word => /^[a-z]/.test(word)));
  const key = tokens.filter(word => word.length >= 3 && !STOP.has(word));
  return (key.length >= 2 ? key : unique([...key, ...tokens])).slice(0, 5);
}

function practiceAnchors(sentences, minimum) {
  const seen = new Set();
  let count = 0;
  const candidates = [];
  for (const sentence of sentences) {
    const key = sentence.english.trim().toLowerCase();
    if (seen.has(key) || sourceKeywords(sentence.english).length < minimum) continue;
    seen.add(key);
    const weight = wordSpans(sentence.english).length;
    candidates.push({sentence, middle: count + weight / 2});
    count += weight;
  }
  if (candidates.length < 5) throw new Error('need five distinct main-text sentences');
  const first = candidates[0];
  const last = candidates.at(-1);
  let previous = 0;
  return [first.sentence, ...[1, 2, 3].map(index => {
    // Spread the anchors across the text by word count, not turn count.
    const target = first.middle + (last.middle - first.middle) * index / 4;
    let best = previous + 1;
    for (let at = best + 1; at <= candidates.length - 5 + index; at += 1) {
      if (Math.abs(candidates[at].middle - target) < Math.abs(candidates[best].middle - target)) best = at;
    }
    previous = best;
    return candidates[best].sentence;
  }), last.sentence];
}

function practiceLabel(sentence) {
  return cleanSpineLabel(sentence);
}

function transferChunks(chunks, offset, limit) {
  const chosen = [];
  const keys = [];
  for (const chunk of [...chunks.slice(offset), ...chunks.slice(0, offset)]) {
    const key = ` ${wordSpans(chunk).map(match => match[0].toLowerCase()).join(' ')} `;
    if (keys.some(other => other.includes(key) || key.includes(other))) continue;
    keys.push(key);
    chosen.push(chunk);
    if (chosen.length === limit) break;
  }
  return chosen;
}

const PRACTICE_CONNECTIVES = CONNECTIVES.filter(marker => !['for', 'as', 'so', 'since', 'yet', 'once'].includes(marker));

function practiceOrder(paragraphs, id, seed) {
  const candidates = [...paragraphs].sort((a, b) => b.sentences.length - a.sentences.length);
  for (const paragraph of candidates) {
    const sentences = paragraph.sentences.slice(0, 8);
    if (sentences.length < 4 || new Set(sentences.map(sentence => sentence.english.trim().toLowerCase())).size !== sentences.length) continue;
    const sentenceIds = sentences.map(sentence => sentence.id);
    const shuffledIds = shuffle(sentenceIds, seed);
    if (shuffledIds.every((value, index) => value === sentenceIds[index])) shuffledIds.push(shuffledIds.shift());
    return {id: `${id}-O01`, paragraphId: paragraph.id, sentenceIds, shuffledIds};
  }
  return null;
}

function practiceChunks(sentences, drills, exercisePack) {
  const annotated = sentences.flatMap(sentence => [
    ...(sentence.deepDive?.wording || []).map(word => word.expression),
    ...(sentence.usageNotes || []).map(note => note.expression)
  ]);
  const phrases = sentences.flatMap(sentence => {
    const words = wordSpans(sentence.english);
    return words.slice(1).flatMap((word, index) => /^\s+$/.test(sentence.english.slice(words[index].index + words[index][0].length, word.index))
      ? [sentence.english.slice(words[index].index, word.index + word[0].length)] : []);
  });
  const seen = new Set();
  return [...annotated, ...drills.map(drill => drill.answer), ...(exercisePack?.items || []).map(item => item.pattern), ...phrases].filter(chunk => {
    const key = chunk.toLowerCase();
    const words = wordSpans(chunk).length;
    if (seen.has(key) || words < 2 || words > 5 || chunk.length > 70 || !sentences.some(sentence => sentence.english.includes(chunk))) return false;
    seen.add(key);
    return true;
  }).slice(0, 10);
}

function practiceTasks(volume, lesson, paragraphs, spine, chunks, structures) {
  const title = `《${lesson.title}》`;
  const dialogue = paragraphs.some(paragraph => paragraph.kind === 'dialogue');
  const wordCount = paragraphs.reduce((count, paragraph) => count + wordSpans(paragraph.text).length, 0);
  const short = Math.max(14, Math.min(50, Math.round(wordCount * 0.55)));
  const medium = Math.max(60, Math.min(100, Math.round(wordCount * 0.65)));
  const genre = (number, title, role, audience, register, prompt, minWords) => ({
    id: `${lesson.id}-G${number}`, title, role, audience, register, prompt, minWords,
    requiredChunks: transferChunks(chunks, number === 1 ? 0 : volume === 1 ? 1 : 2, 3),
    constraints: ['用自己的话写，不照抄连续 8 个原词']
  });
  const ask = (number, question, expectedStructures, ...modelPoints) => ({id: `${lesson.id}-Q${number}`, question, expectedStructures, modelPoints});
  const tags = structures.map(item => item.label);
  if (volume === 1) return {
    genres: [
      dialogue
        ? genre(1, '情景对话', '对话双方', '生活中的对话对象', '口语、简短', `把${title}里的交流搬到一个新场景。保留原来的说话目的，改换一个人物、地点或细节。`, short)
        : genre(1, '向朋友介绍', '介绍者', '第一次听说这件事的朋友', '口语、清楚', `用几句简单的英语介绍${title}里的人、地方或情形，再补充一个自己的细节。`, short),
      genre(2, '给朋友的短消息', '消息发送者', '朋友', '自然、具体', `借用${title}的一个细节或表达，写一则简短消息。先说明为什么写，再说你希望对方知道什么。`, short)
    ],
    interrogation: [
      ask(1, '用一句英语交代开头：这段课文先谈什么？', tags, spine[0].label),
      ask(2, dialogue ? '说出一个问题或请求，并用英语给出简短回应。' : '选一个人物或细节，用英语说明它。', chunks.slice(0, 2), spine[1].label, '用短句交代重点'),
      ask(3, '选一句原文，说明这句话在对话或短文中起什么作用。', tags, spine[2].label, '注意它是在提问、说明还是回应'),
      ask(4, '换一个生活情境，说一句能用上本课表达的英语。', chunks.slice(2, 4), '先想对谁说，再换掉一个原文细节'),
      ask(5, '合上原文，用一句英语说说结尾讲了什么。', tags, spine[4].label)
    ]
  };
  if (volume === 4) return {
    genres: [
      genre(1, '论点简报', '简报撰写者', '没有读过原文的同学', '中性、清晰', `把${title}压缩成一份英文简报。先交代主题与主张，再解释一个例证或推理；如果有条件或限定，不要漏掉。`, 130),
      genre(2, '读者回应', '读者', '讨论小组', '客观、有根据', `先准确转述${title}的一项判断，再说明你赞同、保留意见还是反对。把原文证据和你的推断分开。`, 110)
    ],
    interrogation: [
      ask(1, '用英语说出开头提出的问题或主题。', tags, spine[0].label),
      ask(2, '找一条事实、例证或推理：它怎样支撑文中的主张？', chunks.slice(0, 3), spine[2].label, '区分证据与主张'),
      ask(3, '选一个限制、条件或转折，用英语说明它如何改变论述范围。', tags, '指出限定成分，说明去掉它可能造成的误解'),
      ask(4, '用英语分开说一条原文给出的事实和你自己的推断。', chunks.slice(2, 5), spine[3].label, '不要把推断说成原文已证实的事实'),
      ask(5, '用英语概括结尾，再说一个不能从文中推出的判断。', tags, spine[4].label, '指出推论边界')
    ]
  };
  return {
    genres: [
      genre(1, '课文简报', '简报撰写者', '没读过课文的同学', '中性、简明', `为${title}写一则英文简报。先交代主要情况，再给关键细节，并用自己的话交代结果或主旨。`, medium),
      genre(2, '转述给朋友', '转述者', '朋友', '口语、具体', `把${title}讲给朋友听。换一个开头，保留关键细节，并说说你为什么注意到了它。`, Math.max(60, medium - 10))
    ],
    interrogation: [
      ask(1, '用英语交代开头的人物、情形或主题。', tags, spine[0].label),
      ask(2, '中段发生了什么变化，或者给出了哪个关键信息？用英语说明。', chunks.slice(0, 3), spine[2].label),
      ask(3, '选一句有特点的表达，用英语说明它在文中的作用。', tags, '注意用词、语气或对比'),
      ask(4, '用英语说出两个细节，并解释其中一个为什么重要。', chunks.slice(2, 5), spine[1].label, spine[3].label),
      ask(5, '如果只能用一句英语讲结尾，你会怎么说？', tags, spine[4].label)
    ]
  };
}

function buildPack(lesson, exercisePack, volume) {
  const keepBook3 = volume === 3;
  const sentences = lesson.paragraphs.flatMap(paragraph => paragraph.sentences);
  const mainParagraphs = lesson.paragraphs.filter(paragraph => paragraph.kind !== 'pattern');
  const focus = mainParagraphs.flatMap(paragraph => paragraph.sentences);
  const grammarTags = unique(sentences.flatMap(sentence => sentence.grammarTags || []));
  const seed = Number(lesson.number) || 1;
  const curated = keepBook3 ? (CURATED[lesson.id] || {}) : {};
  const minimum = volume === 1 ? 1 : 2;
  const anchors = practiceAnchors(focus, minimum);
  const spine = curated.spine || anchors.map((sentence, index) => {
    const kw = sourceKeywords(sentence.english);
    return {
      id: `${lesson.id}-K${index + 1}`,
      label: cleanSpineLabel(sentence),
      sentenceIds: [sentence.id],
      keywords: kw.length ? kw : contentWords(sentence.english).slice(0, 5)
    };
  });

  const drills = [];
  const used = new Set();
  const ranges = new Map();
  function addDrill(type, sentence, answer, cue, note) {
    if (drills.length >= 12 || !answer || !sentence.english.includes(answer)) return false;
    const key = `${sentence.id}|${answer}`;
    if (used.has(key)) return false;
    used.add(key);
    let occurrence = 0;
    if (!keepBook3) {
      const text = sentence.english;
      const words = wordSpans(text);
      const earlier = ranges.get(sentence.id) || [];
      const hits = occurrences(text, answer);
      occurrence = hits.findIndex(start => {
        const end = start + answer.length;
        if (earlier.some(([from, to]) => from < end && start < to)) return false;
        if (words.some(word => {
          const to = word.index + word[0].length;
          return (word.index < start && start < to) || (word.index < end && end < to);
        })) return false;
        return words.some(word => {
          const to = word.index + word[0].length;
          return (to <= start || word.index >= end) && !earlier.some(([from, stop]) => from < to && word.index < stop);
        });
      });
      if (occurrence < 0) return false;
      const start = hits[occurrence];
      ranges.set(sentence.id, [...earlier, [start, start + answer.length]]);
    }
    drills.push({
      id: `${lesson.id}-D${String(drills.length + 1).padStart(2, '0')}`,
      type,
      sentenceId: sentence.id,
      answer,
      occurrence,
      cue: cue || '根据上下文补回',
      ...(note ? {note} : {})
    });
    return true;
  }

  // 1. Discourse connectives: one per sentence, at most three.
  let connectiveCount = 0;
  for (const sentence of keepBook3 ? sentences : focus) {
    if (connectiveCount >= 3) break;
    const lower = sentence.english.toLowerCase();
    for (const marker of keepBook3 ? CONNECTIVES : PRACTICE_CONNECTIVES) {
      const index = lower.indexOf(marker);
      if (index < 0) continue;
      const before = index > 0 ? lower[index - 1] : ' ';
      const after = lower[index + marker.length] || ' ';
      if (/[a-z]/.test(before) || /[a-z]/.test(after)) continue;
      const answer = sentence.english.slice(index, index + marker.length);
      if (addDrill('connective', sentence, answer, '逻辑连接：补回篇章关系', '去掉它，前后信息的关系会变模糊。')) {
        connectiveCount += 1;
        break;
      }
    }
  }

  // 2. Multi-word chunks and usage expressions.
  let chunkCount = 0;
  for (const sentence of keepBook3 ? sentences : focus) {
    if (chunkCount >= 4) break;
    for (const word of sentence.deepDive?.wording || []) {
      if (chunkCount >= 4) break;
      const expression = word.expression;
      if (!expression.includes(' ') || expression.length > 70) continue;
      if (addDrill('chunk', sentence, expression, `词块：${word.sense || '补回固定搭配'}`, word.usage)) chunkCount += 1;
    }
  }
  for (const sentence of keepBook3 ? sentences : focus) {
    if (chunkCount >= 4) break;
    for (const note of sentence.usageNotes || []) {
      if (chunkCount >= 4) break;
      const expression = note.expression;
      if (!expression.includes(' ') || expression.length > 70) continue;
      if (addDrill('usage', sentence, expression, `表达：${note.meaning || '补回原文表达'}`, note.stance)) chunkCount += 1;
    }
  }

  // 3. Verb phrases that carry tense, voice, or modality.
  let verbCount = 0;
  for (const sentence of sentences) {
    if (verbCount >= 3) break;
    for (const form of sentence.verbForms || []) {
      if (verbCount >= 3) break;
      if (!/被动|完成|情态|进行|将来|过去/.test(form.form)) continue;
      const parts = String(form.text).split(/\s*\/\s*/).filter(part => part.includes(' ') && sentence.english.includes(part));
      for (const part of parts) {
        if (addDrill('verb', sentence, part, `动词形式：${form.form}`, form.explanation)) {
          verbCount += 1;
          break;
        }
      }
    }
  }

  // 4. Clauses: prefer layer depth 1.
  let clauseCount = 0;
  const clauseCandidates = sentences.flatMap(sentence => (sentence.layers || [])
    .filter(layer => layer.kind.includes('从句') && layer.text.length >= 12 && sentence.english.includes(layer.text))
    .map(layer => ({sentence, layer})))
    .sort((a, b) => b.layer.text.length - a.layer.text.length);
  for (const {sentence, layer} of clauseCandidates) {
    if (clauseCount >= 2) break;
    if (addDrill('clause', sentence, layer.text, `从句：${layer.kind}`, layer.explanation)) clauseCount += 1;
  }

  // 5. Fill to at least six drills with any exact layer or chunk.
  if (drills.length < 6) {
    for (const sentence of sentences) {
      if (drills.length >= 6) break;
      for (const layer of sentence.layers || []) {
        if (drills.length >= 6) break;
        if (layer.text.length >= 8 && sentence.english.includes(layer.text)) {
          addDrill('clause', sentence, layer.text, `结构：${layer.kind}`, layer.explanation);
        }
      }
    }
  }
  if (drills.length < 6) {
    for (const sentence of sentences) {
      if (drills.length >= 6) break;
      for (const word of sentence.deepDive?.wording || []) {
        if (drills.length >= 6) break;
        if (sentence.english.includes(word.expression)) {
          addDrill('chunk', sentence, word.expression, `词块：${word.sense || '补回原文表达'}`, word.usage);
        }
      }
    }
  }
  if (drills.length < 6) {
    for (const sentence of sentences) {
      if (drills.length >= 6) break;
      for (const form of sentence.verbForms || []) {
        if (drills.length >= 6) break;
        const parts = String(form.text).split(/\s*\/\s*/).filter(part => part.includes(' ') && sentence.english.includes(part));
        for (const part of parts) {
          if (addDrill('verb', sentence, part, `动词形式：${form.form}`, form.explanation)) break;
        }
      }
    }
  }
  if (!keepBook3 && drills.length < 6) {
    for (const sentence of sentences) {
      if (drills.length >= 6) break;
      const words = wordSpans(sentence.english).sort((a, b) => b[0].length - a[0].length);
      for (const [word] of words) {
        if (word.length < 2) continue;
        if (addDrill('chunk', sentence, word, `根据句意补词：${sentence.meaning}`)) break;
      }
    }
  }

  const orderParagraph = [...lesson.paragraphs].sort((a, b) => b.sentences.length - a.sentences.length)[0];
  const order = !keepBook3 ? practiceOrder(mainParagraphs, lesson.id, seed) : orderParagraph && orderParagraph.sentences.length >= 4 ? {
    id: `${lesson.id}-O01`,
    paragraphId: orderParagraph.id,
    sentenceIds: orderParagraph.sentences.map(sentence => sentence.id),
    shuffledIds: shuffle(orderParagraph.sentences.map(sentence => sentence.id), seed)
  } : null;

  const chunkBank = !keepBook3 ? practiceChunks(sentences, drills, exercisePack) : unique([
    ...drills.filter(drill => drill.type === 'chunk' || drill.type === 'usage').map(drill => drill.answer),
    ...sentences.flatMap(sentence => (sentence.deepDive?.wording || []).map(word => word.expression)),
    ...drills.map(drill => drill.answer)
  ]).filter(chunk => chunk.includes(' ') && chunk.length <= 70).slice(0, 10);
  while (keepBook3 && chunkBank.length < 5) {
    const fallback = drills[chunkBank.length % Math.max(drills.length, 1)]?.answer;
    if (!fallback || chunkBank.includes(fallback)) break;
    chunkBank.push(fallback);
  }

  const infoUnits = (curated.spine || spine).map((node, index) => ({
    id: `${lesson.id}-U${index + 1}`,
    label: node.label,
    sentenceIds: node.sentenceIds,
    keywords: !keepBook3 || node.keywords.length >= 2 ? node.keywords : contentWords(node.label).concat(node.keywords).slice(0, 4)
  }));

  const targetStructures = [];
  const usedTags = new Set();
  for (const tag of grammarTags) {
    if (targetStructures.length >= 3) break;
    if (usedTags.has(tag)) continue;
    usedTags.add(tag);
    targetStructures.push({
      id: `${lesson.id}-T${targetStructures.length + 1}`,
      label: tag,
      pattern: STRUCTURE_PATTERNS[tag] || null
    });
  }

  const topChunks = unique([
    ...chunkBank,
    ...drills.map(drill => drill.answer),
    ...(exercisePack?.items || []).map(item => item.pattern)
  ]).filter(chunk => chunk.includes(' ') && lesson.paragraphs.some(paragraph => paragraph.text.toLowerCase().includes(chunk.toLowerCase())));
  const tasks = keepBook3 ? {} : practiceTasks(volume, lesson, mainParagraphs, spine, chunkBank, targetStructures);

  const genres = curated.genres || tasks.genres || [
    {
      id: `${lesson.id}-G1`, title: '新闻改写', role: '记者', audience: '普通读者', register: '中性、事实优先',
      prompt: `把《${lesson.title}》的核心事件改写成一篇新闻稿。保留事件顺序，但换一个开头，不要照抄原文。`,
      minWords: 120, requiredChunks: topChunks.slice(0, 3),
      constraints: ['至少使用 5 个原文词块', '禁止连续照抄原文 8 词以上', '至少一处被动语态或间接引语'],
      model: ''
    },
    {
      id: `${lesson.id}-G2`, title: '第一人称重述', role: '文中参与者', audience: '朋友', register: '口语、具体',
      prompt: `以《${lesson.title}》中一个参与者的口吻重述事件。保留关键转折，加入感受和一个感官细节。`,
      minWords: 100, requiredChunks: topChunks.slice(2, 4).length >= 2 ? topChunks.slice(2, 4) : topChunks.slice(0, 2),
      constraints: ['用第一人称', '至少使用 3 个原文词块', '写出一个感官细节'],
      model: ''
    }
  ];

  const interrogation = curated.interrogation || tasks.interrogation || [
    {
      id: `${lesson.id}-Q1`, question: `用英文概括开场：${spine[0].label}`,
      expectedStructures: targetStructures.map(item => item.label).slice(0, 3),
      modelPoints: [spine[0].label]
    },
    {
      id: `${lesson.id}-Q2`, question: `用英文说明转折：${spine[2].label}`,
      expectedStructures: topChunks.slice(0, 3),
      modelPoints: [spine[2].label]
    },
    {
      id: `${lesson.id}-Q3`, question: '哪一句最能体现作者的态度？用英文解释你的选择。',
      expectedStructures: topChunks.slice(0, 2),
      modelPoints: ['指出作者用词', '说明态度是同情、讽刺、批判还是谨慎']
    },
    {
      id: `${lesson.id}-Q4`, question: '用英文给出两个文本证据，支持你对主旨的判断。',
      expectedStructures: topChunks.slice(1, 4),
      modelPoints: ['引用或改写两个细节', '说明细节如何支持主旨']
    },
    {
      id: `${lesson.id}-Q5`, question: `用英文向没读过的人解释结尾：${spine[4].label}`,
      expectedStructures: targetStructures.map(item => item.label).slice(0, 2),
      modelPoints: [spine[4].label, '说明结尾留下的问题或态度']
    }
  ];

  return {
    lessonId: lesson.id,
    version: 1,
    status: curated.status || 'auto',
    spine,
    drills,
    ...(order ? {order} : {}),
    rebuild: {infoUnits, targetStructures, chunkBank},
    genres,
    interrogation
  };
}

const report = {generatedAt: new Date().toISOString(), books: [], errors: []};
for (const {volume, prefix} of workshopBooks([1, 2, 4])) {
  const catalog = loadScript(`${prefix}lessons/catalog.js`, 'NCE_CATALOG');
  const entries = [];
  const errorCount = report.errors.length;
  for (const {id} of catalog) {
    try {
      const lesson = loadScript(`${prefix}lessons/${id}.js`, 'NCE_LESSONS')[id];
      const exercises = loadScript(`${prefix}exercises/${id}.js`, 'NCE_EXERCISES')[id];
      const pack = buildPack(lesson, exercises, volume);
      const checks = [
        [new Set(pack.spine.map(node => node.sentenceIds[0])).size === 5, 'need five distinct anchor sentences'],
        [pack.drills.length >= 6 && pack.drills.length <= 12, `drill count ${pack.drills.length}`],
        [pack.rebuild.targetStructures.length >= 1, 'need target structure'],
        [pack.rebuild.chunkBank.length >= 5, `chunk bank ${pack.rebuild.chunkBank.length}`],
        [pack.genres.every(genre => genre.requiredChunks.length >= 2), 'need two independent chunks per genre']
      ];
      for (const [ok, message] of checks) if (!ok) report.errors.push(`Book ${volume}/${id}: ${message}`);
      entries.push(pack);
    } catch (error) {
      report.errors.push(`Book ${volume}/${id}: ${error.message}`);
    }
  }
  if (report.errors.length !== errorCount) continue;
  const outDir = path.join(root, prefix, 'workshops');
  mkdirSync(outDir, {recursive: true});
  for (const pack of entries) {
    const output = `window.NCE_WORKSHOPS = window.NCE_WORKSHOPS || {};\nwindow.NCE_WORKSHOPS[${JSON.stringify(pack.lessonId)}] = ${JSON.stringify(pack, null, 2)};\n`;
    writeFileSync(path.join(outDir, `${pack.lessonId}.js`), output);
  }
  report.books.push({volume, lessons: entries.length, reviewed: entries.filter(pack => pack.status === 'reviewed').length});
}
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.errors.length ? 1 : 0;
