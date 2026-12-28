import { useSyncExternalStore } from "react";
import type { Accent, BookId } from "../atlas/types";
import { updateReaderState } from "../course/readerState";
import { idbAvailable, idbGet, idbPut } from "./idb";
import type { CardState, Grade } from "./srs";

export type QuizKind = "meaning" | "picture" | "listen" | "spell";
export type Step = { id: string; kind: "intro" } | { id: string; kind: QuizKind; retry?: boolean; options?: string[] };

export interface ActiveSession {
  id: string;
  started: number;
  steps: Step[];
  index: number;
  /** First-attempt grade per word; retries never change it. */
  graded: Record<string, Grade>;
  newIds: string[];
  reviewIds: string[];
  /** Answer shown but not yet continued; survives reload without double counting. */
  pending?: { correct: boolean; value: string };
  finished?: number;
}

export interface DayStat {
  n: number; // new words met
  r: number; // graded reviews (first attempts)
  c: number; // correct first attempts
  t: number; // active seconds
}

export interface TypingRound {
  at: number;
  mode: "word" | "sentence" | "dictation";
  items: number;
  wpm: number;
  accuracy: number;
}

export interface RevLogEntry {
  id: string;
  g: Grade;
  at: number;
}

export interface LessonProgress {
  status: "learning" | "done";
  lastAt: number;
  completedAt?: number;
  /** Last played or read sentence index. */
  lineIdx?: number;
  listenCount: number;
  /** Best sentence dictation accuracy (0..100). */
  dictationBest?: number;
}

export const REVLOG_MAX = 5000;

export interface Progress {
  version: 2;
  datasetId: string;
  cards: Record<string, CardState>;
  bookmarks: string[];
  /** Words explicitly marked "already known / mastered" by the learner. */
  known?: string[];
  days: Record<string, DayStat>;
  typing: TypingRound[];
  session: ActiveSession | null;
  /** Rolling list of recent mistakes, newest first. */
  mistakes: string[];
  /** Compact FSRS review log, capped at the latest 5,000 entries. */
  revlog?: RevLogEntry[];
  /** Per-lesson study progress keyed by unit id (e.g. "b1-01", "b2-01"). */
  lessons: Record<string, LessonProgress>;
  /** Completed Modern Family Album USA spoken episode ids -> timestamp. */
  spokenDone?: Record<string, number>;
  /** Most recently studied lesson unit id. */
  lastUnitId?: string;
  /** Words the learner asked to study today ("加入今日学习"), oldest first. */
  queued?: string[];
}

export interface Settings {
  accent: Accent;
  autoplay: boolean;
  dailyNew: number;
  retention: number;
  theme: "system" | "light" | "dark";
  sfx: boolean;
  spell: boolean;
  /** Book level index 0..3 corresponding to Book 1..4. */
  startLevel: number;
  onboarded: boolean;
  dataset: "open" | "private";
  ambience: "off" | "stars" | "rain" | "sea" | "forest" | "fire" | "voyage" | "cafe";
  ambienceVolume: number;
  splash: boolean;
  /** Currently selected NCE book (1..4). */
  activeBook: BookId;
  /** Text display mode inside lesson classroom. */
  lessonView: "both" | "en" | "zh";
  /** Preferred lesson audio playback rate. */
  lessonRate: number;
  /** Master voice audio volume multiplier (0..2, 1 = 100%, up to 200% soft-limited boost). */
  audioVolume: number;
  /** Toggle inline syntactic constituent coloring inside lesson sentences. */
  syntaxColor: boolean;
  /** Order for new words: NCE lesson order, CEFR difficulty, or round-robin by topic. */
  route: "course" | "difficulty" | "topic";
  /** Show a self-recall card before each review quiz. */
  recallFirst: boolean;
  /** "classic" tints illustrations with a warm, print-like filter. */
  imageStyle: "new" | "classic";
  /** Typeface for English words (CJK glyphs keep the serif fallback). */
  fontStyle: "serif" | "sans" | "retro";
  /** Exam plan: YYYY-MM-DD or "" when unset. */
  examDate: string;
  /** IELTS-style target band 4..9 in 0.5 steps; caps new-word CEFR when autoPlan is on. */
  targetBand: number;
  /** Spread the remaining new words evenly until examDate instead of a fixed daily count. */
  autoPlan: boolean;
}

export const defaultSettings: Settings = {
  accent: "uk",
  autoplay: true,
  dailyNew: 10,
  retention: 0.9,
  theme: "dark",
  sfx: true,
  spell: true,
  startLevel: 0,
  onboarded: true,
  dataset: "open",
  ambience: "off",
  ambienceVolume: 0.45,
  splash: false,
  activeBook: 1,
  lessonView: "both",
  lessonRate: 1,
  audioVolume: 1,
  syntaxColor: false,
  route: "course",
  recallFirst: false,
  imageStyle: "new",
  fontStyle: "serif",
  examDate: "",
  targetBand: 6.5,
  autoPlan: false,
};

export const emptyProgress = (datasetId: string): Progress => ({
  version: 2,
  datasetId,
  cards: {},
  bookmarks: [],
  days: {},
  typing: [],
  session: null,
  mistakes: [],
  lessons: {},
});

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const SETTINGS_KEY = "nce-atlas:settings";
const progressKey = (id: string) => `nce-atlas:v1:${id}`;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------- validation (backups and stored data are untrusted) ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, lo = -Infinity, hi = Infinity) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function validCard(v: unknown): v is CardState {
  return (
    isObj(v) &&
    num(v.due, 0) &&
    num(v.s, 0) &&
    num(v.d, 0, 11) &&
    num(v.el, 0) &&
    num(v.sd, 0) &&
    num(v.ls, 0) &&
    num(v.reps, 0) &&
    num(v.lapses, 0) &&
    [0, 1, 2, 3].includes(v.st as number) &&
    (v.last === undefined || num(v.last, 0)) &&
    num(v.seen, 0)
  );
}

function validLessonProgress(v: unknown): v is LessonProgress {
  return (
    isObj(v) &&
    (v.status === "learning" || v.status === "done") &&
    num(v.lastAt, 0) &&
    (v.completedAt === undefined || num(v.completedAt, 0)) &&
    (v.lineIdx === undefined || num(v.lineIdx, 0, 10000)) &&
    num(v.listenCount, 0, 100000) &&
    (v.dictationBest === undefined || num(v.dictationBest, 0, 100))
  );
}

export function sanitizeProgress(v: unknown, datasetId: string): Progress {
  const out = emptyProgress(datasetId);
  if (!isObj(v) || v.version !== 2) return out;
  if (isObj(v.cards)) for (const [k, c] of Object.entries(v.cards)) if (validCard(c)) out.cards[k] = c;
  if (Array.isArray(v.bookmarks)) out.bookmarks = v.bookmarks.filter((x): x is string => typeof x === "string").slice(0, 20000);
  if (Array.isArray(v.known)) {
    const cleanKnown = [...new Set(v.known.filter((x): x is string => typeof x === "string"))].slice(0, 20000);
    if (cleanKnown.length) out.known = cleanKnown;
  }
  if (Array.isArray(v.mistakes)) out.mistakes = v.mistakes.filter((x): x is string => typeof x === "string").slice(0, 300);
  if (Array.isArray(v.revlog)) {
    const cleanRevlog = v.revlog
      .filter((r): r is RevLogEntry => isObj(r) && typeof r.id === "string" && [1, 2, 3, 4].includes(r.g as number) && num(r.at, 0))
      .slice(-REVLOG_MAX);
    if (cleanRevlog.length) out.revlog = cleanRevlog;
  }
  if (isObj(v.days))
    for (const [k, d] of Object.entries(v.days))
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isObj(d) && num(d.n, 0) && num(d.r, 0) && num(d.c, 0) && num(d.t, 0))
        out.days[k] = { n: d.n as number, r: d.r as number, c: d.c as number, t: d.t as number };
  if (Array.isArray(v.typing))
    out.typing = v.typing
      .filter(
        (t): t is TypingRound =>
          isObj(t) && num(t.at, 0) && ["word", "sentence", "dictation"].includes(t.mode as string) && num(t.items, 0) && num(t.wpm, 0, 400) && num(t.accuracy, 0, 100),
      )
      .slice(-500);
  if (isObj(v.lessons)) {
    for (const [k, lp] of Object.entries(v.lessons)) {
      if (typeof k === "string" && k.length > 0 && k.length <= 40 && validLessonProgress(lp)) {
        const clean: LessonProgress = {
          status: lp.status,
          lastAt: lp.lastAt,
          listenCount: Math.round(lp.listenCount),
        };
        if (lp.completedAt !== undefined) clean.completedAt = lp.completedAt;
        if (lp.lineIdx !== undefined) clean.lineIdx = Math.round(lp.lineIdx);
        if (lp.dictationBest !== undefined) clean.dictationBest = Math.round(lp.dictationBest);
        out.lessons[k] = clean;
      }
    }
  }
  if (isObj(v.spokenDone)) {
    const cleanSpoken: Record<string, number> = {};
    for (const [k, ts] of Object.entries(v.spokenDone)) {
      if (typeof k === "string" && k.length > 0 && k.length <= 40 && num(ts, 0)) cleanSpoken[k] = ts as number;
    }
    if (Object.keys(cleanSpoken).length) out.spokenDone = cleanSpoken;
  }
  if (typeof v.lastUnitId === "string" && v.lastUnitId.length > 0 && v.lastUnitId.length <= 40) {
    out.lastUnitId = v.lastUnitId;
  }
  if (Array.isArray(v.queued)) {
    const cleanQueued = [...new Set(v.queued.filter((x): x is string => typeof x === "string"))].slice(0, 500);
    if (cleanQueued.length) out.queued = cleanQueued;
  }
  const s = v.session;
  if (isObj(s) && typeof s.id === "string" && num(s.started, 0) && Array.isArray(s.steps) && num(s.index, 0) && isObj(s.graded) && Array.isArray(s.newIds) && Array.isArray(s.reviewIds))
    out.session = s as unknown as ActiveSession;
  return out;
}

export function sanitizeSettings(v: unknown): Settings {
  const s = { ...defaultSettings };
  if (!isObj(v)) return s;
  if (v.accent === "uk" || v.accent === "us") s.accent = v.accent;
  if (typeof v.autoplay === "boolean") s.autoplay = v.autoplay;
  if (num(v.dailyNew, 0, 100)) s.dailyNew = Math.round(v.dailyNew as number);
  if (num(v.retention, 0.7, 0.97)) s.retention = v.retention as number;
  if (v.theme === "system" || v.theme === "light" || v.theme === "dark") s.theme = v.theme;
  if (typeof v.sfx === "boolean") s.sfx = v.sfx;
  if (typeof v.spell === "boolean") s.spell = v.spell;
  if (num(v.startLevel, 0, 3)) s.startLevel = Math.round(v.startLevel as number);
  if (typeof v.onboarded === "boolean") s.onboarded = v.onboarded;
  if (v.dataset === "open" || v.dataset === "private") s.dataset = v.dataset;
  if (["off", "stars", "rain", "sea", "forest", "fire", "voyage", "cafe"].includes(v.ambience as string)) s.ambience = v.ambience as Settings["ambience"];
  if (num(v.ambienceVolume, 0, 1)) s.ambienceVolume = v.ambienceVolume as number;
  if (typeof v.splash === "boolean") s.splash = v.splash;
  if (Number.isInteger(v.activeBook) && (v.activeBook as number) >= 1 && (v.activeBook as number) <= 10) s.activeBook = v.activeBook as number;
  if (v.lessonView === "both" || v.lessonView === "en" || v.lessonView === "zh") s.lessonView = v.lessonView;
  if (num(v.lessonRate, 0.5, 2)) s.lessonRate = Math.round((v.lessonRate as number) * 100) / 100;
  if (num(v.audioVolume, 0, 2)) s.audioVolume = Math.round((v.audioVolume as number) * 100) / 100;
  if (typeof v.syntaxColor === "boolean") s.syntaxColor = v.syntaxColor;
  if (v.route === "course" || v.route === "difficulty" || v.route === "topic") s.route = v.route;
  if (typeof v.recallFirst === "boolean") s.recallFirst = v.recallFirst;
  if (v.imageStyle === "new" || v.imageStyle === "classic") s.imageStyle = v.imageStyle;
  if (v.fontStyle === "serif" || v.fontStyle === "sans" || v.fontStyle === "retro") s.fontStyle = v.fontStyle;
  if (typeof v.examDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.examDate)) s.examDate = v.examDate;
  if (num(v.targetBand, 4, 9)) s.targetBand = Math.round((v.targetBand as number) * 2) / 2;
  if (typeof v.autoPlan === "boolean") s.autoPlan = v.autoPlan;
  return s;
}

/* ---------- store ---------- */

interface State {
  progress: Progress;
  settings: Settings;
  saveError: boolean;
}

let state: State = {
  progress: emptyProgress("nce-atlas"),
  settings: sanitizeSettings(read(SETTINGS_KEY)),
  saveError: false,
};
const listeners = new Set<() => void>();
let saveTimer: number | undefined;
/** Only write when this tab changed something, so idle tabs never clobber newer data. */
let dirty = false;
/** Progress is written only after it has been read from storage for this dataset. */
let loadedId: string | null = null;
/** Monotonic mutation counter so stale async IDB reads/writes never clobber newer state. */
let writeGen = 0;

function progressScore(p: Progress): { ts: number; size: number } {
  let ts = p.session ? (p.session.finished ?? p.session.started) : 0;
  let reps = 0;
  const cards = Object.values(p.cards);
  for (const c of cards) {
    const t = Math.max(c.seen, c.last ?? 0);
    if (t > ts) ts = t;
    reps += c.reps;
  }
  const lessons = Object.values(p.lessons);
  let lessonScore = 0;
  for (const l of lessons) {
    const t = Math.max(l.lastAt, l.completedAt ?? 0);
    if (t > ts) ts = t;
    lessonScore += l.listenCount + (l.status === "done" ? 1 : 0);
  }
  if (p.revlog?.length) {
    const lastRev = p.revlog[p.revlog.length - 1].at;
    if (lastRev > ts) ts = lastRev;
  }
  if (p.typing.length) {
    const lastType = p.typing[p.typing.length - 1].at;
    if (lastType > ts) ts = lastType;
  }
  let dayTotal = 0;
  for (const d of Object.values(p.days)) dayTotal += d.n + d.r + d.t;
  const size =
    cards.length +
    reps +
    lessons.length +
    lessonScore +
    p.bookmarks.length +
    (p.known?.length ?? 0) +
    (p.revlog?.length ?? 0) +
    p.typing.length +
    dayTotal;
  return { ts, size };
}

function shouldAdoptIdb(idb: Progress, local: Progress): boolean {
  const a = progressScore(idb);
  const b = progressScore(local);
  if (a.ts !== b.ts) return a.ts > b.ts;
  return a.size > b.size;
}

function emit() {
  listeners.forEach((l) => l());
}

function scheduleSave() {
  dirty = true;
  if (typeof window === "undefined") return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flush, 250);
}

export function flush() {
  if (typeof window !== "undefined") window.clearTimeout(saveTimer);
  if (!dirty) return;
  const needsProgress = loadedId === state.progress.datasetId;
  const pKey = progressKey(state.progress.datasetId);
  const progressSnapshot = state.progress;
  const settingsSnapshot = state.settings;
  const progressLsOk = !needsProgress || write(pKey, progressSnapshot);
  const settingsLsOk = write(SETTINGS_KEY, settingsSnapshot);
  const hasIdb = idbAvailable();

  if (hasIdb && (needsProgress || !settingsLsOk)) {
    const gen = writeGen;
    const pWrite = needsProgress ? idbPut(pKey, progressSnapshot) : Promise.resolve(true);
    const sWrite = settingsLsOk ? Promise.resolve(true) : idbPut(SETTINGS_KEY, settingsSnapshot);
    void Promise.all([pWrite, sWrite]).then(([pOk, sOk]) => {
      if (gen !== writeGen) return;
      if (!progressLsOk || !settingsLsOk) {
        const idbOk = (progressLsOk || pOk) && (settingsLsOk || sOk);
        if (idbOk) {
          dirty = false;
          if (state.saveError) {
            state = { ...state, saveError: false };
            emit();
          }
        } else {
          dirty = true;
          if (!state.saveError) {
            state = { ...state, saveError: true };
            emit();
          }
        }
      }
    });
  }

  // If localStorage succeeded, we are clean immediately.
  // If localStorage threw (e.g. QuotaExceededError on shared origin) while IndexedDB is available,
  // rely on the async IDB write without flashing a save error; if IDB also fails, the promise
  // callback above re-marks dirty and saveError for retry.
  const lsOk = progressLsOk && settingsLsOk;
  const ok = lsOk || hasIdb;
  dirty = !ok; // keep the change pending so a later flush retries after a transient failure (e.g. quota)
  if (ok === state.saveError) {
    state = { ...state, saveError: !ok };
    emit();
  }
}

/** Another tab saved: adopt its data instead of keeping a stale copy. */
export function onExternalStorage(key: string | null, newValue: string | null) {
  if (!newValue) return;
  // Never overwrite an unsaved change this tab made.
  if (dirty) return;
  try {
    if (key === SETTINGS_KEY) state = { ...state, settings: sanitizeSettings(JSON.parse(newValue)) };
    else if (key === progressKey(state.progress.datasetId)) state = { ...state, progress: sanitizeProgress(JSON.parse(newValue), state.progress.datasetId) };
    else return;
    writeGen++;
    emit();
  } catch {
    /* ignore malformed writes */
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  window.addEventListener("storage", (e) => onExternalStorage(e.key, e.newValue));
}

export const store = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  useDataset(datasetId: string) {
    flush();
    writeGen++;
    const key = progressKey(datasetId);
    state = { ...state, progress: sanitizeProgress(read(key), datasetId) };
    loadedId = datasetId;
    emit();
    if (idbAvailable()) {
      const gen = writeGen;
      void idbGet<unknown>(key).then((raw) => {
        if (raw == null || gen !== writeGen || dirty || loadedId !== datasetId) return;
        const fromIdb = sanitizeProgress(raw, datasetId);
        if (shouldAdoptIdb(fromIdb, state.progress)) {
          state = { ...state, progress: fromIdb };
          emit();
        }
      });
    }
  },
  progress(fn: (p: Progress) => Progress) {
    writeGen++;
    state = { ...state, progress: fn(state.progress) };
    emit();
    scheduleSave();
  },
  settings(patch: Partial<Settings>) {
    writeGen++;
    state = { ...state, settings: { ...state.settings, ...patch } };
    emit();
    scheduleSave();
  },
};

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(state), () => select(state));
}

export function bumpDay(p: Progress, patch: Partial<DayStat>): Progress {
  const k = dayKey();
  const d = p.days[k] ?? { n: 0, r: 0, c: 0, t: 0 };
  return {
    ...p,
    days: {
      ...p.days,
      [k]: { n: d.n + (patch.n ?? 0), r: d.r + (patch.r ?? 0), c: d.c + (patch.c ?? 0), t: d.t + (patch.t ?? 0) },
    },
  };
}

export function toggleBookmark(id: string) {
  store.progress((p) => ({
    ...p,
    bookmarks: p.bookmarks.includes(id) ? p.bookmarks.filter((x) => x !== id) : [id, ...p.bookmarks],
  }));
}

export function isKnown(p: Progress, id: string) {
  return !!p.known?.includes(id);
}

export function toggleKnown(id: string) {
  store.progress((p) => {
    const cur = p.known ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
    const out: Progress = { ...p, mistakes: p.mistakes.filter((x) => x !== id) };
    if (next.length) out.known = next;
    else delete out.known;
    return out;
  });
}

/** 加入今日学习: only unseen words or cards already due can be queued. Returns false when nothing changed. */
export function queueWord(id: string, now = Date.now()): boolean {
  const p = state.progress;
  const card = p.cards[id];
  if ((card && card.due > now) || p.queued?.includes(id)) return false;
  // Due cards are already in today's reviews; the queue only needs unseen words.
  if (!card) store.progress((q) => ({ ...q, queued: [...(q.queued ?? []).filter((x) => !q.cards[x]), id] }));
  return true;
}

/** 重置本词进度: forget the card and drop it from the queue and the mistake list. */
export function resetWord(id: string) {
  store.progress((p) => {
    const cards = { ...p.cards };
    delete cards[id];
    const out: Progress = { ...p, cards, mistakes: p.mistakes.filter((x) => x !== id) };
    const queued = (p.queued ?? []).filter((x) => x !== id);
    if (queued.length) out.queued = queued;
    else delete out.queued;
    return out;
  });
}
export function clearKnown() {
  store.progress((p) => {
    const out: Progress = { ...p };
    delete out.known;
    return out;
  });
}

/* ---------- Modern Family Album USA spoken progress ---------- */

export function toggleSpokenDone(epId: string, done?: boolean) {
  store.progress((p) => {
    const cur = { ...(p.spokenDone ?? {}) };
    const nextDone = done ?? !cur[epId];
    if (nextDone) cur[epId] = Date.now();
    else delete cur[epId];
    const out: Progress = { ...p };
    if (Object.keys(cur).length) out.spokenDone = cur;
    else delete out.spokenDone;
    return out;
  });
}

/* ---------- NCE lesson progress ---------- */

export function getLessonProgress(p: Progress, unitId: string): LessonProgress | undefined {
  return p.lessons[unitId];
}

export function touchLesson(unitId: string, patch?: Partial<LessonProgress>) {
  store.progress((p) => {
    const now = Date.now();
    const prev = p.lessons[unitId];
    const status = patch?.status ?? prev?.status ?? "learning";
    const listenCount = patch?.listenCount !== undefined ? Math.max(0, Math.round(patch.listenCount)) : (prev?.listenCount ?? 0);
    const nextLesson: LessonProgress = {
      status,
      lastAt: patch?.lastAt ?? now,
      listenCount,
    };
    if (status === "done") {
      nextLesson.completedAt = patch?.completedAt ?? prev?.completedAt ?? now;
    }
    const lineIdx = patch?.lineIdx ?? prev?.lineIdx;
    if (lineIdx !== undefined && Number.isFinite(lineIdx) && lineIdx >= 0) {
      nextLesson.lineIdx = Math.round(lineIdx);
    }
    if (patch?.dictationBest !== undefined && Number.isFinite(patch.dictationBest)) {
      const clamped = Math.max(0, Math.min(100, Math.round(patch.dictationBest)));
      nextLesson.dictationBest = Math.max(prev?.dictationBest ?? 0, clamped);
    } else if (prev?.dictationBest !== undefined) {
      nextLesson.dictationBest = prev.dictationBest;
    }

    let next: Progress = {
      ...p,
      lastUnitId: unitId,
      lessons: { ...p.lessons, [unitId]: nextLesson },
    };

    const listenedMore = listenCount > (prev?.listenCount ?? 0);
    const completedNow = status === "done" && prev?.status !== "done";
    if (listenedMore || completedNow) {
      next = bumpDay(next, { r: 1, c: 1, t: listenedMore ? 60 : 30 });
    } else if (!prev) {
      next = bumpDay(next, { t: 15 });
    } else if (patch?.lineIdx !== undefined && patch.lineIdx !== prev.lineIdx) {
      next = bumpDay(next, { t: 5 });
    }
    return next;
  });
}

export function toggleLessonDone(unitId: string) {
  store.progress((p) => {
    const now = Date.now();
    const prev = p.lessons[unitId];
    const done = prev?.status !== "done";
    const nextLesson: LessonProgress = {
      status: done ? "done" : "learning",
      lastAt: now,
      listenCount: prev?.listenCount ?? 0,
    };
    if (done) nextLesson.completedAt = now;
    if (prev?.lineIdx !== undefined) nextLesson.lineIdx = prev.lineIdx;
    if (prev?.dictationBest !== undefined) nextLesson.dictationBest = prev.dictationBest;

    let next: Progress = {
      ...p,
      lastUnitId: unitId,
      lessons: { ...p.lessons, [unitId]: nextLesson },
    };
    if (done) next = bumpDay(next, { r: 1, c: 1, t: 30 });
    return next;
  });
}

export function recordLessonDictation(unitId: string, accuracy: number) {
  const clamped = Math.max(0, Math.min(100, Math.round(accuracy)));
  store.progress((p) => {
    const now = Date.now();
    const prev = p.lessons[unitId];
    const nextLesson: LessonProgress = {
      status: prev?.status ?? "learning",
      lastAt: now,
      listenCount: prev?.listenCount ?? 0,
      dictationBest: Math.max(prev?.dictationBest ?? 0, clamped),
    };
    if (prev?.completedAt !== undefined && nextLesson.status === "done") nextLesson.completedAt = prev.completedAt;
    if (prev?.lineIdx !== undefined) nextLesson.lineIdx = prev.lineIdx;

    let next: Progress = {
      ...p,
      lastUnitId: unitId,
      lessons: { ...p.lessons, [unitId]: nextLesson },
    };
    next = bumpDay(next, { r: 1, c: clamped >= 80 ? 1 : 0, t: 45 });
    return next;
  });
}

/* ---------- backup ---------- */

export function exportBackup() {
  flush();
  const { progress, settings } = state;
  return JSON.stringify(
    { app: "nce-atlas", version: 2, exported: new Date().toISOString(), progress: { ...progress, session: null }, settings },
    null,
    1,
  );
}

function markDirty() {
  writeGen++;
  dirty = true;
}

export function importBackup(text: string): { ok: true; cards: number } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "文件不是有效的 JSON。" };
  }
  if (!isObj(data) || (data.app !== "nce-atlas" && data.app !== "word-atlas") || data.version !== 2 || !isObj(data.progress))
    return { ok: false, error: "这不是言洲的学习备份。" };
  const id = state.progress.datasetId;
  if (data.app === "nce-atlas" && typeof data.progress.datasetId === "string" && data.progress.datasetId !== id)
    return { ok: false, error: "备份来自另一个词库，请先切换到对应词库。" };
  // Reject an unsupported inner version instead of letting sanitizeProgress empty it and overwrite real cards.
  if (data.progress.version !== 2) return { ok: false, error: "备份的数据版本不受支持，未做改动。" };
  const progress = sanitizeProgress({ ...data.progress, session: null }, id);
  state = { ...state, progress, settings: { ...sanitizeSettings(data.settings), onboarded: true } };
  emit();
  markDirty();
  flush();
  return { ok: true, cards: Object.keys(progress.cards).length };
}

export function resetProgress() {
  state = { ...state, progress: emptyProgress(state.progress.datasetId) };
  updateReaderState((s) => {
    delete s.nceCompleted;
    delete s.jpCompleted;
  });
  emit();
  markDirty();
  flush();
}
