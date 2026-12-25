// 今日 → 跨模块待办（原 home.html 的「继续上次学习」与「今日待办与进度汇总」）。
import { ArrowRight, BookMarked, Hammer, Languages, PenLine } from "lucide-react";
import { useMemo } from "react";
import { bookIdFromKey, JP_KEYS, useReaderState } from "../course/readerState";
import { href } from "../lib/router";
import "../styles/hub.css";
import { collectHubStats } from "./stats";

const JVOCAB = href({ page: "tool", tool: "jvocab", rest: [], params: {} });

export function TodayHub() {
  const reader = useReaderState();
  // 阅读器状态变化（收藏评分、完成标记）时重新汇总；其余旧键在进入页面时读取。
  const s = useMemo(() => collectHubStats(), [reader]);

  const enDue = s.workshop.due + s.nce.bookmarksDue;
  const jpWsDue = JP_KEYS.reduce((n, k) => n + (s.jp.byBook[k]?.wsDue ?? 0), 0);
  const jpFirstDue = JP_KEYS.findIndex((k) => (s.jp.byBook[k]?.wsDue ?? 0) > 0);
  const jpDue = s.jpVocab.due + s.jp.bookmarksDue + jpWsDue;
  const lastNceBook = s.lastNce?.book ? bookIdFromKey("en", s.lastNce.book) : undefined;
  const lastJpBook = s.lastJp?.bookId ? bookIdFromKey("ja", s.lastJp.bookId) : undefined;

  return (
    <section className="hub-section" aria-label="今日待办与进度汇总">
      {((lastNceBook && s.lastNce?.lessonId) || (lastJpBook && s.lastJp?.lessonId)) && (
        <div className="hub-continue" style={{ marginBottom: 14 }}>
          {lastNceBook && s.lastNce?.lessonId && (
            <div className="hub-card">
              <p className="hub-kicker">上次逐句精读 · 新概念英语第{lastNceBook}册</p>
              <h3>
                {s.lastNce.label || s.lastNce.lessonId}
                {s.lastNce.title ? ` · ${s.lastNce.title}` : ""}
              </h3>
              <div className="hub-links">
                <a className="hub-pill is-main" href={href({ page: "read", book: lastNceBook, lesson: s.lastNce.lessonId })}>
                  继续精读 <ArrowRight size={13} />
                </a>
                <a className="hub-pill" href={href({ page: "compose", book: lastNceBook, lesson: s.lastNce.lessonId })}>
                  本课造句
                </a>
              </div>
            </div>
          )}
          {lastJpBook && s.lastJp?.lessonId && (
            <div className="hub-card">
              <p className="hub-kicker">上次日语课文 · 标准日本语</p>
              <h3>
                {s.lastJp.label || s.lastJp.lessonId}
                {s.lastJp.title ? ` · ${s.lastJp.title}` : ""}
              </h3>
              <div className="hub-links">
                <a className="hub-pill is-main" href={href({ page: "read", book: lastJpBook, lesson: s.lastJp.lessonId })}>
                  继续日语 <ArrowRight size={13} />
                </a>
                <a className="hub-pill" href={JVOCAB}>
                  N5–N1 词汇
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="hub-section-head">
        <h2>今日待办 · 课文与日语</h2>
        <span className="muted">实时读取本机学习记录</span>
      </div>
      <div className="hub-grid">
        <div className="hub-card">
          <p className="hub-kicker">
            <Hammer size={12} /> 新概念四册 · 工坊与难句复习
          </p>
          <div className={`hub-big${enDue ? "" : " is-zero"}`}>
            {enDue}
            <small>项今日到期</small>
          </div>
          <p className="hub-meta">
            工坊到期 {s.workshop.due} 课（已练 {s.workshop.touched}）· 难句到期 {s.nce.bookmarksDue}/{s.nce.bookmarks} 条 · 已精读 {s.nce.done} 课
          </p>
          <div className="hub-links">
            <a className="hub-pill is-main" href={href({ page: "workshop", book: s.workshop.firstDue ?? 3, id: "review" })}>
              工坊复习
            </a>
            <a className="hub-pill" href={href({ page: "bookmarks", review: true })}>
              <BookMarked size={13} /> 难句复习{s.nce.bookmarksDue ? `（${s.nce.bookmarksDue}）` : ""}
            </a>
          </div>
        </div>

        <div className="hub-card">
          <p className="hub-kicker">
            <Languages size={12} /> 标日 · 词汇、难句与工坊
          </p>
          <div className={`hub-big${jpDue ? "" : " is-zero"}`}>
            {jpDue}
            <small>项待复习</small>
          </div>
          <p className="hub-meta">
            词汇到期 {s.jpVocab.due}（已学 {s.jpVocab.learned} · 较熟悉 {s.jpVocab.mastered}）· 难句 {s.jp.bookmarksDue}/{s.jp.bookmarks} · 工坊 {jpWsDue} · 五十音 {s.jp.kana} · 汉字 {s.jp.kanji}
          </p>
          <div className="hub-links">
            <a className="hub-pill is-main" href={JVOCAB}>
              日语词汇
            </a>
            {jpWsDue > 0 && (
              <a className="hub-pill" href={href({ page: "workshop", book: 5 + Math.max(0, jpFirstDue), id: "review" })}>
                工坊复习
              </a>
            )}
            <a className="hub-pill" href={href({ page: "tool", tool: "kana", rest: [], params: {} })}>
              五十音
            </a>
            <a className="hub-pill" href={href({ page: "tool", tool: "kanji", rest: [], params: {} })}>
              汉字
            </a>
          </div>
        </div>

        <div className="hub-card">
          <p className="hub-kicker">
            <PenLine size={12} /> 主动输出 · 造句练习
          </p>
          <div className={`hub-big${s.nce.drafts + s.jp.drafts ? "" : " is-zero"}`}>
            {s.nce.drafts + s.jp.drafts}
            <small>项已写草稿</small>
          </div>
          <p className="hub-meta">
            新概念造句 {s.nce.drafts} 项 · 标日造句 {s.jp.drafts} 项 · 标日已精读 {s.jp.done} 课
          </p>
          <div className="hub-links">
            <a className="hub-pill is-main" href={href({ page: "compose", book: lastNceBook ?? 3 })}>
              英语造句
            </a>
            <a className="hub-pill" href={href({ page: "compose", book: lastJpBook ?? 5 })}>
              日语造句
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
