// 英日统一智能复习中心：汇总词汇、收藏句与听写，按语言 / 类型筛选并进入复习。
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Bookmark,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Hammer,
  PenLine,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useCourseProgress } from "../course/progress";
import { JP_KEYS } from "../course/readerState";
import { collectHubStats } from "../hub/stats";
import { href } from "../lib/router";
import { MistakeBook } from "../review/MistakeBook";
import { ReviewSession } from "../review/ReviewSession";
import { useReviewHistory } from "../review/history";
import { rankDue } from "../review/schedule";
import type { ReviewItem, ReviewKind, ReviewResult } from "../review/types";
import { useReviewItems } from "../review/useReviewItems";
import { dayKey, useStore, type ActiveSession } from "../store/store";
import "../styles/review-center.css";

const SMART_LIMIT = 20;
const JVOCAB = href({ page: "tool", tool: "jvocab", rest: [], params: {} });
const KIND_ORDER: ReviewKind[] = ["word", "sentence", "dictation"];
const KIND_META: Record<ReviewKind, { label: string; icon: typeof BookOpen }> = {
  word: { label: "词汇", icon: BookOpen },
  sentence: { label: "收藏句", icon: Bookmark },
  dictation: { label: "听写", icon: PenLine },
};
type LangFilter = "all" | "en" | "ja";
const LANG_OPTIONS: { value: LangFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "en", label: "英语" },
  { value: "ja", label: "日语" },
];

function formatDue(due: number | null, now: number) {
  if (due === null || !Number.isFinite(due)) return "未排期";
  const diff = now - due;
  if (diff >= 0) {
    const minutes = Math.floor(diff / 60_000);
    if (minutes < 1) return "刚刚到期";
    if (minutes < 60) return `已到期 ${minutes} 分钟`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `已到期 ${hours} 小时`;
    return `已到期 ${Math.floor(hours / 24)} 天`;
  }
  const minutes = Math.ceil(-diff / 60_000);
  if (minutes < 60) return `${minutes} 分钟后`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时后`;
  return `${Math.round(hours / 24)} 天后`;
}

function formatClock(at: number) {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 未完成且仍有步骤的英语词汇会话；完成后返回 null。 */
function unfinishedSession(session: ActiveSession | null): ActiveSession | null {
  if (!session || session.finished) return null;
  if (!Array.isArray(session.steps) || !session.steps.length) return null;
  const index = Number.isFinite(session.index) ? Math.max(0, Math.floor(session.index)) : 0;
  return index >= session.steps.length ? null : session;
}

/** 到期与历史统计随分钟推进；跨过本地午夜时立即刷新今日记录。 */
function useReviewClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    let midnight = 0;
    const scheduleMidnight = () => {
      const d = new Date();
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      midnight = window.setTimeout(
        () => {
          tick();
          scheduleMidnight();
        },
        Math.max(1000, next - Date.now() + 50),
      );
    };
    scheduleMidnight();
    const interval = window.setInterval(tick, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(midnight);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const refresh = useCallback(() => setNow(Date.now()), []);
  return { now, refresh };
}

function ReviewHeader() {
  return (
    <header className="page-head review-head">
      <div className="review-head-copy">
        <h1>复习中心</h1>
        <p className="lede">英语与日语的词汇、收藏句和听写，按到期时间与错题安排今天的复习。</p>
      </div>
    </header>
  );
}

function QueueRow({ item, index, now }: { item: ReviewItem; index: number; now: number }) {
  const meta = KIND_META[item.kind] ?? KIND_META.word;
  const Icon = meta.icon;
  const isDictation = item.kind === "dictation";
  const sidNumber = isDictation ? item.sid?.match(/(\d+)$/)?.[1] : undefined;
  // 听写队列隐藏原文，只显示类型标签与句子序号。
  const front = isDictation
    ? sidNumber
      ? `第 ${Number(sidNumber)} 句`
      : item.label || meta.label
    : item.front || item.label || item.id;
  return (
    <li className="review-queue-row">
      <span className="review-queue-rank" aria-hidden="true">
        {index + 1}
      </span>
      <span className={`review-queue-kind is-${item.kind}`} aria-hidden="true">
        <Icon size={15} />
      </span>
      <span className="review-queue-text">
        <span className="review-queue-front" lang={isDictation ? undefined : item.lang}>
          {front}
        </span>
        <span className="review-queue-sub">
          {isDictation ? item.label || meta.label : `${item.lang === "en" ? "英语" : "日语"} · ${meta.label}`}
          {item.errors > 0 ? ` · 历史错 ${item.errors} 次` : ""} · {formatDue(item.due, now)}
        </span>
      </span>
    </li>
  );
}

function TodayHistoryPanel({
  history,
  todayKey,
  itemsByKey,
}: {
  history: ReviewResult[];
  todayKey: string;
  itemsByKey: Map<string, ReviewItem>;
}) {
  const today = useMemo(
    () =>
      history
        .filter((r) => Number.isFinite(r.at) && r.at > 0 && dayKey(new Date(r.at)) === todayKey)
        .sort((a, b) => b.at - a.at),
    [history, todayKey],
  );
  const summary = useMemo(() => {
    let correct = 0;
    let mastered = 0;
    const byKind: Record<ReviewKind, number> = { word: 0, sentence: 0, dictation: 0 };
    for (const result of today) {
      if (result.correct) correct++;
      if (result.mastered) mastered++;
      byKind[result.kind] = (byKind[result.kind] ?? 0) + 1;
    }
    return {
      total: today.length,
      correct,
      mastered,
      accuracy: today.length ? Math.round((correct / today.length) * 100) : 0,
      byKind,
    };
  }, [today]);

  return (
    <aside className="review-card review-history" aria-labelledby="review-history-title">
      <div className="review-section-head">
        <div>
          <h2 id="review-history-title">今日复习历史</h2>
        </div>
        <span className="review-history-date">{todayKey}</span>
      </div>
      <dl className="review-history-stats">
        <div>
          <dt>复习</dt>
          <dd>{summary.total}</dd>
        </div>
        <div>
          <dt>正确</dt>
          <dd>{summary.correct}</dd>
        </div>
        <div>
          <dt>正确率</dt>
          <dd>{summary.total ? `${summary.accuracy}%` : "—"}</dd>
        </div>
      </dl>
      <div className="review-history-kinds" aria-label="今日复习类型分布">
        {KIND_ORDER.map((k) => (
          <span key={k} className={`review-history-chip is-${k}`}>
            {(KIND_META[k] ?? KIND_META.word).label} {summary.byKind[k] ?? 0}
          </span>
        ))}
        {summary.mastered > 0 && (
          <span className="review-history-chip is-mastered">
            <Sparkles size={12} aria-hidden="true" /> 新掌握 {summary.mastered}
          </span>
        )}
      </div>
      {today.length ? (
        <details className="review-history-details">
          <summary>查看今日明细（{today.length} 条）</summary>
          <ol className="review-history-list">
            {today.slice(0, 30).map((result, i) => {
              const item = itemsByKey.get(result.key);
              const meta = KIND_META[result.kind] ?? KIND_META.word;
              const title = item?.front || item?.label || result.key;
              return (
                <li key={`${result.key}-${result.at}-${i}`} className={result.correct ? "is-correct" : "is-wrong"}>
                  <time className="review-history-time" dateTime={new Date(result.at).toISOString()}>
                    {formatClock(result.at)}
                  </time>
                  <span className="review-history-mark" aria-hidden="true">
                    {result.correct ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  </span>
                  <span className="review-history-text">
                    <b>{title}</b>
                    <small>
                      {result.lang === "en" ? "英语" : "日语"} · {meta.label} ·{" "}
                      {result.correct ? "答对" : "答错"}
                      {result.mastered ? " · 已掌握" : ""}
                    </small>
                  </span>
                </li>
              );
            })}
          </ol>
          {today.length > 30 && <p className="review-history-more">仅显示最近 30 条，今日共 {today.length} 条。</p>}
        </details>
      ) : (
        <p className="review-history-empty">今天还没有复习记录，完成一轮后会显示在这里。</p>
      )}
    </aside>
  );
}

export function ReviewPage() {
  const { items, loading, error, retry } = useReviewItems();
  const history = useReviewHistory();
  const { now, refresh: refreshNow } = useReviewClock();
  const session = useStore((s) => s.progress.session);
  const { reader } = useCourseProgress();
  const [lang, setLang] = useState<LangFilter>("all");
  const [kind, setKind] = useState<ReviewKind | "all">("all");
  const [frozen, setFrozen] = useState<ReviewItem[] | null>(null);

  const todayKey = dayKey(new Date(now));
  const hub = useMemo(() => collectHubStats(reader), [reader, todayKey]);

  const activeSession = useMemo(() => unfinishedSession(session), [session]);
  // 未完成英语词汇会话中的词由原会话负责评分；复习中心不重复写回，仅提供继续入口。
  const activeWordIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeSession) return ids;
    for (const step of activeSession.steps) if (step?.id) ids.add(step.id);
    for (const id of activeSession.newIds ?? []) if (id) ids.add(id);
    for (const id of activeSession.reviewIds ?? []) if (id) ids.add(id);
    return ids;
  }, [activeSession]);
  const activeRemaining = activeSession
    ? Math.max(0, activeSession.steps.length - Math.max(0, Number(session?.index) || 0))
    : 0;

  const baseItems = useMemo(
    () => items.filter((item) => !(item.lang === "en" && item.kind === "word" && activeWordIds.has(item.id))),
    [items, activeWordIds],
  );
  const langItems = useMemo(
    () => baseItems.filter((item) => lang === "all" || item.lang === lang),
    [baseItems, lang],
  );
  const langCounts = useMemo(() => {
    let en = 0;
    for (const item of baseItems) if (item.lang === "en") en++;
    return { all: baseItems.length, en, ja: baseItems.length - en };
  }, [baseItems]);
  const typeCounts = useMemo(() => {
    const counts: Record<ReviewKind, number> = { word: 0, sentence: 0, dictation: 0 };
    for (const item of langItems) counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    return counts;
  }, [langItems]);
  const filtered = useMemo(
    () => (kind === "all" ? langItems : langItems.filter((item) => item.kind === kind)),
    [langItems, kind],
  );
  const dueAll = useMemo(() => rankDue(langItems, now), [langItems, now]);
  const dueByKind = useMemo(() => {
    const counts: Record<ReviewKind, number> = { word: 0, sentence: 0, dictation: 0 };
    for (const item of dueAll) counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    return counts;
  }, [dueAll]);
  const due = useMemo(
    () => (kind === "all" ? dueAll : dueAll.filter((item) => item.kind === kind)),
    [dueAll, kind],
  );
  const smartQueue = useMemo(() => due.slice(0, SMART_LIMIT), [due]);

  const itemsByKey = useMemo(() => {
    const map = new Map<string, ReviewItem>();
    for (const item of items) map.set(item.key, item);
    return map;
  }, [items]);

  const startSession = (queue: ReviewItem[]) => {
    if (!queue.length) return;
    setFrozen(queue.map((item) => ({ ...item })));
    window.scrollTo(0, 0);
  };

  const showEn = lang !== "ja";
  const showJa = lang !== "en";
  const enWsDue = showEn ? hub.workshop.due : 0;
  const jpWsDue = showJa ? JP_KEYS.reduce((sum, key) => sum + (hub.jp.byBook[key]?.wsDue ?? 0), 0) : 0;
  const jpFirstDue = JP_KEYS.findIndex((key) => (hub.jp.byBook[key]?.wsDue ?? 0) > 0);
  const wsDue = enWsDue + jpWsDue;

  if (frozen) {
    return (
      <ReviewSession
        items={frozen}
        onExit={() => {
          refreshNow();
          setFrozen(null);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  const header = <ReviewHeader />;
  const historyPanel = <TodayHistoryPanel history={history} todayKey={todayKey} itemsByKey={itemsByKey} />;
  const continueBlock = activeSession ? (
    <section className="review-continue" aria-labelledby="review-continue-title">
      <div className="review-continue-copy">
        <p className="eyebrow">未完成的英语词汇会话</p>
        <h2 id="review-continue-title">还有 {activeRemaining} 步待完成</h2>
        <p className="muted">
          继续原会话可保留已评分进度，会话中的 {activeWordIds.size} 个英语词暂不进入复习中心。
        </p>
      </div>
      <a className="btn btn-terra" href={href({ page: "learn" })}>
        继续原会话 <ArrowRight size={16} aria-hidden="true" />
      </a>
    </section>
  ) : null;
  const workshopBlock = (
    <section className="review-workshop" aria-labelledby="review-workshop-title">
      <div className="review-workshop-main">
        <span className="review-workshop-icon" aria-hidden="true">
          <Hammer size={18} />
        </span>
        <div>
          <p className="eyebrow">整课工坊</p>
          <h2 id="review-workshop-title">{wsDue ? `工坊到期 ${wsDue} 课` : "工坊暂无到期"}</h2>
          <p className="muted">工坊按课文单独安排复习，不计入上面的复习队列。</p>
        </div>
      </div>
      <div className="review-workshop-actions">
        {showEn && enWsDue > 0 && (
          <a className="btn btn-ghost" href={href({ page: "workshop", book: hub.workshop.firstDue ?? 3, id: "review" })}>
            英语工坊复习 <span className="review-count">{enWsDue}</span>
          </a>
        )}
        {showJa && jpWsDue > 0 && (
          <a className="btn btn-ghost" href={href({ page: "workshop", book: 5 + Math.max(0, jpFirstDue), id: "review" })}>
            日语工坊复习 <span className="review-count">{jpWsDue}</span>
          </a>
        )}
        {wsDue === 0 && (
          <a
            className="btn btn-ghost"
            href={href({ page: "workshop", book: showJa && !showEn ? 5 : (hub.workshop.firstDue ?? 3) })}
          >
            打开工坊 <ArrowRight size={15} aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );

  if (loading && !items.length) {
    return (
      <div className="page review-center" aria-busy="true">
        {header}
        {continueBlock}
        <div className="review-card review-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <h2>正在加载复习内容</h2>
          <p className="muted">词汇、收藏句与听写会按到期时间排入队列。</p>
        </div>
        {workshopBlock}
      </div>
    );
  }

  if (error && !items.length) {
    return (
      <div className="page review-center">
        {header}
        {continueBlock}
        <div className="review-card review-state" role="alert">
          <span className="review-state-icon" aria-hidden="true">
            <AlertCircle size={26} />
          </span>
          <h2>复习数据暂时没加载出来</h2>
          <p className="muted">{error || "请检查网络连接后重试，本机学习记录不会丢失。"}</p>
          <div className="review-empty-actions">
            <button type="button" className="btn btn-primary" onClick={retry}>
              <RotateCcw size={16} aria-hidden="true" /> 重试
            </button>
            <a className="btn btn-ghost" href={href({ page: "books" })}>
              打开课程目录
            </a>
            <a className="btn btn-ghost" href={JVOCAB}>
              日语词汇
            </a>
            <a className="btn btn-ghost" href={href({ page: "today" })}>
              返回今日
            </a>
          </div>
        </div>
        {workshopBlock}
        <div className="review-main-grid review-main-grid-single">{historyPanel}</div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="page review-center">
        {header}
        {continueBlock}
        <div className="review-card review-state review-empty">
          <span className="review-state-icon" aria-hidden="true">
            <Sparkles size={26} />
          </span>
          <h2>还没有可复习的记录</h2>
          <p className="muted">先去学英语或日语词汇、收藏几句难句，或完成一次听写，有记录后这里会自动生成复习队列与错题本。</p>
          <div className="review-empty-actions">
            <a className="btn btn-primary" href={href({ page: "books" })}>
              <BookOpen size={16} aria-hidden="true" /> 去学英语课程
            </a>
            <a className="btn btn-ghost" href={JVOCAB}>
              日语词汇
            </a>
            <a className="btn btn-ghost" href={href({ page: "bookmarks" })}>
              <Bookmark size={15} aria-hidden="true" /> 难句收藏
            </a>
            <a className="btn btn-ghost" href={href({ page: "workshop", book: 3 })}>
              <Hammer size={15} aria-hidden="true" /> 整课工坊
            </a>
          </div>
        </div>
        {workshopBlock}
        <div className="review-main-grid review-main-grid-single">{historyPanel}</div>
      </div>
    );
  }

  return (
    <div className="page review-center" aria-busy={loading || undefined}>
      {header}
      {continueBlock}
      {error && (
        <div className="review-inline-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
          <button type="button" className="chip-btn review-retry-mini" onClick={retry}>
            <RotateCcw size={13} aria-hidden="true" /> 重试
          </button>
        </div>
      )}

      <section className="review-controls" aria-label="筛选">
        <div className="review-toolbar">
          <div className="segmented review-lang-seg" role="group" aria-label="按语言筛选">
            {LANG_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={lang === option.value ? "is-on" : ""}
                aria-pressed={lang === option.value}
                onClick={() => setLang(option.value)}
              >
                {option.label} ({langCounts[option.value]})
              </button>
            ))}
          </div>
        </div>
        <div className="review-type-grid" role="group" aria-label="按类型筛选">
          {KIND_ORDER.map((k) => {
            const meta = KIND_META[k];
            const Icon = meta.icon;
            const on = kind === k;
            const count = typeCounts[k] ?? 0;
            const dueCount = dueByKind[k] ?? 0;
            return (
              <button
                key={k}
                type="button"
                className={`review-type-card is-${k}${on ? " is-on" : ""}`}
                aria-pressed={on}
                onClick={() => setKind(on ? "all" : k)}
              >
                <span className="review-type-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="review-type-body">
                  <span className="review-type-label">{meta.label}</span>
                  <span className="review-type-count">
                    {count}
                    <small> 项</small>
                  </span>
                  <span className={`review-type-due${dueCount > 0 ? " has-due" : ""}`}>
                    {dueCount > 0 ? `到期 ${dueCount}` : "暂无到期"}
                  </span>
                </span>
                {on && (
                  <span className="review-type-check" aria-hidden="true">
                    <CheckCircle2 size={16} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <div className="review-main-grid">
        <section className="review-card review-primary" aria-labelledby="review-queue-title">
          <div className="review-primary-head">
            <div>
              <h2 id="review-queue-title">
                {smartQueue.length ? `到期 ${due.length} 项，先练 ${smartQueue.length} 项` : "当前筛选下暂无到期项"}
              </h2>
              <p className="muted">按到期时间和错次排序，每题答完自动保存，中途退出已评分记录也会保留。</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-xl review-start-btn"
            disabled={!smartQueue.length}
            onClick={() => startSession(smartQueue)}
          >
            <BrainCircuit size={20} aria-hidden="true" />
            {smartQueue.length ? `开始复习 · ${smartQueue.length} 项` : "暂无可复习项"}
            {smartQueue.length > 0 && <ArrowRight size={18} aria-hidden="true" />}
          </button>
          {due.length > smartQueue.length && (
            <p className="review-cap-note">
              共 {due.length} 项到期，本轮先练 {smartQueue.length} 项，完成后可回来继续下一轮。
            </p>
          )}
          <div className="review-queue">
            <div className="review-queue-head">
              <h3>
                <Clock size={15} aria-hidden="true" /> 到期队列
              </h3>
              <div className="review-queue-meta">
                {kind !== "all" && (
                  <button type="button" className="chip-btn review-clear-kind" onClick={() => setKind("all")}>
                    显示全部类型
                  </button>
                )}
                <span className="review-queue-count">{due.length} 项</span>
              </div>
            </div>
            {smartQueue.length ? (
              <ol className="review-queue-list">
                {smartQueue.map((item, index) => (
                  <QueueRow key={item.key} item={item} index={index} now={now} />
                ))}
              </ol>
            ) : (
              <div className="review-queue-empty">
                <p>
                  {kind !== "all" || lang !== "all"
                    ? "当前筛选下没有到期项。可以放宽筛选，或在下方错题本做针对练习。"
                    : "今天到期项已经清空。可以尝试错题本的针对练习，或去学习新内容。"}
                </p>
                <div className="review-empty-actions">
                  {kind !== "all" && (
                    <button type="button" className="btn btn-ghost" onClick={() => setKind("all")}>
                      显示全部类型
                    </button>
                  )}
                  {lang !== "all" && (
                    <button type="button" className="btn btn-ghost" onClick={() => setLang("all")}>
                      显示全部语言
                    </button>
                  )}
                  <a className="btn btn-ghost" href={href({ page: "books" })}>
                    学新词 <ArrowRight size={14} aria-hidden="true" />
                  </a>
                  <a className="btn btn-ghost" href={JVOCAB}>
                    日语词汇
                  </a>
                </div>
              </div>
            )}
          </div>
        </section>
        {historyPanel}
      </div>

      {workshopBlock}
      <MistakeBook items={filtered} onStart={startSession} />
    </div>
  );
}
