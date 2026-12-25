import { useSyncExternalStore } from "react";

/** Same key as the legacy vocab site so existing reading progress keeps working. */
export const READING_PROGRESS_KEY = "nce-vocab-read-v1";
export const FONT_SIZES = [90, 100, 110, 122, 136] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export interface ReadingQuizRecord {
  best: number;
  total: number;
  at: number;
}

export interface ReadingProgress {
  version: 1;
  read: Record<string, number>;
  quizzes: Record<string, ReadingQuizRecord>;
  settings: { bilingual: boolean; size: FontSize };
}

const empty = (): ReadingProgress => ({
  version: 1,
  read: {},
  quizzes: {},
  settings: { bilingual: true, size: 100 },
});

function parse(raw: string | null): ReadingProgress {
  const next = empty();
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    return next;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return next;
  const parsed = data as Record<string, unknown>;
  if (parsed.read && typeof parsed.read === "object" && !Array.isArray(parsed.read)) {
    for (const [id, at] of Object.entries(parsed.read as Record<string, unknown>)) {
      if (/^r\d+$/.test(id) && Number.isFinite(Number(at))) next.read[id] = Number(at);
    }
  }
  if (parsed.quizzes && typeof parsed.quizzes === "object" && !Array.isArray(parsed.quizzes)) {
    for (const [id, quiz] of Object.entries(parsed.quizzes as Record<string, unknown>)) {
      if (!/^r\d+$/.test(id) || !quiz || typeof quiz !== "object") continue;
      const q = quiz as Record<string, unknown>;
      const total = Math.max(0, Math.round(Number(q.total) || 0));
      const best = Math.min(total, Math.max(0, Math.round(Number(q.best) || 0)));
      if (total) next.quizzes[id] = { best, total, at: Number(q.at) || 0 };
    }
  }
  if (parsed.settings && typeof parsed.settings === "object" && !Array.isArray(parsed.settings)) {
    const s = parsed.settings as Record<string, unknown>;
    next.settings.bilingual = s.bilingual !== false;
    next.settings.size = FONT_SIZES.includes(Number(s.size) as FontSize)
      ? (Number(s.size) as FontSize)
      : 100;
  }
  return next;
}

function readFromStorage(): ReadingProgress {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(READING_PROGRESS_KEY);
  } catch {
    raw = null;
  }
  return parse(raw);
}

let state: ReadingProgress = readFromStorage();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function persist() {
  try {
    localStorage.setItem(READING_PROGRESS_KEY, JSON.stringify(state));
  } catch {
    /* 本地存储不可用时只保留当前会话 */
  }
}

function update(fn: (p: ReadingProgress) => ReadingProgress) {
  state = fn(state);
  persist();
  emit();
}

export function getReadingProgress(): ReadingProgress {
  return state;
}

/** Reload from localStorage (used after importing a backup or another tab writing). */
export function reloadReadingProgress() {
  state = readFromStorage();
  emit();
}

export function markReadingRead(id: string) {
  if (state.read[id]) return;
  update((p) => ({ ...p, read: { ...p.read, [id]: Date.now() } }));
}

export function recordReadingQuiz(id: string, correct: number, total: number) {
  update((p) => {
    const prev = p.quizzes[id];
    const best = Math.max(prev?.best ?? 0, correct);
    return {
      ...p,
      quizzes: { ...p.quizzes, [id]: { best, total, at: Date.now() } },
    };
  });
}

export function setReadingSettings(patch: Partial<ReadingProgress["settings"]>) {
  update((p) => ({ ...p, settings: { ...p.settings, ...patch } }));
}

export function subscribeReadingProgress(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useReadingProgress(): ReadingProgress {
  return useSyncExternalStore(
    subscribeReadingProgress,
    () => state,
    () => state,
  );
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === READING_PROGRESS_KEY) reloadReadingProgress();
  });
}
