// 造句草稿：沿用旧站 localStorage 键与元组数组形状，旧草稿可直接载入。
//   nce-production-v1-book-<1..4> / jp-production-v1-book-<beginner-1…advanced-2>
//   [[itemId, { sentences: [s0, s1], transfer, checks: boolean[] }], ...]
import type { BookId } from "../atlas/types";
import { isJapaneseBook } from "../course/data";
import { JP_KEYS } from "../course/readerState";
import type { ExerciseItem } from "./types";

export interface Draft {
  sentences: [string, string];
  transfer: string;
  checks: boolean[];
}

export type DraftMap = Map<string, Draft>;

export interface DraftStore {
  map: DraftMap;
  available: boolean;
}

export const emptyDraft = (): Draft => ({ sentences: ["", ""], transfer: "", checks: [] });

export function draftStorageKey(book: BookId): string {
  return isJapaneseBook(book)
    ? `jp-production-v1-book-${JP_KEYS[book - 5]}`
    : `nce-production-v1-book-${book}`;
}

const EN_ITEM_ID = /^L[0-9]{2,3}-W[0-9]{2}$/;
const JP_ITEM_ID = /^[LR][0-9]{2,3}-W[0-9]{2}$/;

function parseEntry(value: unknown): Draft {
  const source = value && typeof value === "object" ? value : {};
  const sentences =
    "sentences" in source && Array.isArray(source.sentences) ? source.sentences : [];
  const transfer =
    "transfer" in source && typeof source.transfer === "string" ? source.transfer : "";
  const checks =
    "checks" in source && Array.isArray(source.checks)
      ? source.checks.map((checked) => checked === true)
      : [];
  return {
    sentences: [
      typeof sentences[0] === "string" ? sentences[0] : "",
      typeof sentences[1] === "string" ? sentences[1] : "",
    ],
    transfer,
    checks,
  };
}

export function loadDraftStore(book: BookId): DraftStore {
  const map: DraftMap = new Map();
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(draftStorageKey(book)) || "[]");
    if (Array.isArray(parsed)) {
      const pattern = isJapaneseBook(book) ? JP_ITEM_ID : EN_ITEM_ID;
      for (const entry of parsed) {
        if (!Array.isArray(entry) || typeof entry[0] !== "string" || !pattern.test(entry[0])) continue;
        map.set(entry[0], parseEntry(entry[1]));
      }
    }
    return { map, available: true };
  } catch {
    return { map: new Map(), available: false };
  }
}

export function saveDraftStore(book: BookId, map: DraftMap): boolean {
  try {
    localStorage.setItem(draftStorageKey(book), JSON.stringify([...map]));
    return true;
  } catch {
    return false;
  }
}

export const draftOf = (map: DraftMap, id: string): Draft => map.get(id) ?? emptyDraft();

/** 有实际书写或勾选（用于记录学习活动）。 */
export const isTouched = (draft: Draft) =>
  draft.sentences.some((text) => text.trim()) || draft.transfer.trim() !== "" || draft.checks.some(Boolean);

/** 旧站课内「造句 n/3」口径：W01–W03 中已有任意句子或迁移练习文字。 */
export const hasWriting = (draft: Draft) =>
  draft.sentences.some((text) => text.trim()) || draft.transfer.trim() !== "";

export function itemWritten(draft: Draft): number {
  return draft.sentences.filter((text) => text.trim()).length;
}

export function itemChecked(item: ExerciseItem, draft: Draft): number {
  return item.checklist.filter((_, index) => draft.checks[index]).length;
}

export function itemProgress(item: ExerciseItem, draft: Draft): string {
  return `已写 ${itemWritten(draft)}/2 句 · 自查 ${itemChecked(item, draft)}/${item.checklist.length} 项`;
}

export function isItemComplete(item: ExerciseItem, draft: Draft): boolean {
  return (
    draft.sentences.every((text) => text.trim().length > 0) &&
    item.checklist.every((_, index) => draft.checks[index])
  );
}

export function practiceSummary(items: ExerciseItem[], map: DraftMap): string {
  let written = 0;
  let checked = 0;
  for (const item of items) {
    const draft = draftOf(map, item.id);
    written += itemWritten(draft);
    if (isItemComplete(item, draft)) checked++;
  }
  return `已写 ${written}/${items.length * 2} 句 · 完成自查 ${checked}/${items.length} 个目标。自查勾选用于提醒自己，不代表自动判定语法正确。`;
}

export function lessonPracticeDone(map: DraftMap, lessonId: string): number {
  let done = 0;
  for (const suffix of ["W01", "W02", "W03"]) {
    const draft = map.get(`${lessonId}-${suffix}`);
    if (draft && hasWriting(draft)) done++;
  }
  return done;
}
