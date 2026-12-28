// 移植自原 home.js 的 collectStats：跨模块读取本机学习记录（工坊、难句收藏、旧版词光/日语词汇、造句草稿、口语剧）。
// 只读旧 localStorage 键；言洲 App 自己的进度由 store/readerState 负责。
import { JP_KEYS, readerState, todayStr, type ReaderState } from "../course/readerState";
import { readLegacyJson } from "./legacy";

export const NCE_VOLUMES = [1, 2, 3, 4] as const;

interface LegacyCard {
  /** 词光为毫秒时间戳；日语词汇为 YYYY-MM-DD。 */
  due?: number | string;
  state?: number;
  stability?: number;
  interval?: number;
}
interface VocabStore {
  cards?: Record<string, LegacyCard>;
  queued?: unknown[];
  days?: Record<string, { n?: number; r?: number }>;
  daily?: { streak?: number };
  history?: Record<string, { reviews?: number }>;
}
interface WorkshopLesson {
  completed?: Record<string, unknown>;
  review?: { due?: string };
}
interface WorkshopStore {
  lessons?: Record<string, WorkshopLesson>;
}
export interface DraftEntry {
  sentences?: string[];
  transfer?: string;
}

export interface HubStats {
  vocab: { learned: number; mastered: number; due: number; queued: number; streak: number; readCount: number };
  jpVocab: { learned: number; mastered: number; due: number };
  workshop: { due: number; touched: number; byBook: Record<number, { due: number; done: number }>; firstDue: number | null };
  nce: {
    done: number;
    drafts: number;
    byBook: Record<number, { done: number; written: number }>;
    bookmarks: number;
    bookmarksDue: number;
  };
  jp: {
    kana: number;
    kanji: number;
    done: number;
    drafts: number;
    byBook: Record<string, { done: number; written: number; wsDone: number; wsDue: number }>;
    bookmarks: number;
    bookmarksDue: number;
  };
  spokenDone: number;
  lastNce?: { book: number; lessonId: string; label?: string; title?: string; at?: number };
  lastJp?: { bookId: string; lessonId: string; label?: string; title?: string; at?: number };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export interface CompletedLesson {
  lang: "en" | "ja";
  book: string;
  lessonId: string;
  at: number;
}

/** 投影 reader 中的课文完成记录：按 book + lessonId 去重，同一课保留较新的真实完成时间。 */
export function completedLessons(reader: ReaderState): CompletedLesson[] {
  const out: CompletedLesson[] = [];
  const index = new Map<string, number>();
  const add = (lang: "en" | "ja", table: Record<string, Record<string, number>> | undefined) => {
    if (!table) return;
    for (const [book, lessons] of Object.entries(table)) {
      if (!lessons || typeof lessons !== "object") continue;
      for (const [lessonId, raw] of Object.entries(lessons)) {
        if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) continue;
        const at = raw;
        const key = `${book}|${lessonId}`;
        const i = index.get(key);
        if (i === undefined) {
          index.set(key, out.length);
          out.push({ lang, book, lessonId, at });
        } else if (at > out[i].at) {
          out[i] = { lang, book, lessonId, at };
        }
      }
    }
  };
  add("en", reader.nceCompleted);
  add("ja", reader.jpCompleted);
  return out;
}

function countDrafts(raw: unknown): number {
  if (!Array.isArray(raw)) return 0;
  let n = 0;
  for (const entry of raw) {
    if (!Array.isArray(entry)) continue;
    const body = entry[1] as DraftEntry | undefined;
    if (body?.sentences?.some((t) => typeof t === "string" && t.trim()) || body?.transfer?.trim()) n++;
  }
  return n;
}

function workshopOf(key: string): { due: number; done: number } {
  const ws = readLegacyJson<WorkshopStore>(key, {});
  const lessons = Object.values(ws.lessons || {});
  const today = todayStr();
  return {
    due: lessons.filter((l) => l?.review?.due && l.review.due <= today).length,
    done: lessons.filter((l) => Object.values(l?.completed || {}).some(Boolean)).length,
  };
}

/** 汇总口径：投影 reader 中的完成记录（0 表示已完成但日期未知），排除其他无效值。 */
function countCompletedByBook(reader: ReaderState): Map<string, { en: number; ja: number }> {
  const counts = new Map<string, { en: number; ja: number }>();
  const seen = new Set<string>();
  const add = (lang: "en" | "ja", table: Record<string, Record<string, number>> | undefined) => {
    if (!table || typeof table !== "object") return;
    for (const [book, lessons] of Object.entries(table)) {
      if (!lessons || typeof lessons !== "object") continue;
      for (const [lessonId, raw] of Object.entries(lessons)) {
        if (raw !== 0 && !(typeof raw === "number" && Number.isFinite(raw) && raw > 0)) continue;
        const key = `${lang}|${book}|${lessonId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const bucketKey = `${lang}|${book}`;
        const bucket = counts.get(bucketKey) ?? { en: 0, ja: 0 };
        bucket[lang] += 1;
        counts.set(bucketKey, bucket);
      }
    }
  };
  add("en", reader.nceCompleted);
  add("ja", reader.jpCompleted);
  return counts;
}

export function collectHubStats(reader: ReaderState = readerState()): HubStats {
  const now = Date.now();
  const today = todayStr();
  const completedByBook = countCompletedByBook(reader);

  // 旧版词光（雅思词汇）进度
  const vocab = readLegacyJson<VocabStore>("nce-vocab-progress-v1", {});
  const vocabCards = Object.values(vocab.cards || {});
  const vocabRead = readLegacyJson<{ read?: Record<string, unknown> }>("nce-vocab-read-v1", {});
  const jpVocab = readLegacyJson<VocabStore>("nce-jp-vocab-v1", {});
  const jpCards = Object.values(jpVocab.cards || {});
  const kana = readLegacyJson<{ items?: Record<string, unknown> }>("jp-kana-progress-v1", {});
  const kanji = readLegacyJson<{ words?: Record<string, unknown> }>("jp-kanji-progress-v1", {});
  const spoken = readLegacyJson<{ episodes?: Record<string, { done?: boolean }> }>("nce-spoken-v1", {});
  const spokenDone = Object.values(spoken.episodes || {}).filter((e) => e?.done).length;

  const owned = (c: LegacyCard) => (c.state === 2 && num(c.stability) >= 21) || num(c.interval) >= 21;
  const isDue = (c: LegacyCard) =>
    typeof c.due === "string" ? Boolean(c.due) && c.due <= today : typeof c.due === "number" && c.due <= now;

  const workshopByBook: Record<number, { due: number; done: number }> = {};
  const nceByBook: Record<number, { done: number; written: number }> = {};
  let workshopDue = 0;
  let workshopTouched = 0;
  let firstDue: number | null = null;
  let nceDone = 0;
  let nceDrafts = 0;
  for (const vol of NCE_VOLUMES) {
    const ws = workshopOf(`nce-workshop-v1-book-${vol}`);
    workshopByBook[vol] = ws;
    workshopDue += ws.due;
    workshopTouched += ws.done;
    if (ws.due > 0 && firstDue === null) firstDue = vol;
    const done = completedByBook.get(`en|${vol}`)?.en ?? 0;
    const written = countDrafts(readLegacyJson<unknown>(`nce-production-v1-book-${vol}`, []));
    nceByBook[vol] = { done, written };
    nceDone += done;
    nceDrafts += written;
  }

  const jpByBook: HubStats["jp"]["byBook"] = {};
  let jpDone = 0;
  let jpDrafts = 0;
  for (const id of JP_KEYS) {
    const done = completedByBook.get(`ja|${id}`)?.ja ?? 0;
    const written = countDrafts(readLegacyJson<unknown>(`jp-production-v1-book-${id}`, []));
    const ws = workshopOf(`jp-workshop-v1-book-${id}`);
    jpByBook[id] = { done, written, wsDone: ws.done, wsDue: ws.due };
    jpDone += done;
    jpDrafts += written;
  }

  const nceBookmarks = Array.isArray(reader.nceBookmarks) ? reader.nceBookmarks : [];
  const jpBookmarks = Array.isArray(reader.jpBookmarks) ? reader.jpBookmarks : [];
  const due = (list: { due?: string }[]) => list.filter((b) => !b.due || b.due <= today).length;

  return {
    vocab: {
      learned: vocabCards.length,
      mastered: vocabCards.filter(owned).length,
      due: vocabCards.filter(isDue).length,
      queued: Array.isArray(vocab.queued) ? vocab.queued.length : 0,
      streak: num(vocab.daily?.streak),
      readCount: Object.keys(vocabRead.read || {}).length,
    },
    jpVocab: {
      learned: jpCards.length,
      mastered: jpCards.filter(owned).length,
      due: jpCards.filter(isDue).length,
    },
    workshop: { due: workshopDue, touched: workshopTouched, byBook: workshopByBook, firstDue },
    nce: {
      done: nceDone,
      drafts: nceDrafts,
      byBook: nceByBook,
      bookmarks: nceBookmarks.length,
      bookmarksDue: due(nceBookmarks),
    },
    jp: {
      kana: Object.keys(kana.items || {}).length,
      kanji: Object.keys(kanji.words || {}).length,
      done: jpDone,
      drafts: jpDrafts,
      byBook: jpByBook,
      bookmarks: jpBookmarks.length,
      bookmarksDue: due(jpBookmarks),
    },
    spokenDone,
    lastNce: reader.lastNce as HubStats["lastNce"],
    lastJp: reader.lastJp as HubStats["lastJp"],
  };
}
