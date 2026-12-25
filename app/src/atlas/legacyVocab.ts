import type { CardState } from "../store/srs";
import { sanitizeSettings, store, type DayStat, type Progress, type Settings, type TypingRound } from "../store/store";

/** Progress written by the retired 词光 vocab site (vocab/assets/srs.js). */
const LEGACY_KEY = "nce-vocab-progress-v1";
/** Set once the legacy progress has been merged into this dataset's app progress. */
const MIGRATED_KEY = "nce-atlas:legacy-vocab-migrated";

interface LegacyCard {
  stability?: number;
  difficulty?: number;
  reps?: number;
  lapses?: number;
  last?: number;
  state?: string;
  step?: number;
  due?: number;
  intervalDays?: number;
  elapsed?: number;
}

interface LegacyProgress {
  cards?: Record<string, LegacyCard>;
  bookmarks?: string[];
  mistakes?: string[];
  days?: Record<string, Partial<DayStat>>;
  typing?: Partial<TypingRound & { source: string }>[];
  settings?: Record<string, unknown>;
}

/** Old typing rounds map 1:1 (the old `source` field has no app counterpart and is dropped). */
function typingRounds(p: Progress, legacy: LegacyProgress): TypingRound[] {
  const seen = new Set(p.typing.map((t) => t.at));
  const added: TypingRound[] = [];
  for (const t of legacy.typing ?? []) {
    if (!t || !Number.isFinite(t.at) || seen.has(t.at!)) continue;
    if (t.mode !== "word" && t.mode !== "sentence" && t.mode !== "dictation") continue;
    added.push({
      at: t.at!,
      mode: t.mode,
      items: Math.max(0, Math.round(finite(t.items, 0))),
      wpm: Math.min(400, Math.max(0, Math.round(finite(t.wpm, 0)))),
      accuracy: Math.min(100, Math.max(0, Math.round(finite(t.accuracy, 0)))),
    });
  }
  if (!added.length) return p.typing;
  return [...p.typing, ...added].sort((a, b) => a.at - b.at).slice(-500);
}

/** Old-site study preferences that the app now supports; the old "difficulty" route was its default, so only "topic" is carried. */
function legacySettings(raw: Record<string, unknown> | undefined): Partial<Settings> {
  if (!raw || typeof raw !== "object") return {};
  const clean = sanitizeSettings(raw);
  const out: Partial<Settings> = {};
  if (raw.route === "topic") out.route = "topic";
  if (raw.recallFirst === true) out.recallFirst = true;
  if (raw.imageStyle === "classic") out.imageStyle = "classic";
  if (raw.fontStyle === "sans" || raw.fontStyle === "retro") out.fontStyle = clean.fontStyle;
  if (clean.examDate) out.examDate = clean.examDate;
  if (raw.targetBand !== undefined) out.targetBand = clean.targetBand;
  if (raw.autoPlan === true) out.autoPlan = true;
  return out;
}

const LEGACY_STATE: Record<string, CardState["st"]> = { learning: 1, review: 2, relearning: 3 };

const finite = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

function toCard(c: LegacyCard, now: number): CardState {
  const last = finite(c.last, now);
  return {
    due: finite(c.due, now),
    s: Math.min(36500, Math.max(0.001, finite(c.stability, 0.1))),
    d: Math.min(10, Math.max(1, finite(c.difficulty, 5))),
    el: Math.max(0, Math.round(finite(c.elapsed, 0))),
    sd: Math.max(0, Math.round(finite(c.intervalDays, 0))),
    ls: Math.max(0, Math.round(finite(c.step, 0))),
    reps: Math.max(1, Math.round(finite(c.reps, 1))),
    lapses: Math.max(0, Math.round(finite(c.lapses, 0))),
    st: LEGACY_STATE[c.state ?? ""] ?? 1,
    last,
    seen: last,
  };
}

/** Merge-only: never overwrites anything already recorded in the app, so a repeat run is harmless. */
function merge(p: Progress, legacy: LegacyProgress, ids: Set<string>): Progress {
  const now = Date.now();
  const cards = { ...p.cards };
  for (const [id, card] of Object.entries(legacy.cards ?? {})) {
    if (ids.has(id) && !cards[id] && card && typeof card === "object") cards[id] = toCard(card, now);
  }
  const bookmarks = [...p.bookmarks];
  for (const id of legacy.bookmarks ?? []) if (ids.has(id) && !bookmarks.includes(id)) bookmarks.push(id);
  const mistakes = [...p.mistakes];
  for (const id of legacy.mistakes ?? []) if (ids.has(id) && !mistakes.includes(id)) mistakes.push(id);
  const days = { ...p.days };
  for (const [key, d] of Object.entries(legacy.days ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || days[key] || !d) continue;
    days[key] = { n: finite(d.n, 0), r: finite(d.r, 0), c: finite(d.c, 0), t: finite(d.t, 0) };
  }
  return { ...p, cards, bookmarks, mistakes: mistakes.slice(0, 300), days, typing: typingRounds(p, legacy) };
}

/**
 * Carry the old vocab site's FSRS cards, bookmarks, mistakes and daily stats into the app once the
 * dataset is active. Runs after a short delay so the store's IndexedDB copy is adopted first.
 */
export function scheduleLegacyVocabMigration(datasetId: string, ids: Set<string>) {
  let raw: string | null;
  try {
    if (localStorage.getItem(MIGRATED_KEY) === datasetId) return;
    raw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  let legacy: LegacyProgress;
  try {
    legacy = JSON.parse(raw) as LegacyProgress;
  } catch {
    return;
  }
  if (!legacy || typeof legacy !== "object") return;

  const run = () => {
    if (store.get().progress.datasetId !== datasetId) return;
    store.progress((p) => merge(p, legacy, ids));
    const settings = legacySettings(legacy.settings);
    if (Object.keys(settings).length) store.settings(settings);
    try {
      localStorage.setItem(MIGRATED_KEY, datasetId);
    } catch {
      /* 存储不可用时下次启动再合并；合并只补缺，重复执行无副作用 */
    }
  };
  const unsubscribe = store.subscribe(() => {
    if (store.get().progress.datasetId !== datasetId) return;
    unsubscribe();
    window.setTimeout(run, 1500);
  });
}
