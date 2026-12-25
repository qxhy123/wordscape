// 原精读器的本地状态（localStorage 'nce-reader-state-v1'），沿用同一键与字段，旧进度直接可用。
//   nceBookmarks / jpBookmarks：难句收藏（间隔复习）
//   nceCompleted / jpCompleted：精读完成标记
//   activity[日期][桶]：学习热力（英语按桶 read/review/…，日语记在 jp）
//   syntaxColor / irregularColor / sourceClickPlay 等阅读偏好
import { useSyncExternalStore } from "react";
import type { BookId } from "../atlas/types";
import type { CourseBook, RawLesson, RawSentence } from "./data";

const KEY = "nce-reader-state-v1";
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30];

export interface ReaderState {
  nceBookmarks?: NceBookmark[];
  jpBookmarks?: JpBookmark[];
  nceCompleted?: Record<string, Record<string, number>>;
  jpCompleted?: Record<string, Record<string, number>>;
  activity?: Record<string, Record<string, number>>;
  syntaxColor?: boolean;
  irregularColor?: boolean;
  sourceClickPlay?: boolean;
  [key: string]: unknown;
}
interface ReviewFields {
  lessonId: string;
  sentenceId: string;
  title: string;
  meaning: string;
  at: number;
  step: number;
  reps: number;
  due: string;
  lastReview?: number;
}
export interface NceBookmark extends ReviewFields {
  book: number;
  english: string;
  audioId: string;
}
export interface JpBookmark extends ReviewFields {
  bookId: string;
  japanese: string;
  audioPath: string;
}

let cache: ReaderState | null = null;
const subs = new Set<() => void>();

export function readerState(): ReaderState {
  if (!cache) {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEY) || "{}");
      cache = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      cache = {};
    }
  }
  return cache as ReaderState;
}

export function updateReaderState(updater: (s: ReaderState) => void) {
  const next = structuredClone(readerState());
  updater(next);
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 存储不可用时只保留本次会话
  }
  subs.forEach((f) => f());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = null;
    subs.forEach((f) => f());
  });
}

/** 订阅整份阅读状态（引用在每次写入后变化）。 */
export const useReaderState = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    readerState,
  );

export const todayStr = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** 记一笔学习活动；英语按桶（read / review / practice…），日语统一记在 jp。 */
export function logActivity(bucket: string, delta = 1) {
  const day = todayStr();
  updateReaderState((s) => {
    s.activity ||= {};
    s.activity[day] ||= {};
    s.activity[day][bucket] = (Number(s.activity[day][bucket]) || 0) + delta;
    const keys = Object.keys(s.activity).sort();
    for (const old of keys.slice(0, Math.max(0, keys.length - 200))) delete s.activity[old];
  });
}

// ---- 精读完成 ----
const doneTable = (book: CourseBook) => (book.lang === "ja" ? "jpCompleted" : "nceCompleted");
export const isLessonDone = (s: ReaderState, book: CourseBook, lessonId: string) =>
  Boolean(s[doneTable(book)]?.[book.key]?.[lessonId]);
export function toggleLessonDone(book: CourseBook, lessonId: string): boolean {
  let now = false;
  updateReaderState((s) => {
    const t = doneTable(book);
    s[t] ||= {};
    const m = (s[t]![book.key] ||= {});
    if (m[lessonId]) delete m[lessonId];
    else {
      m[lessonId] = Date.now();
      now = true;
    }
  });
  if (now) logActivity(book.lang === "ja" ? "jp" : "read", 2);
  return now;
}

// ---- 难句收藏 ----
export type AnyBookmark = (NceBookmark & { lang: "en" }) | (JpBookmark & { lang: "ja" });
/** 收藏的唯一键（与原站一致）：`<册>|<句>`。 */
export const bookmarkKey = (b: AnyBookmark) => (b.lang === "en" ? `${b.book}|${b.sentenceId}` : `${b.bookId}|${b.sentenceId}`);
export const isBookmarkDue = (b: { due?: string }) => !b.due || b.due <= todayStr();

/** 两种语言的收藏合并列表（英语在前）。 */
export function allBookmarks(s: ReaderState): AnyBookmark[] {
  return [
    ...(Array.isArray(s.nceBookmarks) ? s.nceBookmarks : []).map((b) => ({ ...b, lang: "en" as const })),
    ...(Array.isArray(s.jpBookmarks) ? s.jpBookmarks : []).map((b) => ({ ...b, lang: "ja" as const })),
  ];
}

export function isBookmarked(s: ReaderState, book: CourseBook, sentenceId: string) {
  return book.lang === "ja"
    ? (s.jpBookmarks ?? []).some((b) => b.bookId === book.key && b.sentenceId === sentenceId)
    : (s.nceBookmarks ?? []).some((b) => b.book === Number(book.key) && b.sentenceId === sentenceId);
}

/** 收藏 / 取消收藏一句；audio 为录音（英语填 audioId，日语填相对仓库根的 path）。返回操作后是否已收藏。 */
export function toggleBookmark(book: CourseBook, lesson: RawLesson, sentence: RawSentence, audio: { audioId?: string; path?: string } = {}): boolean {
  let saved = false;
  updateReaderState((s) => {
    const base = { lessonId: lesson.id, sentenceId: sentence.id, title: lesson.title || "", meaning: sentence.meaning || "", at: Date.now(), step: 0, reps: 0, due: todayStr() };
    if (book.lang === "ja") {
      const list = Array.isArray(s.jpBookmarks) ? s.jpBookmarks : [];
      const i = list.findIndex((b) => b.bookId === book.key && b.sentenceId === sentence.id);
      if (i >= 0) list.splice(i, 1);
      else {
        list.unshift({ ...base, bookId: book.key, japanese: sentence.japanese || "", audioPath: audio.path || "" });
        saved = true;
      }
      s.jpBookmarks = list.slice(0, 500);
    } else {
      const vol = Number(book.key);
      const list = Array.isArray(s.nceBookmarks) ? s.nceBookmarks : [];
      const i = list.findIndex((b) => b.book === vol && b.sentenceId === sentence.id);
      if (i >= 0) list.splice(i, 1);
      else {
        list.unshift({ ...base, book: vol, english: sentence.english || "", audioId: audio.audioId || "" });
        saved = true;
      }
      s.nceBookmarks = list.slice(0, 500);
    }
  });
  return saved;
}

/** 复习评分：1 重来 · 2 困难 · 3 良好 · 4 简单（与原站相同的间隔表）。 */
export function gradeBookmark(target: AnyBookmark, rating: 1 | 2 | 3 | 4) {
  const key = bookmarkKey(target);
  updateReaderState((s) => {
    const list = target.lang === "ja" ? s.jpBookmarks : s.nceBookmarks;
    const item = (list as (NceBookmark | JpBookmark)[] | undefined)?.find(
      (b) => bookmarkKey({ ...(b as NceBookmark & JpBookmark), lang: target.lang } as AnyBookmark) === key,
    );
    if (!item) return;
    const cur = Number(item.step) || 0;
    const last = REVIEW_INTERVALS.length - 1;
    const next = rating === 1 ? 0 : rating === 2 ? Math.max(0, cur - 1) : rating === 4 ? Math.min(last, cur + 2) : Math.min(last, cur + 1);
    item.step = next;
    item.reps = (Number(item.reps) || 0) + 1;
    item.due = todayStr(rating <= 2 ? 1 : REVIEW_INTERVALS[next]);
    item.lastReview = Date.now();
  });
  logActivity(target.lang === "ja" ? "jp" : "review", 1);
}

/** 新概念册号 1–4 ↔ 原站卷号；标日 5–10 ↔ beginner-1…advanced-2。 */
export const JP_KEYS = ["beginner-1", "beginner-2", "intermediate-1", "intermediate-2", "advanced-1", "advanced-2"] as const;
export const bookIdFromKey = (lang: "en" | "ja", key: string | number): BookId | undefined => {
  if (lang === "en") {
    const n = Number(key);
    return n >= 1 && n <= 4 ? n : undefined;
  }
  const i = JP_KEYS.indexOf(String(key) as (typeof JP_KEYS)[number]);
  return i >= 0 ? 5 + i : undefined;
};
