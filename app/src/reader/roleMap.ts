// 句法着色引擎：由句子主干/层次/动词形式推导每个字符的角色；不规则动词命中。
import type { RawSentence } from "../course/data";
import { CLITIC_MAP, findAllWordMatches, findPhraseRanges, isSharedOrCarryoverHint, normMatchStr, stripNestedChineseParens, type MatchOpts, type Range } from "./roleHelpers";
import { adverbialRole, complementItemRoles, complementRole } from "./slotRole";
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

/** 种类名没写明“主语”的后置从句：attachesTo 指向 It is … / It has been … 本身，且不是强调句或修饰语。 */
const CLAUSE_START_RE = /^(?:that|to|for\b.*\bto|how|why|whether)\b/i;
const OTHER_CLAUSE_KIND_RE = /强调|并列|结果|原因|目的|补足|修饰|定语|关系|状语|介词/;
const isPostponed = (ly: { text: string; kind?: string; depth?: number; attachesTo?: string }) =>
  (ly.depth || 1) === 1 && CLAUSE_START_RE.test(ly.text) && /^it\b|形式主语/i.test(ly.attachesTo || "") && !OTHER_CLAUSE_KIND_RE.test(ly.kind || "");
const THERE_BE_KIND_RE = /^there (?:be|came)后/;

/** find it hard to …：it 是形式宾语，后面的不定式或从句才是真正宾语。 */
const REAL_OBJECT_KIND_RE = /(?:真正|实际|真)宾语|外置宾语/;
/** never pays / nearly fell：谓语栏带上的副词单独归状语。 */
const LEADING_ADVERB_RE = /^(?:never|nearly|still|always|often|also|hardly|scarcely|just|even|ever|almost)(?=\s)/i;
/** 分析记作状语、但独立成段的应答语和称呼。 */
const RESPONSE_RE = /^(?:yes|yeah|no|oh|ah|well|hello|please|thanks|thank you|sorry|pardon|eh|sir|sire|madam|nurse|doctor|mum|dad)$/i;
const NAME_RE = /^(?:(?:Mr|Mrs|Miss|Ms|Dr)\.? )?[A-Z][a-z]+$/;
const NOT_NAME_RE = /^(?:When|Why|How|Where|What|Who|Here|There|[A-Z][a-z]+day|January|February|March|April|May|June|July|August|September|October|November|December)$/;

/** 连词单独成段时归入“连接”；后一组只在紧接主语、确为引导词时归入。 */
const COORDINATOR_RE = /^(?:and|but|or|nor)$/i;
const CLAUSE_OPENER_RE = /^(?:that|for|because|if|when|while|as|though|although|since|so|until|unless|whether|how|why|than)$/i;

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
    // 承前省略的主语在原文里没有对应的词，别标到后面从句的同一个代词上
    const subjRanges = clauses.length && isSharedOrCarryoverHint(part.subject || "") ? [] : locate(part.subject, subjOpts, "subject");
    const postPredOpts: MatchOpts = predEnd >= 0
      ? { minCursor: startCursor, preferNear: predEnd, preferSide: "right" }
      : { minCursor: startCursor };
    const objRanges = locate(part.object, postPredOpts, "object");
    const compRanges = part.complement ? findPhraseRanges(fullText, part.complement, postPredOpts, "complement") : [];
    // “to us all；as Dickie”“dreamed；planned”：分号隔开的几段各自判断
    const itemRoles = complementItemRoles(part);
    const compRoles = compRanges.map((_, i) => (itemRoles.length === compRanges.length ? itemRoles[i] : complementRole(part)));
    const compPieces = compRanges.splice(0);
    compRanges.push(...compPieces.filter((_, i) => compRoles[i] === "comp"));
    objRanges.push(...compPieces.filter((_, i) => compRoles[i] === "obj"));
    const advOpts: MatchOpts = predStart >= 0
      ? { minCursor: startCursor, preferNear: predStart, preferSide: "any" }
      : { minCursor: startCursor };
    const advRanges = part.adverbial ? findPhraseRanges(fullText, part.adverbial, advOpts, "adverbial") : [];
    if (compPieces.length) advRanges.push(...compPieces.filter((_, i) => compRoles[i] === "mod"));
    else if (!objRanges.length) {
      const text = (r: Range) => fullText.slice(r.start, r.end);
      const roleOf = (r: Range) => {
        const verb = predRanges.find((p) => r.start - p.end >= 0 && r.start - p.end <= 1); // looked at … and smiled：看紧挨着的动词
        const role = adverbialRole(verb ? { ...part, predicate: text(verb) } : part, text(r), fullText);
        return role === "obj" && !verb ? "mod" : role;
      };
      const advPieces = advRanges.splice(0).map((r) => ({ r, role: roleOf(r) }));
      for (const { r, role } of advPieces) (role === "obj" ? objRanges : role === "comp" ? compRanges : advRanges).push(r);
    }
    const allR = [...subjRanges, ...predRanges, ...objRanges, ...compRanges, ...advRanges];
    const spanStart = allR.length ? Math.min(...allR.map((r) => r.start)) : 0;
    const spanEnd = allR.length ? Math.max(...allR.map((r) => r.end)) : 0;
    clauses.push({ subjRanges, predRanges, objRanges, compRanges, advRanges, spanStart, spanEnd, spanLen: spanEnd - spanStart });
    if (!isQuotedClause && predEnd > clauseCur) clauseCur = predEnd;
  }
  // 真正主语整段着色，不被其内部的修饰层切碎；主干已另行拆解其内部时保留逐项着色
  const realSubjects: Range[] = [];
  const itIsObject = main.some((m) => /形式宾语/.test(m.object || "")); // think it a miracle that …
  /** …, for it is impossible to …：并列分句里的真正主语层级较深，但紧跟在 it 分句的表语或谓语后面。 */
  const followsItClause = (r: Range | undefined) =>
    r !== undefined &&
    clauses.some((c, i) => {
      const last = c.compRanges[c.compRanges.length - 1] ?? c.predRanges[c.predRanges.length - 1];
      return /^it\b/i.test(main[i].subject || "") && last !== undefined && r.start - last.end >= 0 && r.start - last.end <= 2;
    });
  for (const ly of sortedLayers) {
    const ranges = findPhraseRanges(fullText, ly.text, { minCursor: 0 }, "layer");
    const kind = ly.kind || "";
    const named = REAL_SUBJECT_KIND_RE.test(kind) && !NOT_REAL_SUBJECT_KIND_RE.test(kind);
    const thatClause = /^that\b/i.test(ly.text) && !OTHER_CLAUSE_KIND_RE.test(kind) && !/宾语/.test(kind);
    const deeper = (named || thatClause) && followsItClause(ranges[0]);
    if (!isRealSubject(ly) && !deeper && !THERE_BE_KIND_RE.test(ly.kind || "") && !(isPostponed(ly) && !itIsObject)) continue;
    const splitByMain = clauses.some((c) => c.predRanges.some((p) => ranges.some((r) => p.start >= r.start && p.end <= r.end)));
    if (!splitByMain) realSubjects.push(...ranges);
    else if (ranges.length && /^that\b/i.test(fullText.slice(ranges[0].start))) paint([{ start: ranges[0].start, end: ranges[0].start + 4 }], "conj");
  }
  paint(realSubjects, "subj");
  const realObjects = sortedLayers
    .filter((ly) => (ly.depth || 1) === 1 && (REAL_OBJECT_KIND_RE.test(ly.kind || "") || (itIsObject && isPostponed(ly))))
    .flatMap((ly) => findPhraseRanges(fullText, ly.text, { minCursor: 0 }, "layer"));
  paint(realObjects, "obj");
  // 'What a day!' I thought：引语里没有另行拆解的谓语时，整段是宾语
  const quotes = sortedLayers
    .filter((ly) => (ly.depth || 1) === 1 && /^直接引语/.test(ly.kind || "") && !/表语|呼语|称呼/.test(ly.kind || ""))
    .flatMap((ly) => findPhraseRanges(fullText, ly.text, { minCursor: 0 }, "layer"))
    .filter((r) => !clauses.some((c) => c.predRanges.some((p) => p.start >= r.start && p.end <= r.end)));
  paint(quotes, "obj");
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
    for (const r of c.predRanges) {
      const adverb = LEADING_ADVERB_RE.exec(fullText.slice(r.start, r.end));
      if (adverb) paint([{ start: r.start, end: r.start + adverb[0].length }], "mod");
    }
  }
  // It was no use doing … / It took me an hour to …：分析把真正主语并进了表语时改回主语
  for (const r of realSubjects) for (let i = r.start; i < r.end; i++) if (roleAt[i] === "comp" || roleAt[i] === "mod") roleAt[i] = "subj";
  for (const r of realObjects) for (let i = r.start; i < r.end; i++) if (roleAt[i] === "comp") roleAt[i] = "obj";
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
      if (r.end - r.start < 8 || !/\s/.test(fullText.slice(r.start, r.end))) continue; // the steepening angle：前置的单个分词不切开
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
    if (lowerNorm === "there's" && (!roleAt[w.start] || roleAt[w.start] === "mod") && roleAt[w.start + 5] === "pred") {
      paint([{ start: w.start, end: w.start + 5 }], "subj");
      continue;
    }
    if (lowerNorm === "there" && wi === 0 && roleAt[w.start] === "mod" && roleAt[words[1]?.start] === "pred" && roleAt[words[2]?.start] === "subj") {
      paint([{ start: w.start, end: w.end }], "subj"); // There were hundreds of people there：句末的 there 才是地点
      const last = words[words.length - 1];
      if (/^there$/i.test(last.text)) paint([{ start: last.start, end: last.end }], "mod");
      continue;
    }
    if (/^what(?:'s)?$/.test(lowerNorm) && wi === 0 && !roleAt[w.start] && words.some((x) => x.text === "like" && roleAt[x.start] === "comp")) {
      paint([{ start: w.start, end: w.start + 4 }], "comp"); // What’s it like
      continue;
    }
    if (!isWordUncolored(w)) continue;
    if (lowerNorm === "there" && wi + 1 < words.length) {
      const nextW = words[wi + 1];
      const gapText = fullText.slice(w.end, nextW.start);
      const isBe = (word?: { text: string; start: number }) =>
        word !== undefined && roleAt[word.start] === "pred" && EXISTENTIAL_BE_RE.test(word.text.replace(/’/g, "'"));
      const inverted = roleAt[nextW.start] === "subj" && isBe(words[wi - 1]); // Is there any …?
      if (/^\s*$/.test(gapText) && (isBe(nextW) || inverted)) {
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
    if (wi === 0 && CLAUSE_OPENER_RE.test(lower) && roleAt[words[1]?.start] === "subj") {
      paint([{ start: w.start, end: w.end }], "conj"); // Because he doesn’t like school!
      continue;
    }
    if (lower === "too") {
      paint([{ start: w.start, end: w.end }], "mod");
      continue;
    }
    if (lower === "no" && /^\s+[A-Za-z]/.test(fullText.slice(w.end))) continue; // No newspaper men：限定词，不是应答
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
    let allFree = !NOT_NAME_RE.test(phrase);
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
    if (run.role === "mod") {
      if (/^let['’]s$/i.test(word)) {
        roleAt.fill("pred", start, at);
        continue;
      }
      if (/^not only$/i.test(word) || (/^(?:so|yet)$/i.test(word) && /[,;]\s*$/.test(fullText.slice(0, start)))) {
        roleAt.fill("conj", start, at);
        continue;
      }
      const before = fullText.slice(0, start).trimEnd();
      const alone = (!before || /[,.!?;:'"‘’“”—-]$/.test(before)) && /^[^A-Za-z0-9]*(?:[,.!?;:'"’”—-]|$)/.test(fullText.slice(start + run.text.trimEnd().length));
      const isAddress = layers.some((ly) => /呼语|称呼/.test(ly.kind || "") && ly.text.includes(word));
      const isName = isAddress || (Boolean(before) || word === fullText.replace(/[^A-Za-z0-9]+$/, "")) && NAME_RE.test(word) && !NOT_NAME_RE.test(word) && !layers.some((ly) => /同位/.test(ly.kind || "") && ly.text.includes(word));
      if (alone && (RESPONSE_RE.test(word) || isName)) {
        roleAt.fill("conj", start, at);
        continue;
      }
    }
    const next = runs.slice(ri + 1).find((r) => r.role);
    const adjoins = /[A-Za-z]\s*$/.test(run.text) && /^\s*[A-Za-z]/.test(fullText.slice(at)); // needn't have said that,' my wife …：中间有标点的是代词
    const opensClause = CLAUSE_OPENER_RE.test(word) && run.role !== "pred" && next?.role === "subj" && adjoins;
    if (COORDINATOR_RE.test(word) || opensClause) roleAt.fill("conj", start, at);
    else {
      const head = /^(?:(?:and|but|or)(?=\s)|for(?=,|\s+(?:if|on|during|unlike|in|when|even|by|after|before|though|as|while)\b))/i.exec(run.text); // 片段首尾带上了连接前后部分的连词
      if (head) {
        const end = start + head[0].length;
        roleAt.fill("conj", start, end);
        roleAt.fill("", end, end + (/^[\s,]*/.exec(fullText.slice(end))?.[0].length ?? 0));
      }
      const tail = next && /[\s,](?:and|but|or)\s*$/i.exec(run.text);
      if (tail) roleAt.fill("conj", start + tail.index + 1, at);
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
