// 课程完成状态的统一入口：合并课堂课件进度（Progress.lessons）与阅读器完成标记（ReaderState.nceCompleted/jpCompleted）。
// 合并为只读投影，不写回存储；任一侧无需修改时保留原引用。
import { useMemo } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId, UnitSummary } from "../atlas/types";
import { flush, store, useStore, type LessonProgress, type Progress } from "../store/store";
import { JP_KEYS, readerState, updateReaderState, useReaderState, type ReaderState } from "./readerState";

type CompletedTable = "nceCompleted" | "jpCompleted";

const selectProgress = (s: { progress: Progress }) => s.progress;

/** 与周报统计口径一致：只有有限正数才算有效的历史完成时间。 */
const validTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

const tableOf = (book: BookId): CompletedTable => (book >= 5 ? "jpCompleted" : "nceCompleted");

/** 册号 → readerState 的册键：新概念 "1".."4"，标日 "beginner-1".."advanced-2"。 */
const bookKeyOf = (book: BookId): string | undefined => {
  if (book >= 1 && book <= 4) return String(book);
  const index = book - 5;
  return index >= 0 && index < JP_KEYS.length ? JP_KEYS[index] : undefined;
};

/** 课堂进度的有效完成时间：优先 completedAt，缺失时退回 lastAt；无效时间（含 0）不算。 */
const progressCompletedAt = (lp: LessonProgress | undefined): number | undefined => {
  if (!lp || lp.status !== "done") return undefined;
  if (validTime(lp.completedAt)) return lp.completedAt;
  return validTime(lp.lastAt) ? lp.lastAt : undefined;
};

type CompletedTableMap = Record<string, Record<string, number>>;
const COMPLETED_TABLES: readonly CompletedTable[] = ["nceCompleted", "jpCompleted"];

/** 只保留原始 reader 表中有效的完成时间，剔除 0、布尔、字符串等无效值。 */
function sanitizedTable(source: CompletedTableMap | undefined): CompletedTableMap {
  const out: CompletedTableMap = {};
  if (!source || typeof source !== "object") return out;
  for (const [bookKey, bookMap] of Object.entries(source)) {
    if (!bookMap || typeof bookMap !== "object") continue;
    const clean: Record<string, number> = {};
    for (const [lessonId, raw] of Object.entries(bookMap)) {
      if (validTime(raw)) clean[lessonId] = raw;
    }
    if (Object.keys(clean).length) out[bookKey] = clean;
  }
  return out;
}

function readerCompletedAt(reader: ReaderState, unit: UnitSummary): number | undefined {
  const bookKey = bookKeyOf(unit.book);
  const lessonId = unit.lessonId;
  if (!bookKey || !lessonId) return undefined;
  const raw = reader[tableOf(unit.book)]?.[bookKey]?.[lessonId];
  return validTime(raw) ? raw : undefined;
}

/**
 * 合并两个旧来源的课程完成记录：按 atlas 课文的 book + lessonId 映射，两侧投影都包含任一来源的完成记录。
 * 不写回存储；无变化时返回原对象引用，仅复制发生变化的层级。
 */
export function mergeCourseProgress(
  units: readonly UnitSummary[],
  progress: Progress,
  reader: ReaderState,
): { progress: Progress; reader: ReaderState } {
  const lessons = progress.lessons;
  let nextLessons: Record<string, LessonProgress> | null = null;
  const nextTables: Partial<Record<CompletedTable, CompletedTableMap>> = {};

  // 原始 reader 中的无效值（0 / 布尔 / 字符串 / 非有限数）不进入投影；课堂未知日期的 0 由下方写入。
  for (const table of COMPLETED_TABLES) {
    const source = reader[table];
    if (!source || typeof source !== "object") continue;
    let invalid = false;
    outer: for (const bookMap of Object.values(source)) {
      if (!bookMap || typeof bookMap !== "object") continue;
      for (const raw of Object.values(bookMap)) {
        if (!validTime(raw)) {
          invalid = true;
          break outer;
        }
      }
    }
    if (invalid) nextTables[table] = sanitizedTable(source);
  }

  for (const unit of units) {
    const lessonId = unit.lessonId;
    const bookKey = bookKeyOf(unit.book);
    const table = tableOf(unit.book);
    const lp = lessons?.[unit.id];
    const lpDone = lp?.status === "done";
    const lpAt = lpDone ? progressCompletedAt(lp) : undefined;
    const readerAt = readerCompletedAt(reader, unit);
    const done = lpDone || readerAt !== undefined;
    if (!done) continue;

    // 两处都有有效时间时取最早；课堂 done 但两处时间都无效时保持已完成且不编造日期。
    const at = lpAt !== undefined && readerAt !== undefined ? Math.min(lpAt, readerAt) : lpAt ?? readerAt;

    if (lp) {
      if (at !== undefined && (lp.status !== "done" || lp.completedAt !== at)) {
        if (!nextLessons) nextLessons = { ...lessons };
        nextLessons[unit.id] = { ...lp, status: "done", completedAt: at };
      }
    } else if (at !== undefined) {
      if (!nextLessons) nextLessons = { ...lessons };
      nextLessons[unit.id] = { status: "done", lastAt: at, completedAt: at, listenCount: 0 };
    }

    if (!lessonId || !bookKey) continue;
    const desired = at ?? 0;
    const raw = reader[table]?.[bookKey]?.[lessonId];
    if (validTime(raw) && raw === desired) continue;
    let tableCopy = nextTables[table];
    if (!tableCopy) {
      tableCopy = sanitizedTable(reader[table]);
      nextTables[table] = tableCopy;
    }
    const bookCopy = (tableCopy[bookKey] ||= {});
    bookCopy[lessonId] = desired;
  }

  let nextProgress = progress;
  if (nextLessons) nextProgress = { ...progress, lessons: nextLessons };

  let nextReader = reader;
  const changedTables = Object.keys(nextTables) as CompletedTable[];
  if (changedTables.length) {
    nextReader = { ...reader };
    for (const table of changedTables) nextReader[table] = nextTables[table]!;
  }

  return { progress: nextProgress, reader: nextReader };
}

/** 仅由“标记完成”新建且没有任何学习记录的占位行：保留含 0 分的听写、听课、行号与其他字段。 */
function isDonePlaceholder(lp: LessonProgress): boolean {
  return (
    lp.status === "done" &&
    lp.listenCount === 0 &&
    lp.completedAt !== undefined &&
    lp.lastAt === lp.completedAt &&
    Object.keys(lp).every((k) => k === "status" || k === "lastAt" || k === "completedAt" || k === "listenCount")
  );
}

/** 切换一课完成状态：写入时两套存储使用同一时间；撤销时仅删除无学习记录的完成占位行，其余清除完成标记。 */
function toggleUnit(unit: UnitSummary): boolean {
  const progress = store.get().progress;
  const reader = readerState();
  const lp = progress.lessons?.[unit.id];
  const lpDone = lp?.status === "done";
  const readerAt = readerCompletedAt(reader, unit);
  const completed = lpDone || readerAt !== undefined;

  const bookKey = bookKeyOf(unit.book);
  const lessonId = unit.lessonId;
  const table = tableOf(unit.book);
  const readerBook = bookKey && lessonId ? reader[table]?.[bookKey] : undefined;
  const hasReaderEntry = Boolean(readerBook && lessonId && Object.prototype.hasOwnProperty.call(readerBook, lessonId));

  if (!completed) {
    const now = Date.now();
    store.progress((p) => {
      const prev = p.lessons[unit.id];
      const nextLesson: LessonProgress = prev
        ? { ...prev, status: "done", completedAt: now }
        : { status: "done", lastAt: now, completedAt: now, listenCount: 0 };
      return { ...p, lessons: { ...p.lessons, [unit.id]: nextLesson } };
    });
    if (bookKey && lessonId) {
      updateReaderState((s) => {
        const tableData = (s[table] ||= {});
        const bookMap = (tableData[bookKey] ||= {});
        bookMap[lessonId] = now;
      });
    }
    flush();
    return true;
  }

  let clearedProgress = false;
  if (lp && (lp.status === "done" || lp.completedAt !== undefined)) {
    store.progress((p) => {
      const cur = p.lessons[unit.id];
      if (!cur || (cur.status !== "done" && cur.completedAt === undefined)) return p;
      if (isDonePlaceholder(cur)) {
        const nextLessons = { ...p.lessons };
        delete nextLessons[unit.id];
        return { ...p, lessons: nextLessons };
      }
      const nextLesson: LessonProgress = { ...cur, status: "learning" };
      delete nextLesson.completedAt;
      return { ...p, lessons: { ...p.lessons, [unit.id]: nextLesson } };
    });
    clearedProgress = true;
  }

  if (hasReaderEntry && bookKey && lessonId) {
    updateReaderState((s) => {
      const tableData = s[table];
      const bookMap = tableData?.[bookKey];
      if (!bookMap || !Object.prototype.hasOwnProperty.call(bookMap, lessonId)) return;
      delete bookMap[lessonId];
      if (Object.keys(bookMap).length === 0) {
        delete tableData![bookKey];
        if (Object.keys(tableData!).length === 0) delete s[table];
      }
    });
  }

  if (clearedProgress) flush();
  return false;
}

export function useCourseProgress(): {
  progress: Progress;
  reader: ReaderState;
  toggle: (unit: UnitSummary) => boolean;
} {
  const atlas = useAtlas();
  const progress = useStore(selectProgress);
  const reader = useReaderState();
  const merged = useMemo(
    () => mergeCourseProgress(atlas.units, progress, reader),
    [atlas.units, progress, reader],
  );
  return { progress: merged.progress, reader: merged.reader, toggle: toggleUnit };
}
