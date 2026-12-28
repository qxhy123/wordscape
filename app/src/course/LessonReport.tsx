import { ArrowRight, BookOpen, Bookmark, Check, Circle, Hammer, Headphones, PenLine, type LucideIcon } from "lucide-react";
import { useAtlas } from "../atlas/context";
import type { BookId } from "../atlas/types";
import { href } from "../lib/router";
import { lessonFlowProgress } from "../reader/ReadBrief";
import { getLessonProgress, useStore } from "../store/store";
import { Sheet } from "../ui/Sheet";
import { isJapaneseBook } from "./data";
import { useCourseProgress } from "./progress";
import { JP_KEYS, useReaderState } from "./readerState";
import "../styles/lesson-report.css";

interface Props {
  book: BookId;
  lessonId: string;
  title: string;
  onClose: () => void;
}

type TrainingId = "dictation" | "compose" | "workshop";

interface Training {
  id: TrainingId;
  label: string;
  meta: string;
  href: string;
  icon: LucideIcon;
}

interface Recommendation {
  id: TrainingId | "next" | "catalog";
  title: string;
  desc: string;
  cta: string;
  href: string;
  icon: LucideIcon;
}

const LESSON_NUMBER = /^L(\d+)$/;

export function LessonReport({ book, lessonId, title, onClose }: Props) {
  const atlas = useAtlas();
  const reader = useReaderState();
  const progress = useStore((s) => s.progress);
  const { progress: courseProgress } = useCourseProgress();

  const ja = isJapaneseBook(book);
  const lang = ja ? "ja" : "en";
  const bookKey = ja ? JP_KEYS[book - 5] ?? String(book) : String(book);

  // 课号按目录顺序匹配，兼容第一册合并课（L01=1–2）、日语单元补充（R01）与跨册起始课号（L25/L13）。
  const units = atlas.unitsByBook.get(book) ?? [];
  const parsed = LESSON_NUMBER.exec(lessonId);
  const lessonNumber = parsed ? Number(parsed[1]) : null;
  const unit =
    units.find((u) => u.lessonId === lessonId) ??
    units.find((u) => u.id === lessonId) ??
    (lessonNumber !== null ? units.find((u) => u.lessonFrom <= lessonNumber && lessonNumber <= u.lessonTo) : undefined);
  const courseLessonId = unit?.lessonId ?? lessonId;
  const done = unit
    ? getLessonProgress(courseProgress, unit.id)?.status === "done"
    : Boolean((ja ? reader.jpCompleted : reader.nceCompleted)?.[bookKey]?.[courseLessonId]);
  const unitIndex = unit ? units.findIndex((u) => u.id === unit.id) : -1;
  const nextUnit = unitIndex >= 0 ? units[unitIndex + 1] : undefined;

  const bookmarkCount = ja
    ? (reader.jpBookmarks ?? []).filter((b) => b.bookId === bookKey && b.lessonId === courseLessonId).length
    : (reader.nceBookmarks ?? []).filter((b) => b.book === Number(bookKey) && b.lessonId === courseLessonId).length;

  const flow = lessonFlowProgress(lang, bookKey, courseLessonId);
  const dictationBest = unit ? getLessonProgress(progress, unit.id)?.dictationBest : undefined;

  const dictationHref = unit
    ? href({ page: "lesson", id: unit.id, tab: "dictation" })
    : href({ page: "read", book, lesson: courseLessonId });
  const composeHref = href({ page: "compose", book, lesson: courseLessonId });
  const workshopHref = href({ page: "workshop", book, id: courseLessonId });
  const catalogHref = href({ page: "books", book });
  const nextHref = nextUnit ? href({ page: "lesson", id: nextUnit.id }) : null;
  const nextName = nextUnit
    ? nextUnit.titleEn && nextUnit.titleEn !== nextUnit.lessonLabel
      ? `${nextUnit.lessonLabel} · ${nextUnit.titleEn}`
      : nextUnit.lessonLabel
    : "";

  const trainings: Training[] = [
    {
      id: "dictation",
      label: "句子听写",
      meta: dictationBest === undefined ? "未练" : `最高 ${dictationBest}%`,
      href: dictationHref,
      icon: Headphones,
    },
    { id: "compose", label: "造句练习", meta: `草稿 ${flow.practice}/3`, href: composeHref, icon: PenLine },
    { id: "workshop", label: "整课工坊", meta: flow.workshop === 0 ? "未练" : `${flow.workshop}/5`, href: workshopHref, icon: Hammer },
  ];

  // 只产生一个建议下一步：未练听写 > 未完成造句 > 未完成工坊 > 下一课（末课回本册目录）。
  let rec: Recommendation;
  if (dictationBest === undefined) {
    rec = {
      id: "dictation",
      title: "句子听写",
      desc: "听写本课原句，检查哪些词还没听清。",
      cta: "开始听写",
      href: dictationHref,
      icon: Headphones,
    };
  } else if (flow.practice < 3) {
    rec = {
      id: "compose",
      title: "造句练习",
      desc: `造句已有 ${flow.practice}/3，继续把本课表达写出来。`,
      cta: "继续造句",
      href: composeHref,
      icon: PenLine,
    };
  } else if (flow.workshop < 5) {
    rec = {
      id: "workshop",
      title: "整课工坊",
      desc: `工坊进度 ${flow.workshop}/5，继续巩固本课。`,
      cta: "继续工坊",
      href: workshopHref,
      icon: Hammer,
    };
  } else if (nextUnit && nextHref) {
    rec = {
      id: "next",
      title: "下一课",
      desc: `本课已有听写成绩、造句草稿和工坊进度，继续 ${nextName}。`,
      cta: "进入下一课",
      href: nextHref,
      icon: BookOpen,
    };
  } else {
    rec = {
      id: "catalog",
      title: "本册目录",
      desc: "本课已有听写成绩、造句草稿和工坊进度，已是本册最后一课，回目录回顾全册。",
      cta: "返回目录",
      href: catalogHref,
      icon: BookOpen,
    };
  }

  const PrimaryIcon = rec.icon;
  const otherTrainings = trainings.filter((t) => t.id !== rec.id);
  const showNext = Boolean(nextUnit && nextHref && rec.id !== "next");
  const showCatalog = rec.id !== "catalog";

  return (
    <Sheet open onClose={onClose} label="本课学习报告" className="lr-sheet">
      <header className="lr-head">
        <h2 className="lr-title">本课学习报告</h2>
        {title && <p className="lr-lesson">{title}</p>}
        <p className="lr-lesson">
          <span className={`chip${done ? " is-on" : ""}`}>
            {done ? <Check size={13} aria-hidden="true" /> : <Circle size={13} aria-hidden="true" />}
            {done ? "已完成课文" : "未完成课文"}
          </span>
        </p>
      </header>

      <h3 className="lr-label" id="lr-records-label">
        训练记录
      </h3>
      <dl className="lr-stats" aria-labelledby="lr-records-label">
        <div className="lr-stat">
          <dt>
            <Bookmark size={13} aria-hidden="true" /> 难句收藏
          </dt>
          <dd>
            <strong>{bookmarkCount}</strong>
            <span>句</span>
          </dd>
        </div>
        <div className="lr-stat">
          <dt>
            <PenLine size={13} aria-hidden="true" /> 造句草稿
          </dt>
          <dd>
            <strong>{flow.practice}</strong>
            <span>/ 3</span>
          </dd>
        </div>
        <div className="lr-stat">
          <dt>
            <Hammer size={13} aria-hidden="true" /> 工坊
          </dt>
          {flow.workshop === 0 ? (
            <dd>
              <strong className="lr-empty">未练</strong>
            </dd>
          ) : (
            <dd>
              <strong>{flow.workshop}</strong>
              <span>/ 5</span>
            </dd>
          )}
        </div>
        <div className="lr-stat">
          <dt>
            <Headphones size={13} aria-hidden="true" /> 听写最佳
          </dt>
          {dictationBest === undefined ? (
            <dd>
              <strong className="lr-empty">未练</strong>
            </dd>
          ) : (
            <dd>
              <strong>{dictationBest}</strong>
              <span>%</span>
            </dd>
          )}
        </div>
      </dl>

      <section className="lr-rec" aria-labelledby="lr-rec-label">
        <h3 className="lr-label" id="lr-rec-label">
          建议下一步
        </h3>
        <a className="lr-primary" href={rec.href} onClick={onClose}>
          <span className="lr-primary-icon" aria-hidden="true">
            <PrimaryIcon size={19} />
          </span>
          <span className="lr-primary-body">
            <strong>{rec.title}</strong>
            <span>{rec.desc}</span>
          </span>
          <span className="lr-primary-cta">
            {rec.cta} <ArrowRight size={14} aria-hidden="true" />
          </span>
        </a>
      </section>

      <section className="lr-section" aria-labelledby="lr-other-label">
        <h3 className="lr-label" id="lr-other-label">
          更多训练
        </h3>
        <div className="lr-links">
          {otherTrainings.map(({ id, label, meta, href: linkHref, icon: Icon }) => (
            <a key={id} className="lr-link" href={linkHref} onClick={onClose}>
              <Icon size={16} aria-hidden="true" />
              <span className="lr-link-label">{label}</span>
              <span className="lr-link-meta">{meta}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>

      {(showNext || showCatalog) && (
        <nav className="lr-foot" aria-label="继续学习">
          {showNext && nextUnit && nextHref && (
            <a className="lr-next" href={nextHref} onClick={onClose}>
              <span className="lr-next-text">
                <small>下一课</small>
                <strong>{nextName}</strong>
              </span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          )}
          {showCatalog && (
            <a className="lr-catalog" href={catalogHref} onClick={onClose}>
              <BookOpen size={15} aria-hidden="true" /> 本册目录
            </a>
          )}
        </nav>
      )}
    </Sheet>
  );
}
