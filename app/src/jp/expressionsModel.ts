/* 常用表达分类：检索键、本地音频条目与造句草稿（localStorage['jp-expressions-production-v1']）。 */
import { contentUrl } from "../config";
import type { ExpressionAudioItem, ExpressionsAudioData } from "./types";

export const EXPRESSIONS_PAGE_SIZE = 18;
export const EXPRESSIONS_STORAGE_KEY = "jp-expressions-production-v1";

export type ExpressionPart = "word" | "example" | "model";

export function kanaKey(value: string): string {
  return String(value)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** 仅接受随页 audio/ 目录下的音频（与原站点同一校验）。 */
export function mediaFor(audio: ExpressionsAudioData, id: string, part: ExpressionPart): ExpressionAudioItem | null {
  const item = part === "model" ? audio.models?.[id] : audio.entries?.[id]?.[part];
  if (!item || !Number.isFinite(item.duration) || (item.duration as number) <= 0) return null;
  if (!/^audio\/[A-Za-z0-9-]+\.mp3$/.test(item.path)) return null;
  return item;
}

export function expressionAudioUrl(item: ExpressionAudioItem): string {
  return contentUrl(`japanese/expressions/${item.path}`);
}

export interface ProductionDraft {
  sentences: string[];
  checks: boolean[];
}

export type DraftMap = Record<string, ProductionDraft>;

export const emptyDraft = (): ProductionDraft => ({ sentences: ["", "", ""], checks: [false, false, false] });

export function loadDrafts(categoryIds: string[]): { drafts: DraftMap; storageAvailable: boolean } {
  const drafts: DraftMap = {};
  try {
    const saved = JSON.parse(localStorage.getItem(EXPRESSIONS_STORAGE_KEY) || "{}") as Record<
      string,
      { sentences?: unknown[]; checks?: unknown[] } | undefined
    >;
    for (const id of categoryIds) {
      const item = saved[id];
      if (item && typeof item === "object") {
        drafts[id] = {
          sentences: [0, 1, 2].map((i) => (typeof item.sentences?.[i] === "string" ? (item.sentences[i] as string) : "")),
          checks: [0, 1, 2].map((i) => item.checks?.[i] === true),
        };
      }
    }
    return { drafts, storageAvailable: true };
  } catch {
    return { drafts, storageAvailable: false };
  }
}

export function saveDrafts(drafts: DraftMap): boolean {
  try {
    localStorage.setItem(EXPRESSIONS_STORAGE_KEY, JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}
