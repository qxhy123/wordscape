import {
  ArrowRight,
  BookOpen,
  Flame,
  Headphones,
  Keyboard,
  Library,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import type { BookId, UnitSummary } from "../atlas/types";
import { go, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { hashSeed } from "../lib/text";
import { TodayReading } from "../readings/TodayReading";
import { hintOnce } from "../store/hints";
import { planInfo } from "../store/plan";
import { buildSession, masteredCount, todayPlan } from "../store/session";
import { isMastered } from "../store/srs";
import { dayKey, store, useStore } from "../store/store";
import { Highlight, levelClass, Pronounce } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Ring } from "../ui/Ring";
import { TodayHub } from "../hub/TodayHub";

const Galaxy = lazy(() =>
  import("../galaxy/Galaxy").then((m) => ({ default: m.Galaxy })),
);

const BRAND = `${import.meta.env.BASE_URL}brand`;

function greeting(h: number) {
  if (h < 5) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

function formatDuration(sec: number) {
  if (!sec || sec <= 0) return "约 2 分钟";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}分${String(s).padStart(2, "0")}秒` : `${s}秒`;
}

export function streakOf(days: Record<string, { r: number }>) {
  let n = 0;
  const d = new Date();
  if (!(days[dayKey(d)]?.r > 0)) d.setDate(d.getDate() - 1);
  while (days[dayKey(d)]?.r > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function Today({ paused = false }: { paused?: boolean }) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => hintOnce("today"), []);

  useEffect(() => {
    const refresh = () => setTick(Date.now());
    const id = window.setInterval(refresh, 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const plan = useMemo(
    () => todayPlan(atlas, progress, settings, tick),
    [atlas, progress, settings, tick],
  );

  // Warm the first cards of today's review queue so Learn opens instantly.
  const firstIds = [...plan.due.slice(0, 4), ...plan.fresh.slice(0, 6)].join(
    ",",
  );
  useEffect(() => {
    const ids = firstIds.split(",").filter(Boolean);
    if (!ids.length) return;
    const t = window.setTimeout(() => void prefetch(atlas, ids), 800);
    return () => window.clearTimeout(t);
  }, [atlas, firstIds]);

  const now = new Date(tick);
  const today = progress.days[dayKey(now)];
  const streak = streakOf(progress.days);
  const active =
    progress.session && !progress.session.finished ? progress.session : null;
  const total = plan.due.length + plan.fresh.length;
  const quota = useMemo(() => planInfo(atlas, progress, settings, tick).quota, [atlas, progress, settings, tick]);
  const goal = Math.max(1, quota + Math.min(plan.due.length, 60));
  const doneToday = today?.r ?? 0;
  const mistakeIds = useMemo(
    () => progress.mistakes.filter((id) => atlas.byId.has(id)),
    [atlas, progress.mistakes],
  );

  // Determine the hero "Continue Current Lesson" unit.
  const { currentUnit, heroKicker, currentProg } = useMemo(() => {
    const lessons = progress.lessons ?? {};
    const activeBook: BookId = settings.activeBook ?? 1;
    const lastUnit = progress.lastUnitId
      ? atlas.unitsById.get(progress.lastUnitId)
      : undefined;
    const lastProg = lastUnit ? lessons[lastUnit.id] : undefined;

    let picked: UnitSummary | undefined;
    let kicker = "开始新概念之旅";

    if (lastUnit && lastProg?.status !== "done") {
      picked = lastUnit;
      kicker = "继续当前课文";
    } else if (lastUnit && lastProg?.status === "done") {
      const bookUnits = atlas.unitsByBook.get(lastUnit.book) ?? [];
      const next = bookUnits.find(
        (u) => u.num > lastUnit.num && lessons[u.id]?.status !== "done",
      );
      if (next) {
        picked = next;
        kicker = "下一课推荐";
      } else {
        picked = lastUnit;
        kicker = "本册已完成 · 重温经典";
      }
    }

    if (!picked) {
      const bookUnits = atlas.unitsByBook.get(activeBook) ?? atlas.units;
      picked =
        bookUnits.find((u) => lessons[u.id]?.status !== "done") ??
        bookUnits[0] ??
        atlas.units[0];
      kicker = lessons[picked?.id ?? ""] ? "继续当前课文" : "今日推荐课文";
    }

    return {
      currentUnit: picked,
      heroKicker: kicker,
      currentProg: picked ? lessons[picked.id] : undefined,
    };
  }, [atlas, progress.lastUnitId, progress.lessons, settings.activeBook]);

  const lessonTeaser = useMemo(() => {
    if (!currentUnit) return [];
    return currentUnit.vocab
      .map((id) => atlas.byId.get(id))
      .filter((w): w is NonNullable<typeof w> => !!w)
      .slice(0, 5);
  }, [atlas, currentUnit]);

  const startVocab = (opts?: {
    reviewOnly?: boolean;
    newOnly?: boolean;
    extra?: number;
  }) => {
    if (!active) {
      const s = buildSession(
        atlas,
        progress,
        opts?.extra
          ? { ...settings, autoPlan: false, dailyNew: (today?.n ?? 0) + opts.extra }
          : settings,
        { reviewOnly: opts?.reviewOnly, newOnly: opts?.newOnly },
      );
      if (!s.steps.length) return;
      store.progress((p) => ({ ...p, session: s }));
    }
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const startMistakes = () => {
    if (active || !mistakeIds.length) return;
    const s = buildSession(atlas, progress, settings, {
      ids: mistakeIds.slice(0, 20),
    });
    if (!s.steps.length) return;
    store.progress((p) => ({ ...p, session: s }));
    if (settings.sfx) void cue("start");
    go({ page: "learn" });
  };

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const k = dayKey(d);
    return {
      k,
      label: "日一二三四五六"[d.getDay()],
      v: progress.days[k]?.r ?? 0,
      today: i === 6,
    };
  });

  const learned = Object.keys(progress.cards).length;
  const mastered = masteredCount(progress);
  const doneLessons = useMemo(() => {
    const lessons = progress.lessons ?? {};
    return Object.values(lessons).filter((l) => l.status === "done").length;
  }, [progress.lessons]);

  return (
    <div className="page today">
      <header className="greet">
        <p className="eyebrow">
          {now.getMonth() + 1}月{now.getDate()}日 · 星期
          {"日一二三四五六"[now.getDay()]}
          {streak > 0 ? ` · 连续学习 ${streak} 天` : ""}
        </p>
        <h1 className="display">{greeting(now.getHours())}，探索者。</h1>
      </header>

      {currentUnit && (
        <section className="journey nce-hero-lesson">
          <img
            className="journey-art"
            src={`${BRAND}/hero.webp`}
            alt=""
            fetchPriority="high"
          />
          <div className="journey-body">
            <p className="eyebrow eyebrow-light">
              {heroKicker} · 第{currentUnit.book}册 · {currentUnit.lessonLabel}
            </p>
            <h2 lang="en">{currentUnit.titleEn}</h2>
            <p className="journey-lede">
              {currentUnit.titleZh}
              {" · "}
              {currentUnit.lineCount} 句精读 · {formatDuration(currentUnit.duration)}
              {currentProg?.listenCount
                ? ` · 已精听 ${currentProg.listenCount} 遍`
                : ""}
              {currentProg?.dictationBest !== undefined
                ? ` · 听写最高 ${currentProg.dictationBest}%`
                : ""}
            </p>
            {lessonTeaser.length > 0 && (
              <div className="teaser" aria-label="本课核心生词">
                {lessonTeaser.map((w, i) => (
                  <Illustration
                    key={w.id}
                    src={atlas.img(w, "thumb")}
                    word={w.word}
                    topic={w.topic}
                    className={`teaser-${i}`}
                  />
                ))}
                <span>本课 {currentUnit.vocab.length} 个核心词</span>
              </div>
            )}
            <div className="journey-actions">
              <button
                type="button"
                className="btn btn-primary btn-xl"
                onClick={() => go({ page: "lesson", id: currentUnit.id })}
              >
                <BookOpen size={19} />
                {currentProg ? "继续精读本课" : "开始本课精读"}{" "}
                <ArrowRight size={20} />
              </button>
              <button
                type="button"
                className="btn btn-glass"
                onClick={() =>
                  go({ page: "lesson", id: currentUnit.id, tab: "vocab" })
                }
              >
                <Sparkles size={16} /> 本课生词 ({currentUnit.vocab.length})
              </button>
              <button
                type="button"
                className="btn btn-glass"
                onClick={() =>
                  go({ page: "lesson", id: currentUnit.id, tab: "dictation" })
                }
              >
                <Headphones size={16} /> 句段听写
              </button>
              <button
                type="button"
                className="btn btn-glass"
                onClick={() =>
                  go({ page: "books", book: currentUnit.book })
                }
              >
                <Library size={16} /> 选课目录
              </button>
            </div>
          </div>
        </section>
      )}

      <TodayHub />

      <div className="today-grid">
        <section className="panel streak-panel nce-fsrs-card">
          <div className="panel-head">
            <h3 className="eyebrow">每日词汇复习 · FSRS-6</h3>
            <span className={`streak ${streak ? "is-on" : ""}`}>
              <Flame size={16} /> 连续 {streak} 天
            </span>
          </div>
          <div className="streak-body">
            <Ring
              value={goal ? Math.min(1, doneToday / goal) : 0}
              size={112}
              stroke={8}
              tone="terra"
            >
              <b>{doneToday}</b>
              <small>今日答题</small>
            </Ring>
            <div style={{ flex: 1, minWidth: 0 }}>
              {active ? (
                <>
                  <p
                    style={{
                      font: "600 22px/1.2 var(--serif)",
                      margin: "0 0 6px",
                    }}
                  >
                    还剩 <b>{active.steps.length - active.index}</b> 步
                  </p>
                  <p className="muted" style={{ margin: "0 0 12px" }}>
                    词库复习进度已保存，随时继续。
                  </p>
                </>
              ) : total > 0 ? (
                <>
                  <p
                    style={{
                      font: "600 22px/1.2 var(--serif)",
                      margin: "0 0 6px",
                    }}
                  >
                    {plan.due.length > 0 && `待复习 ${plan.due.length}`}
                    {plan.due.length > 0 && plan.fresh.length > 0 && " · "}
                    {plan.fresh.length > 0 && `新词 ${plan.fresh.length}`}
                  </p>
                  <p className="muted" style={{ margin: "0 0 12px" }}>
                    约 {plan.minutes} 分钟 · 先温故，再知新
                  </p>
                </>
              ) : (
                <>
                  <p
                    style={{
                      font: "600 22px/1.2 var(--serif)",
                      margin: "0 0 6px",
                    }}
                  >
                    今日词星，都亮了。
                  </p>
                  <p className="muted" style={{ margin: "0 0 12px" }}>
                    记忆需要留白；想多学几个，也可以。
                  </p>
                </>
              )}
              <ol className="week" style={{ height: 48 }}>
                {week.map((d) => (
                  <li
                    key={d.k}
                    className={`${d.v ? "is-on" : ""} ${d.today ? "is-today" : ""}`}
                    title={`${d.k}：${d.v} 题`}
                  >
                    <span
                      style={
                        { "--h": Math.min(1, d.v / 40) } as React.CSSProperties
                      }
                    />
                    <small>{d.label}</small>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 16,
            }}
          >
            {active || total > 0 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => startVocab()}
              >
                {active ? "继续复习" : "开始每日复习"} <ArrowRight size={17} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => startVocab({ extra: 5 })}
              >
                <Sparkles size={16} /> 再学 5 个新词
              </button>
            )}
            {!active && plan.due.length > 0 && plan.fresh.length > 0 && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => startVocab({ reviewOnly: true })}
                >
                  只复习
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => startVocab({ newOnly: true })}
                >
                  只学新词
                </button>
              </>
            )}
            {!active && mistakeIds.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={startMistakes}
              >
                <RotateCcw size={15} /> 错词 ({mistakeIds.length})
              </button>
            )}
            {!active && total === 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => go({ page: "practice" })}
              >
                <Keyboard size={16} /> 打字练习
              </button>
            )}
          </div>

          <dl className="mini-stats">
            <div>
              <dt>已完课文</dt>
              <dd>
                {doneLessons}
                <small>/{atlas.units.length}</small>
              </dd>
            </div>
            <div>
              <dt>已点亮</dt>
              <dd>{learned.toLocaleString()}</dd>
            </div>
            <div>
              <dt>已掌握</dt>
              <dd>{mastered.toLocaleString()}</dd>
            </div>
          </dl>
        </section>

        <WordOfDay />
        <TodayReading />

        <BookProgressStrip />
        <GalaxyPanel learned={learned} total={atlas.count} paused={paused} />
        <Topics />
      </div>
    </div>
  );
}

function BookProgressStrip() {
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const lessons = useStore((s) => s.progress.lessons ?? {});
  const activeBook = useStore((s) => s.settings.activeBook ?? 1);

  const booksStats = useMemo(() => {
    return atlas.books.map((book) => {
      const units = atlas.unitsByBook.get(book.id) ?? [];
      let done = 0;
      let learning = 0;
      for (const u of units) {
        const lp = lessons[u.id];
        if (lp?.status === "done") done++;
        else if (lp?.status === "learning") learning++;
      }
      let vocabTotal = 0;
      let vocabSeen = 0;
      let vocabMastered = 0;
      for (const w of atlas.words) {
        if (w.books?.includes(book.id) || w.cefr === book.id - 1) {
          vocabTotal++;
          const c = cards[w.id];
          if (c) {
            vocabSeen++;
            if (isMastered(c)) vocabMastered++;
          }
        }
      }
      return {
        book,
        done,
        learning,
        totalUnits: units.length || book.unitCount,
        vocabTotal,
        vocabSeen,
        vocabMastered,
      };
    });
  }, [atlas, cards, lessons]);

  return (
    <section className="panel path-panel nce-books-strip">
      <div className="panel-head">
        <h3 className="eyebrow">新概念英语全四册 · 学习路线</h3>
        <button
          type="button"
          className="link"
          onClick={() => go({ page: "books" })}
        >
          进入四册书架 <ArrowRight size={14} />
        </button>
      </div>
      <div
        className="nce-book-strip-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 12,
        }}
      >
        {booksStats.map(
          ({ book, done, totalUnits, vocabSeen, vocabTotal }) => {
            const pct = totalUnits ? Math.round((done / totalUnits) * 100) : 0;
            const isActive = book.id === activeBook;
            return (
              <button
                key={book.id}
                type="button"
                className={`nce-book-mini ${isActive ? "is-active" : ""}`}
                onClick={() => go({ page: "books", book: book.id })}
                style={{
                  textAlign: "left",
                  padding: "16px 18px",
                  borderRadius: 16,
                  border: isActive
                    ? "1.5px solid var(--terra)"
                    : "1px solid var(--line)",
                  background: isActive ? "var(--card-2)" : "var(--card)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  cursor: "pointer",
                  transition: "transform 0.2s var(--ease), border-color 0.2s",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span
                    className={`chip chip-level ${levelClass(atlas.cefr[book.id - 1])}`}
                  >
                    {book.title}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>
                    {isActive ? "当前主修" : book.cefrBand}
                  </span>
                </div>
                <div>
                  <div
                    style={{
                      font: "600 17px/1.25 var(--serif)",
                      color: "var(--ink)",
                    }}
                    lang="en"
                  >
                    {book.enTitle}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: "var(--ink-3)",
                      marginTop: 2,
                    }}
                  >
                    {book.zhSubtitle}
                  </div>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: "var(--paper-2)",
                    overflow: "hidden",
                    marginTop: 2,
                  }}
                  aria-hidden="true"
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: "var(--terra)",
                      transition: "width 0.4s var(--ease)",
                    }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    color: "var(--ink-3)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  <span>
                    课文 <b style={{ color: "var(--ink)" }}>{done}</b>/
                    {totalUnits}
                  </span>
                  <span>
                    词汇 <b style={{ color: "var(--ink)" }}>{vocabSeen}</b>/
                    {vocabTotal}
                  </span>
                </div>
              </button>
            );
          },
        )}
      </div>
    </section>
  );
}

function GalaxyPanel({
  learned,
  total,
  paused,
}: {
  learned: number;
  total: number;
  paused: boolean;
}) {
  const ids = useStore((s) => s.progress.cards);
  const todayIds = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Object.entries(ids)
      .filter(([, c]) => c.seen >= start.getTime())
      .map(([id]) => id);
  }, [ids]);
  return (
    <section
      className="galaxy-panel"
      onClick={() => go({ page: "atlas", view: "galaxy" })}
      role="link"
      tabIndex={0}
      onKeyDown={(e) =>
        e.key === "Enter" && go({ page: "atlas", view: "galaxy" })
      }
    >
      {paused ? (
        <div className="galaxy galaxy-mini" aria-hidden="true" />
      ) : (
        <Suspense
          fallback={<div className="galaxy galaxy-mini" aria-hidden="true" />}
        >
          <Galaxy mode="mini" highlight={todayIds} paused={paused} />
        </Suspense>
      )}
      <div className="galaxy-panel-copy">
        <p className="eyebrow eyebrow-light">你的新概念词汇星图</p>
        <h3>
          已点亮 <b>{learned.toLocaleString()}</b> 颗星
        </h3>
        <p>
          {learned
            ? `还有 ${(total - learned).toLocaleString()} 颗在等你。金色是今天新点亮的。`
            : `${total.toLocaleString()} 个新概念核心词是 ${total.toLocaleString()} 颗星。学会一个，就点亮一颗。`}
        </p>
        <span className="btn btn-glass">
          进入星图 <ArrowRight size={18} />
        </span>
      </div>
    </section>
  );
}

function WordOfDay() {
  const atlas = useAtlas();
  const pick = useMemo(() => {
    const pool = atlas.words.filter((w) => (w.media & 1) !== 0);
    const list = pool.length ? pool : atlas.words;
    return list[hashSeed(dayKey()) % list.length];
  }, [atlas]);
  const { entry } = useEntry(pick?.id);
  if (!pick) return null;
  const firstUnit = pick.units?.[0] ? atlas.unitsById.get(pick.units[0]) : undefined;
  return (
    <section
      className="panel wotd"
      onClick={() => openWord(pick.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && openWord(pick.id)}
      aria-label={`今日一词：${pick.word}`}
    >
      <Illustration
        src={atlas.img(pick)}
        word={pick.word}
        topic={pick.topic}
        className="wotd-art"
      />
      <div className="wotd-body">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <h3 className="eyebrow" style={{ margin: 0 }}>今日一词</h3>
          {firstUnit && (
            <span className={`chip chip-level ${levelClass(atlas.cefr[firstUnit.book - 1])}`}>
              第{firstUnit.book}册 · {firstUnit.lessonLabel}
            </span>
          )}
        </div>
        <p className="wotd-word" lang="en">
          {pick.word}
        </p>
        {entry && (
          <div onClick={(e) => e.stopPropagation()}>
            <Pronounce entry={entry} refw={pick} />
          </div>
        )}
        <p className="wotd-zh">{pick.zh}</p>
        {entry?.ex[0] && (
          <p className="wotd-ex" lang="en">
            <Highlight text={entry.ex[0].en} word={entry.w} />
          </p>
        )}
      </div>
    </section>
  );
}

function Topics() {
  const atlas = useAtlas();
  const counts = useMemo(() => {
    const c = new Array(atlas.topics.length).fill(0);
    atlas.words.forEach((w) => {
      if (w.topic >= 0 && w.topic < c.length) c[w.topic]++;
    });
    return c;
  }, [atlas]);
  return (
    <section className="topics-panel">
      <div className="panel-head">
        <h3 className="eyebrow">按主题探索</h3>
        <button
          type="button"
          className="link"
          onClick={() => go({ page: "atlas" })}
        >
          打开词库图鉴
        </button>
      </div>
      <ul className="topic-tiles">
        {atlas.topics.map(([key, name], i) => (
          <li key={key}>
            <button onClick={() => go({ page: "atlas", topic: key })}>
              <img
                src={`${BRAND}/topic-${key}.webp`}
                alt=""
                loading="lazy"
                onError={(e) => (e.currentTarget.style.visibility = "hidden")}
              />
              <span>
                <b>{name}</b>
                <small>{counts[i]} 个词</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
