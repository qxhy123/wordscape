// 学习记录本地存储：沿用旧站点 localStorage 键 nce-jp-vocab-v1 与字段结构，
// 让已有进度、收藏、打字记录和书房阅读进度继续可用。
import { useSyncExternalStore } from "react";
import { LEVELS, RETENTIONS, THEMES, VOICES, ART_STYLES } from "./data";
import { addDays, todayISO } from "./srs";
import type { DayHistory, TypingRecord, VocabCard, VocabSettings, VocabStoreState } from "./types";

export const STORE_KEY = "nce-jp-vocab-v1";

export const DEFAULTS: VocabStoreState = {
  settings: {
    newPerDay: 10,
    level: "N5",
    rate: 0.9,
    autoSpeak: true,
    autoNext: false,
    theme: "system",
    headingFont: "serif",
    route: "level",
    targetLevel: "",
    targetDate: "",
    autoPlan: false,
    retention: 90,
    voice: "audio",
    artStyle: "new",
    recallFirst: false,
    uiSfx: false,
    dailySplash: true,
  },
  hints: { dismissed: [] },
  splash: "",
  cards: {},
  history: {},
  practice: { best: {}, history: [], typing: [] },
  reading: {},
};

function cloneDefaults(): VocabStoreState {
  return JSON.parse(JSON.stringify(DEFAULTS)) as VocabStoreState;
}

export function normalizeSettings(input: unknown): VocabSettings {
  const raw = input && typeof input === "object" ? (input as Partial<VocabSettings>) : {};
  const settings: VocabSettings = { ...DEFAULTS.settings, ...raw };
  settings.newPerDay = Math.max(1, Math.min(200, Math.round(Number(settings.newPerDay) || 10)));
  if (!(LEVELS as string[]).includes(settings.level)) settings.level = "N5";
  settings.rate = [0.7, 0.9, 1.1].includes(Number(settings.rate)) ? Number(settings.rate) : 0.9;
  settings.autoSpeak = settings.autoSpeak !== false;
  settings.autoNext = settings.autoNext === true;
  if (!THEMES.includes(settings.theme)) settings.theme = "system";
  if (!["serif", "sans", "rounded"].includes(settings.headingFont)) settings.headingFont = "serif";
  if (settings.route !== "book") settings.route = "level";
  settings.targetLevel = (LEVELS as string[]).includes(settings.targetLevel) ? settings.targetLevel : "";
  settings.targetDate = /^\d{4}-\d{2}-\d{2}$/.test(settings.targetDate || "") ? settings.targetDate : "";
  settings.autoPlan = settings.autoPlan === true;
  settings.retention = RETENTIONS.includes(Number(settings.retention)) ? Number(settings.retention) : 90;
  settings.voice = (VOICES as readonly string[]).includes(settings.voice) ? settings.voice : "audio";
  settings.artStyle = (ART_STYLES as readonly string[]).includes(settings.artStyle) ? settings.artStyle : "new";
  settings.recallFirst = settings.recallFirst === true;
  settings.uiSfx = settings.uiSfx === true;
  settings.dailySplash = settings.dailySplash !== false;
  return settings;
}

export function readStore(): VocabStoreState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return cloneDefaults();
    const parsed = JSON.parse(raw) as Partial<VocabStoreState> & { practice?: Partial<VocabStoreState["practice"]> };
    return {
      settings: normalizeSettings(parsed.settings),
      hints: parsed.hints && typeof parsed.hints === "object" ? parsed.hints : { dismissed: [] },
      splash: typeof parsed.splash === "string" ? parsed.splash : "",
      cards: parsed.cards && typeof parsed.cards === "object" ? parsed.cards : {},
      history: parsed.history && typeof parsed.history === "object" ? parsed.history : {},
      reading: parsed.reading && typeof parsed.reading === "object" && !Array.isArray(parsed.reading) ? parsed.reading : {},
      practice: {
        best: parsed.practice?.best && typeof parsed.practice.best === "object" ? parsed.practice.best : {},
        history: Array.isArray(parsed.practice?.history) ? parsed.practice.history : [],
        typing: Array.isArray(parsed.practice?.typing) ? parsed.practice.typing : [],
      },
    };
  } catch {
    return cloneDefaults();
  }
}

let state: VocabStoreState = readStore();
const subs = new Set<() => void>();
const emit = () => subs.forEach((fn) => fn());

export function getVocabState(): VocabStoreState {
  return state;
}

export function useVocabState(): VocabStoreState {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => state,
    () => state,
  );
}

export function save(): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    /* 浏览器存储不可用：本次会话内仍可继续 */
  }
}

function commit(next: VocabStoreState): void {
  state = next;
  save();
  emit();
}

export function updateSettings(patch: Partial<VocabSettings>): void {
  commit({ ...state, settings: normalizeSettings({ ...state.settings, ...patch }) });
}

export function newCard(id: string): VocabCard {
  return {
    id,
    introduced: null,
    stage: 0,
    ease: 2.5,
    interval: 0,
    due: todayISO(),
    reps: 0,
    lapses: 0,
    correct: 0,
    wrong: 0,
    last: null,
    lastMode: null,
    saved: false,
  };
}

function patchCard(wordId: string, mutate: (card: VocabCard) => void): VocabCard {
  const existing = state.cards[wordId];
  const card: VocabCard = existing ? { ...existing } : newCard(wordId);
  mutate(card);
  state = { ...state, cards: { ...state.cards, [wordId]: card } };
  save();
  emit();
  return card;
}

export function markIntroduced(wordId: string): void {
  const card = state.cards[wordId];
  if (card?.introduced) return;
  patchCard(wordId, (c) => {
    if (!c.introduced) c.introduced = todayISO();
  });
}

export function reviewWord(
  wordId: string,
  correct: boolean,
  mode: string,
  opts: { firstTry: boolean; elapsedSec?: number },
): void {
  const today = todayISO();
  const existing = state.cards[wordId];
  const card: VocabCard = existing ? { ...existing } : newCard(wordId);
  const isNew = !card.introduced;
  card.introduced = card.introduced || today;
  card.reps += 1;
  card.last = today;
  card.lastMode = mode;
  if (correct) {
    card.correct += 1;
    card.stage = Math.min(5, card.stage + 1);
    card.interval = card.interval
      ? Math.max(1, Math.round((card.interval * card.ease * 0.9) / (state.settings.retention / 90)))
      : 1;
    card.due = addDays(today, card.interval);
  } else {
    card.wrong += 1;
    card.lapses += 1;
    card.stage = 0;
    card.ease = Math.max(1.3, card.ease - 0.2);
    card.interval = 0;
    card.due = today;
  }
  const prevDay = state.history[today];
  const day: DayHistory = {
    reviews: prevDay?.reviews || 0,
    correct: prevDay?.correct || 0,
    newWords: prevDay?.newWords || 0,
    firstTotal: Number(prevDay?.firstTotal) || 0,
    firstCorrect: Number(prevDay?.firstCorrect) || 0,
    seconds: Number(prevDay?.seconds) || 0,
  };
  day.seconds += Math.max(0, Math.floor(opts.elapsedSec || 0));
  day.reviews += 1;
  if (correct) day.correct += 1;
  if (isNew) day.newWords += 1;
  if (mode !== "typing" && opts.firstTry) {
    day.firstTotal += 1;
    if (correct) day.firstCorrect += 1;
  }
  commit({
    ...state,
    cards: { ...state.cards, [wordId]: card },
    history: { ...state.history, [today]: day },
  });
}

export function recordStudySeconds(elapsedSec: number): void {
  const elapsed = Math.floor(elapsedSec);
  if (elapsed <= 0) return;
  const today = todayISO();
  const prevDay = state.history[today];
  const day: DayHistory = {
    reviews: prevDay?.reviews || 0,
    correct: prevDay?.correct || 0,
    newWords: prevDay?.newWords || 0,
    firstTotal: Number(prevDay?.firstTotal) || 0,
    firstCorrect: Number(prevDay?.firstCorrect) || 0,
    seconds: (Number(prevDay?.seconds) || 0) + elapsed,
  };
  commit({ ...state, history: { ...state.history, [today]: day } });
}

export function toggleSaved(wordId: string): boolean {
  const card = patchCard(wordId, (c) => {
    c.saved = !c.saved;
  });
  return card.saved;
}

/** 每日功能导览：记下今天已展示。 */
export function markSplashShown(day: string): void {
  commit({ ...state, splash: day });
}

/** 关闭导览（原 tour-close）/ 重置使用提示（原 reset-hints，同时让今日页再次展示导览）。 */
export function resetHints(alsoSplash: boolean): void {
  commit({ ...state, hints: { dismissed: [] }, splash: alsoSplash ? "" : state.splash });
}

export function markPassageRead(passageId: string): void {
  commit({
    ...state,
    reading: { ...state.reading, [passageId]: { read: true, at: new Date().toISOString() } },
  });
}

export function addTypingRecord(record: TypingRecord): void {
  const list = [record, ...(state.practice.typing || [])].slice(0, 30);
  commit({ ...state, practice: { ...state.practice, typing: list } });
}

export function exportPayload() {
  return {
    app: "nce-jp-vocab",
    version: 1,
    exported: new Date().toISOString(),
    settings: state.settings,
    cards: state.cards,
    history: state.history,
    practice: state.practice,
    reading: state.reading,
  };
}

export function importPayload(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== "object") return false;
  const p = parsed as Partial<VocabStoreState>;
  if (!p.cards || typeof p.cards !== "object") return false;
  commit({
    ...state,
    settings: normalizeSettings(p.settings),
    cards: p.cards || {},
    history: p.history || {},
    practice: {
      best: p.practice?.best || {},
      history: Array.isArray(p.practice?.history) ? p.practice.history : [],
      typing: Array.isArray(p.practice?.typing) ? p.practice.typing : [],
    },
    reading: p.reading && typeof p.reading === "object" && !Array.isArray(p.reading) ? p.reading : {},
  });
  return true;
}

export function resetProgress(): void {
  commit({ ...state, cards: {}, history: {}, practice: { best: {}, history: [], typing: [] }, reading: {} });
}

export function resetAll(): void {
  try {
    localStorage.removeItem(STORE_KEY);
  } catch {
    /* ignore */
  }
  state = cloneDefaults();
  emit();
}
