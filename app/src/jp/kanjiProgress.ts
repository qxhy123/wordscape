/* 课文汉字词语记录：localStorage['jp-kanji-progress-v1']，与原站点同格式。 */

export const KANJI_STORAGE_KEY = "jp-kanji-progress-v1";

export interface KanjiRecord {
  right: number;
  wrong: number;
  streak: number;
  due: boolean;
  selfKnown: number;
  selfMisses: number;
}

export type KanjiProgress = Record<string, KanjiRecord>;

export const emptyKanjiRecord = (): KanjiRecord => ({
  right: 0,
  wrong: 0,
  streak: 0,
  due: false,
  selfKnown: 0,
  selfMisses: 0,
});

export function loadKanjiProgress(isWord: (id: string) => boolean): { progress: KanjiProgress; storageOK: boolean } {
  const progress: KanjiProgress = {};
  try {
    const saved = JSON.parse(localStorage.getItem(KANJI_STORAGE_KEY) || "{}") as {
      version?: number;
      words?: Record<string, Record<string, unknown>>;
    };
    if (saved.version === 1 && saved.words && typeof saved.words === "object") {
      for (const [id, value] of Object.entries(saved.words)) {
        if (!isWord(id) || !value || typeof value !== "object") continue;
        const count = (key: string) => {
          const n = value[key];
          return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : 0;
        };
        progress[id] = {
          right: count("right"),
          wrong: count("wrong"),
          streak: count("streak"),
          due: value.due === true,
          selfKnown: count("selfKnown"),
          selfMisses: count("selfMisses"),
        };
      }
    }
    return { progress, storageOK: true };
  } catch {
    return { progress, storageOK: false };
  }
}

export function persistKanjiProgress(progress: KanjiProgress): boolean {
  try {
    localStorage.setItem(KANJI_STORAGE_KEY, JSON.stringify({ version: 1, words: progress }));
    return true;
  } catch {
    return false;
  }
}

export function recordKanjiAnswer(progress: KanjiProgress, id: string, correct: boolean): KanjiProgress {
  const record = { ...(progress[id] || emptyKanjiRecord()) };
  if (correct) {
    record.right++;
    record.streak++;
    if (record.streak >= 2) record.due = false;
  } else {
    record.wrong++;
    record.streak = 0;
    record.due = true;
  }
  return { ...progress, [id]: record };
}

export function recordKanjiSelf(progress: KanjiProgress, id: string, known: boolean): KanjiProgress {
  const record = { ...(progress[id] || emptyKanjiRecord()) };
  if (known) record.selfKnown++;
  else {
    record.selfMisses++;
    record.streak = 0;
    record.due = true;
  }
  return { ...progress, [id]: record };
}
