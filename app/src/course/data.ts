// 精读器 / 造句 / 语法索引 / 难句收藏 / 日语工具共用的数据入口。
// 数据由 scripts/build-app-course.mjs 从原课程脚本转成 JSON：私有部分在资源源 app/public/data/private/，公开部分在 DATA_BASE。
import type { BookId } from "../atlas/types";
import { contentUrl, DATA_BASE, privateDataUrl } from "../config";

export type CourseLang = "en" | "ja";

/** 原课程文件里的句子（英语或日语，字段因语言而异，按需收窄）。 */
export interface RawSentence {
  id: string;
  english?: string;
  japanese?: string;
  meaning?: string;
  grammarTags?: string[];
  contextNote?: string;
  [key: string]: unknown;
}
export interface RawParagraph {
  id: string;
  kind?: string;
  sectionId?: string;
  text?: string;
  sentences: RawSentence[];
  [key: string]: unknown;
}
export interface RawLesson {
  id: string;
  number?: number;
  lessonNumbers?: number[];
  label?: string;
  title: string;
  pairedLessonTitle?: string;
  sections?: unknown[];
  paragraphs: RawParagraph[];
  [key: string]: unknown;
}
export interface CatalogEntry {
  id: string;
  number?: number;
  lessonNumbers?: number[];
  label?: string;
  title: string;
  pairedLessonTitle?: string;
  sentenceCount?: number;
  grammarTags?: string[];
  [key: string]: unknown;
}
/** 逐句录音索引条目；path 相对仓库根目录（用 contentUrl() 解析）。 */
export interface AudioEntry {
  sentenceId: string;
  kind: string;
  path?: string;
  audioId?: string;
  duration?: number;
  label?: string;
  [key: string]: unknown;
}
export interface LessonVideo {
  src?: string;
  poster?: string;
  download?: string;
}
export interface CourseBook {
  id: BookId;
  lang: CourseLang;
  /** 原阅读器目录（"" 为第三册，"book1/"、"japanese/beginner-1/"…）。 */
  dir: string;
  /** 存储用的册键：新概念为 "1".."4"，标日为 "beginner-1" 等（与原站 localStorage 一致）。 */
  key: string;
  title: string;
  paragraphLabel?: string;
  [key: string]: unknown;
}
export interface CourseIndex {
  book: CourseBook;
  catalog: CatalogEntry[];
  briefs: Record<string, unknown>;
  /** 英语：natural 自然朗读优先，classic 为合成朗读；日语只有 natural。 */
  audio: { natural: Record<string, AudioEntry>; classic: Record<string, AudioEntry> };
  videos: Record<string, LessonVideo>;
}
export interface CourseLesson {
  lesson: RawLesson;
  exercise: unknown | null;
  /** 课文视频逐句时间轴（若有）。 */
  timeline: Record<string, unknown> | null;
}

const memo = new Map<string, Promise<unknown>>();
function getJson<T>(url: string): Promise<T> {
  let p = memo.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`数据读取失败（HTTP ${r.status}）：${url.split("/").slice(-2).join("/")}。请在「我的 → 资源源」确认课程资源地址。`);
      return r.json();
    });
    p.catch(() => memo.delete(url));
    memo.set(url, p);
  }
  return p as Promise<T>;
}

const MAX_LESSON_CACHE = 12;
const lessonMemo = new Map<string, Promise<CourseLesson>>();

export const isJapaneseBook = (book: BookId) => book >= 5;
export const loadCourseIndex = (book: BookId) => getJson<CourseIndex>(privateDataUrl(`b${book}/index.json`));
export const loadCourseLesson = (book: BookId, lessonId: string): Promise<CourseLesson> => {
  const url = privateDataUrl(`b${book}/${lessonId}.json`);
  const hit = lessonMemo.get(url);
  if (hit) {
    // Refresh LRU position
    lessonMemo.delete(url);
    lessonMemo.set(url, hit);
    return hit;
  }
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`数据读取失败（HTTP ${r.status}）：${url.split("/").slice(-2).join("/")}。请在「我的 → 资源源」确认课程资源地址。`);
    return r.json() as Promise<CourseLesson>;
  });
  p.catch(() => lessonMemo.delete(url));
  lessonMemo.set(url, p);
  if (lessonMemo.size > MAX_LESSON_CACHE) {
    const oldest = lessonMemo.keys().next().value;
    if (oldest) lessonMemo.delete(oldest);
  }
  return p;
};
/** 私有全局数据：search-en / search-ja / irregular-index / pronunciation / kanji / expressions。 */
export const loadPrivate = <T>(name: string) => getJson<T>(privateDataUrl(`${name}.json`));
/** 公开全局数据：irregular-dict / kana / kana-audio / kanji-audio / kanji-reading-audio / expressions-audio。 */
export const loadPublic = <T>(name: string) => getJson<T>(`${DATA_BASE}/${name}.json`);

/** 句子原文（英语 english / 日语 japanese）。 */
export const sentenceText = (s: RawSentence) => s.english ?? s.japanese ?? "";

/** 某句的录音地址：英语自然朗读优先，回退合成朗读；无录音返回 null。 */
export function sentenceAudioUrl(index: CourseIndex, sentenceId: string): string | null {
  for (const table of [index.audio.natural, index.audio.classic]) {
    const e = table[sentenceId];
    if (e?.kind === "speech" && e.path) return contentUrl(e.path);
  }
  return null;
}

/** 课号显示：新概念用 1–2 / 25，标日用「第5课」。 */
export const lessonLabel = (lang: CourseLang, l: Pick<CatalogEntry, "number" | "lessonNumbers" | "label">) =>
  lang === "ja" ? l.label || `第${l.number}课` : l.lessonNumbers?.join("–") || String(l.number);
