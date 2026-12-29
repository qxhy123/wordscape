// 英日精读专业听力播放器：Sheet 内完成逐句精听、句内拖动、A-B 循环与播放列表切换。
// 播放状态全部来自共享音频引擎；面板只订阅与展示，打开/关闭不打断正在播放的音频。
import {
  ArrowRight,
  Eye,
  EyeOff,
  Footprints,
  Headphones,
  ListMusic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { sentenceText, type RawSentence } from "../../course/data";
import { href, useLocation } from "../../lib/router";
import { Sheet } from "../../ui/Sheet";
import type { AudioPrefs } from "./audioPrefs";
import { useAudioSnapshot, useReadExtras } from "./context";
import { readPosition } from "./listeningPosition";
import { PlaylistEditor } from "./PlaylistEditor";
import "../../styles/player-panel.css";
import "../../styles/shadow-entry.css";

const SPEEDS: readonly AudioPrefs["speed"][] = ["0.6", "0.8", "1", "1.2", "1.5"];
const SLEEP: readonly AudioPrefs["sleepMinutes"][] = ["15", "30", "45", "60"];

type Tab = "listen" | "playlist";

const fmtTime = (sec: number) => {
  const total = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  return `${Math.floor(total / 60)}:${String(Math.floor(total % 60)).padStart(2, "0")}`;
};

const shortText = (text: string, max = 16) => (text.length > max ? `${text.slice(0, max)}…` : text);

export function PlayerPanel() {
  const { engine, book, lesson, blind, activeSentenceId } = useReadExtras();
  const s = useAudioSnapshot();
  const route = useLocation().route;
  const uid = useId();
  const tabListenId = `${uid}-tab-listen`;
  const tabPlaylistId = `${uid}-tab-playlist`;
  const panelListenId = `${uid}-panel-listen`;
  const panelPlaylistId = `${uid}-panel-playlist`;
  const listenHref = href({ page: "listen", book: book.id, lesson: lesson.id });
  const shadowId = s.playing
    ? s.currentId
    : activeSentenceId ?? (route.page === "read" ? route.s : undefined) ?? s.currentId ?? s.resumeId;
  const shadowHref = href({ page: "shadow", book: book.id, lesson: lesson.id, s: shadowId ?? undefined });
  const showListenLink = route.page !== "listen";
  const showShadowLink = route.page !== "shadow";
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("listen");
  const [showMeaning, setShowMeaning] = useState(false);
  const [peek, setPeek] = useState(false);
  const [rangeA, setRangeA] = useState(() => s.range?.a ?? 0);
  const [rangeB, setRangeB] = useState(() => s.range?.b ?? Math.max(0, engine.sentences.length - 1));
  const [resumeSeek, setResumeSeek] = useState<{ id: string; offset: number } | null>(null);
  const jumpRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);
  const sentences = engine.sentences;
  const last = Math.max(0, sentences.length - 1);
  const currentIndex = s.currentId ? engine.positionOf(s.currentId) : -1;
  const shownIndex = currentIndex >= 0 ? currentIndex : 0;
  const current: RawSentence | null = sentences[shownIndex] ?? null;
  const text = current ? sentenceText(current) : "";
  const meaning = current?.meaning?.trim() || "";
  const speaker = current && typeof current.speaker === "string" ? current.speaker : "";
  const hidden = blind && !peek;
  const p = s.prefs;
  const ja = book.lang === "ja";
  const activeRange = Boolean(s.range || s.loop === "range");
  const saved = useMemo(
    () => (open ? readPosition(book.id, lesson.id) : null),
    [open, book.id, lesson.id, s.resumeId, s.currentId, s.playing],
  );
  // 与工具栏一致：引擎未给出断点时，闲置状态回退到本地保存的上次位置。
  const resumeId = s.resumeId ?? (!s.playing && s.currentId === null ? (saved?.id ?? null) : null);

  // 盲听保护：切入盲听立即隐藏译文；退出盲听收回本句偷看。
  useEffect(() => {
    if (blind) setShowMeaning(false);
    else setPeek(false);
  }, [blind]);

  useEffect(() => {
    setPeek(false);
  }, [s.currentId]);

  useEffect(() => {
    if (!open) {
      setPeek(false);
      setResumeSeek(null);
    }
  }, [open]);

  // 与引擎的 range 保持同步，并在课文变化时把起止句夹在有效范围内。
  useEffect(() => {
    if (s.range) {
      setRangeA(Math.min(Math.max(0, s.range.a), last));
      setRangeB(Math.min(Math.max(0, s.range.b), last));
    } else {
      setRangeA((v) => Math.min(Math.max(0, v), last));
      setRangeB((v) => Math.min(Math.max(0, v), last));
    }
  }, [s.range?.a, s.range?.b, last]);

  // 断点入口在无 canResume 时用 playFrom 起播，起播后再补上句内偏移。
  useEffect(() => {
    if (!resumeSeek || !s.playing || s.currentId !== resumeSeek.id) return;
    const q = resumeSeek;
    const timer = window.setTimeout(() => {
      engine.seek(q.offset);
      setResumeSeek((cur) => (cur === q ? null : cur));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [resumeSeek, s.playing, s.currentId, engine]);

  // 听读时把当前句按钮滚动进可视区（只滚动跳句条，不牵动面板）。
  useEffect(() => {
    if (!open || tab !== "listen") return;
    const box = jumpRef.current;
    const el = box?.querySelector<HTMLElement>(".is-current");
    if (!box || !el) return;
    const left = el.offsetLeft - (box.clientWidth - el.clientWidth) / 2;
    box.scrollTo({
      left: Math.max(0, left),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [open, tab, shownIndex]);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next: Tab = tab === "listen" ? "playlist" : "listen";
    setTab(next);
    const nextId = next === "listen" ? tabListenId : tabPlaylistId;
    requestAnimationFrame(() => document.getElementById(nextId)?.focus());
  };

  const pos = resumeId ? engine.positionOf(resumeId) : -1;
  const resumable = s.canResume || Boolean(resumeId && !s.playing && pos >= 0);

  const resumeBreakpoint = () => {
    if (s.canResume) {
      engine.continue();
      return;
    }
    if (!resumeId || pos < 0) return;
    const savedPos = readPosition(book.id, lesson.id);
    engine.playFrom(pos);
    if (savedPos && savedPos.id === resumeId && savedPos.offset > 0.05) setResumeSeek({ id: resumeId, offset: savedPos.offset });
  };

  const togglePlay = () => {
    if (s.playing) {
      engine.pause();
      return;
    }
    if (resumable) {
      resumeBreakpoint();
      return;
    }
    engine.playLesson();
  };

  const selectA = (v: number) => {
    setRangeA(v);
    if (v > rangeB) setRangeB(v);
  };
  const selectB = (v: number) => {
    setRangeB(v);
    if (v < rangeA) setRangeA(v);
  };

  const optionLabel = (item: RawSentence, i: number) =>
    blind ? `第 ${i + 1} 句` : `第 ${i + 1} 句 · ${shortText(sentenceText(item), 12)}`;
  const jumpAria = (item: RawSentence, i: number) =>
    blind ? `跳到第 ${i + 1} 句` : `跳到第 ${i + 1} 句：${sentenceText(item)}`;
  const jumpTitle = (item: RawSentence, i: number) =>
    blind ? `跳到第 ${i + 1} 句` : `第 ${i + 1} 句 · ${shortText(sentenceText(item), 30)}`;

  return (
    <>
      <button type="button" className="player-open" aria-label="打开播放器" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Headphones size={15} aria-hidden="true" />
        播放器
      </button>

      <Sheet open={open} onClose={close} label="听力播放器" className="player-sheet">
        {(showListenLink || showShadowLink) && (
          <div className="player-sheet-links">
            {showListenLink && (
              <a
                className="player-listen-link"
                href={listenHref}
                aria-label="进入沉浸听力页"
                title="进入沉浸听力页"
                onClick={close}
              >
                <Headphones size={14} aria-hidden="true" />
                <span>沉浸听力</span>
                <ArrowRight size={13} className="player-listen-arrow" aria-hidden="true" />
              </a>
            )}
            {showShadowLink && (
              <a
                className="player-shadow-link"
                href={shadowHref}
                aria-label="影子跟读当前句"
                title={s.currentId ? `影子跟读 ${s.currentId}` : "影子跟读当前句"}
                onClick={close}
              >
                <Footprints size={14} aria-hidden="true" />
                <span>影子跟读</span>
                <ArrowRight size={13} className="player-listen-arrow" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
        <header className="player-head">
          <div className="player-head-main">
            <p className="player-eyebrow">
              {book.title} · {ja ? "日语精听" : "英语精听"}
            </p>
            <h2 className="player-title" title={`${lesson.id} · ${lesson.title}`}>
              {lesson.id} · {lesson.title}
            </h2>
          </div>
          <span className="player-count" aria-label={`第 ${shownIndex + 1} 句，共 ${sentences.length} 句`}>
            第 <b>{sentences.length ? shownIndex + 1 : 0}</b> / {sentences.length} 句
          </span>
        </header>

        <div className="player-status" data-state={s.statusState}>
          <span className="player-dot" aria-hidden="true" />
          <p className="player-status-text" role="status" aria-live="polite" title={s.status}>
            {s.status}
          </p>
          {resumeId && (
            <span className="player-bp">
              <span className="player-bp-id">断点 {resumeId}</span>
              {saved && saved.id === resumeId && saved.offset > 0.05 && (
                <span className="player-bp-time">{fmtTime(saved.offset)}</span>
              )}
              <button type="button" className="player-bp-btn" onClick={resumeBreakpoint}>
                <Play size={11} aria-hidden="true" /> 继续断点
              </button>
            </span>
          )}
        </div>

        <div className="player-tabs" role="tablist" aria-label="播放器视图" onKeyDown={onTabKey}>
          <button
            type="button"
            role="tab"
            id={tabListenId}
            aria-selected={tab === "listen"}
            aria-controls={panelListenId}
            tabIndex={tab === "listen" ? 0 : -1}
            className={`player-tab${tab === "listen" ? " is-on" : ""}`}
            onClick={() => setTab("listen")}
          >
            <Headphones size={14} aria-hidden="true" /> 听读
          </button>
          <button
            type="button"
            role="tab"
            id={tabPlaylistId}
            aria-selected={tab === "playlist"}
            aria-controls={panelPlaylistId}
            tabIndex={tab === "playlist" ? 0 : -1}
            className={`player-tab${tab === "playlist" ? " is-on" : ""}`}
            onClick={() => setTab("playlist")}
          >
            <ListMusic size={14} aria-hidden="true" /> 播放列表
          </button>
        </div>

        {tab === "listen" ? (
          <div className="player-view" role="tabpanel" id={panelListenId} aria-labelledby={tabListenId}>
            <section className="player-now" aria-label="当前句">
              <div className="player-now-top">
                <span className="player-now-meta">
                  <span className="player-sid">{current?.id ?? "—"}</span>
                  {speaker && <span className="player-speaker">{speaker}</span>}
                </span>
                <button
                  type="button"
                  className={`player-meaning-toggle${showMeaning && !hidden ? " is-on" : ""}`}
                  aria-pressed={showMeaning && !hidden}
                  aria-label={showMeaning && !hidden ? "隐藏译文" : "显示译文"}
                  disabled={!meaning || hidden}
                  onClick={() => setShowMeaning((v) => !v)}
                >
                  {showMeaning && !hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                  {showMeaning && !hidden ? "隐藏译文" : "显示译文"}
                </button>
              </div>
              {hidden ? (
                <div className="player-blind">
                  <p>盲听中，原文与译文已隐藏。</p>
                  <button type="button" className="chip-btn" onClick={() => setPeek(true)}>
                    显示本句
                  </button>
                </div>
              ) : current ? (
                <>
                  <p className={`player-sentence${ja ? " is-ja" : ""}`} lang={ja ? "ja" : "en"}>
                    {text}
                  </p>
                  {showMeaning && meaning && (
                    <p className="player-meaning" lang="zh-CN">
                      {meaning}
                    </p>
                  )}
                </>
              ) : (
                <p className="player-empty">本课暂无句子。</p>
              )}
            </section>

            <SeekBar />

            <div className="player-transport">
              <button type="button" className="player-skip" aria-label="上一句" title="上一句" onClick={() => engine.step(-1)}>
                <SkipBack size={21} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`player-play${s.playing ? " is-playing" : " is-paused"}`}
                aria-label={s.playing ? "暂停" : "播放"}
                onClick={togglePlay}
              >
                {s.playing ? (
                  <Pause size={26} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={26} fill="currentColor" aria-hidden="true" />
                )}
              </button>
              <button type="button" className="player-skip" aria-label="下一句" title="下一句" onClick={() => engine.step(1)}>
                <SkipForward size={21} aria-hidden="true" />
              </button>
            </div>

            <div className="player-opt player-jump-row">
              <span className="player-opt-label">跳句</span>
              <div className="player-jump" ref={jumpRef} role="group" aria-label="按句跳转">
                {sentences.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`player-jump-btn${i === shownIndex ? " is-current" : ""}`}
                    aria-label={jumpAria(item, i)}
                    aria-current={i === shownIndex ? "true" : undefined}
                    title={jumpTitle(item, i)}
                    onClick={() => engine.playFrom(i)}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="player-options">
              <div className="player-opt">
                <span className="player-opt-label">速度</span>
                <div className="segmented player-speed" role="group" aria-label="播放速度">
                  {SPEEDS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className={p.speed === sp ? "is-on" : undefined}
                      aria-pressed={p.speed === sp}
                      onClick={() => engine.setPrefs({ speed: sp })}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="player-opt">
                <span className="player-opt-label">循环</span>
                <div className="player-chips">
                  <button
                    type="button"
                    className={`chip-btn${s.loop === "sentence" ? " is-on" : ""}`}
                    aria-pressed={s.loop === "sentence"}
                    onClick={() => engine.toggleSentenceLoop()}
                  >
                    <Repeat size={13} aria-hidden="true" /> 单句循环
                  </button>
                  <button
                    type="button"
                    className={`chip-btn${s.loop === "lesson" ? " is-on" : ""}`}
                    aria-pressed={s.loop === "lesson"}
                    onClick={() => engine.toggleLessonLoop()}
                  >
                    <Repeat size={13} aria-hidden="true" /> 整课循环
                  </button>
                </div>
              </div>

              <div className="player-opt">
                <span className="player-opt-label">跟读</span>
                <div className="player-chips">
                  <button
                    type="button"
                    className={`chip-btn${p.shadowGap ? " is-on" : ""}`}
                    aria-pressed={p.shadowGap}
                    title="每句播完后自动留白约 1.25 倍时长供复述"
                    onClick={() => engine.setPrefs({ shadowGap: !p.shadowGap })}
                  >
                    留白跟读{p.shadowGap ? " · 开" : ""}
                  </button>
                  <label className="player-sleep">
                    <span>睡眠</span>
                    <select
                      className="player-select"
                      aria-label="定时睡眠停止"
                      value={p.sleepMinutes}
                      onChange={(e) => engine.setPrefs({ sleepMinutes: e.target.value as AudioPrefs["sleepMinutes"] })}
                    >
                      <option value="0">不定时</option>
                      {SLEEP.map((m) => (
                        <option key={m} value={m}>
                          {m} 分钟
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="player-opt">
                <span className="player-opt-label">A-B</span>
                <div className="player-chips player-ab">
                  <select
                    className="player-select player-ab-select"
                    aria-label="A 起点句"
                    value={rangeA}
                    disabled={!sentences.length}
                    onChange={(e) => selectA(Number(e.target.value))}
                  >
                    {sentences.map((item, i) => (
                      <option key={item.id} value={i}>
                        {optionLabel(item, i)}
                      </option>
                    ))}
                  </select>
                  <span className="player-ab-dash" aria-hidden="true">
                    –
                  </span>
                  <select
                    className="player-select player-ab-select"
                    aria-label="B 终点句"
                    value={rangeB}
                    disabled={!sentences.length}
                    onChange={(e) => selectB(Number(e.target.value))}
                  >
                    {sentences.map((item, i) => (
                      <option key={item.id} value={i}>
                        {optionLabel(item, i)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={`chip-btn${s.loop === "range" ? " is-on" : ""}`}
                    aria-pressed={s.loop === "range"}
                    disabled={!sentences.length}
                    onClick={() => engine.playRangeLoop(rangeA, rangeB)}
                  >
                    A-B 循环
                  </button>
                  {activeRange && (
                    <button type="button" className="chip-btn" aria-label="退出 A-B 循环" onClick={() => engine.clearRange()}>
                      退出 A-B
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="player-foot">
              <button
                type="button"
                className="player-reset"
                disabled={!s.playing && !s.canResume && !s.currentId && !resumeId}
                onClick={() => engine.resetPlayback()}
              >
                <RotateCcw size={13} aria-hidden="true" /> 重置播放
              </button>
            </div>
          </div>
        ) : (
          <div
            className="player-view player-playlist"
            role="tabpanel"
            id={panelPlaylistId}
            aria-labelledby={tabPlaylistId}
          >
            <PlaylistEditor />
          </div>
        )}
      </Sheet>
    </>
  );
}

/** 句内秒进度：只在滑块内部定时刷新，避免整张播放器 Sheet 每 200ms 重渲染。 */
function SeekBar() {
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

  useEffect(() => {
    setScrub(null);
  }, [s.currentId]);

  const dur = Number.isFinite(pos.d) && pos.d > 0 ? pos.d : 0;
  const max = dur || 1;
  const value = Math.min(max, Math.max(0, scrub ?? pos.t));
  const pct = dur > 0 ? (value / dur) * 100 : 0;

  const endScrub = () => {
    setPos({ t: engine.time(), d: engine.duration() });
    setScrub(null);
  };

  return (
    <div className="player-seek-row">
      <span className="player-time" aria-hidden="true">
        {fmtTime(value)}
      </span>
      <input
        type="range"
        className="player-seek"
        min={0}
        max={max}
        step={0.05}
        value={value}
        disabled={dur <= 0}
        aria-label="句内进度"
        aria-valuetext={`${fmtTime(value)} / ${fmtTime(dur)}`}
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
      <span className="player-time" aria-hidden="true">
        {fmtTime(dur)}
      </span>
    </div>
  );
}
