// 分析数据里“补语”“状语”两栏在图例中归哪一类：着色与成分表共用同一判断。
import { stripNestedChineseParens } from "./roleHelpers";
import type { MainPart } from "./types";

/** 固定“动词＋介词”搭配：介词引出的是动作对象，归宾语（look for / depend on）。键为介词，值匹配谓语末尾。 */
const PREP_OBJECT_VERBS: Record<string, RegExp> = {
  about: /\b(?:(?:talk|think|know)(?:s|ed|ing)?|thought|knew|forg[eo]t(?:s|ten|ting)?)$/i,
  after: /\b(?:look(?:s|ed|ing)?|r[au]n)$/i,
  at: /\b(?:(?:look|laugh|peer|scream|knock)(?:s|ed|ing)?|(?:gaz|star|glar)(?:es?|ed|ing))$/i,
  for: /\b(?:(?:look|ask|wait|search|account|cater|pay|enter|lack)(?:s|ed|ing)?|paid|(?:car|telephon)(?:es?|ed|ing)|fe(?:el|lt))$/i,
  from: /\b(?:suffer|benefit|recover)(?:s|ed|ing)?$/i,
  in: /\b(?:(?:persist|result)(?:s|ed|ing)?|(?:speciali[sz]|believ)(?:es?|ed|ing)|(?:take|took) part)$/i,
  into: /\blook(?:s|ed|ing)?$/i,
  of: /\b(?:(?:think|hear|dream|complain|consist|boast|speak|know|read)(?:s|ed|ing)?|thought|heard|spoke|beware|run out)$/i,
  on: /\b(?:(?:depend|insist|comment|embark|draw|act)(?:s|ed|ing)?|(?:thriv|pounc)(?:es?|ed|ing)|rel(?:y|ies|ied|ying))$/i,
  over: /\b(?:g[eo]t|presid(?:es?|ed|ing))$/i,
  through: /\b(?:go(?:es|ing)?|went)$/i,
  to: /\b(?:(?:listen|belong|talk|speak|object|appeal|lead|point|attend|add|turn)(?:s|ed|ing)?|led|spoke|spoken|refer(?:s|red|ring)?|look(?:s|ed|ing)? forward|got round|g[ia]ve rise)$/i,
  upon: /\bdepend(?:s|ed|ing)?$/i,
  with: /\b(?:(?:meet|deal)(?:s|ing)?|met|dealt|vies?|(?:argu|compet)(?:es?|ed|ing)|remonstrated)$/i,
};
type Slot = "obj" | "mod" | "comp";

/** 接不定式或动名词作宾语的动词（want to do / keep doing）；seem、tend、prove 等不在此列。 */
const VERBAL_OBJECT_VERB_RE =
  /\b(?:(?:want|need|start|attempt|threaten|offer|fail|intend|hop|claim|request|volunteer|endeavour|pretend|lov|lik|prefer|expect|learn|ask|wish|refus|decid|continu|manag|propos|promis|resolv|determin|hat|agre)(?:e?s|e?d|ing|e)?|learnt|plan(?:s|ned|ning)?|begin(?:s|ning)?|began|begun|beg(?:s|ged|ging)?|tr(?:y|ies|ied|ying)|choose|chose|chosen|seek|sought|meant?|keep|kept(?: on)?|care)$/i;
const PASSIVE_RE = /\b(?:am|is|are|was|were|be|been|being)\s+(?:not\s+)?(?:\w+ly\s+)?(?!not$)(?:\w+(?:ed|en|t|own|eard|done)|found|said|told|held|made|paid|laid|begun)$/i;
/** 系动词：后面的介词短语或副词是表语。 */
const LINKING_RE =
  /(?:\b(?:am|is|are|was|were|be|been|being|(?:is|are|was|were)n[’']t|(?:becom|seem|appear|remain|look|feel|sound|smell|tast)(?:e?s|e?d|ing|e)?|became|felt)|[’'](?:s|re|m))(?: not)?$/i;
const PLACE_RE =
  /^(?:(?:just|right|far|straight|over|back|not only) )?(?:about|above|across|after|against|along|among|around|at|before|behind|beside|between|beyond|by|down|for|from|in|inside|into|near|nearer|next to|of|off|on|onto|opposite|out|outside|over|past|round|through|to|towards?|under|up|upon|with|within|without|here|there|away|back|home|abroad|upstairs|downstairs|together|where)\b/i;
/** to 后面是名词的常见情形，不是不定式。 */
const TO_NOUN_RE =
  /^to (?:the|an?|my|his|her|their|our|your|its|it|me|him|them|us|you|this|that|these|those|one|two|all|both|each|every|everyone|any|some|such|people|individuals|members|princes|lunch|dinner|work|school|prison|bed|sleep|death|safety|town|parliament|press|fame|zero|pieces|stone|attention|extremes|great|huge|dreary|curious|practical|chemical|mobile|libraries|problems|travel|gardening|summer|baby|yet)\b|^to [A-Z]/;
const isInfinitive = (s: string) => /^(?:not )?to ['‘]?[a-z]/.test(s) && !TO_NOUN_RE.test(s);
const TIME_SPAN_RE = /^(?:for|in|at|on) (?:[\w-]+ ){0,3}(?:time|times|moments?|seconds?|minutes?|hours?|days?|nights?|weeks?|months?|years?|while)\b/i;

const clean = (s?: string | null) => stripNestedChineseParens(s).trim();
const isPrepObject = (pred: string, phrase: string) =>
  Boolean(PREP_OBJECT_VERBS[/^[a-z]+/i.exec(phrase)?.[0].toLowerCase() ?? ""]?.test(pred)) && !TIME_SPAN_RE.test(phrase) && !isInfinitive(phrase) && !/\bbehalf\b/.test(phrase);

export function complementRole(part: MainPart): Slot {
  const pred = clean(part.predicate);
  const obj = clean(part.object);
  const comp = clean(part.complement);
  if (/^as\b/i.test(comp)) return "comp"; // regard … as / serve as
  if (PASSIVE_RE.test(pred)) {
    if (/^that\b/i.test(comp) && /\b(?:told|informed|shown)$/i.test(pred)) return "obj";
    if (isInfinitive(comp)) return /\bused$/i.test(pred) ? "mod" : "comp";
    return PLACE_RE.test(comp) && !/^by (?:far|no means)\b/i.test(comp) ? "mod" : "comp";
  }
  if (obj) {
    if (/^that\b/i.test(comp)) return "obj"; // told him that …
    if ((/^(?:sight|charge)$/i.test(obj) && /^of\b/i.test(comp)) || (obj === "an end" && /^to\b/.test(comp))) return "obj"; // caught sight of …
    if (isInfinitive(comp)) return /\b(?:take|took|takes|taken)$/i.test(pred) || /\beffort$/i.test(obj) ? "mod" : "comp";
    if (/^[a-z]+ing\b/.test(comp)) return /\bspen[dt]s?$/i.test(pred) || /\b(?:trouble|difficulty|time)$/i.test(obj) ? "mod" : "comp";
    if (!PLACE_RE.test(comp)) return "comp";
    const resultState = /\b(?:keep|kept|find|found|set)s?$/i.test(pred) || (/^into\b/i.test(comp) && /\b(?:turn|make|change|convert)(?:s|ed|d)?$|\bmade$/i.test(pred));
    return resultState ? "comp" : "mod";
  }
  if (isPrepObject(pred, comp) || (pred && /^that\b/.test(comp) && !LINKING_RE.test(pred))) return "obj";
  if (isInfinitive(comp) || /^[a-z]+ing\b/.test(comp)) {
    if (VERBAL_OBJECT_VERB_RE.test(pred)) return "obj";
    return /\b(?:set out|go(?:es)? on|went on|went|gone|came|come|strive|serve|conspire)$/i.test(pred) ? (/^to be\b/.test(comp) ? "comp" : "mod") : "comp";
  }
  if (/\blast(?:s|ed)?$/i.test(pred)) return "mod"; // lasted an hour
  return PLACE_RE.test(comp) && !LINKING_RE.test(pred) ? "mod" : "comp";
}

const BE_RE = /(?:\b(?:am|is|are|was|were|be|been|(?:is|are|was|were)n[’']t)|[’'](?:s|re|m))(?: not)?$/i;
const EXISTENTIAL_RE =
  /\bthere(?:[’']s|[’']re| (?:(?:still|also|always|only) )?(?:is|are|was|were|isn[’']t|aren[’']t|wasn[’']t|weren[’']t|will|would|has|have|had|may|might|must|can|could))\b|\b(?:is|are|was|were|isn[’']t|aren[’']t|wasn[’']t|weren[’']t) there [a-z]/i;
const DATE_RE = /^(?:in|on|at) (?:the moment|once|last|first|all|\d|[A-Z][a-z]+day|January|February|March|April|May|June|July|August|September|October|November|December|spring|summer|autumn|winter)\b/;

/** look at / belong to 的对象、be 动词后的地点（He is here）有时记在“状语”栏；There be 句的地点仍是状语。 */
export function adverbialRole(part: MainPart, phrase: string, sentence: string): Slot {
  if (part.object || part.complement) return "mod";
  const pred = clean(part.predicate);
  if (slotItems(pred).some((verb) => isPrepObject(verb, phrase))) return "obj"; // looked；smiled ＋ at each other
  const place = (PLACE_RE.test(phrase) && !DATE_RE.test(phrase) && !TIME_SPAN_RE.test(phrase)) || / ago$/.test(phrase);
  return BE_RE.test(pred) && place && !EXISTENTIAL_RE.test(sentence) ? "comp" : "mod";
}

/** 按分号拆开一栏里并列的几段；括号里的分号不拆。 */
export function slotItems(value?: string | null): string[] {
  const out = [""];
  let depth = 0;
  for (const ch of value || "") {
    if (/[（(]/.test(ch)) depth++;
    else if (/[）)]/.test(ch)) depth--;
    if (depth === 0 && /[；;]/.test(ch)) out.push("");
    else out[out.length - 1] += ch;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/** 补语栏每一段的归类；谓语也并列成几段时逐一对应（dreamed；planned）。 */
export function complementItemRoles(part: MainPart): Slot[] {
  const items = slotItems(part.complement);
  const preds = slotItems(part.predicate);
  return items.map((complement, i) => complementRole({ ...part, complement, predicate: preds.length === items.length ? preds[i] : part.predicate }));
}

/** 成分表里“补语”“状语”两栏按归类重新分行，与原句着色一致。 */
export function slotRows(part: MainPart, sentence: string): Record<Slot, string[]> {
  const rows: Record<Slot, string[]> = { obj: [], comp: [], mod: [] };
  const roles = complementItemRoles(part);
  slotItems(part.complement).forEach((item, i) => rows[roles[i]].push(item));
  for (const item of slotItems(part.adverbial)) rows[adverbialRole(part, clean(item), sentence)].push(item);
  return rows;
}
