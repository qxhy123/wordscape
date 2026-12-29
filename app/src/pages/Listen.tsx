// 独立沉浸听力页（#/listen/<册>/<课号>）：复用共享逐句听读引擎与上下文，
// 提供纯听 / 双语 / 原文 / 译文四种字幕模式、当前句滚动同步与固定底部控制条。
import {
  AlignLeft,
  BookOpen,
  ChevronLeft,
  FileText,
  Footprints,
  Headphones,
  Languages,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId } from "../atlas/types";
import { loadCourseIndex, loadCourseLesson, sentenceText, type CourseIndex, type CourseLesson } from "../course/data";
import { href, type Route } from "../lib/router";
import type { AudioPrefs } from "../reader/extras/audioPrefs";
import { ReadExtrasProvider, useAudioSnapshot, useReadExtras } from "../reader/extras/context";
import { PlayerPanel } from "../reader/extras/PlayerPanel";
import "../styles/listen.css";
import "../styles/shadow-entry.css";

type ListenRoute = Extract<Route, { page: "listen" }>;
type ListenMode = "pure" | "bilingual" | "original" | "translation";

const MODE_KEY = "nce-listen-mode";
const MODES: readonly { id: ListenMode; label: string; icon: typeof Headphones }[] = [
  { id: "pure", label: "纯听", icon: Headphones },
  { id: "bilingual", label: "双语", icon: Languages },
  { id: "original", label: "原文", icon: FileText },
  { id: "translation", label: "译文", icon: AlignLeft },
];
const SPEEDS: readonly AudioPrefs["speed"][] = ["0.6", "0.8", "1", "1.2", "1.5"];

function readMode(): ListenMode {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    if (MODES.some((m) => m.id === raw)) return raw as ListenMode;
  } catch {
    // ignore
  }
  return "bilingual";
}

const clock = (sec: number) => {
  const total = Math.max(0, Number.isFinite(sec) ? sec : 0);
  return `${Math.floor(total / 60)}:${String(Math.floor(total % 60)).padStart(2, "0")}`;
};

export function ListenPage({ route }: { route: ListenRoute }) {
  const atlas = useAtlas();
  const unitId = useMemo(
    () => atlas.unitsByBook.get(route.book)?.find((u) => u.lessonId === route.lesson)?.id,
    [atlas, route.book, route.lesson],
  );
  const lessonHref = unitId ? href({ page: "lesson", id: unitId }) : href({ page: "books", book: route.book });
  const readHref = href({ page: "read", book: route.book, lesson: route.lesson });
  return (
    <ListenLoader
      key={`${route.book}/${route.lesson}`}
      bookId={route.book}
      lessonId={route.lesson}
      lessonHref={lessonHref}
      readHref={readHref}
    />
  );
}

function ListenLoader({
  bookId,
  lessonId,
  lessonHref,
  readHref,
}: {
  bookId: BookId;
  lessonId: string;
  lessonHref: string;
  readHref: string;
}) {
  const [data, setData] = useState<{ index: CourseIndex; course: CourseLesson } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError("");
    setData(null);
    Promise.all([loadCourseIndex(bookId), loadCourseLesson(bookId, lessonId)]).then(
      ([index, course]) => {
        if (alive) setData({ index, course });
      },
      (e: Error) => {
        if (alive) setError(e?.message || "听力内容载入失败");
      },
    );
    return () => {
      alive = false;
    };
  }, [bookId, lessonId, attempt]);

  if (error) {
    return (
      <ListenState
        bookId={bookId}
        lessonId={lessonId}
        lessonHref={lessonHref}
        readHref={readHref}
        error={error}
        onRetry={() => {
          setError("");
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!data) {
    return <ListenState bookId={bookId} lessonId={lessonId} lessonHref={lessonHref} readHref={readHref} />;
  }
  return <ListenSession index={data.index} course={data.course} lessonHref={lessonHref} readHref={readHref} />;
}

function ListenSession({
  index,
  course,
  lessonHref,
  readHref,
}: {
  index: CourseIndex;
  course: CourseLesson;
  lessonHref: string;
  readHref: string;
}) {
  return (
    <ReadExtrasProvider book={index.book} index={index} lesson={course.lesson} surface="listen">
      <ListenStage lessonHref={lessonHref} readHref={readHref} />
    </ReadExtrasProvider>
  );
}

function ListenStage({ lessonHref, readHref }: { lessonHref: string; readHref: string }) {
  const { book, lesson, engine } = useReadExtras();
  const s = useAudioSnapshot();
  const [mode, setMode] = useState<ListenMode>(readMode);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const ja = book.lang === "ja";
  const sentences = engine.sentences;
  const total = sentences.length;
  const currentPos = s.currentId ? engine.positionOf(s.currentId) : -1;
  const shownPos = currentPos >= 0 ? currentPos : s.resumeId ? engine.positionOf(s.resumeId) : -1;
  const activeId = s.currentId ?? (!s.playing ? s.resumeId : null);
  const paired = lesson.pairedLessonTitle?.trim() || "";
  const canPlay = s.sel.spoken > 0;
  const playLabel = s.playing ? "暂停" : s.canResume ? "继续播放" : "播放整课";
  const prevDisabled = !canPlay || currentPos <= 0 || engine.prevSpoken(currentPos - 1) < 0;
  const nextDisabled =
    !canPlay ||
    (engine.nextSpoken((currentPos >= 0 ? currentPos : -1) + 1) < 0 &&
      !(currentPos >= 0 && s.prefs.autoAdvance !== "off"));
  const togglePlay = () => {
    if (s.playing) {
      engine.pause();
      return;
    }
    if (s.canResume) {
      engine.continue();
      return;
    }
    engine.playFrom(0);
  };

  useEffect(() => {
    document.title = `${lesson.id} · ${lesson.title} · 沉浸听力 · 言洲`;
  }, [lesson.id, lesson.title]);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // ignore
    }
  }, [mode]);

  // 当前句滚动同步（纯听不渲染字幕时跳过；切回字幕模式后重新定位）。
  useEffect(() => {
    if (mode === "pure") return;
    const box = scrollRef.current;
    const row = activeId ? rowRefs.current.get(activeId) : null;
    if (!box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({
      top: Math.max(0, top - (box.clientHeight - row.offsetHeight) / 2),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [activeId, mode]);

  // 键盘：空格 播/停 · ←/→ 上/下一句（弹层打开或输入控件聚焦时让位）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))
      )
        return;
      if (document.querySelector("[role=dialog][aria-modal=true], .sheet-backdrop")) return;
      if (e.key === " " || e.code === "Space") {
        if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
        e.preventDefault();
        const snap = engine.getSnapshot();
        if (snap.playing) engine.pause();
        else if (snap.canResume) engine.continue();
        else engine.playFrom(0);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        engine.step(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        engine.step(-1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [engine]);

  return (
    <div className="ls-page">
      <header className="ls-header">
        <div className="ls-header-inner">
          <nav className="ls-back-links" aria-label="听力页导航">
            <a className="ls-back" href={lessonHref}>
              <ChevronLeft size={16} aria-hidden="true" /> 返回课堂
            </a>
            <a className="ls-back" href={readHref}>
              <BookOpen size={15} aria-hidden="true" /> 返回精读
            </a>
            <a
              className="ls-back ls-shadow-link"
              href={href({ page: "shadow", book: book.id, lesson: lesson.id, s: activeId ?? undefined })}
              aria-label="影子跟读当前句"
              title={activeId ? `影子跟读 ${activeId}` : "影子跟读当前句"}
            >
              <Footprints size={15} aria-hidden="true" /> 影子跟读
            </a>
          </nav>
          <div className="ls-head-row">
            <div className="ls-title-wrap">
              <p className="ls-eyebrow" title={book.title}>
                {book.title} · {ja ? "日语精听" : "英语精听"}
              </p>
              <h1 className="ls-title" lang={ja ? "ja" : "en"}>
                {lesson.id} · {lesson.title}
              </h1>
              {paired && (
                <p className="ls-subtitle" lang="zh-CN">
                  {paired}
                </p>
              )}
            </div>
            <div className="ls-modes" role="group" aria-label="字幕显示模式">
              {MODES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className="ls-mode"
                  aria-pressed={mode === id}
                  onClick={() => setMode(id)}
                >
                  <Icon size={14} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <section className="ls-stage" aria-label="听力内容">
        {mode === "pure" ? (
          <div className="ls-pure">
            <div className={`ls-pure-orb${s.playing ? " is-playing" : ""}`} aria-hidden="true">
              <Headphones size={40} strokeWidth={1.6} />
            </div>
            <h2 className="ls-pure-title">纯听模式</h2>
            <p className="ls-pure-count">{shownPos >= 0 ? `第 ${shownPos + 1} / ${total} 句` : `共 ${total} 句`}</p>
            <p className="ls-pure-text">
              {s.playing ? "原文与译文已隐藏，专注聆听。" : "原文与译文已隐藏，只留下声音。"}
            </p>
            <p className="ls-pure-hint">切换「双语 / 原文 / 译文」核对文本，并可点击任意句子跳转。</p>
          </div>
        ) : (
          <div className="ls-scroll" ref={scrollRef}>
            <ol className="ls-list">
              {sentences.map((item, i) => {
                const text = sentenceText(item);
                const meaning = item.meaning?.trim() || "";
                const speaker = typeof item.speaker === "string" ? item.speaker.trim() : "";
                const showOriginal = mode === "bilingual" || mode === "original";
                const showMeaning = mode === "bilingual" || mode === "translation";
                const ariaText =
                  mode === "original"
                    ? text
                    : mode === "translation"
                      ? meaning || "暂无译文"
                      : [text, meaning].filter(Boolean).join("；");
                const label = [speaker, ariaText].filter(Boolean).join(" · ");
                const isActive = item.id === activeId;
                const isPlaying = isActive && s.playing && s.currentId === item.id;
                return (
                  <li
                    key={item.id}
                    ref={(el) => {
                      if (el) rowRefs.current.set(item.id, el);
                      else rowRefs.current.delete(item.id);
                    }}
                  >
                    <button
                      type="button"
                      className={`ls-row${isActive ? " is-active" : ""}${isPlaying ? " is-playing" : ""}`}
                      aria-label={`跳到第 ${i + 1} 句${label ? `：${label}` : ""}`}
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => engine.playFrom(i)}
                    >
                      <span className="ls-row-no" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="ls-row-body">
                        {speaker && <span className="ls-row-speaker">{speaker}</span>}
                        {showOriginal && (
                          <span className={`ls-row-text${ja ? " is-ja" : ""}`} lang={ja ? "ja" : "en"}>
                            {text || "—"}
                          </span>
                        )}
                        {showMeaning && (meaning || mode === "translation") && (
                          <span className="ls-row-meaning" lang="zh-CN">
                            {meaning || "暂无译文"}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>

      <footer className="ls-dock" aria-label="听力播放控制">
        <div className="ls-dock-inner">
          <div className="ls-status-row">
            <span className="ls-status-dot" data-state={s.statusState} aria-hidden="true" />
            <p className="ls-status-text" data-state={s.statusState} role="status" aria-live="polite" title={s.status}>
              {s.status}
            </p>
            <span className="ls-count" aria-label={`第 ${shownPos >= 0 ? shownPos + 1 : 0} 句，共 ${total} 句`}>
              第 <b>{shownPos >= 0 ? shownPos + 1 : 0}</b> / {total} 句
            </span>
          </div>

          <ListenSeek />

          <div className="ls-controls">
            <div className="ls-transport" role="group" aria-label="逐句播放">
              <button
                type="button"
                className="ls-btn"
                aria-label="上一句"
                title="上一句 (←)"
                disabled={prevDisabled}
                onClick={() => engine.step(-1)}
              >
                <SkipBack size={19} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`ls-btn ls-play${s.playing ? " is-playing" : ""}`}
                aria-label={playLabel}
                title={`${playLabel} (空格)`}
                disabled={!canPlay}
                onClick={togglePlay}
              >
                {s.playing ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="ls-btn"
                aria-label="下一句"
                title="下一句 (→)"
                disabled={nextDisabled}
                onClick={() => engine.step(1)}
              >
                <SkipForward size={19} aria-hidden="true" />
              </button>
            </div>

            <div className="ls-tools">
              <label className="ls-speed">
                <span className="ls-speed-label">倍速</span>
                <span className="ls-select">
                  <select
                    aria-label="播放速度"
                    value={s.prefs.speed}
                    onChange={(e) => engine.setPrefs({ speed: e.target.value as AudioPrefs["speed"] })}
                  >
                    {SPEEDS.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}×
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <PlayerPanel />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** 句内进度：只在自身内部定时刷新，避免整页随 200ms 定时器重渲染。 */
function ListenSeek() {
  const { engine } = useReadExtras();
  const s = useAudioSnapshot();
  const [pos, setPos] = useState({ t: 0, d: 0 });
  const [scrub, setScrub] = useState<number | null>(null);

  useEffect(() => {
    const read = () => {
      const t = engine.time();
      const d = engine.duration();
      setPos((prev) => (prev.t === t && prev.d === d ? prev : { t, d }));
    };
    read();
    const timer = window.setInterval(read, 200);
    return () => window.clearInterval(timer);
  }, [engine, s.currentId, s.playing]);

  useEffect(() => setScrub(null), [s.currentId]);

  const dur = Number.isFinite(pos.d) && pos.d > 0 ? pos.d : 0;
  const max = dur || 1;
  const value = Math.min(max, Math.max(0, scrub ?? pos.t));
  const pct = dur > 0 ? (value / dur) * 100 : 0;
  const endScrub = () => {
    setPos({ t: engine.time(), d: engine.duration() });
    setScrub(null);
  };

  return (
    <div className="ls-seek-row">
      <span className="ls-time" aria-hidden="true">
        {clock(value)}
      </span>
      <input
        type="range"
        className="ls-seek"
        min={0}
        max={max}
        step={0.05}
        value={value}
        disabled={dur <= 0}
        aria-label="句内进度"
        aria-valuetext={`${clock(value)} / ${clock(dur)}`}
        style={{ "--p": `${pct}%` } as CSSProperties}
        onChange={(e) => {
          const next = Number(e.target.value);
          setScrub(next);
          engine.seek(next);
        }}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onTouchEnd={endScrub}
        onKeyUp={endScrub}
        onBlur={endScrub}
      />
      <span className="ls-time ls-time-total" aria-hidden="true">
        {clock(dur)}
      </span>
    </div>
  );
}

function ListenState({
  bookId,
  lessonId,
  lessonHref,
  readHref,
  error,
  onRetry,
}: {
  bookId: BookId;
  lessonId: string;
  lessonHref: string;
  readHref: string;
  error?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="ls-page ls-page--state">
      <header className="ls-state-head">
        <nav className="ls-back-links" aria-label="返回">
          <a className="ls-back" href={lessonHref}>
            <ChevronLeft size={16} aria-hidden="true" /> 返回课堂
          </a>
          <a className="ls-back" href={readHref}>
            <BookOpen size={15} aria-hidden="true" /> 返回精读
          </a>
        </nav>
      </header>
      <div className="ls-state" role={error ? "alert" : undefined} aria-busy={error ? undefined : true}>
        <span className={`ls-state-icon${error ? " is-error" : ""}`} aria-hidden="true">
          {error ? <Headphones size={26} /> : <Loader2 size={26} className="ls-spin" />}
        </span>
        {error ? (
          <>
            <h1 className="ls-state-title">听力内容载入失败</h1>
            <p className="ls-state-desc">{error}</p>
            <div className="ls-state-actions">
              <button type="button" className="btn btn-primary ls-retry" onClick={onRetry}>
                <RefreshCw size={15} aria-hidden="true" /> 重试
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="ls-state-title" role="status">
              正在载入听力内容…
            </p>
            <p className="ls-state-desc">
              第 {bookId} 册 · {lessonId}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
