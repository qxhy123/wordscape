import { ArrowLeft, ArrowRight } from "lucide-react";
import type { BookId } from "../atlas/types";
import { lessonLabel, type CourseIndex } from "../course/data";
import { href } from "../lib/router";
import { lessonPracticeDone, type DraftMap } from "./drafts";
import { StorageNote } from "./StorageNote";
import type { ComposeLang } from "./types";

interface Props {
  book: BookId;
  index: CourseIndex;
  lang: ComposeLang;
  drafts: DraftMap;
  available: boolean;
}

export function ComposeIndexView({ book, index, lang, drafts, available }: Props) {
  const languageWord = lang === "ja" ? "日语" : "英文";
  return (
    <div className="page cp-page">
      <header className="cp-head">
        <div className="cp-head-row">
          <div>
            <p className="eyebrow">造句练习 · {index.book.title}</p>
            <h1 className="display">句法与搭配造句</h1>
          </div>
          <a className="btn btn-ghost cp-back-btn" href={href({ page: "books", book })}>
            <ArrowLeft size={16} /> 返回课程
          </a>
        </div>
        <p className="lede">
          把课文里的表达用到自己的生活中。每课选取关键句法或搭配目标：每个目标先写两句不同情境的
          {languageWord}，至少一句联系自己，再自查、改写和迁移。
        </p>
        <p className="cp-guide-line">
          下笔前想清楚：你在对谁说、在什么场合、想表达什么态度。可回看原句的上下文与表达用法，再选择合适的语气。
        </p>
        <p className="cp-guide-line">
          先独立造句，再展开参考例句。例句帮助比较用法，你可以写出不同而正确的表达。
        </p>
        <StorageNote available={available} book={book} />
      </header>

      <section className="cp-list" aria-label="造句练习目录">
        {index.catalog.map((lesson) => {
          const done = lessonPracticeDone(drafts, lesson.id);
          const complete = done >= 3;
          const text = `${lessonLabel(lang, lesson)}. ${lesson.title}`;
          return (
            <a
              key={lesson.id}
              className={`cp-lesson${complete ? " is-done" : ""}`}
              href={href({ page: "compose", book, lesson: lesson.id })}
              aria-label={`${text}，已练 ${done}/3`}
            >
              <span className="cp-lesson-label">{lessonLabel(lang, lesson)}</span>
              <span className="cp-lesson-title" lang={lang}>
                {lesson.title}
              </span>
              <span className="cp-lesson-progress" title={`已练 ${done}/3`}>
                <span className="cp-dots" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <i key={i} className={i < done ? "is-on" : ""} />
                  ))}
                </span>
                <span className="cp-count">{done}/3</span>
                <ArrowRight size={14} className="cp-arrow" aria-hidden="true" />
              </span>
            </a>
          );
        })}
      </section>
    </div>
  );
}
