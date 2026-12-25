import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId } from "../atlas/types";
import { ComposeIndexView } from "../compose/IndexView";
import { ComposeLessonView } from "../compose/LessonView";
import {
  draftOf,
  isTouched,
  loadDraftStore,
  saveDraftStore,
  type Draft,
  type DraftStore,
} from "../compose/drafts";
import { asExerciseSet, langOfBook, resolveLessonId, type ExerciseItem } from "../compose/types";
import {
  lessonLabel,
  loadCourseIndex,
  loadCourseLesson,
  type CourseIndex,
  type CourseLesson,
} from "../course/data";
import { logActivity } from "../course/readerState";
import { go, href, type Route } from "../lib/router";
import { toast } from "../ui/Toast";
import "../styles/compose.css";

type Loaded<T> = { key: string; value: T } | { key: string; error: string };

function useLoad<T>(key: string | null, load: () => Promise<T>): T | string | null {
  const [state, setState] = useState<Loaded<T> | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!key) return;
    let live = true;
    loadRef.current().then(
      (value) => live && setState({ key, value }),
      (error: Error) => live && setState({ key, error: error.message }),
    );
    return () => {
      live = false;
    };
  }, [key]);
  if (!key || !state || state.key !== key) return null;
  return "error" in state ? state.error : state.value;
}

function Status({ text, error }: { text: string; error?: boolean }) {
  return (
    <div className="page cp-page">
      <div className="cp-empty" role="status">
        {error ? <h2>造句练习读取失败</h2> : <Loader2 size={26} className="nce-spin" />}
        <p>{text}</p>
      </div>
    </div>
  );
}

export function ComposePage({ route }: { route: Extract<Route, { page: "compose" }> }) {
  const book: BookId = route.book;
  const lang = langOfBook(book);
  const atlas = useAtlas();

  const index = useLoad<CourseIndex>(`b${book}`, () => loadCourseIndex(book));
  const indexReady = index && typeof index !== "string" ? index : null;
  const lessonId = route.lesson && indexReady ? resolveLessonId(indexReady.catalog, route.lesson) : null;

  // 第一册偶数课（L02）归入合并条目（L01），地址随之规范化。
  useEffect(() => {
    if (route.lesson && lessonId && lessonId !== route.lesson) go({ page: "compose", book, lesson: lessonId }, null, true);
  }, [book, lessonId, route.lesson]);

  const lessonData = useLoad<CourseLesson>(lessonId ? `b${book}/${lessonId}` : null, () =>
    loadCourseLesson(book, lessonId as string),
  );

  const [store, setStore] = useState<DraftStore & { book: BookId }>(() => ({ ...loadDraftStore(book), book }));
  const drafts = useMemo(
    () => (store.book === book ? store : { ...loadDraftStore(book), book }),
    [store, book],
  );
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  useEffect(() => {
    if (store.book !== book) setStore(drafts);
  }, [book, store.book, drafts]);

  // 每个练习目标在本次打开时首次动笔记一笔学习活动。
  const logged = useRef(new Set<string>());

  const commit = useCallback(
    (map: Map<string, Draft>) => {
      const base = draftsRef.current;
      const available = base.available && saveDraftStore(book, map);
      if (base.available && !available) toast("当前浏览器无法保存后续修改，暂存在本页。", "warn");
      const next = { map, available, book };
      draftsRef.current = next;
      setStore(next);
    },
    [book],
  );

  const updateDraft = useCallback(
    (item: ExerciseItem, change: (draft: Draft) => Draft) => {
      const next = new Map(draftsRef.current.map);
      const draft = change(draftOf(next, item.id));
      next.set(item.id, draft);
      commit(next);
      if (isTouched(draft) && !logged.current.has(item.id)) {
        logged.current.add(item.id);
        logActivity(lang === "ja" ? "jp" : "practice", 1);
      }
    },
    [commit, lang],
  );

  const onSentence = useCallback(
    (item: ExerciseItem, number: 0 | 1, value: string) =>
      updateDraft(item, (draft) => {
        const sentences: [string, string] = [...draft.sentences];
        sentences[number] = value;
        return { ...draft, sentences };
      }),
    [updateDraft],
  );
  const onTransfer = useCallback(
    (item: ExerciseItem, value: string) => updateDraft(item, (draft) => ({ ...draft, transfer: value })),
    [updateDraft],
  );
  const onCheck = useCallback(
    (item: ExerciseItem, checkIndex: number, checked: boolean) =>
      updateDraft(item, (draft) => {
        if (checkIndex < 0 || checkIndex >= item.checklist.length) return draft;
        const checks = [...draft.checks];
        for (let i = 0; i < checkIndex; i++) checks[i] = Boolean(checks[i]);
        checks[checkIndex] = checked;
        return { ...draft, checks };
      }),
    [updateDraft],
  );

  const lesson = lessonData && typeof lessonData !== "string" ? lessonData.lesson : null;
  const items = useMemo(
    () => (lessonData && typeof lessonData !== "string" ? asExerciseSet(lessonData.exercise)?.items ?? [] : []),
    [lessonData],
  );

  const onReset = useCallback(() => {
    if (!items.length) return;
    if (!window.confirm("确定清空本课所有造句草稿与自查勾选吗？清空后无法恢复。")) return;
    const next = new Map(draftsRef.current.map);
    for (const item of items) next.delete(item.id);
    commit(next);
    toast("已清空本课造句草稿");
  }, [commit, items]);

  const unitHref = useMemo(() => {
    if (!lessonId) return null;
    const unit = atlas.unitsByBook.get(book)?.find((u) => u.lessonId === lessonId);
    return unit ? href({ page: "lesson", id: unit.id }) : null;
  }, [atlas.unitsByBook, book, lessonId]);

  const title = indexReady
    ? lesson
      ? `${indexReady.book.title} · ${lessonLabel(lang, lesson)}. ${lesson.title} · 造句练习`
      : `${indexReady.book.title} · 造句练习`
    : null;
  useEffect(() => {
    if (!title) return;
    const prev = document.title;
    document.title = title;
    return () => {
      document.title = prev;
    };
  }, [title]);

  if (typeof index === "string") return <Status text={index} error />;
  if (!indexReady) return <Status text="正在载入…" />;

  if (!route.lesson) {
    return (
      <ComposeIndexView book={book} index={indexReady} lang={lang} drafts={drafts.map} available={drafts.available} />
    );
  }

  if (!indexReady.catalog.some((entry) => entry.id === lessonId)) {
    return <Status text="目录中没有这篇课文。" error />;
  }
  if (typeof lessonData === "string") return <Status text={lessonData} error />;
  if (!lesson) return <Status text="正在载入…" />;

  return (
    <ComposeLessonView
      book={book}
      bookTitle={indexReady.book.title}
      lang={lang}
      lesson={lesson}
      items={items}
      drafts={drafts.map}
      available={drafts.available}
      unitHref={unitHref}
      onSentence={onSentence}
      onTransfer={onTransfer}
      onCheck={onCheck}
      onReset={onReset}
    />
  );
}
