// 今日 → 跨模块待办（原 home.html 的「继续上次学习」与「今日待办与进度汇总」）。
import { ArrowRight, BookMarked, ChevronDown, Hammer, Languages, PenLine } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId } from "../atlas/types";
import { useCourseProgress } from "../course/progress";
import { bookIdFromKey, JP_KEYS } from "../course/readerState";
import { href } from "../lib/router";
import "../styles/hub.css";
import { DailyPlan, type RecommendedLesson } from "./DailyPlan";
import { collectHubStats } from "./stats";

const JVOCAB = href({ page: "tool", tool: "jvocab", rest: [], params: {} });
const KANA = href({ page: "tool", tool: "kana", rest: [], params: {} });
const KANJI = href({ page: "tool", tool: "kanji", rest: [], params: {} });
const LANG_KEY = "nce-today-hub-lang-v1";

export type LangPref = "all" | "en" | "ja";
export const LANG_OPTIONS: [LangPref, string][] = [
  ["all", "全部"],
  ["en", "英语"],
  ["ja", "日语"],
];

export function loadLangPref(): LangPref {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === "en" || v === "ja" ? v : "all";
  } catch {
    return "all";
  }
}

export function saveLangPref(v: LangPref) {
  try {
    localStorage.setItem(LANG_KEY, v);
  } catch {
    /* 存储不可用时仅本次生效 */
  }
}

/** 最近精读日期：今天/昨天/月日，跨年带年份。 */
export function recentDateLabel(at?: number): string {
  if (!at) return "";
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((nowDay - targetDay) / 86400000);
  if (diff === 0) return "今天";
  if (diff === 1) return "昨天";
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}年${md}`;
}

function HubTodo({
  icon,
  title,
  count,
  unit,
  meta,
  links,
}: {
  icon: ReactNode;
  title: string;
  count: number;
  unit: string;
  meta: string;
  links: ReactNode;
}) {
  if (!count) {
    return (
      <details className="hub-card compact-hub-zero">
        <summary>
          <span className="hub-kicker">
            {icon} {title}
          </span>
          <span className="compact-hub-zero-tag">0 {unit}</span>
          <ChevronDown className="compact-hub-chevron" size={15} aria-hidden="true" />
        </summary>
        <div className="compact-hub-zero-body">
          <p className="hub-meta">{meta}</p>
          <div className="hub-links">{links}</div>
        </div>
      </details>
    );
  }
  return (
    <div className="hub-card">
      <p className="hub-kicker">
        {icon} {title}
      </p>
      <div className="hub-big">
        {count}
        <small>{unit}</small>
      </div>
      <p className="hub-meta">{meta}</p>
      <div className="hub-links">{links}</div>
    </div>
  );
}

export function TodayHub({
  recommended,
  lang,
  dateKey,
  recommendedLesson,
  vocabPlan,
  activeRemaining,
  onStartVocab,
  hero,
}: {
  recommended?: string;
  lang: LangPref;
  dateKey: string;
  recommendedLesson?: RecommendedLesson;
  vocabPlan: { due: number; fresh: number };
  activeRemaining?: number;
  onStartVocab: () => void;
  hero?: ReactNode;
}) {
  const atlas = useAtlas();
  const { reader } = useCourseProgress();
  // 投影进度变化（完成标记、收藏评分）或跨日时重新汇总；其余旧键在进入页面时读取。
  const s = useMemo(() => collectHubStats(reader), [reader, dateKey]);

  const enDue = s.workshop.due + s.nce.bookmarksDue;
  const jpWsDue = JP_KEYS.reduce((n, k) => n + (s.jp.byBook[k]?.wsDue ?? 0), 0);
  const jpFirstDue = JP_KEYS.findIndex((k) => (s.jp.byBook[k]?.wsDue ?? 0) > 0);
  const jpDue = s.jpVocab.due + s.jp.bookmarksDue + jpWsDue;
  const lastNceBook = s.lastNce?.book ? bookIdFromKey("en", s.lastNce.book) : undefined;
  const lastJpBook = s.lastJp?.bookId ? bookIdFromKey("ja", s.lastJp.bookId) : undefined;

  const heroLessonKey =
    recommended ??
    (recommendedLesson?.lessonId
      ? `${recommendedLesson.book}/${recommendedLesson.lessonId}`
      : undefined);

  // 首卡优先最近精读：英语、日语按阅读时间倒序；与首屏推荐相同的课文不再重复。
  const recent = useMemo(() => {
    const list: {
      lang: "en" | "ja";
      book: BookId;
      lessonId: string;
      label: string;
      title?: string;
      kicker: string;
      cta: string;
      at: number;
    }[] = [];
    const isDup = (book: BookId, lessonId: string) => heroLessonKey === `${book}/${lessonId}`;
    if (lastNceBook && s.lastNce?.lessonId && !isDup(lastNceBook, s.lastNce.lessonId)) {
      const date = recentDateLabel(s.lastNce.at);
      const book = atlas.booksById.get(lastNceBook)?.title ?? `第${lastNceBook}册`;
      list.push({
        lang: "en",
        book: lastNceBook,
        lessonId: s.lastNce.lessonId,
        label: s.lastNce.label || s.lastNce.lessonId,
        title: s.lastNce.title,
        kicker: `最近精读 · ${book}${date ? ` · ${date}` : ""}`,
        cta: "继续精读",
        at: s.lastNce.at ?? 0,
      });
    }
    if (lastJpBook && s.lastJp?.lessonId && !isDup(lastJpBook, s.lastJp.lessonId)) {
      const date = recentDateLabel(s.lastJp.at);
      const book = atlas.booksById.get(lastJpBook)?.title ?? `第${lastJpBook}册`;
      list.push({
        lang: "ja",
        book: lastJpBook,
        lessonId: s.lastJp.lessonId,
        label: s.lastJp.label || s.lastJp.lessonId,
        title: s.lastJp.title,
        kicker: `最近精读 · ${book}${date ? ` · ${date}` : ""}`,
        cta: "继续日语",
        at: s.lastJp.at ?? 0,
      });
    }
    return list.sort((a, b) => b.at - a.at);
  }, [atlas.booksById, lastNceBook, lastJpBook, s.lastNce, s.lastJp, heroLessonKey]);

  const recentShown = recent.filter((r) => lang === "all" || r.lang === lang);
  const showEn = lang !== "ja";
  const showJa = lang !== "en";
  const draftCount = (showEn ? s.nce.drafts : 0) + (showJa ? s.jp.drafts : 0);
  const draftMeta = [
    showEn ? `新概念造句 ${s.nce.drafts} 项` : "",
    showJa ? `标日造句 ${s.jp.drafts} 项 · 标日已完成课文 ${s.jp.done} 课` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="hub-section" aria-label="今日待办与进度汇总">
      <div className="today-launch">
        <DailyPlan
          lang={lang}
          stats={s}
          recommended={recommendedLesson}
          vocab={{
            due: vocabPlan.due,
            fresh: vocabPlan.fresh,
            activeRemaining,
            onStart: onStartVocab,
          }}
        />
        {hero}
      </div>

      {recentShown.length > 0 && (
        <div className="hub-continue compact-hub-recent">
          {recentShown.map((r) => (
            <div className="hub-card" key={`${r.lang}-${r.book}-${r.lessonId}`}>
              <p className="hub-kicker">
                <span className={`compact-hub-lang is-${r.lang}`}>{r.lang === "en" ? "英语" : "日语"}</span>
                {r.kicker}
              </p>
              <h3>
                {r.label}
                {r.title ? ` · ${r.title}` : ""}
              </h3>
              <div className="hub-links">
                <a className="hub-pill is-main" href={href({ page: "read", book: r.book, lesson: r.lessonId })}>
                  {r.cta} <ArrowRight size={13} aria-hidden="true" />
                </a>
                {r.lang === "en" ? (
                  <a className="hub-pill" href={href({ page: "compose", book: r.book, lesson: r.lessonId })}>
                    本课造句
                  </a>
                ) : (
                  <a className="hub-pill" href={JVOCAB}>
                    N5–N1 词汇
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <details className="daily-plan-more">
        <summary>
          <h2 className="daily-plan-more-title">详细进度 · 课文与日语</h2>
          <ChevronDown className="daily-plan-more-chevron" size={15} aria-hidden="true" />
        </summary>
        <div className="daily-plan-more-body">
          <div className="hub-grid">
            {showEn && (
              <HubTodo
                icon={<Hammer size={12} aria-hidden="true" />}
                title="新概念四册 · 工坊与难句复习"
                count={enDue}
                unit="项今日到期"
                meta={`工坊到期 ${s.workshop.due} 课（已练 ${s.workshop.touched}）· 难句到期 ${s.nce.bookmarksDue}/${s.nce.bookmarks} 条 · 已完成课文 ${s.nce.done} 课`}
                links={
                  <>
                    <a className="hub-pill is-main" href={href({ page: "workshop", book: s.workshop.firstDue ?? 3, id: "review" })}>
                      工坊复习
                    </a>
                    <a className="hub-pill" href={href({ page: "bookmarks", review: true, lang: "en" })}>
                      <BookMarked size={13} aria-hidden="true" /> 难句复习
                      {s.nce.bookmarksDue ? `（${s.nce.bookmarksDue}）` : ""}
                    </a>
                  </>
                }
              />
            )}

            {showJa && (
              <HubTodo
                icon={<Languages size={12} aria-hidden="true" />}
                title="标日 · 词汇、难句与工坊"
                count={jpDue}
                unit="项待复习"
                meta={`词汇到期 ${s.jpVocab.due}（已学 ${s.jpVocab.learned} · 较熟悉 ${s.jpVocab.mastered}）· 难句 ${s.jp.bookmarksDue}/${s.jp.bookmarks} · 工坊 ${jpWsDue} · 五十音 ${s.jp.kana} · 汉字 ${s.jp.kanji}`}
                links={
                  <>
                    <a className="hub-pill is-main" href={JVOCAB}>
                      日语词汇
                    </a>
                    {jpWsDue > 0 && (
                      <a className="hub-pill" href={href({ page: "workshop", book: 5 + Math.max(0, jpFirstDue), id: "review" })}>
                        工坊复习
                      </a>
                    )}
                    <a className="hub-pill" href={href({ page: "bookmarks", review: true, lang: "ja" })}>
                      <BookMarked size={13} aria-hidden="true" /> 难句复习
                      {s.jp.bookmarksDue ? `（${s.jp.bookmarksDue}）` : ""}
                    </a>
                    <a className="hub-pill" href={KANA}>
                      五十音
                    </a>
                    <a className="hub-pill" href={KANJI}>
                      汉字
                    </a>
                  </>
                }
              />
            )}

            {(showEn || showJa) && (
              <HubTodo
                icon={<PenLine size={12} aria-hidden="true" />}
                title="主动输出 · 造句练习"
                count={draftCount}
                unit="项已写草稿"
                meta={draftMeta}
                links={
                  <>
                    {showEn && (
                      <a className="hub-pill is-main" href={href({ page: "compose", book: lastNceBook ?? 3 })}>
                        英语造句
                      </a>
                    )}
                    {showJa && (
                      <a className={`hub-pill${showEn ? "" : " is-main"}`} href={href({ page: "compose", book: lastJpBook ?? 5 })}>
                        日语造句
                      </a>
                    )}
                  </>
                }
              />
            )}
          </div>
        </div>
      </details>
    </section>
  );
}
