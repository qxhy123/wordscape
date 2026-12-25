// 间隔复习与学习统计（与原 japanese/vocab/assets/app.js 的计算保持一致）。
import { LEVELS } from "./data";
import type { CardStatus, VocabCard, VocabStoreState } from "./types";

export function todayISO(date = new Date()): string {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return todayISO(date);
}

export function dateLabel(iso: string | null | undefined): string {
  if (!iso) return "未学习";
  const today = todayISO();
  if (iso === today) return "今天";
  if (iso === addDays(today, 1)) return "明天";
  const date = new Date(`${iso}T12:00:00`);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

const levelIndex = (id: string) => {
  const prefix = id.slice(0, 2).toUpperCase();
  const i = (LEVELS as string[]).indexOf(prefix);
  return i < 0 ? LEVELS.length : i;
};

export function isMastered(card: VocabCard | null | undefined): boolean {
  return Boolean(card && card.interval >= 21 && card.reps >= 3);
}

export function wordStatus(card: VocabCard | null | undefined): CardStatus {
  if (!card || !card.introduced) return "new";
  if (isMastered(card)) return "mastered";
  if (card.saved) return "saved";
  return "learning";
}

export function statusText(status: CardStatus): string {
  return { new: "未学习", learning: "学习中", mastered: "已掌握", saved: "已收藏" }[status] || "未学习";
}

export function learnedCount(state: VocabStoreState): number {
  return Object.values(state.cards).filter((card) => card.introduced).length;
}

export function masteredCount(state: VocabStoreState): number {
  return Object.values(state.cards).filter((card) => isMastered(card)).length;
}

export function introducedToday(state: VocabStoreState): number {
  const today = todayISO();
  return Object.values(state.cards).filter((card) => card.introduced === today).length;
}

export function dueWords(state: VocabStoreState): VocabCard[] {
  const today = todayISO();
  return Object.values(state.cards)
    .filter((card) => card.introduced && card.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || levelIndex(a.id) - levelIndex(b.id));
}

export function accuracy(state: VocabStoreState): number {
  let correct = 0;
  let total = 0;
  for (const card of Object.values(state.cards)) {
    correct += card.correct || 0;
    total += (card.correct || 0) + (card.wrong || 0);
  }
  return total ? Math.round((correct / total) * 100) : 0;
}

export function firstTryAccuracy(state: VocabStoreState): number | null {
  let correct = 0;
  let total = 0;
  for (const day of Object.values(state.history)) {
    correct += Number(day.firstCorrect) || 0;
    total += Number(day.firstTotal) || 0;
  }
  return total ? Math.round((correct / total) * 100) : null;
}

export function familiarityAccuracy(state: VocabStoreState): number {
  let familiar = 0;
  let learned = 0;
  for (const card of Object.values(state.cards)) {
    if (!card.introduced) continue;
    learned += 1;
    if ((Number(card.interval) || 0) >= 7) familiar += 1;
  }
  return learned ? Math.round((familiar / learned) * 100) : 0;
}

export function studyMinutes(state: VocabStoreState): number {
  const seconds = Object.values(state.history).reduce((sum, day) => sum + (Number(day.seconds) || 0), 0);
  return Math.floor(seconds / 60);
}

export function reviewsTotal(state: VocabStoreState): number {
  return Object.values(state.history).reduce((sum, day) => sum + (day.reviews || 0), 0);
}

export function streakDays(state: VocabStoreState): number {
  let cursor = todayISO();
  if (!state.history[cursor] || !state.history[cursor].reviews) cursor = addDays(cursor, -1);
  let days = 0;
  while (state.history[cursor] && state.history[cursor].reviews > 0) {
    days += 1;
    cursor = addDays(cursor, -1);
  }
  return days;
}

export interface PlanInfo {
  active: boolean;
  target: string;
  date: string;
  days: number;
  remaining: number;
  quota: number;
  reason: "off" | "missing" | "expired" | "active";
}

function introducedByLevel(state: VocabStoreState): Record<string, number> {
  const byLevel: Record<string, number> = {};
  for (const card of Object.values(state.cards)) {
    if (!card.introduced) continue;
    const level = card.id.slice(0, 2).toUpperCase();
    byLevel[level] = (byLevel[level] || 0) + 1;
  }
  return byLevel;
}

export function planInfo(state: VocabStoreState, counts: Record<string, number>): PlanInfo {
  const s = state.settings;
  const target = (LEVELS as string[]).includes(s.targetLevel) ? s.targetLevel : "";
  const date = s.targetDate || "";
  const base: PlanInfo = { active: false, target, date, days: 0, remaining: 0, quota: 0, reason: "off" };
  if (!s.autoPlan) return base;
  if (!target || !date) return { ...base, reason: "missing" };
  const today = todayISO();
  const daysUntil = Math.round((new Date(`${date}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000);
  if (daysUntil < 0) return { ...base, reason: "expired" };
  const days = daysUntil + 1;
  const start = (LEVELS as string[]).indexOf(s.level);
  const end = (LEVELS as string[]).indexOf(target);
  const levels = start <= end ? LEVELS.slice(start, end + 1) : [target as (typeof LEVELS)[number]];
  const introduced = introducedByLevel(state);
  const remaining = levels.reduce(
    (sum, level) => sum + Math.max(0, (counts[level] || 0) - (introduced[level] || 0)),
    0,
  );
  const quota = remaining ? Math.max(1, Math.min(200, Math.ceil(remaining / days))) : 0;
  return { ...base, active: true, days, remaining, quota, reason: "active" };
}

export function effectiveNewPerDay(state: VocabStoreState, counts: Record<string, number>): number {
  const plan = planInfo(state, counts);
  if (plan.active) return plan.quota;
  return Math.max(1, Math.min(200, Math.round(Number(state.settings.newPerDay) || 10)));
}

export function planNote(state: VocabStoreState, counts: Record<string, number>): string {
  const plan = planInfo(state, counts);
  if (!state.settings.autoPlan) return "关闭时按固定每日新词安排；打开后按目标日期自动折算。";
  if (plan.reason === "missing") return "选择目标级别和目标日期后，才会自动折算。";
  if (plan.reason === "expired") return "目标日期已过，自动计划暂不生效。";
  if (!plan.remaining) return "目标范围内的词已全部开始，不再安排新词。";
  return `剩余 ${plan.remaining} 个词 · 还剩 ${plan.days} 天 · 每天约 ${plan.quota} 个。`;
}

export function weekData(state: VocabStoreState) {
  const today = new Date();
  const days: { key: string; reviews: number; label: string; today: boolean }[] = [];
  let max = 1;
  for (let index = 6; index >= 0; index -= 1) {
    const date = new Date(today);
    date.setDate(date.getDate() - index);
    const key = todayISO(date);
    const reviews = state.history[key]?.reviews || 0;
    max = Math.max(max, reviews);
    days.push({ key, reviews, label: "日一二三四五六"[date.getDay()], today: index === 0 });
  }
  return { days, max };
}

export function heatmapData(state: VocabStoreState): { key: string; count: number; level: string }[] {
  const days: { key: string; count: number }[] = [];
  for (let index = 139; index >= 0; index -= 1) {
    const key = addDays(todayISO(), -index);
    days.push({ key, count: state.history[key]?.reviews || 0 });
  }
  const max = Math.max(1, ...days.map((day) => day.count));
  return days.map((day) => ({
    ...day,
    level:
      day.count === 0 ? "" : day.count / max > 0.72 ? "l4" : day.count / max > 0.45 ? "l3" : day.count / max > 0.2 ? "l2" : "l1",
  }));
}
