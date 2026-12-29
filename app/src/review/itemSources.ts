// 复习中心条目构造：把英语词汇、日语词汇、难句收藏与听写记录投影为统一的 ReviewItem。
// 只读取本地已有记录；日语词表与听写课文由调用方按需加载后传入，不持久化教材正文。
import type { Accent, Atlas, LessonLine, LessonUnit, WordRef } from "../atlas/types";
import { contentUrl, lessonSentenceAudioUrl } from "../config";
import { bookmarkKey, REVIEW_INTERVALS, type AnyBookmark } from "../course/readerState";
import { bookmarkAudioUrl, bookmarkBook } from "../grammar/shared";
import { wordHref } from "../jvocab/data";
import { isMastered as isJaMastered } from "../jvocab/srs";
import type { VocabCard, VocabWord } from "../jvocab/types";
import { href } from "../lib/router";
import { isMastered as isEnMastered } from "../store/srs";
import type { Progress } from "../store/store";
import { DICTATION_MASTERED_STREAK, type DictationRecord } from "./dictation";
import type { ReviewItem, ReviewResult } from "./types";

export interface ErrorStat {
  errors: number;
  lastError: number | null;
}

export type HistoryIndex = Map<string, ErrorStat>;

/** 只统计复习中心历史里的错误；同一项的多次错误累计，最近错误取最大时间戳。 */
export function buildHistoryIndex(results: readonly ReviewResult[]): HistoryIndex {
  const index: HistoryIndex = new Map();
  for (const result of results) {
    if (result.correct) continue;
    let stat = index.get(result.key);
    if (!stat) {
      stat = { errors: 0, lastError: null };
      index.set(result.key, stat);
    }
    stat.errors += 1;
    if (Number.isFinite(result.at) && result.at > 0 && (stat.lastError === null || result.at > stat.lastError)) {
      stat.lastError = result.at;
    }
  }
  return index;
}

/** 本地日期（YYYY-MM-DD）按当地零点换算成毫秒；缺失或无效返回 null。 */
export function isoToMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const ms = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
    : Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** 日语卡片只有真正学过（或已有作答记录）才进入复习中心，仅收藏不建档为复习项。 */
export function hasJapaneseReviewRecord(card: VocabCard): boolean {
  return (
    Boolean(card.introduced) ||
    (Number(card.reps) || 0) > 0 ||
    (Number(card.correct) || 0) > 0 ||
    (Number(card.wrong) || 0) > 0
  );
}

/**
 * 英语词汇：仅收集仍存在 FSRS 卡片且不在 known 的项。
 * 真实词义取 atlas.byId；错误取 FSRS lapses 与 revlog 中 g=1 记录的较大值，
 * 最近错误仅取 revlog 时间戳，不用 card.last；revlog 只用于错误统计，不引入已删除的旧 id。
 */
export function englishWordItems(atlas: Atlas, progress: Progress, accent: Accent = "uk"): ReviewItem[] {
  const known = progress.known?.length ? new Set(progress.known) : null;

  const revErrors = new Map<string, ErrorStat>();
  for (const entry of progress.revlog ?? []) {
    if (entry.g !== 1 || !Number.isFinite(entry.at)) continue;
    let stat = revErrors.get(entry.id);
    if (!stat) {
      stat = { errors: 0, lastError: null };
      revErrors.set(entry.id, stat);
    }
    stat.errors += 1;
    if (entry.at > 0 && (stat.lastError === null || entry.at > stat.lastError)) stat.lastError = entry.at;
  }

  const collected: { ref: WordRef; item: ReviewItem }[] = [];
  for (const [id, card] of Object.entries(progress.cards ?? {})) {
    if (!card || known?.has(id)) continue;
    const ref = atlas.byId.get(id);
    if (!ref) continue;
    const stat = revErrors.get(id);
    const lapses = Number.isFinite(card.lapses) ? Math.max(0, Math.round(card.lapses)) : 0;
    const audio = atlas.audio(ref, accent) ?? atlas.audio(ref, accent === "uk" ? "us" : "uk");
    collected.push({
      ref,
      item: {
        key: `en:word:${id}`,
        kind: "word",
        lang: "en",
        id,
        front: ref.word,
        back: [ref.zh, ref.more].filter(Boolean).join("；"),
        label: "英语词汇",
        due: Number.isFinite(card.due) && card.due > 0 ? card.due : null,
        errors: Math.max(lapses, stat?.errors ?? 0),
        lastError: stat?.lastError ?? null,
        mastered: isEnMastered(card),
        href: href({ page: "word", id }),
        ...(audio ? { audio } : {}),
      },
    });
  }
  collected.sort((a, b) => a.ref.order - b.ref.order || a.item.id.localeCompare(b.item.id));
  return collected.map(({ item }) => item);
}

/** 日语词汇：遵循词库原有到期规则（introduced && due <= 今天）与掌握标准（interval>=21 && reps>=3）。 */
export function japaneseWordItems(
  cards: readonly VocabCard[],
  words: ReadonlyMap<string, VocabWord>,
  history: HistoryIndex,
): ReviewItem[] {
  const out: ReviewItem[] = [];
  for (const card of cards) {
    const word = words.get(card.id);
    if (!word) continue;
    const key = `ja:word:${card.id}`;
    const hist = history.get(key);
    const wrong = Number.isFinite(card.wrong) ? Math.max(0, Math.round(card.wrong)) : 0;
    // 原系统 wrong 已含中心写回的错误，与历史取较大值，避免双计数。
    const errors = Math.max(wrong, hist?.errors ?? 0);
    out.push({
      key,
      kind: "word",
      lang: "ja",
      id: card.id,
      front: word.word,
      back: (word.meanings ?? []).join("；"),
      label: "日语词汇",
      due: card.introduced ? isoToMs(card.due) : null,
      errors,
      lastError: hist?.lastError ?? null,
      mastered: isJaMastered(card),
      href: wordHref(card.id),
    });
  }
  return out;
}

/** 难句收藏：id 用 bookmarkKey，front 原文、back 译文；错次与最近错误仅来自中心历史。 */
export function sentenceItems(bookmarks: readonly AnyBookmark[], history: HistoryIndex): ReviewItem[] {
  const out: ReviewItem[] = [];
  const seen = new Set<string>();
  const masteredStep = REVIEW_INTERVALS.length - 1;
  for (const bookmark of bookmarks) {
    const id = bookmarkKey(bookmark);
    const key = `${bookmark.lang}:sentence:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const hist = history.get(key);
    const step = Number(bookmark.step);
    const audio = bookmarkAudioUrl(bookmark);
    const due = bookmark.due ? isoToMs(bookmark.due) : Number.isFinite(bookmark.at) ? bookmark.at : 0;
    out.push({
      key,
      kind: "sentence",
      lang: bookmark.lang,
      id,
      front: (bookmark.lang === "ja" ? bookmark.japanese : bookmark.english) || "",
      back: bookmark.meaning || "",
      label: bookmark.lang === "ja" ? "日语难句" : "英语难句",
      due,
      errors: hist?.errors ?? 0,
      lastError: hist?.lastError ?? null,
      mastered: Number.isFinite(step) && step >= masteredStep,
      href: href({
        page: "read",
        book: bookmarkBook(bookmark),
        lesson: bookmark.lessonId,
        s: bookmark.sentenceId,
      }),
      ...(audio ? { audio } : {}),
      sid: bookmark.sentenceId,
    });
  }
  return out;
}

function bookFromUnitId(unitId: string): number {
  const match = /^b(\d+)-/.exec(unitId);
  return match ? Number(match[1]) : 0;
}

function findDictationLine(lesson: LessonUnit | null, sid: string): LessonLine | undefined {
  if (!lesson) return undefined;
  const exact = lesson.lines.find((line) => line.sid === sid);
  if (exact) return exact;
  if (/^\d+$/.test(sid)) {
    const index = Number(sid);
    return index >= 0 && index < lesson.lines.length ? lesson.lines[index] : undefined;
  }
  return undefined;
}

function fallbackLineIndex(sid: string): number {
  if (/^\d+$/.test(sid)) return Number(sid);
  const match = /S(\d+)$/i.exec(sid);
  return match ? Math.max(0, Number(match[1]) - 1) : 0;
}

/**
 * 听写错句：id 为 unitId/sid，front/back 来自按需加载的课文，audio 为可播放的逐句录音，
 * href 直达课堂听写并带 ?sid=；streak>=3 视为掌握。
 */
export function dictationItems(
  records: readonly DictationRecord[],
  lessons: ReadonlyMap<string, LessonUnit | null>,
  atlas: Atlas,
): ReviewItem[] {
  const out: ReviewItem[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    const lesson = lessons.get(record.unitId) ?? atlas.peekLesson(record.unitId) ?? null;
    const unit = atlas.unitsById.get(record.unitId);
    const book = unit?.book ?? lesson?.book ?? bookFromUnitId(record.unitId);
    const lang: "en" | "ja" = lesson?.lang ?? unit?.lang ?? (book >= 5 ? "ja" : "en");
    const lessonId = unit?.lessonId ?? lesson?.lessonId;
    const label = [
      lang === "ja" ? "日语" : "英语",
      book > 0 ? `第${book}册` : "",
      lessonId ?? "",
      "听写",
    ].filter(Boolean).join(" · ");
    const id = `${record.unitId}/${record.sid}`;
    const key = `${lang}:dictation:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const line = findDictationLine(lesson, record.sid);
    const lineIdx = lesson && line ? lesson.lines.indexOf(line) : -1;
    const idx = lineIdx >= 0 ? lineIdx : fallbackLineIndex(record.sid);
    const audio = line?.audio ? contentUrl(line.audio) : lessonSentenceAudioUrl(record.unitId, idx, "us");
    const base = href({ page: "lesson", id: record.unitId, tab: "dictation" });
    out.push({
      key,
      kind: "dictation",
      lang,
      id,
      front: line?.en || "",
      back: line?.zh || "",
      label,
      due: Number.isFinite(record.due) && record.due > 0 ? record.due : null,
      errors: Number.isFinite(record.errors) ? Math.max(0, Math.round(record.errors)) : 0,
      lastError: Number.isFinite(record.lastError) && record.lastError > 0 ? record.lastError : null,
      mastered: record.streak >= DICTATION_MASTERED_STREAK,
      href: `${base}&sid=${encodeURIComponent(record.sid)}`,
      audio,
      unitId: record.unitId,
      sid: record.sid,
    });
  }
  return out;
}
