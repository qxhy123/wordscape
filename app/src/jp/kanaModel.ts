/* 五十音工具：练习池、进度记录与纯逻辑。 */
import { contentUrl } from "../config";
import type { KanaData, KanaItem } from "./types";

export type KanaMode = "flash" | "listen" | "recall" | "pairs" | "confusion";
export type KanaScript = "both" | "hiragana" | "katakana";
export type KanaPracticeScript = "hiragana" | "katakana" | "mixed";

export const KANA_MODES: { id: KanaMode; label: string }[] = [
  { id: "flash", label: "01 · 回想卡片" },
  { id: "listen", label: "02 · 听音选假名" },
  { id: "recall", label: "03 · 看字写读音" },
  { id: "pairs", label: "04 · 平片配对" },
  { id: "confusion", label: "05 · 易混字专项" },
];

export const KANA_MODE_TITLE: Record<KanaMode, string> = {
  flash: "回想卡片",
  listen: "听音选假名",
  recall: "看字写读音",
  pairs: "平片配对",
  confusion: "易混字专项",
};

export const KANA_STORAGE_KEY = "jp-kana-progress-v1";

export interface KanaAudioSettings {
  speed: number;
  repeats: number;
  gap: number;
}

export interface KanaClipSpec {
  key: string;
  label: string;
  highlight?: string | null;
}

export interface KanaRecord {
  right: number;
  wrong: number;
  streak: number;
  due: boolean;
  selfKnown: boolean;
}

export type KanaProgress = Record<string, KanaRecord>;

export const emptyKanaRecord = (): KanaRecord => ({
  right: 0,
  wrong: 0,
  streak: 0,
  due: false,
  selfKnown: false,
});

export function normalizeKanaAnswer(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[’‘]/g, "'");
}

export function kanaGlyph(item: KanaItem, script: string): string {
  return script === "katakana" ? item.katakana : item.hiragana;
}

export function kanaSoundKey(item: KanaItem): string {
  return ({ di: "ji", du: "zu", wo: "o" } as Record<string, string>)[item.id] || item.id;
}

export function kanaEquivalentNote(item: KanaItem): string {
  if (["ji", "di"].includes(item.id)) return "现代标准日语中，じ和ぢ通常同音；拼写要结合单词记忆。";
  if (["zu", "du"].includes(item.id)) return "现代标准日语中，ず和づ通常同音；拼写要结合单词记忆。";
  if (["o", "wo"].includes(item.id)) return "を作助词通常与お同音；字形和拼写用途仍需分别记忆。";
  return "";
}

export function shuffle<T>(list: T[]): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function makeKanaQueue(pool: KanaItem[]): KanaItem[] {
  if (!pool.length) return [];
  const queue: KanaItem[] = [];
  while (queue.length < 10) {
    const round = shuffle(pool);
    if (round.length > 1 && queue.at(-1)?.id === round[0].id) {
      [round[0], round[1]] = [round[1], round[0]];
    }
    queue.push(...round);
  }
  return queue.slice(0, 10);
}

export function loadKanaProgress(byId: Map<string, KanaItem>): {
  progress: KanaProgress;
  storageOK: boolean;
} {
  const progress: KanaProgress = {};
  let storageOK = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KANA_STORAGE_KEY) || "{}") as {
      version?: number;
      items?: Record<string, Partial<KanaRecord> & { due?: unknown; selfKnown?: unknown }>;
    };
    if (saved && saved.version === 1 && saved.items && typeof saved.items === "object") {
      for (const [id, value] of Object.entries(saved.items)) {
        if (!byId.has(id) || !value || typeof value !== "object") continue;
        const count = (key: "right" | "wrong" | "streak") =>
          Number.isSafeInteger(value[key]) && (value[key] as number) >= 0 ? (value[key] as number) : 0;
        progress[id] = {
          right: count("right"),
          wrong: count("wrong"),
          streak: count("streak"),
          due: value.due === true,
          selfKnown: value.selfKnown === true,
        };
      }
    }
  } catch {
    storageOK = false;
  }
  return { progress, storageOK };
}

export function persistKanaProgress(progress: KanaProgress): boolean {
  try {
    localStorage.setItem(KANA_STORAGE_KEY, JSON.stringify({ version: 1, items: progress }));
    return true;
  } catch {
    return false;
  }
}

export function recordKanaAnswer(progress: KanaProgress, id: string, correct: boolean): KanaProgress {
  const item = { ...(progress[id] || emptyKanaRecord()) };
  if (correct) {
    item.right++;
    item.streak++;
    if (item.streak >= 2) item.due = false;
  } else {
    item.wrong++;
    item.streak = 0;
    item.due = true;
  }
  return { ...progress, [id]: item };
}

export function recordKanaSelf(progress: KanaProgress, id: string, known: boolean): KanaProgress {
  const item = { ...(progress[id] || emptyKanaRecord()) };
  item.selfKnown = known;
  if (!known) {
    item.due = true;
    item.streak = 0;
  }
  return { ...progress, [id]: item };
}

export interface KanaScope {
  mode: KanaMode;
  group: string;
  rowKey: string;
  confusionId: string;
}

export function kanaPool(
  data: KanaData,
  byId: Map<string, KanaItem>,
  progress: KanaProgress,
  scope: KanaScope,
  reviewOnly: boolean,
): KanaItem[] {
  let pool: KanaItem[] = [];
  if (scope.mode === "confusion") {
    const group = data.confusions.find((item) => item.id === scope.confusionId) || data.confusions[0];
    pool = (group?.chars || []).map((id) => byId.get(id)).filter((item): item is KanaItem => Boolean(item));
  } else if (scope.rowKey !== "all") {
    const [groupId, indexText] = scope.rowKey.split(":");
    const group = data.groups.find((item) => item.id === groupId);
    const row = group?.rows[Number(indexText)];
    pool = (row?.items || []).filter((id): id is string => Boolean(id))
      .map((id) => byId.get(id))
      .filter((item): item is KanaItem => Boolean(item));
  } else {
    pool = data.items.filter((item) => scope.group === "all" || item.group === scope.group);
  }
  if (!reviewOnly) return pool;
  return pool.filter((item) => (progress[item.id] || emptyKanaRecord()).due);
}

export function kanaQuestionOptions(
  item: KanaItem,
  optionPool: KanaItem[],
  mode: KanaMode,
): KanaItem[] {
  if (mode === "confusion") return shuffle(optionPool);
  const sounds = new Set([kanaSoundKey(item)]);
  const candidates = [item];
  const distractors = shuffle(optionPool.filter((candidate) => candidate.id !== item.id));
  for (const candidate of distractors) {
    if (!sounds.has(kanaSoundKey(candidate))) {
      candidates.push(candidate);
      sounds.add(kanaSoundKey(candidate));
    }
    if (candidates.length >= 4) break;
  }
  return shuffle(candidates);
}

export function kanaAcceptedAnswers(item: KanaItem): string[] {
  return [...new Set([item.romaji, ...(item.aliases || [])].map(normalizeKanaAnswer))];
}

/** 假名单音／词音频：教学单音在 teaching/，例词与对比词在 words/。 */
export function kanaAudioUrl(key: string, byId: Map<string, KanaItem>): string {
  const teachingId = byId.has(key) ? key : null;
  return teachingId
    ? contentUrl(`japanese/kana/audio/teaching/${teachingId}.mp3`)
    : contentUrl(`japanese/kana/audio/words/${key}.mp3`);
}
