// 课文听读工具栏（连读整课 / 继续 / 停止 / 下一句 + 播放设置）与底部迷你播放器。
import { Gauge, Headphones, Mic, Pause, Play, Radio, Repeat, Settings2, SkipBack, SkipForward, Square } from "lucide-react";
import { useEffect } from "react";
import { styleNote } from "./audioPrefs";
import { useAudioSnapshot, useReadExtras } from "./context";
import "../../styles/mobile-player.css";

export function SentenceAudioBar() {
  const { engine, book } = useReadExtras();
  const s = useAudioSnapshot();
  const ja = book.lang === "ja";
  const p = s.prefs;
  const active = s.playing || s.canResume || s.currentId !== null;
  const badges = [
    p.speed === "0.8" && "🐢 0.8×",
    p.repetitions === "3" && "每句 3 遍",
    p.shadowGap && "🎤 留白跟读",
    p.autoAdvance === "next" && "📻 续播下一课",
    p.autoAdvance === "completed" && "📻 只播已完成课文",
    p.sleepMinutes !== "0" && `⏱ ${engine.sleepLeftMin() || p.sleepMinutes} 分钟后停`,
    s.loop === "lesson" && "🔁 整课循环",
    s.loop === "sentence" && "🔂 单句循环",
  ].filter(Boolean) as string[];

  return (
    <section className={`rd-audio${active ? " is-active" : ""}`} aria-label={ja ? "课文日语听读" : "课文美音听读"}>
      <div className="rd-audio-bar">
        <button type="button" className="btn btn-primary rd-audio-btn rd-audio-start" disabled={!s.sel.complete} onClick={() => engine.playLesson()}>
          <Headphones size={16} /> 连读整课
        </button>
        <button
          type="button"
          className="icon-btn rd-audio-mobile-only rd-audio-toggle"
          aria-label={s.playing ? "暂停" : s.canResume ? "继续" : "播放"}
          title="播/停 (空格)"
          onClick={() => engine.toggle()}
        >
          {s.playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button type="button" className="btn btn-ghost rd-audio-btn rd-audio-resume" disabled={!s.canResume} onClick={() => engine.continue()}>
          <Play size={15} /> 继续
        </button>
        <button type="button" className="icon-btn rd-audio-mobile-only rd-audio-prev" aria-label="上一句" title="上一句 (←)" onClick={() => engine.step(-1)}>
          <SkipBack size={16} />
        </button>
        <button type="button" className="btn btn-ghost rd-audio-btn rd-audio-stop" aria-label="停止" onClick={() => engine.stop()}>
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
                  <select value={s.sel.style} onChange={(e) => engine.setPrefs({ preferredStyle: e.target.value as "natural" | "classic" })}>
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
                <select value={p.speed} onChange={(e) => engine.setPrefs({ speed: e.target.value as "1" | "0.8" })}>
                  <option value="1">正常</option>
                  <option value="0.8">慢速 · 0.8×</option>
                </select>
              </label>
              <label>
                每句遍数
                <select value={p.repetitions} onChange={(e) => engine.setPrefs({ repetitions: e.target.value as "1" | "3" })}>
                  <option value="1">1 遍</option>
                  <option value="3">3 遍 · 跟读</option>
                </select>
              </label>
              <label>
                电台续播
                <select value={p.autoAdvance} onChange={(e) => engine.setPrefs({ autoAdvance: e.target.value as "off" | "next" | "completed" })}>
                  <option value="off">单课停止</option>
                  <option value="next">📻 顺序续播下一课</option>
                  <option value="completed">📻 只播已完成课文</option>
                </select>
              </label>
              <label>
                定时停止
                <select value={p.sleepMinutes} onChange={(e) => engine.setPrefs({ sleepMinutes: e.target.value as "0" })}>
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
            <p className="rd-audio-hint">快捷键：空格 播/停 · ←/→ 上/下一句 · R 重播 · L 单句循环 · S 慢速 · G 留白跟读 · B 盲听</p>
          </div>
        </details>
      </div>
      <p className="rd-audio-status" data-state={s.statusState} role="status" aria-live="polite">
        {s.status}
      </p>
      {s.note && <p className="rd-audio-note">{s.note}</p>}
      <MiniPlayer />
    </section>
  );
}

function MiniPlayer() {
  const { engine, lesson } = useReadExtras();
  const s = useAudioSnapshot();
  const p = s.prefs;
  const show = s.playing || s.canResume || s.currentId !== null;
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
  const radio = { off: "单课", next: "续播", completed: "已完成" }[p.autoAdvance];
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
        <button type="button" className="icon-btn rd-mini-primary" aria-label="播放或暂停" title="播/停 (空格)" onClick={() => engine.toggle()}>
          {s.playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button type="button" className="icon-btn" aria-label="下一句" title="下一句 (→)" onClick={() => engine.step(1)}>
          <SkipForward size={16} />
        </button>
        <button type="button" className={`icon-btn${p.speed === "0.8" ? " is-on" : ""}`} aria-pressed={p.speed === "0.8"} title="慢速 0.8× (S)" onClick={() => engine.setPrefs({ speed: p.speed === "1" ? "0.8" : "1" })}>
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
          title="电台续播：单课停止 / 顺序续播下一课 / 只播已完成课文"
          onClick={() => {
            const order = ["off", "next", "completed"] as const;
            engine.setPrefs({ autoAdvance: order[(order.indexOf(p.autoAdvance) + 1) % 3] });
          }}
        >
          <Radio size={14} /> {radio}
        </button>
      </div>
    </aside>
  );
}
