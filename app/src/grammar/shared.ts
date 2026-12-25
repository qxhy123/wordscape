// 语法索引 / 阶梯地图 / 不规则动词 / 难句收藏共用的册别信息、检索表与录音地址。
import type { BookId } from "../atlas/types";
import { contentUrl } from "../config";
import { JP_KEYS, type AnyBookmark } from "../course/readerState";
import { taxonomyEn } from "./taxonomyEn";
import { taxonomyJa } from "./taxonomyJa";
import type { Taxonomy } from "./taxonomy";

export type Lang = "en" | "ja";

export const EN_BOOKS: BookId[] = [1, 2, 3, 4];
export const JA_BOOKS: BookId[] = [5, 6, 7, 8, 9, 10];
export const booksOf = (lang: Lang) => (lang === "ja" ? JA_BOOKS : EN_BOOKS);
export const langOf = (book: BookId): Lang => (book >= 5 ? "ja" : "en");
export const taxonomyOf = (lang: Lang): Taxonomy => (lang === "ja" ? taxonomyJa : taxonomyEn);

const EN_SHORT = ["第一册", "第二册", "第三册", "第四册"];
const JA_SHORT = ["初级上", "初级下", "中级上", "中级下", "高级上", "高级下"];
const EN_LADDER = ["第一册 · 入门对话", "第二册 · 故事叙述", "第三册 · 长句结构", "第四册 · 逻辑论述"];
const JA_LADDER = ["初级上 · 基础会话", "初级下 · 活用扩展", "中级上 · 语篇与敬语", "中级下 · 社会与论述", "高级上 · 深度阅读", "高级下 · 文化与评论文"];
const JA_TINY = ["初上", "初下", "中上", "中下", "高上", "高下"];

/** 册的短名：新概念「第三册」，标日「初级上」。 */
export const bookShort = (b: BookId) => (b >= 5 ? JA_SHORT[b - 5] : EN_SHORT[b - 1]) ?? String(b);
/** 带语种前缀的册名：「新概念第三册」「标日初级上」。 */
export const bookFull = (b: BookId) => (b >= 5 ? `标日${bookShort(b)}` : `新概念${bookShort(b)}`);
/** 阶梯地图里的册标题（带难度说明）。 */
export const bookLadderTitle = (b: BookId) => (b >= 5 ? JA_LADDER[b - 5] : EN_LADDER[b - 1]) ?? String(b);
/** 阶梯格子里的极短名（标日「初上」，新概念「第一册」）。 */
export const bookTiny = (b: BookId) => (b >= 5 ? JA_TINY[b - 5] : EN_SHORT[b - 1]) ?? String(b);

/** 检索表行：[册（英语为卷号，日语为 beginner-1 等）, 课号, 句号, 原文, 中文, 标签下标]。 */
export type SearchRow = [number | string, string, string, string, string, number[]];
export interface SearchIndex {
  lessons: Record<string, string>;
  tags: string[];
  items: SearchRow[];
}
export const searchName = (lang: Lang) => (lang === "ja" ? "search-ja" : "search-en");
/** 检索行的册 → BookId。 */
export const rowBook = (lang: Lang, v: number | string): BookId =>
  lang === "ja" ? ((5 + JP_KEYS.indexOf(v as (typeof JP_KEYS)[number])) as BookId) : (Number(v) as BookId);

/** 收藏所属册号。 */
export const bookmarkBook = (b: AnyBookmark): BookId =>
  b.lang === "ja" ? ((5 + Math.max(0, JP_KEYS.indexOf(b.bookId as (typeof JP_KEYS)[number]))) as BookId) : (Number(b.book) as BookId);

/**
 * 收藏句的录音地址。
 *   英语：原站按 audioId 拼 `sentence-audio/(natural/)audio/<id>.mp3`（N- 前缀为自然朗读）。
 *   日语：原站存的是相对 `japanese/<册>/` 的 `../sentence-audio/...`；新版存相对仓库根的路径。
 */
export function bookmarkAudioUrl(b: AnyBookmark): string | null {
  if (b.lang === "en") {
    if (!b.audioId) return null;
    return contentUrl(`sentence-audio/${b.audioId.startsWith("N-") ? "natural/audio" : "audio"}/${b.audioId}.mp3`);
  }
  const p = b.audioPath;
  if (!p) return null;
  return contentUrl(p.startsWith("../") ? `japanese/${p.slice(3)}` : p);
}

export const bookmarkText = (b: AnyBookmark) => (b.lang === "ja" ? b.japanese : b.english) || "";

/** 不区分大小写地高亮查询词（返回片段数组，奇数位为命中）。 */
export function splitQuery(text: string, query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [text];
  const lower = text.toLowerCase();
  const out: string[] = [];
  let pos = 0;
  let i = lower.indexOf(q);
  while (i >= 0) {
    out.push(text.slice(pos, i), text.slice(i, i + q.length));
    pos = i + q.length;
    i = lower.indexOf(q, pos);
  }
  out.push(text.slice(pos));
  return out;
}
