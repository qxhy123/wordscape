// 智能复习中心 · 到期排序与评分写回各原有记忆系统。
import { allBookmarks, bookmarkKey, gradeBookmark, readerState, REVIEW_INTERVALS } from "../course/readerState";
import { isMastered as isJpMastered } from "../jvocab/srs";
import { getVocabState, reviewWord } from "../jvocab/store";
import { isMastered, Rating, review, type Grade } from "../store/srs";
import { bumpDay, REVLOG_MAX, store, type Progress } from "../store/store";
import { DICTATION_MASTERED_STREAK, getDictations, recordDictation } from "./dictation";
import { recordResult } from "./history";
import type { ReviewItem, ReviewResult } from "./types";

function isoToTimestamp(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const t = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
    : Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** 只选到期项：按到期时间、历史错次、是否已掌握排序，并按 key 去重。 */
export function rankDue(items: ReviewItem[], now: number): ReviewItem[] {
  const seen = new Set<string>();
  const due: ReviewItem[] = [];
  for (const item of items) {
    if (item.due === null || !Number.isFinite(item.due) || item.due > now) continue;
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    due.push(item);
  }
  return due.sort(
    (a, b) =>
      (a.due as number) - (b.due as number) ||
      (Number.isFinite(b.errors) ? Math.max(0, b.errors) : 0) - (Number.isFinite(a.errors) ? Math.max(0, a.errors) : 0) ||
      Number(Boolean(a.mastered)) - Number(Boolean(b.mastered)) ||
      a.key.localeCompare(b.key),
  );
}

/**
 * 记录一次复习结果：写回词汇（FSRS / 日语词汇）、难句收藏或听写记录，并记入中心的本地历史。
 * 返回可展示的结果与下次到期时间。底层记录已被删除时拒绝写入并抛出中文提示。
 */
export function gradeItem(item: ReviewItem, correct: boolean): ReviewResult {
  const now = Date.now();
  let mastered = item.mastered;
  let nextDue: number | null = item.due;

  if (item.kind === "word") {
    if (item.lang === "en") {
      if (!store.get().progress.cards[item.id]) {
        throw new Error("英语词汇记录已删除，无法写入复习结果");
      }
      const grade: Grade = correct ? Rating.Good : Rating.Again;
      const retention = store.get().settings.retention;
      store.progress((p) => {
        const prev = p.cards[item.id];
        if (!prev) return p;
        const card = review(prev, grade, now, retention);
        const next: Progress = {
          ...p,
          cards: { ...p.cards, [item.id]: card },
          revlog: [...(p.revlog ?? []), { id: item.id, g: grade, at: now }].slice(-REVLOG_MAX),
          mistakes: correct
            ? p.mistakes
            : [item.id, ...p.mistakes.filter((x) => x !== item.id)].slice(0, 300),
        };
        return bumpDay(next, { r: 1, c: correct ? 1 : 0 });
      });
      const nextCard = store.get().progress.cards[item.id];
      if (!nextCard) throw new Error("英语词汇记录已删除，无法写入复习结果");
      mastered = isMastered(nextCard);
      nextDue = Number.isFinite(nextCard.due) ? nextCard.due : null;
    } else {
      if (!getVocabState().cards[item.id]) {
        throw new Error("日语词汇记录已删除，无法写入复习结果");
      }
      reviewWord(item.id, correct, "review", { firstTry: true });
      const card = getVocabState().cards[item.id];
      if (!card) throw new Error("日语词汇记录已删除，无法写入复习结果");
      mastered = isJpMastered(card);
      nextDue = isoToTimestamp(card.due);
    }
  } else if (item.kind === "sentence") {
    const findBookmark = () =>
      allBookmarks(readerState()).find((b) => bookmarkKey(b) === item.id && b.lang === item.lang);
    const target = findBookmark();
    if (!target) throw new Error("难句收藏记录已删除，无法写入复习结果");
    gradeBookmark(target, correct ? 3 : 1);
    const updated = findBookmark();
    if (!updated) throw new Error("难句收藏记录已删除，无法写入复习结果");
    const step = Number(updated.step) || 0;
    mastered = step >= REVIEW_INTERVALS.length - 1;
    nextDue = isoToTimestamp(updated.due);
  } else {
    const unitId = item.unitId?.trim();
    const sid = item.sid?.trim();
    if (!unitId || !sid) throw new Error("听写条目缺少单元或句子编号，无法写入复习结果");
    const findRecord = () => getDictations().find((d) => d.unitId === unitId && d.sid === sid);
    if (!findRecord()) throw new Error("听写记录已删除，无法写入复习结果");
    recordDictation(unitId, sid, correct ? 100 : 0, now);
    const rec = findRecord();
    if (!rec) throw new Error("听写记录已删除，无法写入复习结果");
    mastered = rec.streak >= DICTATION_MASTERED_STREAK;
    nextDue = Number.isFinite(rec.due) ? rec.due : null;
  }

  const result: ReviewResult = {
    key: item.key,
    at: now,
    correct,
    mastered,
    nextDue,
    kind: item.kind,
    lang: item.lang,
  };
  recordResult(result);
  return result;
}
