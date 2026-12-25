/* 五十音练习：会话构建、出题与推进。 */
import {
  kanaPool,
  kanaQuestionOptions,
  makeKanaQueue,
  shuffle,
  type KanaMode,
  type KanaPracticeScript,
  type KanaProgress,
  type KanaScope,
} from "./kanaModel";
import type { KanaConfusion, KanaData, KanaItem } from "./types";

export interface KanaPracticeConfig {
  mode: KanaMode;
  group: string;
  rowKey: string;
  script: KanaPracticeScript;
  reviewOnly: boolean;
  confusionId: string;
}

export interface KanaFeedback {
  text: string;
  tone: "info" | "success" | "error";
}

export interface KanaSession {
  config: KanaPracticeConfig;
  pool: KanaItem[];
  optionPool: KanaItem[];
  queue: KanaItem[];
  index: number;
  answered: boolean;
  correct: number;
  selfKnown: number;
  attempts: number;
  completed: boolean;
  questionScript: "hiragana" | "katakana";
  options: KanaItem[];
  wordQuestion: boolean;
  flashRevealed: boolean;
  confusion: KanaConfusion | null;
  pairs: KanaItem[];
  rightPairs: KanaItem[];
  matched: string[];
  left: string | null;
  right: string | null;
  pairErrors: string[];
}

function pickScript(script: KanaPracticeScript): "hiragana" | "katakana" {
  if (script === "mixed") return Math.random() < 0.5 ? "hiragana" : "katakana";
  return script;
}

function confusionFor(data: KanaData, id: string): KanaConfusion | null {
  return data.confusions.find((group) => group.id === id) || data.confusions[0] || null;
}

function prepareQuestion(base: KanaSession, data: KanaData): KanaSession {
  const item = base.queue[base.index];
  if (!item) {
    return { ...base, answered: false, flashRevealed: false, questionScript: pickScript(base.config.script), options: [], wordQuestion: false };
  }
  const mode = base.config.mode;
  const confusion = mode === "confusion" ? confusionFor(data, base.config.confusionId) : null;
  let options: KanaItem[] = [];
  if (mode === "listen" || mode === "confusion") {
    options = kanaQuestionOptions(item, base.optionPool, mode);
    if (options.length < 2) options = [];
  }
  return {
    ...base,
    confusion,
    questionScript: pickScript(base.config.script),
    wordQuestion: confusion?.kind === "word",
    options,
    answered: false,
    flashRevealed: false,
    pairErrors: [],
    left: null,
    right: null,
  };
}

export function createKanaSession(
  data: KanaData,
  byId: Map<string, KanaItem>,
  progress: KanaProgress,
  config: KanaPracticeConfig,
): KanaSession {
  const scope: KanaScope = {
    mode: config.mode,
    group: config.group,
    rowKey: config.rowKey,
    confusionId: config.confusionId,
  };
  const optionPool = kanaPool(data, byId, progress, scope, false);
  const pool = kanaPool(data, byId, progress, scope, config.reviewOnly);
  const queue = pool.length ? makeKanaQueue(pool) : [];
  const confusion = config.mode === "confusion" ? confusionFor(data, config.confusionId) : null;
  const base: KanaSession = {
    config,
    pool,
    optionPool,
    queue,
    index: 0,
    answered: false,
    correct: 0,
    selfKnown: 0,
    attempts: 0,
    completed: false,
    questionScript: pickScript(config.script),
    options: [],
    wordQuestion: confusion?.kind === "word",
    flashRevealed: false,
    confusion,
    pairs: [],
    rightPairs: [],
    matched: [],
    left: null,
    right: null,
    pairErrors: [],
  };
  if (config.mode === "pairs") {
    const pairs = shuffle(pool).slice(0, 4);
    return { ...base, pairs, rightPairs: shuffle(pairs), questionScript: pickScript(config.script) };
  }
  return prepareQuestion(base, data);
}

export function currentKanaItem(session: KanaSession): KanaItem | undefined {
  return session.queue[session.index];
}

export interface AdvanceKanaOptions {
  selfKnownDelta?: number;
}

/** 进入下一题或标记本轮完成（完成后由调用方决定是否开启新一轮）。 */
export function advanceKanaSession(
  data: KanaData,
  session: KanaSession,
  options: AdvanceKanaOptions = {},
): KanaSession {
  const delta = options.selfKnownDelta ?? 0;
  if (session.index + 1 >= session.queue.length) {
    return { ...session, selfKnown: session.selfKnown + delta, completed: true };
  }
  return prepareQuestion(
    { ...session, index: session.index + 1, selfKnown: session.selfKnown + delta },
    data,
  );
}
