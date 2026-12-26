// 句法着色引擎：由句子主干/层次/动词形式推导每个字符的角色；不规则动词命中。
import type { RawSentence } from "../course/data";
import { CLITIC_MAP, findAllWordMatches, findPhraseRanges, normMatchStr, stripNestedChineseParens, type MatchOpts, type Range } from "./roleHelpers";
import type { ReaderSentence, RoleId } from "./types";

const LINKER_WORD_RE =
  /^(?:and|but|or|nor|yet|so|for|however|therefore|nevertheless|nonetheless|meanwhile|otherwise|besides|moreover|furthermore|still|then|instead|consequently|accordingly|hence|thus|indeed|actually|anyway|anyhow)$/i;
const DISCOURSE_SINGLE_RE =
  /^(?:yes|yeah|no|nope|well|oh|ah|aha|hey|hello|hi|please|thanks|sorry|pardon|okay|ok|alas|ooh|hmm|eh|goodness|heavens|nonsense|certainly|surely|indeed|obviously|naturally|sir|madam|dear|darling|mum|mom|dad|doctor|officer|sheriff|vicar|children|ladies|gentlemen)$/i;
const DISCOURSE_PHRASE_RE =
  /\b(?:thank you|excuse me|of course(?: not)?|good morning|good afternoon|good evening|good night|by the way|after all|at all|not at all|in fact|as a matter of fact|for instance|for example|on the contrary|on the other hand|in addition|in other words|that is|all right|no wonder)\b/gi;
const EXISTENTIAL_BE_RE =
  /^(?:is|are|was|were|'s|isn't|aren't|wasn't|weren't|be|been|will|would|may|might|must|can|could|should|has|have|had|used|seems?|seemed|appears?|appeared)$/i;
const POST_MOD_LAYER_KIND_RE = /(?:关系从句|定语从句|分词短语|分词修饰|现在分词|过去分词|同位语)/;
const CLAUSE_CORE_KIND_RE = /(?:主语从句|宾语从句|表语从句|宾语内容从句|名词性内容从句|不定式)/;
/** 真正主语（It is … that/to …）与主语从句；逻辑主语、主语补足语等只是带有“主语”二字的修饰层。 */
const REAL_SUBJECT_KIND_RE = /真正主语|真主语|实际主语|外置.*主语|后置.*主语|主语.*后置|主语.*外置|主语从句|主语内容从句|主语疑问内容从句|不定式主语/;
const NOT_REAL_SUBJECT_KIND_RE = /逻辑主语|补足|共用|省略|目的|there/;
const isRealSubject = (ly: { kind?: string; depth?: number }) =>
  (ly.depth || 1) === 1 && REAL_SUBJECT_KIND_RE.test(ly.kind || "") && !NOT_REAL_SUBJECT_KIND_RE.test(ly.kind || "");

/** 固定“动词＋介词”搭配：介词引出的是动作对象，按宾语着色（look for / depend on）。键为介词，值匹配谓语末尾。 */
const PREP_OBJECT_VERBS: Record<string, RegExp> = {
  about: /\b(?:(?:talk|think|know)(?:s|ed|ing)?|thought|knew|forg[eo]t(?:s|ten|ting)?)$/i,
  after: /\b(?:look(?:s|ed|ing)?|r[au]n)$/i,
  at: /\b(?:(?:look|laugh|peer|scream)(?:s|ed|ing)?|(?:gaz|star|glar)(?:es?|ed|ing))$/i,
  for: /\b(?:(?:look|ask|wait|search|account|cater|pay|enter)(?:s|ed|ing)?|paid|(?:car|telephon)(?:es?|ed|ing)|fe(?:el|lt))$/i,
  from: /\b(?:suffer|benefit|recover)(?:s|ed|ing)?$/i,
  in: /\b(?:(?:persist|result)(?:s|ed|ing)?|(?:speciali[sz]|believ)(?:es?|ed|ing))$/i,
  into: /\blook(?:s|ed|ing)?$/i,
  of: /\b(?:(?:think|hear|dream|complain|consist|boast|speak|know)(?:s|ed|ing)?|thought|heard|spoke|beware|run out)$/i,
  on: /\b(?:(?:depend|insist|comment|embark|draw)(?:s|ed|ing)?|rel(?:y|ies|ied|ying))$/i,
  over: /\b(?:g[eo]t|presid(?:es?|ed|ing))$/i,
  to: /\b(?:(?:listen|belong|talk|speak|object|appeal)(?:s|ed|ing)?|spoke|refer(?:s|red|ring)?|look(?:s|ed|ing)? forward|got round)$/i,
  upon: /\bdepend(?:s|ed|ing)?$/i,
  with: /\b(?:(?:meet|deal)(?:s|ing)?|met|dealt|vies?|(?:argu|compet)(?:es?|ed|ing)|remonstrated)$/i,
};
/** 接不定式或动名词作宾语的动词（want to do / keep doing）；seem、tend、prove 等不在此列。 */
const VERBAL_OBJECT_VERB_RE =
  /\b(?:(?:want|need|start|attempt|threaten|offer|fail|intend|hope|claim|request|volunteer|endeavour|pretend|love|like|prefer|expect|learn|ask|wish|refus|decid|continu|manag|propos|promis|resolv|determin|hat|agre)(?:e?s|e?d|ing|e)?|learnt|begin(?:s|ning)?|began|begun|beg(?:s|ged|ging)?|tr(?:y|ies|ied|ying)|choose|chose|chosen|seek|sought|meant?|keep|kept(?: on)?|care)$/i;
const PASSIVE_RE = /\b(?:am|is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?\w+(?:ed|en|t|own|eard)$/i;
/** 分析数据记作“补语”、但实为动作对象的成分，按宾语着色和标注。 */
export function isObjectComplement(predicate: string, complement: string): boolean {
  const pred = stripNestedChineseParens(predicate).trim();
  if (PASSIVE_RE.test(pred)) return false;
  const comp = stripNestedChineseParens(complement).trim();
  if (/^(?:not )?to [a-z]|^[a-z]+ing\b/.test(comp) && VERBAL_OBJECT_VERB_RE.test(pred)) return true;
  const prep = /^[a-z]+/i.exec(comp)?.[0].toLowerCase() ?? "";
  return Boolean(PREP_OBJECT_VERBS[prep]?.test(pred));
}

/** 连词单独成段时归入“连接”；后一组只在紧接主语、确为引导词时归入。 */
const COORDINATOR_RE = /^(?:and|but|or|nor)$/i;
const CLAUSE_OPENER_RE = /^(?:that|for|because|if|when|while|as|though|although|since|so|until|unless|whether)$/i;

export function buildSentenceRoleMap(fullText: string, sentence: RawSentence): (RoleId | "")[] {
  const roleAt: (RoleId | "")[] = new Array(fullText.length).fill("");
  const paint = (ranges: Range[], role: RoleId) => {
    for (const r of ranges) for (let i = Math.max(0, r.start); i < Math.min(fullText.length, r.end); i++) roleAt[i] = role;
  };
  const layers = (sentence.layers as ReaderSentence["layers"]) || [];
  const sortedLayers = [...layers].sort((a, b) => (a.depth || 1) - (b.depth || 1));
  for (const ly of sortedLayers) paint(findPhraseRanges(fullText, ly.text, { minCursor: 0 }, "layer"), "mod");

  let clauseCur = 0;
  const clauses: {
    subjRanges: Range[];
    predRanges: Range[];
    objRanges: Range[];
    compRanges: Range[];
    advRanges: Range[];
    spanStart: number;
    spanEnd: number;
    spanLen: number;
  }[] = [];
  const hayLower = normMatchStr(fullText);
  const main = (sentence.main as ReaderSentence["main"]) || [];
  for (const part of main) {
    const isQuotedClause = /引语/.test(part.label || "");
    const startCursor = isQuotedClause ? 0 : clauseCur;
    let predOpts: MatchOpts = { minCursor: startCursor };
    const cleanPred = stripNestedChineseParens(part.predicate || "").replace(/\[[^\]]*\]/g, "").trim().toLowerCase();
    if (/^[a-z']{1,12}$/.test(cleanPred)) {
      let predTotalHits = findAllWordMatches(hayLower, cleanPred).length;
      if (CLITIC_MAP[cleanPred]) {
        for (const cl of CLITIC_MAP[cleanPred]) predTotalHits += findAllWordMatches(hayLower, cl, true).length;
      }
      if (predTotalHits >= 2) {
        const probeComp = part.complement && stripNestedChineseParens(part.complement).trim().length >= 8
          ? findPhraseRanges(fullText, part.complement, { minCursor: startCursor }, "complement") : [];
        const probeObj = part.object && stripNestedChineseParens(part.object).trim().length >= 8
          ? findPhraseRanges(fullText, part.object, { minCursor: startCursor }, "object") : [];
        const probeSubj = part.subject && stripNestedChineseParens(part.subject).trim().length >= 8
          ? findPhraseRanges(fullText, part.subject, { minCursor: startCursor }, "subject") : [];
        const rightAnchor = probeComp[0]?.start ?? probeObj[0]?.start ?? -1;
        if (rightAnchor >= 0) predOpts = { minCursor: startCursor, preferNear: rightAnchor, preferSide: "left" };
        else if (probeSubj.length) predOpts = { minCursor: startCursor, preferNearSpan: probeSubj[0] };
        else {
          // under control … we control it：跳过作名词的同形词
          const verbAt = findAllWordMatches(hayLower, cleanPred).find(
            (i) => i >= startCursor && !/\b(?:the|an?|my|your|his|her|its|our|their|under|of|in|on|at|with|without|by)\s+$/.test(hayLower.slice(0, i)),
          );
          if (verbAt !== undefined) predOpts = { minCursor: verbAt };
        }
      }
    }
    const predRanges = part.predicate ? findPhraseRanges(fullText, part.predicate, predOpts, "predicate") : [];
    const predStart = predRanges.length ? predRanges[0].start : -1;
    const predEnd = predRanges.length ? predRanges[predRanges.length - 1].end : -1;
    // 谓语被拆开时（did … find / woke … up），优先取夹在中间的主语或宾语
    const insidePred = (phrase: string, role: string) => {
      if (predRanges.length < 2 || /[;；/／]|\band\b/.test(part.predicate || "")) return [];
      const minCursor = predRanges[0].end;
      const found = findPhraseRanges(fullText, phrase, { minCursor, maxEnd: predRanges[predRanges.length - 1].start, strictBounded: true }, role);
      return found.every((r) => r.start >= minCursor) ? found : [];
    };
    const locate = (phrase: string | null | undefined, opts: MatchOpts, role: string) => {
      if (!phrase) return [];
      const inside = insidePred(phrase, role);
      return inside.length ? inside : findPhraseRanges(fullText, phrase, opts, role);
    };
    const subjOpts: MatchOpts = predStart >= 0
      ? { minCursor: startCursor, preferNear: predStart, preferSide: "left", forbidFarAfter: predEnd + 16 }
      : { minCursor: startCursor };
    const subjRanges = locate(part.subject, subjOpts, "subject");
    const postPredOpts: MatchOpts = predEnd >= 0
      ? { minCursor: startCursor, preferNear: predEnd, preferSide: "right" }
      : { minCursor: startCursor };
    const objRanges = locate(part.object, postPredOpts, "object");
    const compRanges = part.complement ? findPhraseRanges(fullText, part.complement, postPredOpts, "complement") : [];
    if (part.complement && !part.object && isObjectComplement(part.predicate || "", part.complement)) objRanges.push(...compRanges.splice(0));
    const advOpts: MatchOpts = predStart >= 0
      ? { minCursor: startCursor, preferNear: predStart, preferSide: "any" }
      : { minCursor: startCursor };
    const advRanges = part.adverbial ? findPhraseRanges(fullText, part.adverbial, advOpts, "adverbial") : [];
    const allR = [...subjRanges, ...predRanges, ...objRanges, ...compRanges, ...advRanges];
    const spanStart = allR.length ? Math.min(...allR.map((r) => r.start)) : 0;
    const spanEnd = allR.length ? Math.max(...allR.map((r) => r.end)) : 0;
    clauses.push({ subjRanges, predRanges, objRanges, compRanges, advRanges, spanStart, spanEnd, spanLen: spanEnd - spanStart });
    if (!isQuotedClause && predEnd > clauseCur) clauseCur = predEnd;
  }
  // 真正主语整段着色，不被其内部的修饰层切碎；主干已另行拆解其内部时保留逐项着色
  const realSubjects: Range[] = [];
  for (const ly of sortedLayers) {
    if (!isRealSubject(ly)) continue;
    const ranges = findPhraseRanges(fullText, ly.text, { minCursor: 0 }, "layer");
    const splitByMain = clauses.some((c) => c.predRanges.some((p) => ranges.some((r) => p.start >= r.start && p.end <= r.end)));
    if (!splitByMain) realSubjects.push(...ranges);
    else if (ranges.length && /^that\b/i.test(fullText.slice(ranges[0].start))) paint([{ start: ranges[0].start, end: ranges[0].start + 4 }], "conj");
  }
  paint(realSubjects, "subj");
  type Clause = (typeof clauses)[number];
  /** a 的宾语/表语把 b 的谓语包在里面：a 是外层，先画。 */
  const wraps = (a: Clause, b: Clause) =>
    b.predRanges.length > 0 && [...a.objRanges, ...a.compRanges].some((r) => r.start <= b.predRanges[0].start && r.end >= b.predRanges[0].end);
  const paintOrder = clauses
    .map((c, idx) => ({ c, idx }))
    .sort((a, b) => {
      const aWrapsB = wraps(a.c, b.c);
      if (aWrapsB !== wraps(b.c, a.c)) return aWrapsB ? -1 : 1;
      const aContainsB = a.c.spanLen > 0 && b.c.spanLen > 0 && a.c.spanStart <= b.c.spanStart && a.c.spanEnd >= b.c.spanEnd && a.c.spanLen > b.c.spanLen;
      const bContainsA = a.c.spanLen > 0 && b.c.spanLen > 0 && b.c.spanStart <= a.c.spanStart && b.c.spanEnd >= a.c.spanEnd && b.c.spanLen > a.c.spanLen;
      if (aContainsB) return -1;
      if (bContainsA) return 1;
      return a.idx - b.idx;
    });
  for (const { c } of paintOrder) {
    paint(c.advRanges, "mod");
    paint(c.compRanges, "comp");
    paint(c.objRanges, "obj");
    if (wraps(c, c)) paint(c.advRanges, "mod"); // 引语被 said … later 隔断时，插入部分不算宾语
    paint(c.subjRanges, "subj");
    paint(c.predRanges, "pred");
  }
  // It was no use doing … / It took me an hour to …：分析把真正主语并进了表语时改回主语
  for (const r of realSubjects) for (let i = r.start; i < r.end; i++) if (roleAt[i] === "comp") roleAt[i] = "subj";
  const isRangeSingleRole = (start: number, end: number, targetRole: RoleId) => {
    let seen = false;
    for (let i = start; i < end; i++) {
      if (/\s/.test(fullText[i])) continue;
      if (roleAt[i] !== targetRole) return false;
      seen = true;
    }
    return seen;
  };
  const coreSlotSpans: { role: RoleId; start: number; end: number }[] = [];
  for (const { c } of paintOrder) {
    for (const r of c.subjRanges) coreSlotSpans.push({ role: "subj", start: r.start, end: r.end });
    for (const r of c.objRanges) coreSlotSpans.push({ role: "obj", start: r.start, end: r.end });
    for (const r of c.compRanges) coreSlotSpans.push({ role: "comp", start: r.start, end: r.end });
  }
  for (const ly of sortedLayers) {
    if ((ly.depth || 1) !== 1) continue;
    if (!POST_MOD_LAYER_KIND_RE.test(ly.kind || "") || CLAUSE_CORE_KIND_RE.test(ly.kind || "")) continue;
    for (const r of findPhraseRanges(fullText, ly.text, { minCursor: 0 }, "layer")) {
      if (r.end - r.start < 8) continue;
      const container = coreSlotSpans.find((sp) => r.start > sp.start + 2 && r.end <= sp.end && isRangeSingleRole(r.start, r.end, sp.role));
      if (container) paint([r], "mod");
    }
  }
  const wordRe = /[A-Za-z]+(?:[’'\-][A-Za-z]+)*/g;
  const words: { text: string; start: number; end: number }[] = [];
  let wm: RegExpExecArray | null;
  while ((wm = wordRe.exec(fullText))) words.push({ text: wm[0], start: wm.index, end: wm.index + wm[0].length });
  const isWordUncolored = (w: { start: number; end: number }) => {
    for (let i = w.start; i < w.end; i++) if (roleAt[i]) return false;
    return true;
  };
  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    const lowerNorm = w.text.toLowerCase().replace(/’/g, "'");
    if (lowerNorm === "there's" && !roleAt[w.start] && roleAt[w.start + 5] === "pred") {
      paint([{ start: w.start, end: w.start + 5 }], "subj");
      continue;
    }
    if (!isWordUncolored(w)) continue;
    if (lowerNorm === "there" && wi + 1 < words.length) {
      const nextW = words[wi + 1];
      const gapText = fullText.slice(w.end, nextW.start);
      const nextIsPred = roleAt[nextW.start] === "pred";
      if (/^\s*$/.test(gapText) && nextIsPred && EXISTENTIAL_BE_RE.test(nextW.text.replace(/’/g, "'"))) {
        paint([{ start: w.start, end: w.end }], "subj");
      }
    }
  }
  let dm: RegExpExecArray | null;
  DISCOURSE_PHRASE_RE.lastIndex = 0;
  while ((dm = DISCOURSE_PHRASE_RE.exec(fullText))) {
    const ds = dm.index;
    const de = dm.index + dm[0].length;
    let allFree = true;
    for (let i = ds; i < de; i++) if (roleAt[i]) { allFree = false; break; }
    if (allFree) paint([{ start: ds, end: de }], "conj");
  }
  const correlative = /\beither\b.*\bor\b|\bneither\b.*\bnor\b|\bnot only\b.*\bbut\b/i.test(fullText);
  for (const [wi, w] of words.entries()) {
    if (!isWordUncolored(w)) continue;
    const lower = w.text.toLowerCase();
    if (correlative && (/^(?:either|neither)$/.test(lower) || (lower === "not" && /^only$/i.test(words[wi + 1]?.text ?? "")) || (lower === "only" && /^not$/i.test(words[wi - 1]?.text ?? "")))) {
      paint([{ start: w.start, end: w.end }], "conj");
      continue;
    }
    if (LINKER_WORD_RE.test(lower)) {
      if (lower === "for") {
        const before = fullText.slice(0, w.start).trimEnd();
        const nextWord = words[wi + 1];
        if (!before || /[,;:\u2014\-'"‘’“”]$/.test(before) || (nextWord && roleAt[nextWord.start] === "subj")) paint([{ start: w.start, end: w.end }], "conj");
      } else paint([{ start: w.start, end: w.end }], "conj");
      continue;
    }
    if (DISCOURSE_SINGLE_RE.test(lower)) paint([{ start: w.start, end: w.end }], "conj");
  }
  const vocativeRe = /(?:^['"‘’“”\s]*|,\s*)((?:(?:Mr|Mrs|Miss|Ms|Dr|Prof)\.?\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)(?=\s*[,!?.:'"‘’“”]*\s*$|\s*,)/g;
  let vm: RegExpExecArray | null;
  while ((vm = vocativeRe.exec(fullText))) {
    const phrase = vm[1];
    const ps = vm.index + vm[0].lastIndexOf(phrase);
    const pe = ps + phrase.length;
    let allFree = true;
    for (let i = ps; i < pe; i++) if (roleAt[i]) { allFree = false; break; }
    if (allFree && roleAt.some((r) => r && r !== "conj")) paint([{ start: ps, end: pe }], "conj");
  }
  for (let i = 0; i < fullText.length; i++) {
    if (!roleAt[i]) continue;
    if (/[\s,;:]/.test(fullText[i])) {
      let l = i - 1;
      while (l >= 0 && /\s/.test(fullText[l])) l--;
      let r = i + 1;
      while (r < fullText.length && /\s/.test(fullText[r])) r++;
      const lr = l >= 0 ? roleAt[l] : "";
      const rr = r < fullText.length ? roleAt[r] : "";
      if (!(lr && lr === rr && lr === roleAt[i])) roleAt[i] = "";
    }
  }
  const runs = toRoleRuns(fullText, roleAt);
  let at = 0;
  for (const [ri, run] of runs.entries()) {
    const start = at;
    at += run.text.length;
    if (!run.role) continue;
    const word = run.text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
    if (!word) {
      roleAt.fill("", start, at); // 单独的引号、叹号不着色
      continue;
    }
    const next = runs.slice(ri + 1).find((r) => r.role);
    if (COORDINATOR_RE.test(word) || (CLAUSE_OPENER_RE.test(word) && (run.role === "mod" || run.role === "comp") && next?.role === "subj")) roleAt.fill("conj", start, at);
  }
  return roleAt;
}

// ---- 简化版日语句法着色（助词/句尾启发式） ----
const JP_STOP_HIRA = new Set([
  "はい", "いいえ", "ええ", "うん", "あのう", "あの", "えっと", "ええと", "すみません", "ありがとう", "ありがとうございます",
  "ありがとうございました", "おはよう", "おはようございます", "こんにちは", "こんばんは", "さようなら", "はじめまして",
  "よろしく", "お願いします", "よろしくお願いします", "どうぞ", "どうも", "こちらこそ", "いただきます", "ごちそうさま",
  "ただいま", "おかえり", "いってきます", "いってらっしゃい", "おやすみなさい", "失礼します", "失礼しました",
  "お邪魔します", "ごめんなさい", "申し訳ありません", "えっ", "あっ", "ああ", "おっ", "ええっ",
]);
const JP_POLITE_RE = /(?:ていませんでした|ていました|ていません|ています|ませんでした|でしょうか|ましょうか|ましょう|ました|ません|ます)(?:[かねよわさぞな]+)?$/;
const JP_COPULA_RE = /(?:ではありませんでした|じゃありませんでした|ではありません|じゃありません|ではなかった|じゃなかった|ではない|じゃない|でしたら|でしょう|だろう|でした|だった|ですか|ですね|ですよ|ですが|です|だよ|だね|だか|だ|なんです|なんだ|のです|のだ|んです|んだ)(?:[かねよわさぞな]+)?$/;
const JP_CONJ_END_RE = /(?:けれども|けれど|だけど|ですが|ますが|のに|ので|から|ながら|たり|たら|なら|れば|えば|けば|げば|せば|てば|ねば|べば|めば|くれば|すれば|て|で)$/;

export function buildJpRoleMap(sentence: RawSentence): (RoleId | "")[] {
  const text = String(sentence.japanese || "");
  const roleAt: (RoleId | "")[] = new Array(text.length).fill("");
  if (!text) return roleAt;
  const paint = (start: number, end: number, role: RoleId) => {
    for (let i = Math.max(0, start); i < Math.min(text.length, end); i++) {
      if (!/[「」『』（）()、。！？…・\s　]/.test(text[i])) roleAt[i] = role;
    }
  };
  const clauses: Range[] = [];
  const puncRe = /[、。！？…]+/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = puncRe.exec(text))) {
    if (m.index > last) clauses.push({ start: last, end: m.index });
    last = m.index + m[0].length;
  }
  if (last < text.length) clauses.push({ start: last, end: text.length });
  for (let ci = 0; ci < clauses.length; ci++) {
    const cl = clauses[ci];
    while (cl.start < cl.end && /[「『（(\s　]/.test(text[cl.start])) cl.start++;
    while (cl.end > cl.start && /[」』）)\s　]/.test(text[cl.end - 1])) cl.end--;
    if (cl.start >= cl.end) continue;
    const raw = text.slice(cl.start, cl.end);
    if (JP_STOP_HIRA.has(raw)) {
      paint(cl.start, cl.end, /^(?:すみません|ありがとう|おはよう|失礼|よろしく|お願い|ごめん|申し訳|ただいま|おかえり|いって|いただき|ごちそう|おやすみ)/.test(raw) ? "pred" : "mod");
      continue;
    }
    const isFinal = ci === clauses.length - 1;
    // 从分句起点向后扫描助词；已画过的短语 + 助词整体着色
    let segStart = cl.start;
    for (let i = cl.start; i < cl.end; i++) {
      const ch = text[i];
      const pre = text.slice(segStart, i);
      if (!pre.trim()) continue;
      if (ch === "を") {
        paint(segStart, i + 1, "obj");
        segStart = i + 1;
      } else if (ch === "は" || ch === "が" || ch === "も" || ch === "こそ") {
        if (i + 1 < cl.end && /[\u4e00-\u9fff\u30a0-\u30ff\u3040-\u309f0-9」』）)]$/.test(pre[pre.length - 1])) {
          paint(segStart, i + 1, "subj");
          segStart = i + 1;
        }
      } else if (ch === "に" || ch === "で" || ch === "へ") {
        const rest = text.slice(i + 1, cl.end);
        if (i + 1 < cl.end && !/^(?:す|した|しょう|はありません|はない)/.test(rest) && !(pre.endsWith("ん") && /^(?:い|いる|いた|ください|しま)/.test(rest))) {
          paint(segStart, i + 1, "mod");
          segStart = i + 1;
        }
      } else if (ch === "か" && text.slice(i, i + 2) === "から" && i + 2 < cl.end) {
        paint(segStart, i + 2, "mod");
        segStart = i + 2;
        i++;
      } else if (ch === "ま" && /^(?:まで|までは|までに)/.test(text.slice(i, cl.end)) && i + 2 < cl.end) {
        const len = text.slice(i, cl.end).startsWith("までに") || text.slice(i, cl.end).startsWith("までは") ? 3 : 2;
        paint(segStart, i + len, "mod");
        segStart = i + len;
        i += len - 1;
      }
    }
    const tail = text.slice(segStart, cl.end);
    if (tail.trim()) {
      if (!isFinal) {
        if (JP_CONJ_END_RE.test(tail) || /(?:って|ほど|くらい|ぐらい|だけ|ばかり|と)$/.test(tail)) paint(segStart, cl.end, "mod");
        else if (JP_POLITE_RE.test(tail)) paint(segStart, cl.end, "pred");
        else paint(segStart, cl.end, "mod");
      } else if (JP_POLITE_RE.test(tail)) {
        paint(segStart, cl.end, "pred");
      } else {
        const mCop = tail.match(JP_COPULA_RE);
        if (mCop) {
          const sp = tail.length - mCop[0].length;
          const head = tail.slice(0, sp);
          const isVerbBeforeCop =
            sp > 0 &&
            /(?:[るうくぐすつぬぶむたないいん]|くらい|ぐらい|はず|わけ|つもり|よう|そう|みたい|の)$/.test(head) &&
            !/(?:きれい|きらい|ゆうめい|たいへん|しずか|にぎやか|げんき|べんり|しんせつ|じょうぶ|すき|ひと|もの|こと|かた|ほう|さん|ちゃん|くん|じん|ご|しゃいん|がくせい|せんせい|ほん|かいしゃいん)$/.test(head) &&
            !/[\u4e00-\u9fff\u30a0-\u30ff]$/.test(head);
          if (sp > 0 && !isVerbBeforeCop) {
            paint(segStart, segStart + sp, "comp");
            paint(segStart + sp, cl.end, "pred");
          } else paint(segStart, cl.end, "pred");
        } else {
          const looksPureNominal = /^[\u4e00-\u9fff\u30a0-\u30ff0-9A-Za-z._@\-]+(?:の[\u4e00-\u9fff\u30a0-\u30ff]+|と[\u4e00-\u9fff\u30a0-\u30ff]+)*$/.test(tail);
          paint(segStart, cl.end, looksPureNominal ? "comp" : "pred");
        }
      }
    }
  }
  return roleAt;
}

export interface RoleRun {
  text: string;
  role: RoleId | "";
}

export function toRoleRuns(text: string, roleAt: (RoleId | "")[]): RoleRun[] {
  const runs: RoleRun[] = [];
  let offset = 0;
  while (offset < text.length) {
    const role = roleAt[offset] || "";
    let end = offset + 1;
    while (end < text.length && (roleAt[end] || "") === role) end++;
    runs.push({ text: text.slice(offset, end), role });
    offset = end;
  }
  return runs;
}

// ---- 不规则动词 ----
export interface IrregInfo {
  base: string;
  past: string;
  part: string;
  zh: string;
  pattern: string;
  kind: "past" | "part" | "both";
  isSameAsBase: boolean;
}
export type IrregLookup = Map<string, IrregInfo[]>;

export function buildIrregularLookup(dict: Record<string, unknown[]> | undefined): IrregLookup {
  const map: IrregLookup = new Map();
  if (!dict) return map;
  for (const [base, tuple] of Object.entries(dict)) {
    const [pastRaw, partRaw, zhRaw, patternRaw, coreAux] = tuple || [];
    if (coreAux) continue;
    const past = String(pastRaw || "");
    const part = String(partRaw || "");
    const pastSet = new Set(past.split("/"));
    const partSet = new Set(part.split("/"));
    for (const f of new Set([...pastSet, ...partSet])) {
      if (f.endsWith("ed") && !["fed", "led", "bled", "bred", "fled", "sped", "shed", "wed", "misled"].includes(f)) continue;
      const kind: IrregInfo["kind"] = pastSet.has(f) && partSet.has(f) ? "both" : pastSet.has(f) ? "past" : "part";
      if (!map.has(f)) map.set(f, []);
      map.get(f)!.push({
        base,
        past,
        part,
        zh: String(zhRaw || ""),
        pattern: String(patternRaw || ""),
        kind,
        isSameAsBase: f === base,
      });
    }
  }
  return map;
}

const IRREG_PAST_PART_RE = /(?:过去|完成|被动|分词)/;
const IRREG_MODAL_INF_RE =
  /\b(?:to|will|would|shall|should|can|could|may|might|must|do|does|did|don't|doesn't|didn't|won't|wouldn't|can't|couldn't|shouldn't|mustn't|let's)\s+(?:(?:not|never|also|just|even|still|really|ever|always|only|probably|certainly|hardly|scarcely|\.\.\.|…)\s+)*$|^(?:did|do|does|will|would|shall|should|can|could|may|might|must)\s+(?:not\s+)?(?:[a-z'….…]+\s+){1,3}$/i;
const IRREG_PERF_PASS_RE =
  /\b(?:has|have|had|'ve|'s|'d|is|are|was|were|be|been|being|get|gets|got|become|became)\s+(?:not\s+|never\s+|always\s+|already\s+|just\s+|often\s+|still\s+|also\s+|soon\s+|easily\s+|almost\s+|nearly\s+|really\s+|actually\s+|completely\s+|finally\s+|suddenly\s+|gradually\s+|simply\s+|even\s+|now\s+|then\s+)?$/i;

export interface IrregHit {
  start: number;
  end: number;
  info: IrregInfo;
}

export function findIrregularHits(fullText: string, sentence: RawSentence, lookup: IrregLookup): IrregHit[] {
  if (!lookup.size || !fullText || !sentence) return [];
  const reader = sentence as ReaderSentence;
  const vfList: { text: string; form?: string }[] = [...(reader.verbForms || [])];
  if (!vfList.length) {
    for (const m of reader.main || []) if (m.predicate) vfList.push({ text: m.predicate, form: "谓语" });
  }
  const hay = normMatchStr(fullText);
  const hits: IrregHit[] = [];
  const usedStarts = new Set<number>();
  for (const vf of vfList) {
    const vfLower = String(vf.text || "").replace(/[’‘]/g, "'").toLowerCase();
    const vfForm = String(vf.form || "");
    const isPastOrPart = IRREG_PAST_PART_RE.test(vfForm);
    const vfRanges = findPhraseRanges(fullText, vf.text, { minCursor: 0 }, "predicate");
    const winStart = vfRanges.length ? Math.max(0, vfRanges[0].start - 2) : 0;
    const winEnd = vfRanges.length ? Math.min(fullText.length, vfRanges[vfRanges.length - 1].end + 2) : fullText.length;
    const wordRe = /[a-z]+/g;
    let m: RegExpExecArray | null;
    while ((m = wordRe.exec(vfLower))) {
      const tok = m[0];
      const cands = lookup.get(tok);
      if (!cands) continue;
      const before = vfLower.slice(0, m.index);
      const precededByPerf = IRREG_PERF_PASS_RE.test(before);
      const precededByModal = IRREG_MODAL_INF_RE.test(before);
      let chosen: IrregInfo | null = null;
      if (tok === "lay") {
        if (!precededByModal && isPastOrPart && !precededByPerf) chosen = cands.find((c) => c.base === "lie") || null;
      } else if (tok === "found") {
        if (!precededByModal) chosen = cands.find((c) => c.base === "find") || null;
      } else if (tok === "saw") {
        if (!precededByModal) chosen = cands.find((c) => c.base === "see") || null;
      } else if (tok === "fell") {
        if (!precededByModal) chosen = cands.find((c) => c.base === "fall") || null;
      } else {
        for (const c of cands) {
          if (["bound", "wound", "ground", "left", "rose", "felt", "thought", "meant", "lit", "shot", "bit"].includes(tok) && precededByModal) continue;
          if (c.isSameAsBase) {
            if (precededByModal) continue;
            if (c.kind === "part" && !precededByPerf && !/过去分词|完成/.test(vfForm)) continue;
            if (!isPastOrPart && !precededByPerf) continue;
            chosen = c;
            break;
          }
          if (precededByModal && !precededByPerf) continue;
          chosen = c;
          break;
        }
      }
      if (!chosen) continue;
      const allPos = findAllWordMatches(hay, tok);
      const inWin = allPos.filter((i) => i >= winStart && i + tok.length <= winEnd && !usedStarts.has(i));
      const pos = inWin[0] ?? allPos.find((i) => !usedStarts.has(i));
      if (pos === undefined) continue;
      usedStarts.add(pos);
      hits.push({ start: pos, end: pos + tok.length, info: chosen });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}
