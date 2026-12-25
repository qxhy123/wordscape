// 造句练习的数据形状：直接对应旧站 NCE_EXERCISES / JP_EXERCISES 的原始对象。
import type { BookId } from "../atlas/types";
import type { CatalogEntry, RawLesson, RawSentence } from "../course/data";

export type ComposeLang = "en" | "ja";

export interface ExerciseModel {
  english?: string;
  japanese?: string;
  chinese: string;
}

export interface ExerciseItem {
  id: string;
  sentenceId: string;
  focus?: string;
  title: string;
  pattern: string;
  usage: string;
  prompt: string;
  situations: string[];
  checklist: string[];
  models: ExerciseModel[];
  transfer: string;
}

export interface ExerciseSet {
  lessonId?: string;
  items: ExerciseItem[];
}

/** 原句里造句练习会用到、但共享类型未展开的字段。 */
export interface ComposeSentence extends RawSentence {
  contextNote?: string;
  deepDive?: unknown;
  usageNotes?: unknown[];
}

export const isJapaneseBookId = (book: BookId) => book >= 5;
export const langOfBook = (book: BookId): ComposeLang => (isJapaneseBookId(book) ? "ja" : "en");

export function asExerciseSet(raw: unknown): ExerciseSet | null {
  if (!raw || typeof raw !== "object" || !("items" in raw) || !Array.isArray(raw.items)) return null;
  return raw as ExerciseSet;
}

export function sentenceMap(lesson: RawLesson): Map<string, ComposeSentence> {
  const map = new Map<string, ComposeSentence>();
  for (const paragraph of lesson.paragraphs ?? []) {
    for (const sentence of paragraph.sentences ?? []) {
      map.set(sentence.id, sentence as ComposeSentence);
    }
  }
  return map;
}

export function firstUsageSentence(lesson: RawLesson): ComposeSentence | undefined {
  for (const paragraph of lesson.paragraphs ?? []) {
    for (const sentence of paragraph.sentences ?? []) {
      const item = sentence as ComposeSentence;
      if (Array.isArray(item.usageNotes) && item.usageNotes.length) return item;
    }
  }
  return undefined;
}

const LESSON_NUM = /^L(\d+)$/;

/**
 * 第一册把原书两课合成一个目录条目（L01 = 1–2 课）。
 * 直接访问 L02 这类偶数课时，回落到包含该课号的目录条目。
 */
export function resolveLessonId(catalog: CatalogEntry[], requested: string): string {
  if (!requested || catalog.some((entry) => entry.id === requested)) return requested;
  const match = LESSON_NUM.exec(requested);
  if (!match) return requested;
  const number = Number(match[1]);
  const hit = catalog.find((entry) => entry.lessonNumbers?.includes(number) || entry.number === number);
  return hit?.id ?? requested;
}

export const modelText = (model: ExerciseModel, lang: ComposeLang) =>
  lang === "ja" ? model.japanese ?? "" : model.english ?? "";
