// 今日 · 今日计划：下一步行动卡 + 紧凑清单；只基于真实记录，优先已开始词汇与到期复习。
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  BrainCircuit,
  ChevronDown,
  Hammer,
  Languages,
  PenLine,
  Sparkles,
} from "lucide-react";
import type { ReactNode } from "react";
import type { BookId } from "../atlas/types";
import { JP_KEYS } from "../course/readerState";
import { href } from "../lib/router";
import { lessonFlowProgress } from "../reader/ReadBrief";
import { DailyMetrics } from "./DailyMetrics";
import { ReadingGoal } from "./ReadingGoal";
import type { HubStats } from "./stats";
import type { LangPref } from "./TodayHub";
import "../styles/daily-plan.css";

const JVOCAB = href({ page: "tool", tool: "jvocab", rest: [], params: {} });
const REVIEW = href({ page: "review" });

export interface RecommendedLesson {
  lang: "en" | "ja";
  book: BookId;
  unitId: string;
  lessonId?: string;
  label: string;
  title: string;
  lines: number;
  done: boolean;
  started: boolean;
  lastSentenceId?: string;
}

export interface DailyVocabPlan {
  due: number;
  fresh: number;
  activeRemaining?: number;
  onStart: () => void;
}

interface Task {
  id: string;
  icon: ReactNode;
  title: string;
  count: string;
  meta: string;
  cta: string;
  href?: string;
  onAction?: () => void;
}

function TaskAction({
  task,
  compact = false,
  priority = false,
}: {
  task: Task;
  compact?: boolean;
  priority?: boolean;
}) {
  const className = `daily-plan-cta${priority ? " is-priority" : ""}${compact ? " is-compact" : ""}`;
  const content = (
    <>
      {task.cta} <ArrowRight size={compact ? 12 : 13} aria-hidden="true" />
    </>
  );
  return task.href ? (
    <a className={className} href={task.href}>
      {content}
    </a>
  ) : (
    <button type="button" className={className} onClick={() => task.onAction?.()}>
      {content}
    </button>
  );
}

function TaskRow({ task }: { task: Task }) {
  return (
    <li className="daily-plan-task">
      <div className="daily-plan-task-main">
        <p className="daily-plan-title">
          {task.icon}
          <span className="daily-plan-task-name">{task.title}</span>
          <span className="daily-plan-count">{task.count}</span>
        </p>
        <p className="daily-plan-meta">{task.meta}</p>
      </div>
      <TaskAction task={task} compact />
    </li>
  );
}

export function DailyPlan({
  lang,
  stats,
  recommended,
  vocab,
}: {
  lang: LangPref;
  stats: HubStats;
  recommended?: RecommendedLesson;
  vocab: DailyVocabPlan;
}) {
  const showEn = lang !== "ja";
  const showJa = lang !== "en";
  const dueTasks: Task[] = [];
  let activeVocab: Task | undefined;
  let newWords: Task | undefined;
  let recommendedTask: Task | undefined;

  // 1. 已开始未完成词汇最优先；否则到期词汇进入复习分组，新词留到最后。
  if (showEn) {
    const { due, fresh, activeRemaining, onStart } = vocab;
    if (activeRemaining && activeRemaining > 0) {
      activeVocab = {
        id: "vocab-en-active",
        icon: <Sparkles size={15} aria-hidden="true" />,
        title: "继续英语词汇",
        count: `还剩 ${activeRemaining} 步`,
        meta: "已开始未完成 · 进度已保存",
        cta: "继续复习",
        onAction: onStart,
      };
    } else if (due > 0) {
      const meta = [`待复习 ${due} 词`];
      if (fresh > 0) meta.push(`新词 ${fresh} 词`);
      dueTasks.push({
        id: "vocab-en-due",
        icon: <Sparkles size={15} aria-hidden="true" />,
        title: "英语词汇复习",
        count: `${due} 词到期`,
        meta: meta.join(" · "),
        cta: "开始复习",
        onAction: onStart,
      });
    } else if (fresh > 0) {
      newWords = {
        id: "vocab-en-new",
        icon: <Sparkles size={15} aria-hidden="true" />,
        title: "英语新词",
        count: `${fresh} 个新词`,
        meta: "今日新词 · 按当前词库计划",
        cta: "学新词",
        onAction: onStart,
      };
    }
  }

  if (showJa && stats.jpVocab.due > 0) {
    dueTasks.push({
      id: "vocab-ja",
      icon: <Languages size={15} aria-hidden="true" />,
      title: "日语词汇复习",
      count: `${stats.jpVocab.due} 词到期`,
      meta: `已学 ${stats.jpVocab.learned} 词 · 较熟悉 ${stats.jpVocab.mastered} 词`,
      cta: "去背词",
      href: JVOCAB,
    });
  }

  // 2. 到期难句
  const enBm = showEn ? stats.nce.bookmarksDue : 0;
  const jaBm = showJa ? stats.jp.bookmarksDue : 0;
  const bmDue = enBm + jaBm;
  if (bmDue > 0) {
    const total = (showEn ? stats.nce.bookmarks : 0) + (showJa ? stats.jp.bookmarks : 0);
    dueTasks.push({
      id: "bookmarks",
      icon: <BookMarked size={15} aria-hidden="true" />,
      title: "难句复习",
      count: `${bmDue} 句到期`,
      meta:
        showEn && showJa && enBm && jaBm
          ? `英语 ${enBm} 句 · 日语 ${jaBm} 句 · 共收藏 ${total} 句`
          : `收藏共 ${total} 句 · 按间隔到期`,
      cta: "去复习",
      href: href({ page: "bookmarks", review: true, lang: lang === "all" ? undefined : lang }),
    });
  }

  // 3. 到期工坊
  const enWs = showEn ? stats.workshop.due : 0;
  const jpWsDue = showJa
    ? JP_KEYS.reduce((n, k) => n + (stats.jp.byBook[k]?.wsDue ?? 0), 0)
    : 0;
  const wsDue = enWs + jpWsDue;
  if (wsDue > 0) {
    let wsBook: BookId | undefined;
    if (enWs > 0) wsBook = stats.workshop.firstDue ?? 3;
    else if (jpWsDue > 0) {
      const i = JP_KEYS.findIndex((k) => (stats.jp.byBook[k]?.wsDue ?? 0) > 0);
      wsBook = 5 + Math.max(0, i);
    }
    const enDone = stats.workshop.touched;
    const jpDone = JP_KEYS.reduce((n, k) => n + (stats.jp.byBook[k]?.wsDone ?? 0), 0);
    const wsSplit = [
      showEn && enWs > 0 ? `英语 ${enWs} 课` : "",
      showJa && jpWsDue > 0 ? `日语 ${jpWsDue} 课` : "",
    ].filter(Boolean);
    dueTasks.push({
      id: "workshop",
      icon: <Hammer size={15} aria-hidden="true" />,
      title: "工坊复习",
      count: `${wsDue} 课到期`,
      meta:
        showEn && showJa
          ? `${wsSplit.join(" · ")}到期`
          : showEn
            ? `新概念四册 · 已练 ${enDone} 课`
            : `标日六册 · 已练 ${jpDone} 课`,
      cta: "开工坊",
      href: href({ page: "workshop", book: wsBook ?? (showJa ? 5 : 3), id: "review" }),
    });
  }

  // 4. 推荐课程：未完成直接精读；已完成只补未完成输出，不重复已完成课。
  if (recommended && (recommended.lang === "en" ? showEn : showJa)) {
    if (recommended.done) {
      const bookKey =
        recommended.lang === "ja"
          ? JP_KEYS[recommended.book - 5] ?? String(recommended.book)
          : String(recommended.book);
      const flow = recommended.lessonId
        ? lessonFlowProgress(recommended.lang, bookKey, recommended.lessonId)
        : { practice: 0, workshop: 0 };
      if (flow.practice < 3) {
        recommendedTask = {
          id: "recommended",
          icon: <PenLine size={15} aria-hidden="true" />,
          title: "本课造句",
          count: `${flow.practice}/3 句`,
          meta: `${recommended.label} · ${recommended.title} · 已完成课文，换主动输出`,
          cta: "去造句",
          href: recommended.lessonId
            ? href({ page: "compose", book: recommended.book, lesson: recommended.lessonId })
            : href({ page: "compose", book: recommended.book }),
        };
      } else if (flow.workshop < 5) {
        recommendedTask = {
          id: "recommended",
          icon: <Hammer size={15} aria-hidden="true" />,
          title: "本课工坊",
          count: `${flow.workshop}/5 阶段`,
          meta: `${recommended.label} · ${recommended.title} · 造句已完成，补全工坊`,
          cta: "开工坊",
          href: recommended.lessonId
            ? href({ page: "workshop", book: recommended.book, id: recommended.lessonId })
            : href({ page: "workshop", book: recommended.book }),
        };
      }
    } else if (!activeVocab && dueTasks.length === 0) {
      // 有进行中或到期任务时，hero 已展示同一门课，这里不再重复；否则作为下一步候选。
      recommendedTask = {
        id: "recommended",
        icon: <BookOpen size={15} aria-hidden="true" />,
        title: "精读本课",
        count: `${recommended.lines} 句`,
        meta: `${recommended.label} · ${recommended.title}`,
        cta: recommended.started ? "继续精读" : "开始精读",
        href: recommended.lessonId
          ? href({
              page: "read",
              book: recommended.book,
              lesson: recommended.lessonId,
              ...(recommended.lastSentenceId ? { s: recommended.lastSentenceId } : {}),
            })
          : href({ page: "lesson", id: recommended.unitId }),
      };
    }
  }

  const tasks: Task[] = [
    ...(activeVocab ? [activeVocab] : []),
    ...dueTasks,
    ...(recommendedTask ? [recommendedTask] : []),
    ...(newWords ? [newWords] : []),
  ];
  const next = tasks[0];
  const rest = tasks.slice(1);
  const visibleRest = rest.slice(0, 2);
  const hiddenRest = rest.slice(2);

  return (
    <section className="daily-plan" aria-labelledby="daily-plan-title">
      <div className="daily-plan-head">
        <h2 id="daily-plan-title">今日计划</h2>
        <div className="daily-plan-head-side">
          <span>{tasks.length ? `${tasks.length} 项` : "暂无待办"}</span>
          <a className="daily-plan-review-link" href={REVIEW}>
            <BrainCircuit size={14} aria-hidden="true" />
            <span>复习中心</span>
            <ArrowRight size={12} aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="daily-plan-brief">
        <ReadingGoal lang={lang} />
        <DailyMetrics lang={lang} />
      </div>
      {next ? (
        <article className="daily-plan-next" aria-label="下一步行动">
          <div className="daily-plan-next-head">
            <span className="daily-plan-step">下一步</span>
            <span className="daily-plan-count">{next.count}</span>
          </div>
          <h3 className="daily-plan-next-title">
            {next.icon}
            {next.title}
          </h3>
          <p className="daily-plan-next-meta">{next.meta}</p>
          <TaskAction task={next} priority />
        </article>
      ) : (
        <div className="daily-plan-empty">
          <p>今天暂无到期任务，可以主动挑一门课文开始。</p>
          <a
            className="daily-plan-cta is-priority"
            href={href({
              page: "books",
              book: lang === "ja" ? 5 : lang === "en" ? 1 : undefined,
            })}
          >
            去选课 <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
      )}
      {visibleRest.length > 0 && (
        <div className="daily-plan-rest">
          <ol className="daily-plan-list">
            {visibleRest.map((task) => (
              <TaskRow key={task.id} task={task} />
            ))}
          </ol>
          {hiddenRest.length > 0 && (
            <details className="daily-plan-overflow">
              <summary>
                展开其余 {hiddenRest.length} 项
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <ol className="daily-plan-list">
                {hiddenRest.map((task) => (
                  <TaskRow key={task.id} task={task} />
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
