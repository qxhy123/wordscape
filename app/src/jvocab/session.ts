// 学习会话：今日新词 + 到期复习，先导卡后作答，答错本轮再出现一次（与原 japanese/vocab/assets/app.js 一致）。
import { useSyncExternalStore } from "react";
import { go } from "../lib/router";
import { cue } from "../lib/sound";
import { toast } from "../ui/Toast";
import { BOOK_NAMES, LEVELS, loadAllLevels, loadLevel, loadMeta, levelOfId } from "./data";
import { dueWords, effectiveNewPerDay, introducedToday } from "./srs";
import { getVocabState, markIntroduced, reviewWord } from "./store";
import type { Level, VocabWord } from "./types";

export type SessionMode = "daily" | "free" | "word" | "lesson";
export type QuestionType = "meaning" | "reading" | "listen";

export interface SessionStep {
  kind: "intro" | "quiz";
  id: string;
}

export interface QuizOption {
  id: string;
  label: string;
}

export interface QuizQuestion {
  word: VocabWord;
  type: QuestionType;
  options: QuizOption[];
  recall: boolean;
  recallRevealed: boolean;
}

export interface SessionState {
  mode: SessionMode;
  steps: SessionStep[];
  index: number;
  correct: number;
  attempts: number;
  answered: boolean;
  selected: string | null;
  q: QuizQuestion | null;
  retried: Set<string>;
  started: number;
  lastTrackedAt: number;
  done: boolean;
  words: Map<string, VocabWord>;
}

let session: SessionState | null = null;
let seq = 0;
const subs = new Set<() => void>();

function emit(): void {
  seq += 1;
  subs.forEach((fn) => fn());
}

export function useSession(): SessionState | null {
  useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => seq,
    () => seq,
  );
  return session;
}

export function getSession(): SessionState | null {
  return session;
}

function primary(word: VocabWord): string {
  return word.meanings[0] || "";
}

function shuffle<T>(list: T[]): T[] {
  const array = list.slice();
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function sample<T>(list: T[], count: number): T[] {
  return shuffle(list).slice(0, count);
}

function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

function sortAll(words: VocabWord[]): VocabWord[] {
  return words.slice().sort((a, b) => {
    const level = LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level);
    return level || a.reading.localeCompare(b.reading, "ja");
  });
}

function bookRank(word: VocabWord): number {
  const ranks = (word.books || []).map((book) => BOOK_NAMES.indexOf(book)).filter((index) => index >= 0);
  return ranks.length ? Math.min(...ranks) : BOOK_NAMES.length;
}

function pickNewWords(all: VocabWord[], count: number): VocabWord[] {
  if (count <= 0) return [];
  const state = getVocabState();
  const card = (id: string) => state.cards[id];
  const notIntroduced = (word: VocabWord) => !(card(word.id)?.introduced);
  const start = LEVELS.indexOf(state.settings.level);
  const order = [...LEVELS.slice(start), ...LEVELS.slice(0, start)];
  const sortedAll = sortAll(all);
  const rank = new Map(sortedAll.map((word, index) => [word.id, index]));
  const ladder = sortAll(order.flatMap((level) => all.filter((word) => word.level === level && notIntroduced(word))));
  if (state.settings.route === "book") {
    const sorted = ladder
      .slice()
      .sort((a, b) => bookRank(a) - bookRank(b) || (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    return sorted.slice(0, count);
  }
  const current = ladder.filter((word) => word.level === state.settings.level);
  if (current.length >= count) return sample(current, count);
  const rest = ladder.filter((word) => word.level !== state.settings.level);
  return sample(current, current.length).concat(sample(rest, count - current.length));
}

function makeQuestion(word: VocabWord, type: QuestionType, pool: VocabWord[]): QuizQuestion {
  if (type === "reading" && word.reading === word.word) type = "meaning";
  const target = type === "reading" ? word.reading : primary(word);
  const used = new Set([target]);
  const options: QuizOption[] = [{ id: word.id, label: target }];
  for (const candidate of shuffle(pool)) {
    if (options.length >= 4) break;
    if (candidate.id === word.id) continue;
    const label = type === "reading" ? candidate.reading : primary(candidate);
    if (!label || used.has(label)) continue;
    used.add(label);
    options.push({ id: candidate.id, label });
  }
  return { word, type, options: shuffle(options), recall: false, recallRevealed: false };
}

export function currentQuestion(): QuizQuestion | null {
  if (!session || session.done) return null;
  if (session.q) return session.q;
  const step = session.steps[session.index];
  if (!step || step.kind !== "quiz") return null;
  const word = session.words.get(step.id);
  if (!word) return null;
  const types: QuestionType[] = ["meaning", "reading", "listen"];
  const recall = getVocabState().settings.recallFirst;
  const type = recall ? "meaning" : types[session.index % types.length];
  const q = makeQuestion(word, type, Array.from(session.words.values()));
  q.recall = recall;
  session.q = q;
  return q;
}

function begin(mode: SessionMode, steps: SessionStep[], words: Map<string, VocabWord>): void {
  session = {
    mode,
    steps,
    index: 0,
    correct: 0,
    attempts: 0,
    answered: false,
    selected: null,
    q: null,
    retried: new Set(),
    started: Date.now(),
    lastTrackedAt: Date.now(),
    done: false,
    words,
  };
  emit();
  go({ page: "tool", tool: "jvocab", rest: ["session"], params: {} });
}

export async function startSession(mode: "daily" | "free"): Promise<boolean> {
  const [rawAll, meta] = await Promise.all([loadAllLevels(), loadMeta()]);
  const all = sortAll(rawAll);
  const words = new Map(all.map((word) => [word.id, word]));
  const state = getVocabState();
  let ids: string[];
  let fresh: VocabWord[] = [];
  if (mode === "free") {
    const learned = all.filter((word) => Boolean(state.cards[word.id]?.introduced));
    if (!learned.length) {
      toast("先学几个新词，再回来自由复习。", "warn");
      return false;
    }
    ids = sample(learned, 10).map((word) => word.id);
  } else {
    const due = dueWords(state)
      .slice(0, 24)
      .map((card) => card.id);
    const remaining = Math.max(0, effectiveNewPerDay(state, meta.counts) - introducedToday(state));
    fresh = pickNewWords(all, remaining);
    ids = interleave(
      due,
      fresh.map((word) => word.id),
    );
  }
  if (!ids.length) {
    toast("今天没有待复习的词，去图鉴挑几个新词吧。", "info");
    return false;
  }
  const freshIds = new Set(fresh.map((word) => word.id));
  const steps: SessionStep[] = [];
  for (const id of ids) {
    if (freshIds.has(id)) steps.push({ kind: "intro", id });
    steps.push({ kind: "quiz", id });
  }
  begin(mode, steps, words);
  return true;
}

export async function startWordSession(word: VocabWord): Promise<boolean> {
  let all: VocabWord[] = [];
  try {
    all = sortAll(await loadAllLevels());
  } catch {
    const level = levelOfId(word.id) as Level | null;
    all = level ? await loadLevel(level) : [];
  }
  if (!all.some((item) => item.id === word.id)) all = [word, ...all];
  const words = new Map(all.map((item) => [item.id, item]));
  const introduced = Boolean(getVocabState().cards[word.id]?.introduced);
  const steps: SessionStep[] = introduced
    ? [{ kind: "quiz", id: word.id }]
    : [
        { kind: "intro", id: word.id },
        { kind: "quiz", id: word.id },
      ];
  begin("word", steps, words);
  return true;
}

/** 本课刷词：最多 20 个，未学的词先导卡后作答（原 startLessonSession）。 */
export async function startLessonSession(ids: string[]): Promise<boolean> {
  const all = sortAll(await loadAllLevels());
  const words = new Map(all.map((item) => [item.id, item]));
  const valid = [...new Set(ids)].filter((id) => words.has(id)).slice(0, 20);
  if (!valid.length) {
    toast("当前课文范围没有可刷的词条。", "warn");
    return false;
  }
  const cards = getVocabState().cards;
  const steps: SessionStep[] = [];
  for (const id of valid) {
    if (!cards[id]?.introduced) steps.push({ kind: "intro", id });
    steps.push({ kind: "quiz", id });
  }
  begin("lesson", steps, words);
  return true;
}

export function completeIntro(): void {
  if (!session) return;
  const step = session.steps[session.index];
  if (!step || step.kind !== "intro") return;
  markIntroduced(step.id);
  nextStep();
}

export function revealAnswer(): void {
  if (!session) return;
  const q = currentQuestion();
  if (!q || !q.recall || q.recallRevealed) return;
  q.recallRevealed = true;
  emit();
}

export function answerQuestion(optionId: string): void {
  if (!session || session.answered) return;
  const q = currentQuestion();
  if (!q) return;
  if (q.recall && !q.recallRevealed) {
    revealAnswer();
    return;
  }
  const correct = optionId === q.word.id;
  const elapsed = Math.max(0, Math.floor((Date.now() - (session.lastTrackedAt || session.started)) / 1000));
  session.lastTrackedAt = Date.now();
  session.answered = true;
  session.selected = optionId;
  session.attempts += 1;
  if (correct) session.correct += 1;
  if (getVocabState().settings.uiSfx) void cue(correct ? "correct" : "wrong");
  const firstTry = !session.retried.has(q.word.id);
  reviewWord(q.word.id, correct, q.type, { firstTry, elapsedSec: elapsed });
  if (!correct && !session.retried.has(q.word.id)) {
    session.retried.add(q.word.id);
    session.steps.push({ kind: "quiz", id: q.word.id });
  }
  emit();
}

function nextStep(): void {
  if (!session) return;
  if (session.index + 1 >= session.steps.length) {
    session.done = true;
    emit();
    return;
  }
  session.index += 1;
  session.answered = false;
  session.selected = null;
  session.q = null;
  emit();
}

export function nextQuestion(): void {
  if (!session) return;
  nextStep();
}

export function exitSession(): void {
  session = null;
  emit();
}

/** 供打字练习筛选例句时复用的排序词表。 */
export function sortWords(words: VocabWord[]): VocabWord[] {
  return sortAll(words);
}
