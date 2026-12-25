import type { Atlas, WordRef } from "../atlas/types";
import type { Progress, Settings } from "./store";

const DAY = 86_400_000;
export const CEFR_NAMES = ["A1", "A2", "B1", "B2", "C1", "C2"];

/**
 * Difficulty rank 0..5 (A1..C2) for an atlas CEFR index. The atlas scale lists NCE Books 1–4 first
 * (indices 0–3, entry levels A1/A2/B1/B2) and then A1..C2 (indices 4–9) for the IELTS core words.
 */
export const cefrRank = (cefr: number) => (cefr < 4 ? cefr : cefr - 4);

/** 目标分数映射到 CEFR 上限：5.5 及以下到 B1，6–6.5 到 B2，7–7.5 到 C1，8 以上到 C2。 */
export function bandLevel(band: number): number {
  if (band <= 5.5) return 2;
  if (band <= 6.5) return 3;
  if (band <= 7.5) return 4;
  return 5;
}

export interface PlanInfo {
  /** Auto plan active with a valid future exam date. */
  enabled: boolean;
  validDate: boolean;
  expired: boolean;
  levelCap: number;
  daysLeft: number;
  remaining: number;
  /** New words per day in effect today. */
  quota: number;
}

/** Highest CEFR index new words may come from (the band cap applies only while auto-planning). */
export const newWordCap = (s: Settings) => (s.autoPlan ? bandLevel(s.targetBand) : 5);

function eligible(ref: WordRef, p: Progress, s: Settings, cap: number) {
  const rank = cefrRank(ref.cefr);
  return rank >= s.startLevel && rank <= cap && !p.cards[ref.id] && !p.known?.includes(ref.id);
}

export function planInfo(atlas: Atlas, p: Progress, s: Settings, now = Date.now()): PlanInfo {
  const info: PlanInfo = {
    enabled: false,
    validDate: /^\d{4}-\d{2}-\d{2}$/.test(s.examDate),
    expired: false,
    levelCap: bandLevel(s.targetBand),
    daysLeft: 0,
    remaining: 0,
    quota: s.dailyNew,
  };
  if (!s.autoPlan || !info.validDate) return info;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${s.examDate}T00:00:00`).getTime();
  if (!Number.isFinite(target)) return { ...info, validDate: false };
  if (target < today.getTime()) return { ...info, expired: true };
  const daysLeft = Math.max(1, Math.ceil((target - today.getTime()) / DAY));
  let remaining = 0;
  for (const w of atlas.words) if (eligible(w, p, s, info.levelCap)) remaining++;
  return { ...info, enabled: true, daysLeft, remaining, quota: Math.min(200, Math.max(1, Math.ceil(remaining / daysLeft))) };
}

/**
 * New-word candidates for the "difficulty" and "topic" routes: filtered by start level and
 * (when auto-planning) the target band, then ordered by CEFR or interleaved across topics.
 */
export function routeCandidates(atlas: Atlas, p: Progress, s: Settings, count: number, skip: Set<string>): string[] {
  const cap = newWordCap(s);
  const list = atlas.words.filter((w) => eligible(w, p, s, cap) && !skip.has(w.id));
  if (s.route === "topic") {
    const groups = new Map<number, WordRef[]>();
    for (const w of list) {
      const g = groups.get(w.topic);
      if (g) g.push(w);
      else groups.set(w.topic, [w]);
    }
    const out: string[] = [];
    const cursors = [...groups.values()].map((g) => ({ g, i: 0 }));
    while (out.length < count && cursors.some((c) => c.i < c.g.length)) {
      for (const c of cursors) {
        if (c.i < c.g.length && out.length < count) out.push(c.g[c.i++].id);
      }
    }
    return out;
  }
  return list
    .sort((a, b) => cefrRank(a.cefr) - cefrRank(b.cefr) || a.order - b.order)
    .slice(0, count)
    .map((w) => w.id);
}
