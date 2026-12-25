import { ArrowRight, Play, Repeat2, Search } from "lucide-react";
import { useEffect } from "react";
import { toast } from "../ui/Toast";
import { LevelBadge, Thumb } from "./Bits";
import { jvHref, LEVEL_NAMES, LEVELS, wordHref } from "./data";
import { useWordPool } from "./hooks";
import { startSession } from "./session";
import { maybeShowDailyTour } from "./Tour";
import {
  accuracy,
  dateLabel,
  dueWords,
  effectiveNewPerDay,
  introducedToday,
  learnedCount,
  masteredCount,
  planInfo,
  reviewsTotal,
  streakDays,
  todayISO,
  weekData,
} from "./srs";
import { updateSettings, useVocabState } from "./store";
import type { ImageIndex, Level, VocabMeta, VocabWord } from "./types";

export function TodayView({ meta, images }: { meta: VocabMeta; images: ImageIndex | null }) {
  const state = useVocabState();
  const current = state.settings.level;
  useEffect(() => maybeShowDailyTour(), []);
  const pool = useWordPool([current]);
  const due = dueWords(state);
  const newToday = introducedToday(state);
  const goal = effectiveNewPerDay(state, meta.counts);
  const plan = planInfo(state, meta.counts);
  const remaining = Math.max(0, goal - newToday);
  const learned = learnedCount(state);
  const week = weekData(state);
  const currentWords = pool.words;
  const isIntro = (id: string) => Boolean(state.cards[id]?.introduced);
  const currentLearned = currentWords.filter((word) => isIntro(word.id)).length;
  const fresh = currentWords.filter((word) => !isIntro(word.id)).slice(0, 8);
  const dueIds = due.slice(0, 6).map((card) => card.id);
  const duePool = useWordPool(
    [...new Set(dueIds.map((id) => id.slice(0, 2).toUpperCase()))].filter((l): l is Level =>
      (LEVELS as string[]).includes(l),
    ),
  );
  const dueList = dueIds.map((id) => duePool.byId.get(id)).filter((w): w is VocabWord => Boolean(w));
  const queue = [...dueList, ...fresh.slice(0, Math.max(0, Math.min(remaining, 6 - dueList.length)))];
  const queueTotal = Math.min(due.length, 30) + remaining;
  const perLevel = (level: Level) => {
    let n = 0;
    for (const card of Object.values(state.cards)) if (card.introduced && card.id.slice(0, 2).toUpperCase() === level) n += 1;
    return n;
  };
  const start = (mode: "daily" | "free") => {
    startSession(mode).catch((err: unknown) => toast(err instanceof Error ? err.message : "词库载入失败", "warn"));
  };

  return (
    <div className="jv-today">
      <section className="jv-hero">
        <div className="jv-hero-copy">
          <span className="jv-hero-level">
            CURRENT · {current} {LEVEL_NAMES[current]}
          </span>
          <h1>
            今天，让 <em>{remaining}</em> 个新词
            <br />
            先和你见面。
          </h1>
          <p>
            {due.length ? `有 ${due.length} 个词到了复习时间。` : "今天没有到期复习。"}{" "}
            {newToday ? `已认识 ${newToday} 个新词。` : "从第一组开始。"}
            {plan.active ? ` 自动计划：${plan.target} · 每天约 ${plan.quota} 个新词。` : ""}
          </p>
          <div className="jv-actions">
            <button className="btn btn-primary" type="button" onClick={() => start("daily")}>
              <Play size={16} /> 开始今日学习
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => start("free")}>
              <Repeat2 size={16} /> 自由复习
            </button>
            <a className="btn btn-ghost" href={jvHref(["atlas"])}>
              <Search size={16} /> 浏览图鉴
            </a>
          </div>
        </div>
        <div className="jv-hero-side">
          <div>
            <span>今日新词</span>
            <strong>
              {newToday} / {goal}
            </strong>
          </div>
          <div>
            <span>待复习</span>
            <strong>{due.length}</strong>
          </div>
          <div>
            <span>词库总量</span>
            <strong>{meta.total}</strong>
          </div>
        </div>
      </section>

      <section className="jv-stats" aria-label="学习概览">
        <div>
          <span>连续学习</span>
          <strong>{streakDays(state)} 天</strong>
          <small>{reviewsTotal(state)} 次复习</small>
        </div>
        <div>
          <span>已学词汇</span>
          <strong>{learned}</strong>
          <small>{Math.round((learned / Math.max(1, meta.total)) * 100)}% 词库</small>
        </div>
        <div>
          <span>已掌握</span>
          <strong>{masteredCount(state)}</strong>
          <small>间隔 ≥ 21 天</small>
        </div>
        <div>
          <span>正确率</span>
          <strong>{accuracy(state)}%</strong>
          <small>全部作答</small>
        </div>
      </section>

      <div className="jv-columns">
        <section className="panel">
          <div className="panel-head">
            <h2 className="jv-h2">本周节奏</h2>
            <span className="muted">复习次数</span>
          </div>
          <div className="jv-week">
            {week.days.map((day) => (
              <div key={day.key} className={`jv-week-day ${day.today ? "is-today" : ""}`} title={day.key}>
                <b>{day.reviews || ""}</b>
                <div className="jv-week-bar" style={{ height: `${Math.max(6, Math.round((day.reviews / week.max) * 100))}%` }} />
                <label>{day.label}</label>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2 className="jv-h2">今日队列</h2>
            <span className="muted">{queueTotal} 个</span>
          </div>
          {queue.length ? (
            <>
              <div className="jv-queue">
                {queue.map((word, index) => {
                  const card = state.cards[word.id];
                  const when = card?.introduced ? (card.due <= todayISO() ? "待复习" : dateLabel(card.due)) : "新词";
                  return (
                    <a key={word.id} className="jv-queue-row" href={wordHref(word.id)}>
                      <span className="jv-queue-rank">{String(index + 1).padStart(2, "0")}</span>
                      <span className="jv-queue-word" lang="ja">
                        {word.word}
                        <small>{word.reading}</small>
                      </span>
                      <time>{when}</time>
                    </a>
                  );
                })}
              </div>
              <div className="jv-queue-foot">
                <span className="muted">
                  显示前 {queue.length} 个 · 共 {queueTotal} 个
                </span>
                <button className="btn btn-ghost jv-btn-sm" type="button" onClick={() => start("daily")}>
                  开始这组 <ArrowRight size={14} />
                </button>
              </div>
            </>
          ) : (
            <div className="jv-empty">今天没有排期。去图鉴挑一个新词，或开始自由复习。</div>
          )}
        </section>
      </div>

      <section className="jv-section">
        <div className="jv-section-head">
          <h2 className="jv-h2">N5 → N1 路径</h2>
          <a className="link" href={jvHref(["atlas"])}>
            按级别查词 <ArrowRight size={14} />
          </a>
        </div>
        <div className="jv-path">
          {LEVELS.map((level) => {
            const total = meta.counts[level] || 0;
            const done = perLevel(level);
            const percent = total ? Math.round((done / total) * 100) : 0;
            return (
              <button
                key={level}
                type="button"
                className={`jv-path-step lv-${level} ${level === current ? "is-current" : ""}`}
                onClick={() => {
                  updateSettings({ level });
                  toast(`学习起点已切换到 ${level}。`, "ok");
                }}
              >
                <header>
                  <b>{level}</b>
                  <span>{LEVEL_NAMES[level]}</span>
                </header>
                <p>
                  {done} / {total} 词 · {percent}%
                </p>
                <div className="jv-bar">
                  <i style={{ width: `${percent}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="jv-section">
        <div className="jv-section-head">
          <h2 className="jv-h2">{current} 新词</h2>
          <span className="muted">
            {currentLearned} / {currentWords.length} 已开始
          </span>
        </div>
        {pool.loading ? (
          <div className="jv-loading">正在载入词库…</div>
        ) : fresh.length ? (
          <div className="jv-strip">
            {fresh.map((word) => (
              <a key={word.id} className="jv-mini" href={wordHref(word.id)}>
                <div className="jv-mini-art">
                  <Thumb wordId={word.id} images={images} size="thumb" alt={word.word} />
                </div>
                <div className="jv-mini-body">
                  <span>
                    <LevelBadge level={word.level} /> {word.pos}
                  </span>
                  <strong lang="ja">{word.word}</strong>
                  <p>{word.meanings.slice(0, 2).join("；")}</p>
                </div>
              </a>
            ))}
          </div>
        ) : (
          <div className="jv-empty">这个级别的新词已经全部开始，去下一个级别看看。</div>
        )}
      </section>
    </div>
  );
}
