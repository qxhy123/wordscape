// 智能复习中心 · 听写错误记录与间隔延长。
// 首次听写出错才建立记录；之后答对按连续次数逐步延长下次复习时间，连续答对 3 次视为掌握。
import { useSyncExternalStore } from "react";

export interface DictationRecord {
  unitId: string;
  sid: string;
  errors: number;
  lastError: number;
  due: number;
  streak: number;
  attempts: number;
  accuracy: number;
}

const KEY = "nce-review-dictations-v1";
/** 听写正确率达标线（与 Lesson.tsx 判对阈值一致：≥85%）。 */
export const DICTATION_PASS = 85;
/** 连续答对达到该次数即视为掌握。 */
export const DICTATION_MASTERED_STREAK = 3;
/** 答对后按连续次数延长间隔：1 天、3 天、7 天、14 天、30 天。 */
const INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;
const DAY = 86_400_000;
const MAX_RECORDS = 500;

function sanitize(v: unknown): DictationRecord | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.unitId !== "string" || typeof r.sid !== "string") return null;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : null);
  const errors = num(r.errors);
  const lastError = num(r.lastError);
  const due = num(r.due);
  const streak = num(r.streak);
  const attempts = num(r.attempts);
  const accuracy = num(r.accuracy);
  if (errors === null || lastError === null || due === null || streak === null || attempts === null || accuracy === null) return null;
  return {
    unitId: r.unitId,
    sid: r.sid,
    errors: Math.round(errors),
    lastError: Math.round(lastError),
    due: Math.round(due),
    streak: Math.round(streak),
    attempts: Math.max(1, Math.round(attempts)),
    accuracy: Math.max(0, Math.min(100, Math.round(accuracy))),
  };
}

type Table = Record<string, DictationRecord>;

function prune(table: Table): Table {
  const keys = Object.keys(table);
  if (keys.length <= MAX_RECORDS) return table;
  keys.sort((a, b) => table[b].lastError - table[a].lastError || table[b].due - table[a].due);
  const kept: Table = {};
  for (const key of keys.slice(0, MAX_RECORDS)) kept[key] = table[key];
  return kept;
}

function read(): Table {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Table = {};
    for (const value of Object.values(parsed)) {
      const rec = sanitize(value);
      if (rec) out[`${rec.unitId}|${rec.sid}`] = rec;
    }
    return prune(out);
  } catch {
    return {};
  }
}

let cache: Table = typeof localStorage !== "undefined" ? read() : {};
let listCache: DictationRecord[] = Object.values(cache);
const subs = new Set<() => void>();

function commit(next: Table) {
  const trimmed = prune(next);
  cache = trimmed;
  listCache = Object.values(trimmed);
  try {
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    /* 浏览器存储不可用时仅保留本次会话 */
  }
  subs.forEach((f) => f());
}

export function getDictations(): DictationRecord[] {
  return listCache;
}

export function recordDictation(unitId: string, sid: string, accuracy: number, now = Date.now()): void {
  const unit = unitId.trim();
  const sentence = sid.trim();
  if (!unit || !sentence) return;
  if (!Number.isFinite(accuracy) || !Number.isFinite(now)) return;
  const pct = Math.max(0, Math.min(100, Math.round(accuracy)));
  const passed = pct >= DICTATION_PASS;
  const key = `${unit}|${sentence}`;
  const prev = cache[key];
  // 首次听写就是对的，无需建立复习记录。
  if (!prev && passed) return;
  const base: DictationRecord = prev ?? {
    unitId: unit,
    sid: sentence,
    errors: 0,
    lastError: 0,
    due: now,
    streak: 0,
    attempts: 0,
    accuracy: pct,
  };
  let next: DictationRecord;
  if (passed) {
    const streak = base.streak + 1;
    const days = INTERVALS_DAYS[Math.min(INTERVALS_DAYS.length - 1, streak - 1)];
    next = { ...base, streak, attempts: base.attempts + 1, accuracy: pct, due: now + days * DAY };
  } else {
    next = {
      ...base,
      errors: base.errors + 1,
      lastError: now,
      due: now,
      streak: 0,
      attempts: base.attempts + 1,
      accuracy: pct,
    };
  }
  commit({ ...cache, [key]: next });
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    cache = read();
    listCache = Object.values(cache);
    subs.forEach((f) => f());
  });
}

export function useDictations(): DictationRecord[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => listCache,
    () => listCache,
  );
}
