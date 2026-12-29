// 影子跟读页（#/shadow/<册>/<课号>?s=<句 id>）：沉浸式逐句听原声、开口跟读、
// 波形对比并保存最新一条本机录音。沿用课程数据与难句收藏，不自动开麦。
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  Mic,
  RefreshCw,
  SkipBack,
  SkipForward,
  Square,
  Star,
  User,
  Volume2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { BookId } from "../atlas/types";
import {
  loadCourseIndex,
  loadCourseLesson,
  sentenceText,
  type CourseIndex,
  type RawLesson,
  type RawSentence,
} from "../course/data";
import { isBookmarked, toggleBookmark, useReaderState } from "../course/readerState";
import { href, type Route } from "../lib/router";
import {
  entryFor,
  lessonSentences,
  loadAudioPrefs,
  selectionFor,
} from "../reader/extras/audioPrefs";
import { releaseMic, stopLabMedia } from "../reader/extras/recorder";
import { TrainingLog } from "../shadow/TrainingLog";
import type { Take } from "../shadow/storage";
import { useShadow, type ShadowLine } from "../shadow/useShadow";
import { WaveCompare } from "../shadow/WaveCompare";
import { toast } from "../ui/Toast";
import "../styles/shadow.css";

type ShadowRoute = Extract<Route, { page: "shadow" }>;
type ShadowMode = "original" | "translation" | "pure";
type ShadowPhase = "idle" | "preparing" | "native" | "gap" | "recording" | "mine" | "saving" | "done";

const MODE_KEY = "nce-shadow-mode";
const MODES: readonly { id: ShadowMode; label: string; icon: typeof Eye }[] = [
  { id: "original", label: "看原文", icon: Eye },
  { id: "translation", label: "隐藏原文", icon: EyeOff },
  { id: "pure", label: "纯听复述", icon: Headphones },
];
const RATES = [0.6, 0.8, 1, 1.2, 1.5] as const;
const PHASE_LABEL: Record<ShadowPhase, string> = {
  idle: "准备就绪",
  preparing: "正在准备",
  native: "原声示范",
  gap: "准备跟读",
  recording: "正在跟读",
  mine: "本句已录完",
  saving: "保存录音",
  done: "本轮完成",
};
const PHASE_HINT: Record<ShadowPhase, string> = {
  idle: "",
  preparing: "正在请求麦克风并准备音频",
  native: "先听原声，留意连读与语调",
  gap: "轮到你开口了，准备跟读",
  recording: "录完可点「录完」提前结束",
  mine: "点下方「我的 / 对比」回放，或再次开始跟读（重录会覆盖）",
  saving: "正在保存到本机，仅保留最新一条",
  done: "本轮已完成，可切换句子继续练习",
};

function readMode(): ShadowMode {
  try {
    const raw = localStorage.getItem(MODE_KEY);
    if (MODES.some((m) => m.id === raw)) return raw as ShadowMode;
  } catch {
    // ignore
  }
  return "original";
}

const clock = (sec: number) => {
  const total = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

export function ShadowPage({ route }: { route: ShadowRoute }) {
  // 进入影子跟读即停止 StudyLab 媒体并释放麦克风，加载失败离开也覆盖。
  useEffect(() => {
    stopLabMedia();
    releaseMic();
  }, []);
  const atlas = useAtlas();
  const unitId = useMemo(
    () => atlas.unitsByBook.get(route.book)?.find((u) => u.lessonId === route.lesson)?.id,
    [atlas, route.book, route.lesson],
  );
  const lessonHref = unitId ? href({ page: "lesson", id: unitId }) : href({ page: "books", book: route.book });
  const readHref = href({ page: "read", book: route.book, lesson: route.lesson });
  return (
    <ShadowLoader
      key={`${route.book}/${route.lesson}`}
      bookId={route.book}
      lessonId={route.lesson}
      initialSid={route.s}
      lessonHref={lessonHref}
      readHref={readHref}
    />
  );
}

function ShadowLoader({
  bookId,
  lessonId,
  initialSid,
  lessonHref,
  readHref,
}: {
  bookId: BookId;
  lessonId: string;
  initialSid?: string;
  lessonHref: string;
  readHref: string;
}) {
  const [data, setData] = useState<{ index: CourseIndex; lesson: RawLesson } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError("");
    setData(null);
    Promise.all([loadCourseIndex(bookId), loadCourseLesson(bookId, lessonId)]).then(
      ([index, course]) => {
        if (alive) setData({ index, lesson: course.lesson });
      },
      (e: Error) => {
        if (alive) setError(e?.message || "跟读内容载入失败");
      },
    );
    return () => {
      alive = false;
    };
  }, [bookId, lessonId, attempt]);

  if (error) {
    return (
      <ShadowState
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
  if (!data) return <ShadowState bookId={bookId} lessonId={lessonId} lessonHref={lessonHref} readHref={readHref} />;
  return (
    <ShadowSession
      index={data.index}
      lesson={data.lesson}
      initialSid={initialSid}
      lessonHref={lessonHref}
      readHref={readHref}
    />
  );
}

function ShadowSession({
  index,
  lesson,
  initialSid,
  lessonHref,
  readHref,
}: {
  index: CourseIndex;
  lesson: RawLesson;
  initialSid?: string;
  lessonHref: string;
  readHref: string;
}) {
  const sentences = useMemo(() => lessonSentences(lesson), [lesson]);
  const sentenceById = useMemo(() => new Map(sentences.map((s) => [s.id, s])), [sentences]);
  // 只保留有原声的句子；依赖稳定，避免跟读引擎在重渲染时重建。
  const lines = useMemo<ShadowLine[]>(() => {
    const prefs = loadAudioPrefs();
    const sel = selectionFor(index, sentences, prefs.preferredStyle, index.book.lang === "ja");
    const out: ShadowLine[] = [];
    for (const s of sentences) {
      const entry = entryFor(index, sel.style, s.id);
      if (entry.ready && entry.url) out.push({ sid: s.id, url: entry.url, duration: entry.entry?.duration ?? 0 });
    }
    return out;
  }, [index, sentences]);

  useEffect(() => {
    document.title = `${lesson.id} · ${lesson.title} · 影子跟读 · 言洲`;
  }, [lesson.id, lesson.title]);

  if (!lines.length) {
    return (
      <ShadowState
        bookId={index.book.id}
        lessonId={lesson.id}
        lessonHref={lessonHref}
        readHref={readHref}
        empty
      />
    );
  }
  return (
    <ShadowTrainer
      index={index}
      lesson={lesson}
      lines={lines}
      sentenceById={sentenceById}
      initialSid={initialSid}
      lessonHref={lessonHref}
      readHref={readHref}
    />
  );
}

function ShadowTrainer({
  index,
  lesson,
  lines,
  sentenceById,
  initialSid,
  lessonHref,
  readHref,
}: {
  index: CourseIndex;
  lesson: RawLesson;
  lines: ShadowLine[];
  sentenceById: Map<string, RawSentence>;
  initialSid?: string;
  lessonHref: string;
  readHref: string;
}) {
  const book = index.book;
  const ja = book.lang === "ja";
  const trainer = useShadow(book.id, lesson.id, lines, initialSid);
  const {
    index: pos,
    phase,
    remaining,
    error,
    takes,
    completed,
    elapsed,
    replaying,
    continuous,
    setContinuous,
    rate,
    setRate,
    start,
    stop,
    finish,
    select,
    play,
  } = trainer;
  const rs = useReaderState();
  const [mode, setMode] = useState<ShadowMode>(readMode);
  const [peek, setPeek] = useState(false);
  const [noticeSeen, setNoticeSeen] = useState(false);
  const lastSid = useRef(initialSid);

  const current = lines[pos] ?? lines[0];
  const raw = current ? sentenceById.get(current.sid) : undefined;
  const take: Take | undefined = current ? takes.find((t) => t.sid === current.sid) : undefined;
  const saved = raw ? isBookmarked(rs, book, raw.id) : false;
  // 与引擎一致：原声 / 留白 / 录音 / 保存期间锁定切句与播放；录完后的 mine 可回放对比。
  const busy =
    phase === "preparing" || phase === "native" || phase === "gap" || phase === "recording" || phase === "saving";
  const recording = phase === "recording";
  const countdown = Math.max(0, Number.isFinite(remaining) ? Math.ceil(remaining) : 0);
  const replayingOnly = replaying && !busy;
  const hint =
    phase === "recording"
      ? continuous
        ? "点「录完」提前结束，连读开启时自动进入下一句"
        : "点「录完」提前结束，本句停留回放"
      : PHASE_HINT[phase];

  // 跟随地址里的 ?s= 定位句子（同页内切换时也能生效）。
  useEffect(() => {
    if (initialSid === lastSid.current) return;
    lastSid.current = initialSid;
    const target = initialSid ? lines.findIndex((l) => l.sid === initialSid) : -1;
    if (target >= 0) select(target);
  }, [initialSid, lines, select]);

  // 切换句子后恢复隐藏，临时查看不跨句保留。
  useEffect(() => {
    setPeek(false);
  }, [pos]);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // ignore
    }
  }, [mode]);

  if (!current) return null;

  const text = raw ? sentenceText(raw) : "";
  const meaning = raw?.meaning?.trim() || "";
  const speaker = raw && typeof raw.speaker === "string" ? raw.speaker.trim() : "";
  const showOriginal = mode === "original" || peek;
  const showMeaning = mode !== "pure" || peek;
  const veiled = !showOriginal && !showMeaning;

  const onStart = () => {
    setNoticeSeen(true);
    start();
  };
  const onBookmark = () => {
    if (!raw) return;
    const audio = ja
      ? { path: index.audio.natural[raw.id]?.path }
      : { audioId: index.audio.natural[raw.id]?.audioId || index.audio.classic[raw.id]?.audioId };
    const now = toggleBookmark(book, lesson, raw, audio);
    toast(now ? `已将弱句 ${raw.id} 加入复习中心` : `已从复习中心移除 ${raw.id}`, now ? "ok" : "info");
  };

  return (
    <div className="sh-page">
      <header className="sh-header">
        <div className="sh-wrap">
          <div className="sh-topline">
            <nav className="sh-back-links" aria-label="返回">
              <a className="sh-back" href={lessonHref}>
                <ChevronLeft size={16} aria-hidden="true" /> 返回课堂
              </a>
              <a className="sh-back" href={readHref}>
                <BookOpen size={15} aria-hidden="true" /> 返回精读
              </a>
            </nav>
          </div>
          <div className="sh-head-row">
            <div className="sh-title-wrap">
              <p className="sh-eyebrow" title={book.title}>
                {book.title} · 影子跟读
              </p>
              <h1 className="sh-title" lang={ja ? "ja" : "en"}>
                {lesson.id} · {lesson.title}
              </h1>
            </div>
            <div className="sh-head-stats" aria-label="本轮进度">
              <span className="sh-stat">
                已完成 <b>{completed.length}</b> / {lines.length}
              </span>
              <span className="sh-stat">
                训练 <b>{clock(elapsed)}</b>
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="sh-main">
        <div className="sh-wrap sh-layout">
          <section className="sh-stage" aria-label="影子跟读训练">
            <div className="sh-modes" role="group" aria-label="训练显示模式">
              {MODES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className="sh-mode"
                  aria-pressed={mode === id}
                  onClick={() => {
                    setMode(id);
                    setPeek(false);
                  }}
                >
                  <Icon size={14} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>

            {!noticeSeen && !busy && (
              <div className="sh-notice">
                <Headphones size={16} aria-hidden="true" />
                <p>
                  开始跟读时会请求麦克风权限，不会自动开麦。录音仅保存在本机，每句只保留最新一条，重录会覆盖旧录音；拒绝授权仍可听原声。
                </p>
              </div>
            )}

            {(phase !== "idle" || replayingOnly) && (
              <div className="sh-phase" data-phase={phase}>
                <div className="sh-phase-info">
                  <span className="sh-phase-dot" aria-hidden="true" />
                  <div>
                    <p className="sh-phase-label" role="status" aria-live="polite">
                      {replayingOnly ? "正在回放" : PHASE_LABEL[phase]}
                    </p>
                    <p className="sh-phase-hint">
                      {replayingOnly ? "可点下方「停止回放」随时中断" : hint}
                    </p>
                  </div>
                </div>
                {(phase === "native" || phase === "gap" || phase === "recording") && countdown > 0 && (
                  <div className="sh-count" role="timer" aria-label={`剩余 ${countdown} 秒`}>
                    <b>{countdown}</b>
                    <span>秒</span>
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="sh-error" role="alert">
                <p>{error}</p>
                <p className="sh-error-hint">仍可点「原声」试听；若为麦克风权限问题，请在浏览器设置中允许后重试。</p>
              </div>
            )}

            <article className={`sh-card${peek ? " is-peek" : ""}`} aria-label={`第 ${pos + 1} 句，共 ${lines.length} 句`}>
              <header className="sh-card-head">
                <span className="sh-card-no">
                  第 <b>{pos + 1}</b> / {lines.length} 句
                </span>
                {speaker && (
                  <span className="sh-speaker" lang={ja ? "ja" : "en"}>
                    {speaker}
                  </span>
                )}
                <div className="sh-card-actions">
                  <button
                    type="button"
                    className={`sh-chip${saved ? " is-saved" : ""}`}
                    aria-pressed={saved}
                    onClick={onBookmark}
                    disabled={!raw}
                  >
                    <Star size={13} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
                    {saved ? "已收藏" : "收藏弱句"}
                  </button>
                  {mode !== "original" && (
                    <button
                      type="button"
                      className="sh-chip"
                      aria-pressed={peek}
                      onClick={() => setPeek((v) => !v)}
                    >
                      {peek ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                      {peek ? "收起" : "看一眼"}
                    </button>
                  )}
                </div>
              </header>

              {veiled ? (
                <div className="sh-veiled">
                  <span className="sh-veiled-icon" aria-hidden="true">
                    <Headphones size={22} />
                  </span>
                  <p className="sh-veiled-title">原文与译文已隐藏</p>
                  <p className="sh-veiled-hint">先听原声，再试着复述；需要时点「看一眼」临时查看。</p>
                </div>
              ) : (
                <div className="sh-card-body">
                  {showOriginal && (
                    <p className={`sh-text${ja ? " is-ja" : ""}`} lang={ja ? "ja" : "en"}>
                      {text || "—"}
                    </p>
                  )}
                  {showMeaning && (
                    <p className="sh-meaning" lang="zh-CN">
                      {meaning || "暂无译文"}
                    </p>
                  )}
                </div>
              )}
            </article>

            <div className="sh-compare">
              <WaveCompare url={current.url} take={take} rate={rate} />
              <div className="sh-plays" role="group" aria-label="回放对比">
                <button type="button" className="sh-play" onClick={() => play("native")} disabled={busy}>
                  <Volume2 size={15} aria-hidden="true" /> 原声
                </button>
                <button
                  type="button"
                  className="sh-play"
                  onClick={() => play("mine")}
                  disabled={busy || !take}
                >
                  <User size={15} aria-hidden="true" /> 我的
                </button>
                <button
                  type="button"
                  className="sh-play"
                  onClick={() => play("compare")}
                  disabled={busy || !take}
                >
                  <ArrowLeftRight size={15} aria-hidden="true" /> 对比
                </button>
              </div>
            </div>
          </section>

          <aside className="sh-log">
            <TrainingLog lines={lines} trainer={trainer} hidden={!showOriginal} />
          </aside>
        </div>
      </main>

      <footer className="sh-dock" aria-label="跟读控制">
        <div className="sh-wrap sh-dock-inner">
          <div className="sh-transport" role="group" aria-label="逐句切换与录制">
            <button
              type="button"
              className="sh-icon-btn"
              aria-label="上一句"
              title="上一句"
              disabled={busy || pos <= 0}
              onClick={() => select(pos - 1)}
            >
              <SkipBack size={19} aria-hidden="true" />
            </button>
            {busy ? (
              recording ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary sh-main-btn"
                    title={continuous ? "录完并进入下一句" : "结束当前录音"}
                    onClick={finish}
                  >
                    <Check size={17} aria-hidden="true" /> 录完
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost sh-main-btn"
                    title="停止并丢弃本次未完成录音"
                    onClick={stop}
                  >
                    <Square size={14} aria-hidden="true" /> 停止
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-primary sh-main-btn" onClick={stop}>
                  <Square size={15} aria-hidden="true" /> 停止
                </button>
              )
            ) : replaying ? (
              <button type="button" className="btn btn-primary sh-main-btn" onClick={stop}>
                <Square size={15} aria-hidden="true" /> 停止回放
              </button>
            ) : (
              <button type="button" className="btn btn-primary sh-main-btn" onClick={onStart}>
                <Mic size={17} aria-hidden="true" /> 开始跟读
              </button>
            )}
            <button
              type="button"
              className="sh-icon-btn"
              aria-label="下一句"
              title="下一句"
              disabled={busy || pos >= lines.length - 1}
              onClick={() => select(pos + 1)}
            >
              <SkipForward size={19} aria-hidden="true" />
            </button>
          </div>

          <div className="sh-options">
            <button
              type="button"
              role="switch"
              aria-checked={continuous}
              className="sh-switch"
              disabled={busy}
              onClick={() => setContinuous(!continuous)}
            >
              <span className="sh-switch-track" aria-hidden="true">
                <span className="sh-switch-thumb" />
              </span>
              <span>连续跟读</span>
            </button>
            <label className="sh-speed">
              <span className="sh-speed-label">倍速</span>
              <span className="sh-select">
                <select
                  aria-label="跟读速度"
                  value={rate}
                  disabled={busy}
                  onChange={(e) => setRate(Number(e.target.value))}
                >
                  {RATES.map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <span className="sh-elapsed" aria-hidden="true">
              {clock(elapsed)}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function ShadowState({
  bookId,
  lessonId,
  lessonHref,
  readHref,
  error,
  empty,
  onRetry,
}: {
  bookId: BookId;
  lessonId: string;
  lessonHref: string;
  readHref: string;
  error?: string;
  empty?: boolean;
  onRetry?: () => void;
}) {
  return (
    <div className="sh-page sh-page--state">
      <header className="sh-state-head">
        <div className="sh-wrap">
          <nav className="sh-back-links" aria-label="返回">
            <a className="sh-back" href={lessonHref}>
              <ChevronLeft size={16} aria-hidden="true" /> 返回课堂
            </a>
            <a className="sh-back" href={readHref}>
              <BookOpen size={15} aria-hidden="true" /> 返回精读
            </a>
          </nav>
        </div>
      </header>
      <div
        className="sh-wrap sh-state"
        role={error ? "alert" : empty ? "status" : undefined}
        aria-busy={!error && !empty ? true : undefined}
      >
        <span className={`sh-state-icon${error ? " is-error" : ""}`} aria-hidden="true">
          {error ? <Headphones size={26} /> : empty ? <Headphones size={26} /> : <Loader2 size={26} className="sh-spin" />}
        </span>
        {error ? (
          <>
            <h1 className="sh-state-title">跟读内容载入失败</h1>
            <p className="sh-state-desc">{error}</p>
            <div className="sh-state-actions">
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                <RefreshCw size={15} aria-hidden="true" /> 重试
              </button>
            </div>
          </>
        ) : empty ? (
          <>
            <h1 className="sh-state-title">本课暂无可用原声</h1>
            <p className="sh-state-desc">本课还没有可播放的朗读音频，可返回课堂或精读查看。</p>
          </>
        ) : (
          <>
            <p className="sh-state-title" role="status">
              正在载入跟读内容…
            </p>
            <p className="sh-state-desc">
              第 {bookId} 册 · {lessonId}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
