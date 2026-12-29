import {
  ArrowRight,
  BookOpen,
  Flame,
  Headphones,
  Keyboard,
  Library,
  RotateCcw,
  School,
  Sparkles,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import type { BookId, UnitSummary } from "../atlas/types";
import { useCourseProgress } from "../course/progress";
import { bookIdFromKey, JP_KEYS, type ReaderState } from "../course/readerState";
import { go, href, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { hashSeed } from "../lib/text";
import { readPosition } from "../reader/extras/listeningPosition";
import { TodayReading } from "../readings/TodayReading";
import { planInfo } from "../store/plan";
import { buildSession, masteredCount, todayPlan } from "../store/session";
import { isMastered } from "../store/srs";
import { dayKey, store, useStore } from "../store/store";
import { completedLessons } from "../hub/stats";
import { Highlight, levelClass, Pronounce } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Ring } from "../ui/Ring";
import {
  LANG_OPTIONS,
  loadLangPref,
  recentDateLabel,
  saveLangPref,
  TodayHub,
  type LangPref,
} from "../hub/TodayHub";
import "../styles/compact-today.css";
import "../styles/today-launch.css";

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

function localDayKey(at: number) {
  if (!Number.isFinite(at) || at <= 0) return undefined;
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? undefined : dayKey(d);
}

interface StreakProgress {
  revlog?: { at: number }[];
  typing?: { at: number }[];
}

export function streakOf(
  days: Record<string, { n?: number; r?: number; c?: number; t?: number }>,
  reader: ReaderState,
  extra?: StreakProgress,
) {
  const active = new Set<string>();
  const addTimestamp = (at: number) => {
    const key = localDayKey(at);
    if (key) active.add(key);
  };
  for (const [key, stat] of Object.entries(days)) {
    if (stat && ((stat.n ?? 0) > 0 || (stat.r ?? 0) > 0 || (stat.c ?? 0) > 0 || (stat.t ?? 0) > 0)) {
      active.add(key);
    }
  }
  for (const item of completedLessons(reader)) addTimestamp(item.at);
  for (const entry of extra?.revlog ?? []) addTimestamp(entry.at);
  for (const round of extra?.typing ?? []) addTimestamp(round.at);
  for (const [key, buckets] of Object.entries(reader.activity ?? {})) {
    if (!buckets) continue;
    if (Object.values(buckets).some((n) => typeof n === "number" && Number.isFinite(n) && n > 0)) {
      active.add(key);
    }
  }
  const now = new Date();
  let offset = active.has(dayKey(now)) ? 0 : -1;
  let n = 0;
  while (active.has(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)))) {
    n++;
    offset--;
  }
  return n;
}

export function Today({ paused = false }: { paused?: boolean }) {
  const atlas = useAtlas();
  const { progress, reader } = useCourseProgress();
  const settings = useStore((s) => s.settings);
  const [tick, setTick] = useState(() => Date.now());
  const [lang, setLang] = useState<LangPref>(loadLangPref);
  const lastNce = reader.lastNce as { book?: number; lessonId?: string; at?: number } | undefined;
  const lastJp = reader.lastJp as { bookId?: string; lessonId?: string; at?: number } | undefined;
  const pickLang = (v: LangPref) => {
    setLang(v);
    saveLangPref(v);
  };

  // 最近精读：英语、日语按时间倒序，用 bookIdFromKey 与 atlas.units 匹配课文。
  const recents = useMemo(() => {
    const list: { lang: "en" | "ja"; unit: UnitSummary; at: number }[] = [];
    const add = (l: "en" | "ja", book: BookId | undefined, lessonId?: string, at?: number) => {
      if (!book || !lessonId) return;
      const unit = atlas.units.find((u) => u.book === book && u.lessonId === lessonId);
      if (unit) list.push({ lang: l, unit, at: Number(at) || 0 });
    };
    add("en", bookIdFromKey("en", lastNce?.book ?? 0), lastNce?.lessonId, lastNce?.at);
    add("ja", bookIdFromKey("ja", lastJp?.bookId ?? ""), lastJp?.lessonId, lastJp?.at);
    return list.sort((a, b) => b.at - a.at);
  }, [atlas.units, lastNce, lastJp]);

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
  const streak = streakOf(progress.days, reader, progress);
  // 英语 FSRS 作答只取 revlog（按本地自然日），不用混入课文听写的 days.r。
  const reviewByDay = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of progress.revlog ?? []) {
      const key = localDayKey(entry.at);
      if (key) counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [progress.revlog]);
  const active =
    progress.session && !progress.session.finished ? progress.session : null;
  const total = plan.due.length + plan.fresh.length;
  const quota = useMemo(() => planInfo(atlas, progress, settings, tick).quota, [atlas, progress, settings, tick]);
  const goal = Math.max(1, quota + Math.min(plan.due.length, 60));
  const doneToday = reviewByDay[dayKey(now)] ?? 0;
  const mistakeIds = useMemo(
    () => progress.mistakes.filter((id) => atlas.byId.has(id)),
    [atlas, progress.mistakes],
  );

  // Hero unit: keep an unfinished lesson at hand, prefer the next unfinished in the same language.
  const { currentUnit, heroKicker, heroRecent, currentProg } = useMemo(() => {
    const lessons = progress.lessons ?? {};
    const activeBook: BookId = settings.activeBook ?? 1;
    const langOf = (book: BookId): "en" | "ja" =>
      atlas.booksById.get(book)?.lang ?? atlas.units.find((u) => u.book === book)?.lang ?? "en";
    const allowed = (l: "en" | "ja") => lang === "all" || lang === l;
    const isDone = (u: UnitSummary) => lessons[u.id]?.status === "done";
    const otherLang = (l: "en" | "ja"): "en" | "ja" => (l === "en" ? "ja" : "en");
    const langBooks: Record<"en" | "ja", BookId[]> = { en: [], ja: [] };
    for (const b of atlas.books) langBooks[langOf(b.id)].push(b.id);

    const nextUnfinished = (targetLang: "en" | "ja", after?: UnitSummary): UnitSummary | undefined => {
      const books = langBooks[targetLang];
      if (after) {
        const units = books.flatMap((bookId) => atlas.unitsByBook.get(bookId) ?? []);
        const idx = units.findIndex((u) => u.id === after.id);
        const ordered = idx >= 0 ? [...units.slice(idx + 1), ...units.slice(0, idx)] : units;
        return ordered.find((u) => u.id !== after.id && !isDone(u));
      }
      const idx = books.indexOf(activeBook);
      const ordered = idx > 0 ? [...books.slice(idx), ...books.slice(0, idx)] : books;
      for (const bookId of ordered) {
        const next = (atlas.unitsByBook.get(bookId) ?? []).find((u) => !isDone(u));
        if (next) return next;
      }
      return undefined;
    };

    const recent = recents.find((r) => allowed(r.lang));
    if (recent) {
      const date = recentDateLabel(recent.at);
      if (!isDone(recent.unit)) {
        return {
          currentUnit: recent.unit,
          heroKicker: date ? `最近精读 · ${date}` : "最近精读",
          heroRecent: true,
          currentProg: lessons[recent.unit.id],
        };
      }
      const next =
        nextUnfinished(recent.lang, recent.unit) ??
        (lang === "all" ? nextUnfinished(otherLang(recent.lang)) : undefined);
      if (next) {
        return {
          currentUnit: next,
          heroKicker: lessons[next.id]?.status === "learning" ? "继续当前课文" : "下一课推荐",
          heroRecent: false,
          currentProg: lessons[next.id],
        };
      }
      return {
        currentUnit: recent.unit,
        heroKicker: date ? `已完成 · ${date} 回顾` : "已完成 · 回顾",
        heroRecent: true,
        currentProg: lessons[recent.unit.id],
      };
    }

    const lastUnit = progress.lastUnitId
      ? atlas.unitsById.get(progress.lastUnitId)
      : undefined;
    const lastProg = lastUnit ? lessons[lastUnit.id] : undefined;

    let picked: UnitSummary | undefined;
    let kicker = "开始新概念之旅";

    if (lastUnit && allowed(langOf(lastUnit.book))) {
      if (lastProg?.status !== "done") {
        picked = lastUnit;
        kicker = "继续当前课文";
      } else {
        const targetLang = langOf(lastUnit.book);
        const next =
          nextUnfinished(targetLang, lastUnit) ??
          (lang === "all" ? nextUnfinished(otherLang(targetLang)) : undefined);
        if (next) {
          picked = next;
          kicker = lessons[next.id]?.status === "learning" ? "继续当前课文" : "下一课推荐";
        } else {
          picked = lastUnit;
          kicker = "本册已完成 · 重温经典";
        }
      }
    }

    if (!picked) {
      const pickLang: "en" | "ja" = lang === "all" ? langOf(activeBook) : lang;
      const firstBook = langBooks[pickLang][0];
      const firstUnit =
        firstBook !== undefined ? atlas.unitsByBook.get(firstBook)?.[0] : undefined;
      picked =
        nextUnfinished(pickLang) ??
        (lang === "all" ? nextUnfinished(otherLang(pickLang)) : undefined) ??
        firstUnit ??
        atlas.units[0];
      kicker = picked && lessons[picked.id]
        ? "继续当前课文"
        : lang === "ja"
          ? "日语推荐课文"
          : lang === "en"
            ? "英语推荐课文"
            : "今日推荐课文";
    }

    return {
      currentUnit: picked,
      heroKicker: kicker,
      heroRecent: false,
      currentProg: picked ? lessons[picked.id] : undefined,
    };
  }, [atlas, progress.lastUnitId, progress.lessons, settings.activeBook, recents, lang]);

  const lessonTeaser = useMemo(() => {
    if (!currentUnit) return [];
    return currentUnit.vocab
      .map((id) => atlas.byId.get(id))
      .filter((w): w is NonNullable<typeof w> => !!w)
      .slice(0, 5);
  }, [atlas, currentUnit]);

  const recDone = currentProg?.status === "done";

  // 精读断点来自 reader 最后句子；课堂断点来自课堂播放器记录的行号。
  const heroProgress = useMemo(() => {
    if (!currentUnit?.lessonId) {
      return { lastSentenceId: undefined, sentenceIndex: undefined, classroomLine: undefined };
    }
    const lessonId = currentUnit.lessonId;
    const isJa = (currentUnit.lang ?? atlas.booksById.get(currentUnit.book)?.lang) === "ja";
    const bookKey = isJa
      ? JP_KEYS[currentUnit.book - 5] ?? String(currentUnit.book)
      : String(currentUnit.book);
    const table = reader.lastSentence as Record<string, Record<string, string>> | undefined;
    const sid = table?.[bookKey]?.[lessonId];
    const match = sid ? /-S(\d+)$/i.exec(sid) : null;
    const n = match ? Number(match[1]) : 0;
    const sentenceIndex = n > 0 && n <= currentUnit.lineCount ? n : undefined;
    const classroomLine =
      currentProg?.lineIdx !== undefined
        ? Math.min(currentUnit.lineCount, Math.max(1, currentProg.lineIdx + 1))
        : undefined;
    return { lastSentenceId: sid, sentenceIndex, classroomLine };
  }, [atlas.booksById, currentProg, currentUnit, reader.lastSentence]);

  const listenPos = currentUnit?.lessonId
    ? readPosition(currentUnit.book, currentUnit.lessonId)
    : null;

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
      v: reviewByDay[k] ?? 0,
      today: i === 6,
    };
  });

  const learned = Object.keys(progress.cards).length;
  const mastered = masteredCount(progress);
  const doneLessons = useMemo(() => {
    const lessons = progress.lessons ?? {};
    return atlas.units.reduce((n, u) => n + (lessons[u.id]?.status === "done" ? 1 : 0), 0);
  }, [atlas.units, progress.lessons]);

  const hero = currentUnit ? (
    <section className="journey nce-hero-lesson today-course" aria-label="继续学习">
      <img
        className="journey-art"
        src={`${BRAND}/hero.webp`}
        alt=""
        fetchPriority="high"
      />
      <div className="journey-body">
        <p className="eyebrow eyebrow-light">
          {heroKicker} · {atlas.booksById.get(currentUnit.book)?.title ?? `第${currentUnit.book}册`} ·{" "}
          {currentUnit.lessonLabel}
        </p>
        <h2 lang={currentUnit.lang === "ja" || currentUnit.book >= 5 ? "ja" : "en"}>
          {currentUnit.titleEn}
        </h2>
        <p className="journey-lede">
          {currentUnit.titleZh && currentUnit.titleZh !== currentUnit.lessonLabel
            ? `${currentUnit.titleZh} · `
            : ""}
          {currentUnit.lineCount} 句精读 · {formatDuration(currentUnit.duration)}
          {heroProgress.sentenceIndex
            ? ` · 精读至第 ${heroProgress.sentenceIndex} 句`
            : ""}
          {heroProgress.classroomLine
            ? ` · 课堂至第 ${heroProgress.classroomLine} 句`
            : ""}
          {currentProg?.listenCount ? ` · 已精听 ${currentProg.listenCount} 遍` : ""}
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
            onClick={() =>
              currentUnit.lessonId
                ? go({
                    page: "read",
                    book: currentUnit.book,
                    lesson: currentUnit.lessonId,
                    ...(heroProgress.lastSentenceId ? { s: heroProgress.lastSentenceId } : {}),
                  })
                : go({ page: "lesson", id: currentUnit.id })
            }
          >
            <BookOpen size={19} aria-hidden="true" />
            {heroProgress.sentenceIndex
              ? `精读 · 第${heroProgress.sentenceIndex}句`
              : heroRecent
                ? "继续精读"
                : currentProg
                  ? "继续精读本课"
                  : "开始本课精读"}{" "}
            <ArrowRight size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-glass"
            onClick={() => go({ page: "lesson", id: currentUnit.id })}
          >
            <School size={16} aria-hidden="true" /> 课堂
          </button>
          <button
            type="button"
            className="btn btn-glass"
            onClick={() => go({ page: "lesson", id: currentUnit.id, tab: "dictation" })}
          >
            <Headphones size={16} aria-hidden="true" /> 听写
          </button>
          <button
            type="button"
            className="btn btn-glass"
            onClick={() => go({ page: "books", book: currentUnit.book })}
          >
            <Library size={16} aria-hidden="true" /> 选课
          </button>
          {listenPos && currentUnit.lessonId && (
            <a
              className="btn btn-glass today-course-listen"
              href={href({ page: "listen", book: currentUnit.book, lesson: currentUnit.lessonId })}
              title={`继续听力断点（${listenPos.id}）`}
            >
              <Headphones size={16} aria-hidden="true" /> 继续听力
            </a>
          )}
        </div>
      </div>
    </section>
  ) : undefined;

  return (
    <div className="page today compact-today">
      <header className="greet today-greet">
        <div className="today-greet-copy">
          <h1 className="display">{greeting(now.getHours())}，探索者。</h1>
          <p className="eyebrow">
            {now.getMonth() + 1}月{now.getDate()}日 · 星期
            {"日一二三四五六"[now.getDay()]}
            {streak > 0 ? ` · 连续学习 ${streak} 天` : ""}
          </p>
        </div>
        <div className="compact-today-lang today-greet-lang">
          <span>学习语言</span>
          <div className="segmented compact-hub-filter" role="group" aria-label="筛选今日内容语言">
            {LANG_OPTIONS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={lang === k ? "is-on" : ""}
                aria-pressed={lang === k}
                onClick={() => pickLang(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <TodayHub
        hero={hero}
        recommended={currentUnit?.lessonId ? `${currentUnit.book}/${currentUnit.lessonId}` : undefined}
        lang={lang}
        dateKey={dayKey(now)}
        recommendedLesson={
          currentUnit
            ? {
                lang: currentUnit.lang ?? atlas.booksById.get(currentUnit.book)?.lang ?? "en",
                book: currentUnit.book,
                unitId: currentUnit.id,
                lessonId: currentUnit.lessonId,
                label: currentUnit.lessonLabel,
                title: currentUnit.titleEn,
                lines: currentUnit.lineCount,
                done: recDone,
                started: Boolean(heroRecent || currentProg),
                lastSentenceId: heroProgress.lastSentenceId,
              }
            : undefined
        }
        vocabPlan={{ due: plan.due.length, fresh: plan.fresh.length }}
        activeRemaining={active ? Math.max(0, active.steps.length - active.index) : undefined}
        onStartVocab={() => startVocab()}
      />

      <div className="today-grid">
        {lang !== "ja" && (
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
              <dt>已完成课文</dt>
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
        )}

        {lang !== "ja" && <WordOfDay />}
        {lang !== "ja" && <TodayReading />}

        <BookProgressStrip />
        {lang !== "ja" && <GalaxyPanel learned={learned} total={atlas.count} paused={paused} />}
        {lang !== "ja" && <Topics />}
      </div>
    </div>
  );
}

function BookProgressStrip() {
  const atlas = useAtlas();
  const { progress } = useCourseProgress();
  const cards = progress.cards;
  const lessons = progress.lessons;
  const activeBook = useStore((s) => s.settings.activeBook ?? 1);

  const booksStats = useMemo(() => {
    return atlas.books.map((book) => {
      const units = atlas.unitsByBook.get(book.id) ?? [];
      let done = 0;
      for (const u of units) {
        if (lessons[u.id]?.status === "done") done++;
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
                    完成课文 <b style={{ color: "var(--ink)" }}>{done}</b>/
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
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            width: "100%",
            minWidth: 0,
            maxWidth: "100%",
          }}
        >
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
