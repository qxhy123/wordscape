// 课文抬头：返回链接、课号与标题、精读完成、隐藏分析、学习流程与阅读模式菜单。
import { ArrowLeft, Check, Circle, Eye, EyeOff, Hammer, PenLine, Settings2, Tags } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { lessonLabel } from "../course/data";
import { isLessonDone, toggleLessonDone, updateReaderState, useReaderState } from "../course/readerState";
import { href } from "../lib/router";
import { cue } from "../lib/sound";
import { toast } from "../ui/Toast";
import { useReader } from "./context";
import { BlindToggle, LessonVideo } from "./extras";
import { lessonFlowProgress } from "./ReadBrief";

interface Props {
  sentenceCount: number;
  hideAnalysis: boolean;
  onToggleAnalysis: () => void;
}

export function ReadHeader({ sentenceCount, hideAnalysis, onToggleAnalysis }: Props) {
  const atlas = useAtlas();
  const { book, bookId, lesson, lang, syntaxOn, irregOn } = useReader();
  const rs = useReaderState();
  const done = isLessonDone(rs, book, lesson.id);
  const unit = atlas.unitsByBook.get(bookId)?.find((u) => u.lessonId === lesson.id);
  const flow = lessonFlowProgress(lang, book.key, lesson.id);
  const label = lessonLabel(lang, { number: lesson.number, lessonNumbers: lesson.lessonNumbers, label: lesson.label ?? undefined });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [menuOpen]);

  const onDone = () => {
    const now = toggleLessonDone(book, lesson.id);
    void cue(now ? "complete" : "tap");
    toast(now ? `已标记 ${lesson.id} 为精读完成` : `已取消 ${lesson.id} 的精读标记`, now ? "ok" : "info");
  };
  const setPref = (key: "syntaxColor" | "irregularColor", on: boolean) =>
    updateReaderState((s) => {
      s[key] = on;
    });

  return (
    <header className="rd-head">
      <div className="rd-crumbs">
        <a className="btn btn-ghost rd-back" href={unit ? href({ page: "lesson", id: unit.id }) : href({ page: "books", book: bookId })}>
          <ArrowLeft size={15} /> {unit ? "回到课堂" : "返回书架"}
        </a>
        <span className="eyebrow">{book.title}</span>
      </div>
      <p className="rd-meta">
        {lang === "ja" ? label : `Lesson ${label}`}
        {lesson.book_pages?.length ? ` · 书页 ${lesson.book_pages.join("、")}` : ""} · {lesson.paragraphs.length} {book.paragraphLabel || "段"} ·{" "}
        {sentenceCount} {lang === "ja" ? "处讲解" : "句"}
      </p>
      <h1 className="rd-title" lang={lang}>{lesson.title}</h1>
      {lesson.pairedLessonTitle && (
        <p className="rd-paired">
          配套句型课：<span lang={lang}>{lesson.pairedLessonTitle}</span>
        </p>
      )}
      <div className="rd-actions">
        <LessonVideo />
        <button type="button" className={`chip chip-btn${done ? " is-on rd-done" : ""}`} aria-pressed={done} onClick={onDone}>
          {done ? <Check size={14} /> : <Circle size={14} />} {done ? "已精读" : "标记已精读"}
        </button>
        <button type="button" className="chip chip-btn" aria-expanded={!hideAnalysis} onClick={onToggleAnalysis}>
          {hideAnalysis ? <Eye size={14} /> : <EyeOff size={14} />} {hideAnalysis ? "显示分析" : "隐藏分析"}
        </button>
        <a className={`chip chip-btn${flow.practice >= 3 ? " is-on" : ""}`} href={href({ page: "compose", book: bookId, lesson: lesson.id })}>
          <PenLine size={14} /> 造句 {flow.practice}/3
        </a>
        <a className={`chip chip-btn${flow.workshop >= 5 ? " is-on" : ""}`} href={href({ page: "workshop", book: bookId, id: lesson.id })}>
          <Hammer size={14} /> 工坊 {flow.workshop}/5
        </a>
        <a className="chip chip-btn" href={href({ page: "grammar", book: bookId })}>
          <Tags size={14} /> 语法索引
        </a>
        <div className="rd-options" ref={menuRef}>
          <button type="button" className={`chip chip-btn${menuOpen ? " is-on" : ""}`} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
            <Settings2 size={14} /> 阅读模式
          </button>
          {menuOpen && (
            <div className="rd-options-menu" role="menu">
              <BlindToggle />
              <button type="button" className={`chip chip-btn${syntaxOn ? " is-on" : ""}`} aria-pressed={syntaxOn} onClick={() => setPref("syntaxColor", !syntaxOn)}>
                {syntaxOn ? "句法着色：开" : "句法着色：关"}
              </button>
              {lang === "en" && (
                <button type="button" className={`chip chip-btn${irregOn ? " is-on" : ""}`} aria-pressed={irregOn} onClick={() => setPref("irregularColor", !irregOn)}>
                  {irregOn ? "不规则动词：开" : "不规则动词：关"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
