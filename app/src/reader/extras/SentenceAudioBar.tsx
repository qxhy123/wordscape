// 课文听读工具栏（连读整课 / 继续 / 停止 / 下一句 + 播放设置 + 播放器入口）与底部迷你播放器。
import { Footprints, Gauge, Headphones, ListMusic, Mic, Pause, Play, Radio, Repeat, Settings2, SkipBack, SkipForward, Square } from "lucide-react";
import { useEffect, useRef } from "react";
import { href, useLocation } from "../../lib/router";
import { styleNote, type AudioPrefs } from "./audioPrefs";
import { useAudioSnapshot, useReadExtras } from "./context";
import { readPosition } from "./listeningPosition";
import { usePlaylist } from "./playlist";
import { PlayerPanel } from "./PlayerPanel";
import "../../styles/mobile-player.css";
import "../../styles/shadow-entry.css";

const SPEEDS: readonly AudioPrefs["speed"][] = ["0.6", "0.8", "1", "1.2", "1.5"];
const RADIO_ORDER: readonly AudioPrefs["autoAdvance"][] = ["off", "next", "completed", "playlist"];
const RADIO_LABEL: Record<AudioPrefs["autoAdvance"], string> = { off: "单课", next: "续播", completed: "已完成", playlist: "列表" };

const clock = (sec: number) => {
  const t = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export function SentenceAudioBar() {
  const { engine, book, lesson, activeSentenceId } = useReadExtras();
  const s = useAudioSnapshot();
  const route = useLocation().route;
  const playlist = usePlaylist(book.id);
  const ja = book.lang === "ja";
  const p = s.prefs;
  const listenHref = href({ page: "listen", book: book.id, lesson: lesson.id });
  const shadowId = s.playing
    ? s.currentId
    : activeSentenceId ?? (route.page === "read" ? route.s : undefined) ?? s.currentId ?? s.resumeId;
  const shadowHref = href({ page: "shadow", book: book.id, lesson: lesson.id, s: shadowId ?? undefined });
  const playerSlot = useRef<HTMLDivElement>(null);
  const saved = readPosition(book.id, lesson.id);
  const range = s.range;
  // 断点：优先引擎当前断点，闲置时回退到本地保存的上次位置。
  const resumeId = s.resumeId ?? (!s.playing && s.currentId === null ? (saved?.id ?? null) : null);
  const resumeOffset = saved && saved.id === resumeId ? saved.offset : !s.playing ? engine.time() : 0;
  const resumable = s.canResume || Boolean(resumeId && !s.playing && engine.positionOf(resumeId) >= 0);
  const active = s.playing || resumable || s.currentId !== null || resumeId !== null;
  const badges = [
    p.speed === "0.6" && "🐢 0.6×",
    p.speed === "0.8" && "🐢 0.8×",
    p.speed === "1.2" && "⚡ 1.2×",
    p.speed === "1.5" && "⚡ 1.5×",
    p.repetitions === "3" && "每句 3 遍",
    p.shadowGap && "🎤 留白跟读",
    p.autoAdvance === "next" && "📻 续播下一课",
    p.autoAdvance === "completed" && "📻 只播已完成课文",
    p.autoAdvance === "playlist" && `📋 按播放列表续播${playlist.length ? `（${playlist.length} 课）` : ""}`,
    p.sleepMinutes !== "0" && `⏱ ${engine.sleepLeftMin() || p.sleepMinutes} 分钟后停`,
    s.loop === "lesson" && "🔁 整课循环",
    s.loop === "sentence" && "🔂 单句循环",
    s.loop === "range" && `🔁 段落循环${range ? ` 第 ${range.a + 1}–${range.b + 1} 句` : ""}`,
    range && s.loop !== "range" && `📌 已选第 ${range.a + 1}–${range.b + 1} 句`,
    resumeId && !s.playing && resumable && `⏸ 断点 ${resumeId}`,
  ].filter(Boolean) as string[];

  const resume = () => {
    if (s.canResume) {
      engine.continue();
      return;
    }
    const id = resumeId;
    const pos = id ? engine.positionOf(id) : -1;
    if (!id || pos < 0) {
      engine.continue();
      return;
    }
    const offset = saved && saved.id === id ? saved.offset : 0;
    engine.playFrom(pos);
    if (offset > 0.05)
      window.setTimeout(() => {
        const cur = engine.getSnapshot();
        if (cur.playing && cur.currentId === id) engine.seek(offset);
      }, 150);
  };
  const toggle = () => {
    if (s.playing) {
      engine.pause();
      return;
    }
    if (resumable) {
      resume();
      return;
    }
    engine.playLesson();
  };

  return (
    <section className={`rd-audio${active ? " is-active" : ""}`} aria-label={ja ? "课文日语听读" : "课文美音听读"}>
      <div className="rd-audio-bar">
        <button type="button" className="btn btn-primary rd-audio-btn rd-audio-start" disabled={!s.sel.complete} onClick={() => engine.playLesson()}>
          <Headphones size={16} /> 连读整课
        </button>
        <button
          type="button"
          className="icon-btn rd-audio-mobile-only rd-audio-toggle"
          aria-label={s.playing ? "暂停" : resumable ? "继续" : "播放"}
          title={resumeId && !s.playing ? `继续上次断点：${resumeId}` : "播/停 (空格)"}
          onClick={toggle}
        >
          {s.playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button
          type="button"
          className="btn btn-ghost rd-audio-btn rd-audio-resume"
          disabled={!resumable}
          title={resumeId ? `继续上次断点：${resumeId}` : "继续上次断点"}
          onClick={resume}
        >
          <Play size={15} /> 继续
        </button>
        <button type="button" className="icon-btn rd-audio-mobile-only rd-audio-prev" aria-label="上一句" title="上一句 (←)" onClick={() => engine.step(-1)}>
          <SkipBack size={16} />
        </button>
        <button type="button" className="btn btn-ghost rd-audio-btn rd-audio-stop" aria-label="停止" title="停止并清除断点" onClick={() => engine.resetPlayback()}>
          <Square size={14} /> <span className="rd-audio-wide">停止</span>
        </button>
        <button type="button" className="btn btn-ghost rd-audio-btn rd-audio-next" aria-label="下一句" disabled={!s.nextId} onClick={() => engine.next()}>
          <SkipForward size={15} className="rd-audio-compact-plus" />
          <span className="rd-audio-wide">下一句 →</span>
        </button>
        {badges.length > 0 && (
          <span className="rd-audio-badges">
            {badges.map((b) => (
              <span key={b} className="rd-audio-badge">
                {b}
              </span>
            ))}
          </span>
        )}
        <div className="rd-audio-player" ref={playerSlot}>
          <PlayerPanel />
          <a className="player-listen-shortcut" href={listenHref} aria-label="进入沉浸听力页" title="进入沉浸听力页">
            <Headphones size={15} aria-hidden="true" />
            <span className="player-listen-shortcut-label">沉浸听力</span>
          </a>
          <a
            className="player-shadow-shortcut"
            href={shadowHref}
            aria-label="影子跟读当前句"
            title={s.currentId ? `影子跟读 ${s.currentId}` : "影子跟读当前句"}
          >
            <Footprints size={15} aria-hidden="true" />
            <span className="player-shadow-shortcut-label">影子跟读</span>
          </a>
        </div>
        <details className="rd-audio-settings">
          <summary>
            <Settings2 size={15} />
            <span className="rd-audio-wide">播放设置</span>
            <span className="rd-audio-compact-label">设置</span>
          </summary>
          <div className="rd-audio-settings-body">
            <div className="rd-audio-toggles">
              <button type="button" className={`chip-btn${s.loop === "lesson" ? " is-on" : ""}`} aria-pressed={s.loop === "lesson"} disabled={!s.sel.complete} onClick={() => engine.toggleLessonLoop()}>
                🔁 循环整课
              </button>
              {(range || s.loop === "range") && (
                <>
                  <button
                    type="button"
                    className={`chip-btn${s.loop === "range" ? " is-on" : ""}`}
                    aria-pressed={s.loop === "range"}
                    onClick={() => {
                      if (s.loop === "range") engine.clearRange();
                      else if (range) engine.playRangeLoop(range.a, range.b);
                    }}
                  >
                    🔁 段落循环{range ? ` · 第 ${range.a + 1}–${range.b + 1} 句` : ""}
                  </button>
                  <button type="button" className="chip-btn" onClick={() => engine.clearRange()}>
                    ✕ 清除段落选区
                  </button>
                </>
              )}
              <button type="button" className={`chip-btn${s.loop === "sentence" ? " is-on" : ""}`} aria-pressed={s.loop === "sentence"} disabled={!s.sel.spoken} onClick={() => engine.toggleSentenceLoop()}>
                🔂 单句循环
              </button>
              <button type="button" className={`chip-btn${p.shadowGap ? " is-on" : ""}`} aria-pressed={p.shadowGap} title="每播完一句自动静音留白 1.25× 时长供开口复述" onClick={() => engine.setPrefs({ shadowGap: !p.shadowGap })}>
                🎤 留白跟读：{p.shadowGap ? "开" : "关"}
              </button>
              <button type="button" className={`chip-btn${p.autoFollow ? " is-on" : ""}`} aria-pressed={p.autoFollow} title="播放时窗口自动平滑滚动跟随当前句子" onClick={() => engine.setPrefs({ autoFollow: !p.autoFollow })}>
                📍 跟随：{p.autoFollow ? "开" : "关"}
              </button>
            </div>
            <div className="rd-audio-controls">
              {!ja && (
                <label>
                  朗读
                  <select value={s.sel.style} onChange={(e) => engine.setPrefs({ preferredStyle: e.target.value as AudioPrefs["preferredStyle"] })}>
                    <option value="natural" disabled={!s.sel.naturalReady}>
                      自然美音{s.sel.naturalReady ? "" : " · 准备中"}
                    </option>
                    <option value="classic" disabled={!s.sel.classicReady}>
                      清晰美音{s.sel.classicReady ? "" : " · 准备中"}
                    </option>
                  </select>
                </label>
              )}
              <label>
                速度
                <select value={p.speed} onChange={(e) => engine.setPrefs({ speed: e.target.value as AudioPrefs["speed"] })}>
                  <option value="0.6">0.6× · 精听</option>
                  <option value="0.8">慢速 · 0.8×</option>
                  <option value="1">正常</option>
                  <option value="1.2">1.2× · 稍快</option>
                  <option value="1.5">1.5× · 快速</option>
                </select>
              </label>
              <label>
                每句遍数
                <select value={p.repetitions} onChange={(e) => engine.setPrefs({ repetitions: e.target.value as AudioPrefs["repetitions"] })}>
                  <option value="1">1 遍</option>
                  <option value="3">3 遍 · 跟读</option>
                </select>
              </label>
              <label>
                电台续播
                <select value={p.autoAdvance} onChange={(e) => engine.setPrefs({ autoAdvance: e.target.value as AudioPrefs["autoAdvance"] })}>
                  <option value="off">单课停止</option>
                  <option value="next">📻 顺序续播下一课</option>
                  <option value="completed">📻 只播已完成课文</option>
                  <option value="playlist">📋 按播放列表续播</option>
                </select>
              </label>
              <label>
                定时停止
                <select value={p.sleepMinutes} onChange={(e) => engine.setPrefs({ sleepMinutes: e.target.value as AudioPrefs["sleepMinutes"] })}>
                  <option value="0">不定时</option>
                  {["15", "30", "45", "60"].map((m) => (
                    <option key={m} value={m}>
                      {m} 分钟
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="rd-audio-hint">{styleNote(s.sel, ja)}</p>
            {p.autoAdvance === "playlist" && (
              <p className="rd-audio-hint">📋 播放列表已选 {playlist.length} 课，可在「播放器」里调整顺序或增删课文。</p>
            )}
            <p className="rd-audio-hint">快捷键：空格 播/停 · ←/→ 上/下一句 · R 重播 · L 单句循环 · S 慢速 · G 留白跟读 · B 盲听</p>
          </div>
        </details>
      </div>
      <p className="rd-audio-status" data-state={s.statusState} role="status" aria-live="polite">
        {s.status}
      </p>
      {s.note && <p className="rd-audio-note">{s.note}</p>}
      {!s.playing && resumable && resumeId && (
        <p className="rd-audio-hint rd-audio-resume-hint">
          ⏸ 断点：上次听到 <strong>{resumeId}</strong>
          {resumeOffset > 0.05 ? ` · ${clock(resumeOffset)}` : ""}
          {saved && saved.id === resumeId ? `（${saved.mode === "lesson" ? "整课连读" : "单句"}）` : ""}，点「继续」或播放键接着听。
        </p>
      )}
      <MiniPlayer active={active} onToggle={toggle} onOpenPlayer={() => playerSlot.current?.querySelector<HTMLButtonElement>("button")?.click()} />
    </section>
  );
}

function MiniPlayer({ active, onToggle, onOpenPlayer }: { active: boolean; onToggle: () => void; onOpenPlayer: () => void }) {
  const { engine, lesson } = useReadExtras();
  const s = useAudioSnapshot();
  const p = s.prefs;
  const show = active;
  useEffect(() => {
    document.body.classList.toggle("rd-has-mini", show);
    return () => document.body.classList.remove("rd-has-mini");
  }, [show]);
  if (!show) return null;
  const mini =
    s.statusState === "gap"
      ? s.status.replace(/^[^·]*·\s*/, "")
      : s.playing
        ? p.shadowGap
          ? "朗读中（留白跟读）"
          : "正在朗读"
        : s.statusState === "ended"
          ? "播放完成"
          : "已暂停";
  const radio = RADIO_LABEL[p.autoAdvance];
  const jump = () => {
    const id = s.currentId ?? engine.sentences[0]?.id;
    if (id) document.querySelector(`[data-sentence-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  return (
    <aside className={`rd-mini${s.playing ? " is-playing" : ""}`} aria-label="课文听读迷你播放器">
      <button type="button" className="rd-mini-info" onClick={jump} title="定位到当前朗读句子">
        <strong>{s.currentId ? `${lesson.id} · ${s.currentId}` : "课文听读"}</strong>
        <span>{mini}</span>
      </button>
      <div className="rd-mini-btns">
        <button type="button" className="icon-btn" aria-label="上一句" title="上一句 (←)" onClick={() => engine.step(-1)}>
          <SkipBack size={16} />
        </button>
        <button type="button" className="icon-btn rd-mini-primary" aria-label="播放或暂停" title="播/停 (空格)" onClick={onToggle}>
          {s.playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button type="button" className="icon-btn" aria-label="下一句" title="下一句 (→)" onClick={() => engine.step(1)}>
          <SkipForward size={16} />
        </button>
        <button type="button" className={`icon-btn${p.speed !== "1" ? " is-on" : ""}`} aria-pressed={p.speed !== "1"} title={`语速 ${p.speed}×（点击切换）`} onClick={() => engine.setPrefs({ speed: SPEEDS[(SPEEDS.indexOf(p.speed) + 1) % SPEEDS.length] })}>
          <Gauge size={16} />
        </button>
        <button type="button" className={`icon-btn${p.shadowGap ? " is-on" : ""}`} aria-pressed={p.shadowGap} title="留白跟读 (G)" onClick={() => engine.setPrefs({ shadowGap: !p.shadowGap })}>
          <Mic size={16} />
        </button>
        <button type="button" className={`icon-btn${s.loop !== "off" ? " is-on" : ""}`} aria-pressed={s.loop !== "off"} title="单句循环 (L)" onClick={() => engine.toggleSentenceLoop()}>
          <Repeat size={16} />
        </button>
        <button
          type="button"
          className={`rd-mini-radio${p.autoAdvance !== "off" ? " is-on" : ""}`}
          title="电台续播：单课停止 / 顺序续播下一课 / 只播已完成课文 / 按播放列表续播"
          onClick={() => engine.setPrefs({ autoAdvance: RADIO_ORDER[(RADIO_ORDER.indexOf(p.autoAdvance) + 1) % RADIO_ORDER.length] })}
        >
          <Radio size={14} /> {radio}
        </button>
        <button type="button" className="rd-mini-radio rd-mini-player-btn" aria-label="播放器" title="打开听力播放器" onClick={onOpenPlayer}>
          <ListMusic size={14} /> 播放器
        </button>
      </div>
    </aside>
  );
}
