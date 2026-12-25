import { ArrowLeft, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import type { BookId } from "../atlas/types";
import { lessonLabel, type RawLesson } from "../course/data";
import { href } from "../lib/router";
import { draftOf, practiceSummary, type DraftMap } from "./drafts";
import { ExerciseCard } from "./ExerciseCard";
import { StorageNote } from "./StorageNote";
import {
  firstUsageSentence,
  sentenceMap,
  type ComposeLang,
  type ExerciseItem,
} from "./types";

interface Props {
  book: BookId;
  bookTitle: string;
  lang: ComposeLang;
  lesson: RawLesson;
  items: ExerciseItem[];
  drafts: DraftMap;
  available: boolean;
  unitHref: string | null;
  onSentence: (item: ExerciseItem, number: 0 | 1, value: string) => void;
  onTransfer: (item: ExerciseItem, value: string) => void;
  onCheck: (item: ExerciseItem, index: number, checked: boolean) => void;
  onReset: () => void;
}

const LANG_WORD: Record<ComposeLang, string> = { en: "英文", ja: "日语" };

export function ComposeLessonView({
  book,
  bookTitle,
  lang,
  lesson,
  items,
  drafts,
  available,
  unitHref,
  onSentence,
  onTransfer,
  onCheck,
  onReset,
}: Props) {
  const sentences = useMemo(() => sentenceMap(lesson), [lesson]);
  const firstUsage = useMemo(() => firstUsageSentence(lesson), [lesson]);
  const languageWord = LANG_WORD[lang];

  return (
    <div className="page cp-page">
      <nav className="cp-crumbs" aria-label="造句练习导航">
        <a href={href({ page: "compose", book })}>
          <ArrowLeft size={15} /> 全部造句练习
        </a>
        <span aria-hidden="true">·</span>
        <a href={href({ page: "read", book, lesson: lesson.id })}>返回本课解析</a>
        {unitHref && (
          <>
            <span aria-hidden="true">·</span>
            <a href={unitHref}>回到本课课堂</a>
          </>
        )}
        {firstUsage && (
          <>
            <span aria-hidden="true">·</span>
            <a href={href({ page: "read", book, lesson: lesson.id, s: firstUsage.id, view: "usage" })}>
              本课表达的语气与用法
            </a>
          </>
        )}
      </nav>

      <header className="cp-head">
        <p className="eyebrow">造句练习 · {bookTitle}</p>
        <h1 className="display cp-title">
          {lessonLabel(lang, lesson)}. <span lang={lang}>{lesson.title}</span> <small>造句练习</small>
        </h1>
        <p className="lede">
          用本课的关键句法和搭配表达自己的意思。每个目标写两句不同情境的{languageWord}
          ，至少一句联系自己；按要点自查后，再换一种形式或情境写一句。
        </p>
        <p className="cp-guide-line">
          下笔前确定对谁说、在什么场合、表达什么态度；再看目标句法和搭配是否适合。需要时展开“回看课文中的用法”，比较原句的语气与分寸。
        </p>
        <p className="muted cp-tip">
          {lang === "ja"
            ? "先确定说给谁听，再选择普通体或敬体。注意助词、动词变形与句尾是否配合；日语可以省略已知信息，自写时要让读者看得懂所指。"
            : "结构中的 S 表示主语，V 表示动词原形，sb/sth 表示人或事物，V-ing 表示动词-ing形式，past participle 表示过去分词。"}
        </p>
        <StorageNote available={available} book={book} />
      </header>

      <div className="cp-toolbar">
        <p className="cp-summary" role="status">
          {practiceSummary(items, drafts)}
        </p>
        <button type="button" className="btn btn-ghost cp-reset" onClick={onReset}>
          <RotateCcw size={15} /> 清空本课草稿
        </button>
      </div>

      {items.length ? (
        <div className="cp-items">
          {items.map((item, index) => (
            <ExerciseCard
              key={item.id}
              book={book}
              lessonId={lesson.id}
              lang={lang}
              index={index}
              item={item}
              sentence={sentences.get(item.sentenceId)}
              draft={draftOf(drafts, item.id)}
              onSentence={onSentence}
              onTransfer={onTransfer}
              onCheck={onCheck}
            />
          ))}
        </div>
      ) : (
        <div className="cp-empty">
          <h2>本课暂无造句练习</h2>
          <p>这篇课文还没有对应的句法与搭配造句目标，可以先回看逐句解析。</p>
        </div>
      )}
    </div>
  );
}
