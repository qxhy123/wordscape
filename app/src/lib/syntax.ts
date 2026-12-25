import type { Atlas } from "../atlas/types";
import { BASE_FORM } from "./text";
import { lookupWordInAtlas } from "./wordTokens";

export type SyntaxRole = "sub" | "pred" | "obj" | "prep" | "conn" | "mod";

export interface SyntaxRoleMeta {
  role: SyntaxRole;
  label: string;
  en: string;
  hint: string;
}

export const SYNTAX_ROLES: readonly SyntaxRoleMeta[] = [
  { role: "sub", label: "主语", en: "Subject", hint: "动作发出者或句子描述的核心对象" },
  { role: "pred", label: "谓语", en: "Predicate", hint: "谓语动词、助/情态动词、不定式与短语动词" },
  { role: "obj", label: "宾/表语", en: "Object / Complement", hint: "动作承受者或系动词后的补语/表语" },
  { role: "prep", label: "介词短语", en: "Prep Phrase", hint: "由介词引导的地点、时间、方式或所属短语" },
  { role: "conn", label: "从句/连词", en: "Clause / Connector", hint: "关系代词、从属连词与逻辑连接词" },
  { role: "mod", label: "状语/修饰", en: "Adverb / Time", hint: "时间、方式、频率与程度副词" },
] as const;

export interface SyntaxSpan {
  text: string;
  role: SyntaxRole | null;
}

interface RawTok {
  text: string;
  lower: string;
  isWord: boolean;
  isSpace: boolean;
  isPunct: boolean;
  role: SyntaxRole | null;
}

const PRON_SUBJ = new Set(["i", "you", "he", "she", "it", "we", "they", "there"]);
const PRON_OBJ = new Set([
  "me",
  "him",
  "her",
  "us",
  "them",
  "myself",
  "yourself",
  "himself",
  "herself",
  "itself",
  "ourselves",
  "yourselves",
  "themselves",
  "someone",
  "somebody",
  "something",
  "anyone",
  "anybody",
  "anything",
  "everyone",
  "everybody",
  "everything",
  "no one",
  "nobody",
  "nothing",
  "none",
  "one",
  "ones",
  "others",
  "another",
]);
const PRON_DEM = new Set(["this", "that", "these", "those"]);

const DETERMINERS = new Set([
  "a",
  "an",
  "the",
  "my",
  "your",
  "his",
  "her",
  "its",
  "our",
  "their",
  "some",
  "any",
  "no",
  "every",
  "each",
  "either",
  "neither",
  "many",
  "much",
  "few",
  "little",
  "several",
  "both",
  "all",
  "half",
  "such",
  "other",
  "another",
  "own",
  "whose",
]);

const AUX_BE = new Set(["am", "is", "are", "was", "were", "be", "been", "being"]);
const AUX_DO = new Set(["do", "does", "did"]);
const AUX_HAVE = new Set(["have", "has", "had", "having"]);
const MODALS = new Set(["will", "would", "shall", "should", "can", "could", "may", "might", "must", "ought"]);
const AUX_ALL = new Set([...AUX_BE, ...AUX_DO, ...AUX_HAVE, ...MODALS]);

const PREPOSITIONS = new Set([
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "with",
  "without",
  "by",
  "from",
  "into",
  "onto",
  "upon",
  "about",
  "above",
  "across",
  "after",
  "against",
  "along",
  "among",
  "around",
  "before",
  "behind",
  "below",
  "beneath",
  "beside",
  "besides",
  "between",
  "beyond",
  "during",
  "except",
  "inside",
  "near",
  "off",
  "outside",
  "over",
  "past",
  "round",
  "through",
  "throughout",
  "till",
  "toward",
  "towards",
  "under",
  "underneath",
  "until",
  "within",
]);

/** Relative/subordinating/coordinating words that introduce or link clauses */
const SUBORDINATORS = new Set([
  "which",
  "who",
  "whom",
  "whose",
  "where",
  "when",
  "while",
  "whereas",
  "because",
  "since",
  "although",
  "though",
  "unless",
  "whether",
  "if",
  "whenever",
  "wherever",
  "whatever",
  "whoever",
  "whichever",
  "what",
  "how",
  "why",
]);

const DISCOURSE_CONN = new Set([
  "however",
  "therefore",
  "moreover",
  "furthermore",
  "meanwhile",
  "otherwise",
  "nevertheless",
  "nonetheless",
  "instead",
  "besides",
  "thus",
  "hence",
  "consequently",
  "indeed",
  "anyway",
  "still",
]);

const COORD_CONJ = new Set(["and", "or", "but", "yet", "so", "nor"]);

const ADVERBS = new Set([
  "very",
  "too",
  "quite",
  "rather",
  "really",
  "pretty",
  "almost",
  "always",
  "never",
  "often",
  "usually",
  "sometimes",
  "seldom",
  "rarely",
  "ever",
  "already",
  "yet",
  "just",
  "only",
  "also",
  "even",
  "still",
  "again",
  "ago",
  "now",
  "then",
  "here",
  "there",
  "soon",
  "later",
  "earlier",
  "today",
  "yesterday",
  "tomorrow",
  "tonight",
  "once",
  "twice",
  "perhaps",
  "maybe",
  "probably",
  "possibly",
  "suddenly",
  "immediately",
  "finally",
  "recently",
  "long",
  "far",
  "fast",
  "well",
  "hard",
  "late",
  "early",
  "much",
  "more",
  "most",
  "less",
  "least",
  "enough",
  "together",
  "alone",
  "abroad",
  "ahead",
  "alike",
  "away",
  "back",
  "down",
  "up",
  "out",
  "home",
  "first",
  "next",
  "last",
  "everywhere",
  "somewhere",
  "nowhere",
  "anywhere",
  "otherwise",
  "loudly",
  "quietly",
  "slowly",
  "quickly",
  "easily",
  "deeply",
  "closely",
  "simply",
  "nearly",
  "merely",
  "exactly",
  "especially",
  "particularly",
  "extraordinarily",
]);

const NOT_ADVERB_LY = new Set([
  "friendly",
  "lovely",
  "lonely",
  "ugly",
  "silly",
  "holy",
  "likely",
  "unlikely",
  "lively",
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "early",
  "elderly",
  "deadly",
  "costly",
  "orderly",
  "family",
  "reply",
  "supply",
  "apply",
  "fly",
  "july",
  "rally",
  "bully",
  "ally",
  "rely",
]);

const PARTICLES = new Set([
  "away",
  "down",
  "up",
  "out",
  "off",
  "back",
  "over",
  "in",
  "on",
  "aside",
  "apart",
  "along",
  "round",
  "around",
]);

const TIME_HEADS = new Set([
  "week",
  "month",
  "year",
  "years",
  "day",
  "days",
  "night",
  "morning",
  "afternoon",
  "evening",
  "hour",
  "hours",
  "minute",
  "minutes",
  "moment",
  "time",
  "century",
  "centuries",
  "summer",
  "winter",
  "spring",
  "autumn",
  "fall",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

const COMMON_VERBS = new Set([
  "go",
  "went",
  "gone",
  "come",
  "came",
  "get",
  "got",
  "gotten",
  "make",
  "made",
  "take",
  "took",
  "taken",
  "give",
  "gave",
  "given",
  "find",
  "found",
  "know",
  "knew",
  "known",
  "think",
  "thought",
  "see",
  "saw",
  "seen",
  "look",
  "looked",
  "want",
  "wanted",
  "use",
  "used",
  "tell",
  "told",
  "ask",
  "asked",
  "work",
  "worked",
  "seem",
  "seemed",
  "feel",
  "felt",
  "try",
  "tried",
  "leave",
  "left",
  "call",
  "called",
  "keep",
  "kept",
  "let",
  "begin",
  "began",
  "begun",
  "show",
  "showed",
  "shown",
  "hear",
  "heard",
  "play",
  "played",
  "run",
  "ran",
  "move",
  "moved",
  "live",
  "lived",
  "believe",
  "believed",
  "hold",
  "held",
  "bring",
  "brought",
  "happen",
  "happened",
  "write",
  "wrote",
  "written",
  "sit",
  "sat",
  "stand",
  "stood",
  "lose",
  "lost",
  "pay",
  "paid",
  "meet",
  "met",
  "include",
  "continue",
  "set",
  "learn",
  "learned",
  "learnt",
  "change",
  "lead",
  "led",
  "understand",
  "understood",
  "watch",
  "follow",
  "stop",
  "stopped",
  "create",
  "speak",
  "spoke",
  "spoken",
  "read",
  "allow",
  "add",
  "spend",
  "spent",
  "grow",
  "grew",
  "grown",
  "open",
  "walk",
  "win",
  "won",
  "offer",
  "remember",
  "love",
  "consider",
  "appear",
  "buy",
  "bought",
  "wait",
  "serve",
  "die",
  "send",
  "sent",
  "expect",
  "build",
  "built",
  "stay",
  "fall",
  "fell",
  "fallen",
  "cut",
  "reach",
  "kill",
  "remain",
  "say",
  "said",
  "says",
  "become",
  "became",
  "turn",
  "turned",
  "enjoy",
  "enjoyed",
  "talk",
  "talked",
  "complain",
  "complained",
  "wonder",
  "wondered",
  "explain",
  "explained",
  "preserve",
  "recount",
  "discover",
  "discovered",
  "claim",
  "claimed",
  "spot",
  "spotted",
  "accumulate",
  "investigate",
  "pick",
  "picking",
  "bear",
  "bore",
  "born",
  "borne",
  "sleep",
  "slept",
  "wake",
  "woke",
  "woken",
  "eat",
  "ate",
  "eaten",
  "drink",
  "drank",
  "drunk",
  "drive",
  "drove",
  "driven",
  "fly",
  "flew",
  "flown",
  "catch",
  "caught",
  "teach",
  "taught",
  "sell",
  "sold",
  "wear",
  "wore",
  "worn",
  "break",
  "broke",
  "broken",
  "choose",
  "chose",
  "chosen",
  "throw",
  "threw",
  "thrown",
  "forget",
  "forgot",
  "forgotten",
  "excuse",
  "thank",
  "pardon",
  "send",
  "lend",
  "lent",
  "mean",
  "meant",
  "rise",
  "rose",
  "risen",
  "lay",
  "laid",
  "lie",
  "lain",
  "hear",
  "heard",
  "need",
  "needed",
  "dare",
]);

const GREETINGS = new Set([
  "yes",
  "no",
  "well",
  "oh",
  "ah",
  "hello",
  "hi",
  "hey",
  "please",
  "sorry",
  "pardon",
  "excuse",
  "thank",
  "thanks",
  "goodbye",
  "bye",
]);

const IRREG_PAST_VERBS = new Set([
  "went",
  "came",
  "got",
  "made",
  "took",
  "gave",
  "found",
  "knew",
  "thought",
  "saw",
  "told",
  "asked",
  "felt",
  "left",
  "kept",
  "began",
  "heard",
  "ran",
  "brought",
  "happened",
  "wrote",
  "sat",
  "stood",
  "lost",
  "paid",
  "met",
  "learned",
  "learnt",
  "led",
  "understood",
  "spoke",
  "spent",
  "grew",
  "won",
  "bought",
  "built",
  "fell",
  "sent",
  "said",
  "became",
  "claimed",
  "lived",
  "spotted",
  "survived",
  "died",
  "slept",
  "woke",
  "ate",
  "drank",
  "drove",
  "flew",
  "caught",
  "taught",
  "sold",
  "wore",
  "broke",
  "chose",
  "threw",
  "forgot",
  "lent",
  "meant",
  "rose",
  "laid",
]);

const CLOSED_NOT_ADV = new Set([
  ...PREPOSITIONS,
  ...DETERMINERS,
  ...PRON_SUBJ,
  ...PRON_OBJ,
  ...PRON_DEM,
  ...SUBORDINATORS,
  ...COORD_CONJ,
  ...AUX_ALL,
]);

const PHRASAL_PARTICLES = new Set(["away", "back", "out", "aside", "apart"]);

const CONTRACTION_AUX_RE =
  /^(?:don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|won't|wouldn't|shan't|shouldn't|can't|cannot|couldn't|mayn't|mightn't|mustn't)$/;
const CONTRACTION_SUBJ_AUX_RE = /^(?:i|you|he|she|it|we|they|there|that|who|what|where|when|how)'(?:m|re|s|ve|ll|d)$/;

const NON_VERB_ED = new Set([
  "red",
  "bed",
  "fed",
  "wed",
  "hundred",
  "wicked",
  "sacred",
  "naked",
  "beloved",
  "hatred",
  "kindred",
  "aged",
  "learned",
]);

const NON_VERB_ING = new Set([
  "thing",
  "things",
  "king",
  "ring",
  "wing",
  "spring",
  "string",
  "morning",
  "evening",
  "building",
  "feeling",
  "meeting",
  "wedding",
  "painting",
  "ceiling",
  "during",
  "something",
  "anything",
  "nothing",
  "everything",
]);

const COMMON_ADJ_ENDING = /(?:ous|ful|less|able|ible|ive|ish|ary|ory)$/;
const COMMON_NOUN_ENDING = /(?:tion|sion|ment|ness|ity|ship|ance|ence|hood|dom|ism|ist)$/;

type PosHint = {
  isVerb: boolean;
  isNoun: boolean;
  isAdj: boolean;
  isAdv: boolean;
  onlyVerb: boolean;
};

function getAtlasPos(lower: string, atlas: Pick<Atlas, "byWord" | "peek"> | null): PosHint {
  const hint: PosHint = { isVerb: false, isNoun: false, isAdj: false, isAdv: false, onlyVerb: false };
  if (COMMON_VERBS.has(lower)) hint.isVerb = true;

  if (atlas) {
    const ref = lookupWordInAtlas(atlas, lower);
    if (ref) {
      const entry = atlas.peek(ref.id);
      if (entry) {
        let seenVerb = false;
        let seenOther = false;
        for (const s of entry.senses) {
          const p = (s.pos || "").toLowerCase();
          if (/\bv[it.]?\.?\b/.test(p) || p.includes("verb")) {
            hint.isVerb = true;
            seenVerb = true;
          }
          if (/\bn\./.test(p) || p.includes("noun")) {
            hint.isNoun = true;
            seenOther = true;
          }
          if (/\badj\./.test(p) || p.includes("adj")) {
            hint.isAdj = true;
            seenOther = true;
          }
          if (/\badv\./.test(p) || p.includes("adv")) {
            hint.isAdv = true;
            seenOther = true;
          }
        }
        if (seenVerb && !seenOther) hint.onlyVerb = true;
      }
    }
  }

  // Base form fallback for irregular verbs
  const base = BASE_FORM.get(lower);
  if (base && (COMMON_VERBS.has(base) || base !== lower)) {
    // e.g. went/saw/took/had/made/found/came/lived -> verb signal if not plural noun
    if (!lower.endsWith("s") && base !== lower && atlas) {
      const bref = lookupWordInAtlas(atlas, base);
      const bentry = bref ? atlas.peek(bref.id) : undefined;
      if (bentry?.senses.some((s) => /\bv/.test((s.pos || "").toLowerCase()))) {
        hint.isVerb = true;
      }
    }
  }

  // Suffix heuristics
  if (lower.length > 4 && lower.endsWith("ly") && !NOT_ADVERB_LY.has(lower)) {
    hint.isAdv = true;
  }
  if (lower.length > 3 && lower.endsWith("ed") && !NON_VERB_ED.has(lower)) {
    hint.isVerb = true;
  }
  if (lower.length > 4 && lower.endsWith("ing") && !NON_VERB_ING.has(lower)) {
    hint.isVerb = true;
  }
  if (COMMON_NOUN_ENDING.test(lower)) {
    hint.isNoun = true;
  }
  if (COMMON_ADJ_ENDING.test(lower) && !hint.isVerb) {
    hint.isAdj = true;
  }
  return hint;
}

function tokenizeRaw(text: string): RawTok[] {
  const out: RawTok[] = [];
  // Keep contractions, hyphenated compounds, numbers with commas, whitespace, and punctuation intact.
  const re = /([A-Za-z]+(?:'[A-Za-z]+|-[A-Za-z]+)*|\d+(?:[.,]\d+)*|\s+|[^\sA-Za-z\d]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const chunk = m[0];
    if (/^\s+$/.test(chunk)) {
      out.push({ text: chunk, lower: "", isWord: false, isSpace: true, isPunct: false, role: null });
    } else if (/^[A-Za-z]/.test(chunk)) {
      out.push({ text: chunk, lower: chunk.toLowerCase(), isWord: true, isSpace: false, isPunct: false, role: null });
    } else {
      out.push({ text: chunk, lower: chunk, isWord: false, isSpace: false, isPunct: true, role: null });
    }
  }
  return out;
}

function isSentenceInitial(wordIdx: number, prevPunct: string): boolean {
  if (wordIdx === 0) return true;
  return /[.!?]/.test(prevPunct);
}

/**
 * Analyze a single English sentence into contiguous syntactic role spans
 * preserving the original text verbatim (zero characters dropped or modified).
 */
export function analyzeSyntax(
  text: string,
  atlas: Pick<Atlas, "byWord" | "peek"> | null = null,
): SyntaxSpan[] {
  if (!text) return [];
  const raw = tokenizeRaw(text);
  const wordIdxs: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i].isWord) wordIdxs.push(i);
  }
  if (!wordIdxs.length) return [{ text, role: null }];

  // Helper to inspect punctuation between two word positions
  const punctBetween = (wiA: number, wiB: number): string => {
    if (wiA < 0) return "";
    let p = "";
    for (let k = wordIdxs[wiA] + 1; k < wordIdxs[wiB]; k++) {
      if (raw[k].isPunct) p += raw[k].text;
    }
    return p;
  };

  const posHints = wordIdxs.map((idx) => getAtlasPos(raw[idx].lower, atlas));
  const roles: (SyntaxRole | null)[] = new Array(wordIdxs.length).fill(null);

  type Phase = "pre" | "sub" | "pred" | "obj" | "prep";
  let phase: Phase = "pre";
  let prepDepth = 0; // tracks NP words inside a PP
  let sawSubInClause = false;
  let sawPredInClause = false;
  let isQuestion = text.trimEnd().endsWith("?");

  const wordAt = (wi: number) => (wi >= 0 && wi < wordIdxs.length ? raw[wordIdxs[wi]].lower : "");
  const origAt = (wi: number) => (wi >= 0 && wi < wordIdxs.length ? raw[wordIdxs[wi]].text : "");

  // Detect if word looks like a finite verb in current context
  const isLikelyFiniteVerb = (wi: number, allowAmbiguous: boolean): boolean => {
    const w = wordAt(wi);
    if (!w) return false;
    if (AUX_ALL.has(w) || CONTRACTION_AUX_RE.test(w)) return true;
    const h = posHints[wi];
    if (DETERMINERS.has(w) || PRON_SUBJ.has(w) || PRON_OBJ.has(w) || PREPOSITIONS.has(w) || SUBORDINATORS.has(w)) {
      return false;
    }
    if (COORD_CONJ.has(w) || ADVERBS.has(w)) return false;
    if (w.endsWith("ing") && !NON_VERB_ING.has(w)) return false; // needs auxiliary to be finite
    if (IRREG_PAST_VERBS.has(w) || h.onlyVerb) return true;
    if (w.endsWith("ed") && !NON_VERB_ED.has(w) && (allowAmbiguous || h.isVerb)) return true;
    if (COMMON_VERBS.has(w) && (allowAmbiguous || !h.isNoun || h.onlyVerb)) return true;
    if (allowAmbiguous && h.isVerb && !h.isAdj) return true;
    return false;
  };

  for (let wi = 0; wi < wordIdxs.length; wi++) {
    const w = wordAt(wi);
    const orig = origAt(wi);
    const prevPunct = wi > 0 ? punctBetween(wi - 1, wi) : "";
    const nextW = wordAt(wi + 1);
    const prevW = wordAt(wi - 1);
    const h = posHints[wi];
    const hasCommaBefore = prevPunct.includes(",");
    const hasStrongBreak = /[;:—–]/.test(prevPunct) || /[.!?]/.test(prevPunct);
    const atClauseStart = isSentenceInitial(wi, prevPunct) || hasStrongBreak;

    if (hasStrongBreak) {
      phase = "pre";
      prepDepth = 0;
      sawSubInClause = false;
      sawPredInClause = false;
    }

    // 1. Discourse connectors / pure greetings
    if (GREETINGS.has(w) && (atClauseStart || wordIdxs.length <= 2)) {
      if (w === "pardon" || w === "excuse" || w === "thank") {
        roles[wi] = "pred";
        phase = "obj";
        sawPredInClause = true;
      } else {
        roles[wi] = "conn";
      }
      continue;
    }

    if (DISCOURSE_CONN.has(w) && (atClauseStart || hasCommaBefore)) {
      roles[wi] = "conn";
      phase = "pre";
      prepDepth = 0;
      continue;
    }

    // 2. Contractions containing subject + aux ("I'm", "it's", "she's", "we've", "they'll")
    if (CONTRACTION_SUBJ_AUX_RE.test(w)) {
      if (w.startsWith("that'") || w.startsWith("who'") || w.startsWith("what'") || w.startsWith("where'") || w.startsWith("when'")) {
        roles[wi] = "conn";
      } else {
        roles[wi] = "sub";
        sawSubInClause = true;
      }
      phase = "pred";
      sawPredInClause = true;
      prepDepth = 0;
      continue;
    }

    // 3. Explicit clause starters / subordinators / relative pronouns
    const nextLooksVerb = isLikelyFiniteVerb(wi + 1, true);
    const isThatClause =
      w === "that" &&
      (
        nextLooksVerb ||
        (sawPredInClause && (
          PRON_SUBJ.has(nextW) ||
          DETERMINERS.has(nextW) ||
          nextW === "there" ||
          AUX_ALL.has(nextW) ||
          (prevW && posHints[wi - 1]?.isVerb) ||
          hasCommaBefore
        )) ||
        ((phase === "sub" || phase === "prep") && (PRON_SUBJ.has(nextW) || DETERMINERS.has(nextW)))
      );
    const isSubordinator =
      SUBORDINATORS.has(w) ||
      isThatClause ||
      (w === "as" && (atClauseStart || hasCommaBefore) && (PRON_SUBJ.has(nextW) || DETERMINERS.has(nextW))) ||
      (w === "once" && (atClauseStart || hasCommaBefore) && (PRON_SUBJ.has(nextW) || DETERMINERS.has(nextW))) ||
      ((w === "before" || w === "after" || w === "until" || w === "till") &&
        (PRON_SUBJ.has(nextW) || (DETERMINERS.has(nextW) && (isLikelyFiniteVerb(wi + 2, true) || isLikelyFiniteVerb(wi + 3, true)))));

    if (isSubordinator) {
      roles[wi] = "conn";
      // Reset clause state for subordinate clause
      prepDepth = 0;
      sawPredInClause = false;
      // Relative pronouns directly followed by finite verb behave like clause subject -> go straight to pred
      if ((w === "which" || w === "who" || w === "that") && isLikelyFiniteVerb(wi + 1, true)) {
        sawSubInClause = true;
        phase = "pred";
      } else {
        sawSubInClause = false;
        phase = "pre";
      }
      continue;
    }

    // 4. Coordinating conjunctions
    if (COORD_CONJ.has(w)) {
      if (hasCommaBefore || w === "but" || w === "yet" || (w === "for" && hasCommaBefore)) {
        roles[wi] = "conn";
        // Start a new coordinated clause if followed by a subject + verb
        if (PRON_SUBJ.has(nextW) || DETERMINERS.has(nextW) || posHints[wi + 1]?.isNoun || (nextW && /^[A-Z]/.test(origAt(wi + 1)))) {
          phase = "pre";
          prepDepth = 0;
          sawSubInClause = false;
          sawPredInClause = false;
        }
        continue;
      }
      // Phrase-level "and" / "or" keeps surrounding role (e.g. "A young man and a young woman")
      roles[wi] = phase === "prep" ? "prep" : phase === "pred" ? "pred" : phase === "obj" ? "obj" : phase === "sub" ? "sub" : "conn";
      if (phase === "prep") prepDepth = 0;
      continue;
    }

    // Special "for + clause" (as in NCE3 L1: "for the descriptions ... were ...")
    if (w === "for" && (hasCommaBefore || atClauseStart) && (DETERMINERS.has(nextW) || PRON_SUBJ.has(nextW))) {
      roles[wi] = "conn";
      phase = "pre";
      prepDepth = 0;
      sawSubInClause = false;
      sawPredInClause = false;
      continue;
    }

    // 5. Infinitive "to + verb" (including "to be", "to have seen", "to do")
    if (
      w === "to" &&
      nextW &&
      (AUX_ALL.has(nextW) || posHints[wi + 1]?.isVerb) &&
      !DETERMINERS.has(nextW) &&
      !PRON_OBJ.has(nextW) &&
      !PREPOSITIONS.has(nextW)
    ) {
      const nextIsOnlyVerbOrCommon =
        AUX_ALL.has(nextW) || posHints[wi + 1].onlyVerb || COMMON_VERBS.has(nextW);
      if (nextIsOnlyVerbOrCommon || (!posHints[wi + 1].isNoun && !/^[A-Z]/.test(origAt(wi + 1)))) {
        roles[wi] = "pred";
        phase = "pred";
        prepDepth = 0;
        continue;
      }
    }

    // 6. Time adverbial opening (e.g. "Last week", "Two years ago", "Long ago")
    if (
      phase === "pre" &&
      !sawSubInClause &&
      ((w === "last" || w === "next" || w === "this" || w === "every") && TIME_HEADS.has(nextW))
    ) {
      roles[wi] = "mod";
      continue;
    }
    if (phase === "pre" && !sawSubInClause && TIME_HEADS.has(w) && (prevW === "last" || prevW === "next" || prevW === "this" || prevW === "every" || nextW === "ago")) {
      roles[wi] = "mod";
      continue;
    }
    if (w === "ago" && (TIME_HEADS.has(prevW) || prevW === "long")) {
      roles[wi] = "mod";
      continue;
    }
    if (w === "long" && nextW === "ago") {
      roles[wi] = "mod";
      continue;
    }

    // 7. Negation & standalone adverbs
    if (w === "not" || w === "n't") {
      roles[wi] = sawPredInClause || phase === "pred" || isQuestion ? "pred" : "mod";
      continue;
    }

    // Keep determiner-modified adjectives like "the only way" inside their NP
    if (w === "only" && DETERMINERS.has(prevW)) {
      roles[wi] = phase === "prep" ? "prep" : phase === "obj" ? "obj" : "sub";
      continue;
    }

    // Keep "very" + adj/noun smooth inside noun phrases; mark standalone adverbs as `mod`
    // NEVER steal closed-class words (prepositions, determiners, pronouns, subordinators, aux)!
    if (
      !CLOSED_NOT_ADV.has(w) &&
      !(w === "as" && !hasCommaBefore) &&
      (ADVERBS.has(w) || (h.isAdv && !h.isNoun && !h.isVerb && !h.isAdj && !w.endsWith("s"))) &&
      // Keep phrasal particles like "away"/"back"/"out"/"down"/"up" with their verb
      !(PARTICLES.has(w) && (phase === "pred" || (wi > 0 && roles[wi - 1] === "pred")))
    ) {
      roles[wi] = "mod";
      continue;
    }

    // 8. Auxiliaries / Modals / Contraction negated auxiliaries
    if (AUX_ALL.has(w) || CONTRACTION_AUX_RE.test(w)) {
      // Handle "have/has/had" as main verb or aux — both are `pred`!
      roles[wi] = "pred";
      phase = "pred";
      sawPredInClause = true;
      prepDepth = 0;
      continue;
    }

    // 9. Phrasal verb particles right after predicate verb
    const isSafeParticle =
      PHRASAL_PARTICLES.has(w) ||
      (PARTICLES.has(w) &&
        !PREPOSITIONS.has(w) &&
        !(nextW && /^[A-Z]/.test(origAt(wi + 1))) &&
        !DETERMINERS.has(nextW) &&
        !PRON_OBJ.has(nextW)) ||
      ((w === "down" || w === "up" || w === "off" || w === "over") &&
        (nextW === "" || SUBORDINATORS.has(nextW) || COORD_CONJ.has(nextW) || PREPOSITIONS.has(nextW)));
    if (
      isSafeParticle &&
      (roles[wi - 1] === "pred" ||
        (wi >= 2 && roles[wi - 1] === "obj" && PRON_OBJ.has(prevW) && roles[wi - 2] === "pred") ||
        (wi >= 1 && roles[wi - 1] === "obj" && (w === "down" || w === "up" || w === "away" || w === "back")))
    ) {
      roles[wi] = "pred";
      continue;
    }

    // 10. Prepositional phrases (treat "as" before NP as prep; skip proper-noun words like "Near East" after determiner)
    if (
      (PREPOSITIONS.has(w) || w === "as") &&
      !(w === "near" && DETERMINERS.has(prevW) && /^[A-Z]/.test(orig))
    ) {
      if (w === "from" && roles[wi - 1] === "pred" && (wi === wordIdxs.length - 1 || !nextW)) {
        roles[wi] = "pred";
        continue;
      }
      roles[wi] = "prep";
      phase = "prep";
      prepDepth = 0;
      continue;
    }

    // 11. Closing a PP if a finite verb appears (e.g., "experts from the Zoo felt", "The sagas of these people explain")
    if (phase === "prep") {
      const canBreakOutToPred =
        !sawPredInClause &&
        prepDepth >= 1 &&
        isLikelyFiniteVerb(wi, false) &&
        !DETERMINERS.has(prevW) &&
        !(prevW === "of" || prevW === "in" || prevW === "on" || prevW === "at");
      const commaBreaksPP = hasCommaBefore && (PRON_SUBJ.has(w) || DETERMINERS.has(w));
      if (canBreakOutToPred) {
        roles[wi] = "pred";
        phase = "pred";
        sawPredInClause = true;
        prepDepth = 0;
        continue;
      }
      if (commaBreaksPP) {
        phase = "sub";
        prepDepth = 0;
        sawSubInClause = true;
        roles[wi] = "sub";
        continue;
      }
      roles[wi] = "prep";
      prepDepth++;
      // After a pure object/subject pronoun inside PP, close PP (skip quantifiers like "from one generation")
      const isQuantPron = w === "one" || w === "ones" || w === "another" || w === "others";
      if ((PRON_OBJ.has(w) || PRON_SUBJ.has(w)) && !isQuantPron) {
        phase = sawPredInClause ? "obj" : "sub";
        prepDepth = 0;
      }
      continue;
    }

    // 12. Comma after prepositional/adverbial opener -> start subject
    if (hasCommaBefore && phase === "pre") {
      phase = "sub";
    }

    // 13. Inverted question: after leading aux (`Is`, `Did`, `Can`), next NP is subject!
    if (isQuestion && sawPredInClause && !sawSubInClause && (PRON_SUBJ.has(w) || PRON_DEM.has(w) || DETERMINERS.has(w) || h.isNoun)) {
      roles[wi] = "sub";
      if (PRON_SUBJ.has(w) || PRON_DEM.has(w)) {
        sawSubInClause = true;
        // For copular questions like "Is this your handbag?", following NP is predicate complement (`obj`)
        phase = AUX_BE.has(wordAt(0)) ? "obj" : "sub";
      } else {
        phase = "sub";
        if (!DETERMINERS.has(w)) sawSubInClause = true;
      }
      continue;
    }

    // 14. Core clause flow: pre / sub -> pred -> obj
    if (phase === "pre" || phase === "sub") {
      // Transition to predicate if we already saw a subject noun/pronoun (or imperative at start)
      if (sawSubInClause && isLikelyFiniteVerb(wi, true) && !DETERMINERS.has(prevW)) {
        roles[wi] = "pred";
        phase = "pred";
        sawPredInClause = true;
        continue;
      }
      if (!sawSubInClause && atClauseStart && isLikelyFiniteVerb(wi, false) && h.onlyVerb && !PRON_SUBJ.has(w)) {
        // Imperative sentence like "Spare that spider!"
        roles[wi] = "pred";
        phase = "pred";
        sawPredInClause = true;
        continue;
      }
      roles[wi] = "sub";
      phase = "sub";
      if (!DETERMINERS.has(w) && !h.isAdj) {
        sawSubInClause = true;
      }
      // If pronoun subject (I/you/he/she/it/we/they/this/these/those) and next is clearly a verb, ready for pred
      if (PRON_SUBJ.has(w) || (PRON_DEM.has(w) && isLikelyFiniteVerb(wi + 1, true))) {
        sawSubInClause = true;
      }
      // Proper noun / plural noun starting sentence (e.g., "Pumas", "Anthropologists")
      if (atClauseStart && (/^[A-Z]/.test(orig) || w.endsWith("s")) && !DETERMINERS.has(w)) {
        sawSubInClause = true;
      }
      continue;
    }

    if (phase === "pred") {
      // First finite verb immediately after a relative pronoun (`who claimed`, `which happened`, `who lived`)
      if (!sawPredInClause && !DETERMINERS.has(w) && !PRON_SUBJ.has(w) && isLikelyFiniteVerb(wi, true)) {
        roles[wi] = "pred";
        sawPredInClause = true;
        continue;
      }
      // Multi-word verb group: "were sitting", "had been spotted", "to have seen", "did not enjoy", "could not hear"
      if (isQuestion && sawSubInClause && h.isVerb && !DETERMINERS.has(w) && !h.isNoun) {
        roles[wi] = "pred";
        continue;
      }
      const isPartOfVerbGroup =
        !DETERMINERS.has(w) &&
        !PRON_SUBJ.has(w) &&
        !PRON_OBJ.has(w) &&
        (
          (w.endsWith("ing") && !NON_VERB_ING.has(w) && (AUX_BE.has(prevW) || roles[wi - 1] === "pred")) ||
          (w.endsWith("ed") && !NON_VERB_ED.has(w) && (AUX_ALL.has(prevW) || (prevW === "not" && roles[wi - 1] === "pred") || (roles[wi - 1] === "pred" && (COMMON_VERBS.has(w) || h.isVerb)))) ||
          (h.onlyVerb) ||
          (COMMON_VERBS.has(w) && (AUX_ALL.has(prevW) || prevW === "not" || prevW === "to" || prevW === "cannot"))
        );

      if (isPartOfVerbGroup) {
        roles[wi] = "pred";
        continue;
      }

      roles[wi] = "obj";
      phase = "obj";
      continue;
    }

    // phase === "obj"
    // Catch a main verb in a reduced or inverted clause like "a woman picking blackberries saw ..."
    if (
      !isQuestion &&
      sawPredInClause &&
      (prevW && !DETERMINERS.has(prevW) && !PRON_OBJ.has(prevW)) &&
      ((w === "came" && nextW === "from") || (h.onlyVerb && !w.endsWith("ing") && !w.endsWith("ed")))
    ) {
      roles[wi] = "pred";
      phase = "pred";
      continue;
    }
    roles[wi] = "obj";
  }

  // Write word roles back into raw token list
  for (let wi = 0; wi < wordIdxs.length; wi++) {
    raw[wordIdxs[wi]].role = roles[wi];
  }

  // Merge consecutive tokens sharing the same non-null role across plain whitespace
  // (never merge across punctuation so commas/periods stay crisp outside colored chips).
  const spans: SyntaxSpan[] = [];
  let i = 0;
  while (i < raw.length) {
    const tok = raw[i];
    if (!tok.isWord) {
      if (spans.length && spans[spans.length - 1].role === null) {
        spans[spans.length - 1].text += tok.text;
      } else {
        spans.push({ text: tok.text, role: null });
      }
      i++;
      continue;
    }

    const role = tok.role;
    let buf = tok.text;
    let j = i + 1;
    while (j < raw.length) {
      // Allow bridging single whitespace if the next word has the exact same role
      if (raw[j].isSpace && j + 1 < raw.length && raw[j + 1].isWord && raw[j + 1].role === role) {
        buf += raw[j].text + raw[j + 1].text;
        j += 2;
      } else {
        break;
      }
    }
    spans.push({ text: buf, role });
    i = j;
  }

  return spans;
}
