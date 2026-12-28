// 今日 · 紧凑今日计划：只基于真实记录生成最多 3 项，每项一个直接入口。
import { ArrowRight, BookMarked, BookOpen, Hammer, Languages, PenLine, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import type { BookId } from "../atlas/types";
import { JP_KEYS } from "../course/readerState";
import { href } from "../lib/router";
import { lessonFlowProgress } from "../reader/ReadBrief";
import { ReadingGoal } from "./ReadingGoal";
import type { HubStats } from "./stats";
import type { LangPref } from "./TodayHub";
import "../styles/daily-plan.css";

const JVOCAB = href({ page: "tool", tool: "jvocab", rest: [], params: {} });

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
  const tasks: Task[] = [];

  // 1. 到期难句
  const enBm = showEn ? stats.nce.bookmarksDue : 0;
  const jaBm = showJa ? stats.jp.bookmarksDue : 0;
  const bmDue = enBm + jaBm;
  if (bmDue > 0) {
    const total = (showEn ? stats.nce.bookmarks : 0) + (showJa ? stats.jp.bookmarks : 0);
    tasks.push({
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

  // 2. 到期工坊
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
    tasks.push({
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

  // 3. 词汇：英语沿用 Today 的 plan 与 start 逻辑，日语走真实词汇路由
  let freshEnTask: Task | undefined;
  if (showEn) {
    const { due, fresh, activeRemaining, onStart } = vocab;
    if (activeRemaining && activeRemaining > 0) {
      tasks.push({
        id: "vocab-en",
        icon: <Sparkles size={15} aria-hidden="true" />,
        title: "英语词汇复习",
        count: `还剩 ${activeRemaining} 步`,
        meta: "进行中的词汇复习 · 进度已保存",
        cta: "继续复习",
        onAction: onStart,
      });
    } else if (due + fresh > 0) {
      const parts: string[] = [];
      if (due > 0) parts.push(`待复习 ${due} 词`);
      if (fresh > 0) parts.push(`新词 ${fresh} 词`);
      const task: Task = {
        id: "vocab-en",
        icon: <Sparkles size={15} aria-hidden="true" />,
        title: "英语词汇复习",
        count: `${due + fresh} 词`,
        meta: parts.join(" · "),
        cta: due > 0 ? "开始复习" : "学新词",
        onAction: onStart,
      };
      if (due === 0) freshEnTask = task;
      else tasks.push(task);
    }
  }

  if (showJa && stats.jpVocab.due > 0) {
    tasks.push({
      id: "vocab-ja",
      icon: <Languages size={15} aria-hidden="true" />,
      title: "日语词汇复习",
      count: `${stats.jpVocab.due} 词到期`,
      meta: `已学 ${stats.jpVocab.learned} 词 · 较熟悉 ${stats.jpVocab.mastered} 词`,
      cta: "去背词",
      href: JVOCAB,
    });
  }

  // 仅有新词且无活跃复习时，英语新词排在日语到期后
  if (freshEnTask) tasks.push(freshEnTask);

  // 4. 当前推荐课：未完成直接精读；已完成优先推荐未完成造句，其次未完成工坊，都完成则不再列出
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
        tasks.push({
          id: "recommended",
          icon: <PenLine size={15} aria-hidden="true" />,
          title: "本课造句",
          count: `${flow.practice}/3 句`,
          meta: `${recommended.label} · ${recommended.title} · 已完成课文，换主动输出`,
          cta: "去造句",
          href: recommended.lessonId
            ? href({ page: "compose", book: recommended.book, lesson: recommended.lessonId })
            : href({ page: "compose", book: recommended.book }),
        });
      } else if (flow.workshop < 5) {
        tasks.push({
          id: "recommended",
          icon: <Hammer size={15} aria-hidden="true" />,
          title: "本课工坊",
          count: `${flow.workshop}/5 阶段`,
          meta: `${recommended.label} · ${recommended.title} · 造句已完成，补全工坊`,
          cta: "开工坊",
          href: recommended.lessonId
            ? href({ page: "workshop", book: recommended.book, id: recommended.lessonId })
            : href({ page: "workshop", book: recommended.book }),
        });
      }
    } else {
      tasks.push({
        id: "recommended",
        icon: <BookOpen size={15} aria-hidden="true" />,
        title: recommended.started ? "继续精读推荐课" : "精读推荐课",
        count: `${recommended.lines} 句`,
        meta: `${recommended.label} · ${recommended.title}`,
        cta: recommended.started ? "继续精读" : "开始精读",
        href: recommended.lessonId
          ? href({ page: "read", book: recommended.book, lesson: recommended.lessonId })
          : href({ page: "lesson", id: recommended.unitId }),
      });
    }
  }

  const shown = tasks.slice(0, 3);

  return (
    <section className="daily-plan" aria-labelledby="daily-plan-title">
      <div className="daily-plan-head">
        <h2 id="daily-plan-title">今日计划</h2>
        <span>{shown.length ? `${shown.length} 项` : "暂无到期"}</span>
      </div>
      <ReadingGoal lang={lang} />
      {shown.length ? (
        <ol className="daily-plan-list">
          {shown.map((task, i) => (
            <li className="daily-plan-task" key={task.id}>
              <div className="daily-plan-row">
                <p className="daily-plan-title">
                  {task.icon}
                  {task.title}
                </p>
                <span className="daily-plan-count">{task.count}</span>
              </div>
              <div className="daily-plan-row">
                <p className="daily-plan-meta">{task.meta}</p>
                {task.href ? (
                  <a className={`daily-plan-cta${i === 0 ? " is-priority" : ""}`} href={task.href}>
                    {task.cta} <ArrowRight size={13} aria-hidden="true" />
                  </a>
                ) : (
                  <button
                    type="button"
                    className={`daily-plan-cta${i === 0 ? " is-priority" : ""}`}
                    onClick={() => task.onAction?.()}
                  >
                    {task.cta} <ArrowRight size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="daily-plan-empty">今天暂无到期任务。</p>
      )}
    </section>
  );
}
