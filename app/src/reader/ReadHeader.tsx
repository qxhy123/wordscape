// 课文抬头：返回链接、课号与标题、课文完成、隐藏分析、学习流程与阅读模式菜单。
import { ArrowLeft, Check, Circle, Ellipsis, Eye, EyeOff, FileText, Hammer, PenLine, Settings2, Tags } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { lessonLabel } from "../course/data";
import { LessonReport } from "../course/LessonReport";
import { useCourseProgress } from "../course/progress";
import { isLessonDone, toggleLessonDone, updateReaderState } from "../course/readerState";
import { getLessonProgress } from "../store/store";
import { href } from "../lib/router";
import { cue } from "../lib/sound";
import { toast } from "../ui/Toast";
import { useReader } from "./context";
import { OfflineLesson } from "./OfflineLesson";
import { BlindToggle, LessonVideo } from "./extras";
import { lessonFlowProgress } from "./ReadBrief";
import { ReadingPreferences } from "./ReadingPreferences";

interface Props {
  sentenceCount: number;
  hideAnalysis: boolean;
  compact: boolean;
  onToggleAnalysis: () => void;
}

export function ReadHeader({ sentenceCount, hideAnalysis, compact, onToggleAnalysis }: Props) {
  const atlas = useAtlas();
  const { book, bookId, lesson, lang, syntaxOn, irregOn } = useReader();
  const { progress, reader, toggle } = useCourseProgress();
  const unit = atlas.unitsByBook.get(bookId)?.find((u) => u.lessonId === lesson.id);
  const done = unit
    ? getLessonProgress(progress, unit.id)?.status === "done"
    : isLessonDone(reader, book, lesson.id);
  const flow = lessonFlowProgress(lang, book.key, lesson.id);
  const label = lessonLabel(lang, { number: lesson.number, lessonNumbers: lesson.lessonNumbers, label: lesson.label ?? undefined });
  const reportLessonId = unit?.lessonId || lesson.id;
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeReport = useCallback(() => setReportOpen(false), []);

  useEffect(() => {
    setReportOpen(false);
  }, [lesson.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const onDone = () => {
    const now = unit ? toggle(unit) : toggleLessonDone(book, lesson.id);
    void cue(now ? "complete" : "tap");
    if (now) {
      if (reportLessonId) setReportOpen(true);
      else toast(`已完成 ${lesson.id}`, "ok");
    } else {
      setReportOpen(false);
      toast(`已取消 ${lesson.id} 的完成标记`, "info");
    }
  };
  const setPref = (key: "syntaxColor" | "irregularColor", on: boolean) =>
    updateReaderState((s) => {
      s[key] = on;
    });
  const backHref = unit ? href({ page: "lesson", id: unit.id }) : href({ page: "books", book: bookId });
  const backLabel = unit ? "回到课堂" : "返回书架";
  const doneButton = (
    <button type="button" className={`chip chip-btn${done ? " is-on rd-done" : ""}`} aria-pressed={done} onClick={onDone}>
      {done ? <Check size={14} /> : <Circle size={14} />} {done ? "已完成" : "标记完成"}
    </button>
  );
  const reportButton = done && reportLessonId ? (
    <button type="button" className="chip chip-btn" onClick={() => setReportOpen(true)}>
      <FileText size={14} /> 学习报告
    </button>
  ) : null;
  const analysisButton = (
    <button type="button" className="chip chip-btn" aria-expanded={!hideAnalysis} onClick={onToggleAnalysis}>
      {hideAnalysis ? <Eye size={14} /> : <EyeOff size={14} />} {hideAnalysis ? "显示分析" : "隐藏分析"}
    </button>
  );
  const syntaxButton = (
    <button type="button" className={`chip chip-btn${syntaxOn ? " is-on" : ""}`} aria-pressed={syntaxOn} onClick={() => setPref("syntaxColor", !syntaxOn)}>
      {syntaxOn ? "句法着色：开" : "句法着色：关"}
    </button>
  );
  const irregButton = lang === "en" && (
    <button type="button" className={`chip chip-btn${irregOn ? " is-on" : ""}`} aria-pressed={irregOn} onClick={() => setPref("irregularColor", !irregOn)}>
      {irregOn ? "不规则动词：开" : "不规则动词：关"}
    </button>
  );
  const flowLinks = (
    <>
      <a className={`chip chip-btn${flow.practice >= 3 ? " is-on" : ""}`} href={href({ page: "compose", book: bookId, lesson: lesson.id })}>
        <PenLine size={14} /> 造句 {flow.practice}/3
      </a>
      <a className={`chip chip-btn${flow.workshop >= 5 ? " is-on" : ""}`} href={href({ page: "workshop", book: bookId, id: lesson.id })}>
        <Hammer size={14} /> 工坊 {flow.workshop}/5
      </a>
      <a className="chip chip-btn" href={href({ page: "grammar", book: bookId })}>
        <Tags size={14} /> 语法索引
      </a>
    </>
  );

  return (
    <>
      <header className="rd-head">
      <div className="rd-crumbs">
        <a className="btn btn-ghost rd-back" href={backHref} aria-label={backLabel}>
          <ArrowLeft size={15} /> <span className="rd-back-text">{backLabel}</span>
        </a>
        <span className="eyebrow">{book.title}</span>
      </div>
      <p className="rd-meta">
        {lang === "ja" ? label : `Lesson ${label}`}
        {lesson.book_pages?.length ? ` · 书页 ${lesson.book_pages.join("、")}` : ""} · {lesson.paragraphs.length} {book.paragraphLabel || "段"} ·{" "}
        {sentenceCount} {lang === "ja" ? "处讲解" : "句"}
        {compact && <> · {book.title}</>}
      </p>
      <h1 className="rd-title" lang={lang} title={lesson.title}>{lesson.title}</h1>
      {lesson.pairedLessonTitle && (
        <p className="rd-paired">
          配套句型课：<span lang={lang}>{lesson.pairedLessonTitle}</span>
        </p>
      )}
      <div className="rd-actions">
        {compact ? (
          <>
            {analysisButton}
            <div className="rd-options" ref={menuRef}>
              <button
                type="button"
                className={`chip chip-btn${menuOpen ? " is-on" : ""}`}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="更多工具"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <Ellipsis size={15} /> 更多
              </button>
              <div className="rd-options-menu" hidden={!menuOpen} role="menu" aria-label="更多工具">
                <div className="rd-more-item" onClick={() => setMenuOpen(false)}>
                  <LessonVideo />
                </div>
                <div className="rd-more-item" onClick={() => setMenuOpen(false)}>
                  {doneButton}
                </div>
                {reportButton && (
                  <div className="rd-more-item" onClick={() => setMenuOpen(false)}>
                    {reportButton}
                  </div>
                )}
                {flowLinks}
                <div className="rd-more-item" onClick={() => setMenuOpen(false)}>
                  <OfflineLesson />
                </div>
                <span className="rd-more-sep" role="separator" />
                <BlindToggle />
                {syntaxButton}
                {irregButton}
                <ReadingPreferences onOpen={() => setMenuOpen(false)} />
              </div>
            </div>
          </>
        ) : (
          <>
            <LessonVideo />
            {doneButton}
            {reportButton}
            {analysisButton}
            {flowLinks}
            <div className="rd-options" ref={menuRef}>
              <button type="button" className={`chip chip-btn${menuOpen ? " is-on" : ""}`} aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((v) => !v)}>
                <Settings2 size={14} /> 阅读模式
              </button>
              <div className="rd-options-menu" hidden={!menuOpen} role="menu" aria-label="阅读模式">
                <BlindToggle />
                {syntaxButton}
                {irregButton}
                <ReadingPreferences onOpen={() => setMenuOpen(false)} />
                <div className="rd-more-item" onClick={() => setMenuOpen(false)}>
                  <OfflineLesson />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      </header>
      {reportOpen && reportLessonId && (
        <LessonReport
          book={bookId}
          lessonId={reportLessonId}
          title={lesson.title}
          onClose={closeReport}
        />
      )}
    </>
  );
}
