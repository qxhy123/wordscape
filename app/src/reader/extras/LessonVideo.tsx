// 课文视频（原 assets/lesson-video.js）：原生字幕轨（双语 / 原文 / 中文）、顺序 / 循环 / 单句循环 / 逐句暂停、语速、逐句跳转与听写。
import { Film } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { contentUrl } from "../../config";
import { href } from "../../lib/router";
import { Sheet } from "../../ui/Sheet";
import { useReadExtras } from "./context";
import { DiffView } from "./DiffView";

type Cue = [number, number, string];
interface VSentence {
  id: string;
  text: string;
  startMs: number;
  cues: Cue[];
  silent: boolean;
}
type Mode = "normal" | "all" | "one" | "pause";
const SPEEDS = ["0.6", "0.8", "1", "1.25", "1.5"];
/** 原生字幕轨无法移除：同一个 <video> 只建一次（StrictMode 下 effect 会重跑）。 */
const builtTracks = new WeakMap<HTMLVideoElement, TextTrack[]>();

/** 课文视频入口按钮 + 弹层。没有视频的课不渲染任何内容。 */
export function LessonVideo() {
  const { index, lesson, setVideoOpen, engine } = useReadExtras();
  const media = index.videos[lesson.id];
  const [open, setOpen] = useState(false);
  useEffect(() => setVideoOpen(open), [open, setVideoOpen]);
  useEffect(() => setOpen(false), [lesson.id]);
  if (!media?.src) return null;
  return (
    <>
      <button
        type="button"
        className="chip-btn"
        aria-haspopup="dialog"
        onClick={() => {
          engine.stop("已打开课文视频，课文朗读已暂停。");
          setOpen(true);
        }}
      >
        <Film size={14} /> 课文视频
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={`课文视频 · ${lesson.title}`} wide className="rd-video-sheet">
        {open && <VideoStudy onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function VideoStudy({ onClose }: { onClose: () => void }) {
  const { book, index, lesson, timeline } = useReadExtras();
  const media = index.videos[lesson.id]!;
  const ja = book.lang === "ja";
  const sourceLabel = ja ? "日文" : "英文";
  const video = useRef<HTMLVideoElement>(null);
  const sentences = useMemo<VSentence[]>(() => {
    const tl = (timeline || {}) as Record<string, Cue[]>;
    return lesson.paragraphs
      .flatMap((p) => p.sentences)
      .filter((s) => Array.isArray(tl[s.id]) && tl[s.id].length)
      .map((s) => {
        const kind = (index.audio.natural[s.id] ?? index.audio.classic[s.id])?.kind;
        return { id: s.id, text: (ja ? s.japanese : s.english) ?? "", startMs: tl[s.id][0][0], cues: tl[s.id], silent: kind === "pause" || kind === "gesture" };
      });
  }, [timeline, lesson, index, ja]);
  const timed = sentences.length > 0;

  const [captions, setCaptions] = useState(0); // 0 双语 1 原文 2 中文 3 关闭
  const [mode, setMode] = useState<Mode>("normal");
  const [speed, setSpeed] = useState("1");
  const [current, setCurrent] = useState(0);
  const [dictating, setDictating] = useState(false);
  const [saved, setSaved] = useState<{ captions: number; mode: Mode } | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const [failed, setFailed] = useState(false);
  const tracks = useRef<TextTrack[]>([]);
  const state = useRef({ current: 0, mode: "normal" as Mode, dictating: false, boundary: false, timer: 0 });
  state.current.current = current;
  state.current.mode = mode;
  state.current.dictating = dictating;
  const input = useRef<HTMLInputElement>(null);

  // 原生字幕轨：不读 VTT 文件，直接构造 VTTCue（全屏下同样可见）。
  useEffect(() => {
    const v = video.current;
    if (!v || !timed || typeof VTTCue === "undefined") return;
    const built = builtTracks.get(v);
    if (built) {
      tracks.current = built;
      return;
    }
    const t = [v.addTextTrack("subtitles", "双语", "mul"), v.addTextTrack("subtitles", sourceLabel, ja ? "ja" : "en"), v.addTextTrack("subtitles", "中文", "zh")];
    const endFallback = () => (Number.isFinite(v.duration) ? v.duration * 1000 : sentences.at(-1)!.startMs + 8000);
    sentences.forEach(({ text, cues }, i) => {
      const words = ja ? [] : text.split(" ");
      let offset = 0;
      cues.forEach(([start, count, zh], j) => {
        const end = cues[j + 1]?.[0] ?? sentences[i + 1]?.startMs ?? endFallback();
        const src = ja ? text : words.slice(offset, offset + count).join(" ");
        offset += count;
        const texts = [`${src}\n${zh}`, src, zh];
        t.forEach((track, k) => track.addCue(new VTTCue(start / 1000, (end - 1) / 1000, texts[k])));
      });
    });
    builtTracks.set(v, t);
    tracks.current = t;
  }, [sentences, timed, ja, sourceLabel]);
  useEffect(() => {
    tracks.current.forEach((t, i) => (t.mode = i === captions ? "showing" : "disabled"));
  }, [captions, timed]);

  const endOf = (i: number) => {
    const v = video.current!;
    return sentences[i + 1]?.startMs ?? (Number.isFinite(v.duration) ? v.duration * 1000 : Infinity);
  };
  const select = (i: number) => {
    if (i === state.current.current) return;
    state.current.current = i;
    setCurrent(i);
    setChecked(null);
    setEmpty(false);
    if (sentences[i]?.silent && state.current.dictating) toggleDictation(false);
  };
  const sync = () => {
    const t = video.current!.currentTime * 1000;
    const n = sentences.findIndex((s) => s.startMs > t);
    select(n < 0 ? sentences.length - 1 : Math.max(0, n - 1));
  };
  const playAt = (i: number, fromStart = false) => {
    const v = video.current;
    if (!v) return;
    clearTimeout(state.current.timer);
    state.current.boundary = false;
    if (timed) select(i);
    v.currentTime = fromStart || !timed ? 0 : (sentences[i].startMs + 1) / 1000;
    v.play().catch((e: Error) => e.name !== "AbortError" && setFailed(true));
  };
  // timeupdate 可能晚到四分之一秒：在句界附近按媒体时钟重新检查。
  const schedule = () => {
    const v = video.current;
    const st = state.current;
    clearTimeout(st.timer);
    if (!v || !timed || v.paused || v.seeking) return;
    if (st.mode !== "one" && st.mode !== "pause") return sync();
    const end = endOf(st.current);
    const remaining = end - v.currentTime * 1000;
    if (remaining > 40) st.timer = window.setTimeout(schedule, Math.max(20, (remaining - 35) / v.playbackRate));
    else if (st.mode === "one") playAt(st.current);
    else {
      v.pause();
      if (remaining <= 0) v.currentTime = (end - 40) / 1000;
      st.boundary = true;
    }
  };
  const sched = useRef(schedule);
  sched.current = schedule;

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.loop = mode === "all";
    state.current.boundary = false;
    sched.current();
  }, [mode]);
  useEffect(() => {
    if (video.current) video.current.playbackRate = Number(speed);
  }, [speed]);
  useEffect(() => {
    const v = video.current!;
    const st = state.current;
    const onSchedule = () => sched.current();
    const onSeeking = () => {
      clearTimeout(st.timer);
      if (st.boundary) st.boundary = Math.abs(v.currentTime * 1000 - (endOf(st.current) - 40)) < 1;
      if (timed) sync();
    };
    const onPlay = () => {
      if (!st.boundary) return;
      st.boundary = false;
      playAt(st.dictating ? st.current : (st.current + 1) % sentences.length);
    };
    const onPause = () => clearTimeout(st.timer);
    const onRate = () => setSpeed(String(v.playbackRate));
    const evs: [string, () => void][] = [["playing", onSchedule], ["timeupdate", onSchedule], ["seeked", onSchedule], ["seeking", onSeeking], ["play", onPlay], ["pause", onPause], ["ratechange", onRate]];
    evs.forEach(([e, f]) => v.addEventListener(e, f));
    return () => {
      clearTimeout(st.timer);
      v.pause();
      evs.forEach(([e, f]) => v.removeEventListener(e, f));
    };
  }, [sentences, timed]);

  function toggleDictation(opening = !state.current.dictating) {
    video.current?.pause();
    if (opening) {
      setSaved({ captions, mode });
      setCaptions(3);
      setMode("pause");
    } else if (saved) {
      setCaptions(saved.captions);
      setMode(saved.mode);
    }
    state.current.mode = opening ? "pause" : (saved?.mode ?? "normal");
    state.current.dictating = opening;
    setDictating(opening);
    setChecked(null);
    if (opening) {
      setTimeout(() => input.current?.focus(), 0);
      playAt(state.current.current);
    }
  }

  const sid = sentences[current]?.id;
  const speeds = SPEEDS.includes(speed) ? SPEEDS : [...SPEEDS, speed];
  return (
    <div className="rd-video">
      <h2 className="rd-video-title" lang={ja ? "ja" : "en"}>
        {lesson.title}
      </h2>
      <video
        ref={video}
        controls
        playsInline
        preload="metadata"
        src={contentUrl(media.src!)}
        poster={media.poster ? contentUrl(media.poster) : undefined}
        aria-label={ja ? "课文视频 · 日语朗读" : "课文视频 · Ava 美音合成朗读"}
        onError={() => setFailed(true)}
      />
      {failed && <p className="rd-video-alert" role="alert">视频无法播放，请在「我的 → 资源源」确认课程资源地址，或使用支持 MP4 的浏览器。</p>}
      {!timed && <p className="rd-video-alert">本课视频字幕时间轴暂缺，字幕和学习控件暂不可用，视频仍可直接播放。</p>}
      {timed && (
        <section className="rd-video-study" aria-label="视频学习">
          <div className="rd-video-row">
            <label>
              字幕
              <select value={captions} disabled={dictating} onChange={(e) => setCaptions(Number(e.target.value))}>
                {["双语", sourceLabel, "中文", "关闭"].map((l, i) => (
                  <option key={l} value={i}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              播放
              <select value={mode} disabled={dictating} onChange={(e) => setMode(e.target.value as Mode)}>
                <option value="normal">顺序播放</option>
                <option value="all">整片循环</option>
                <option value="one">单句循环</option>
                <option value="pause">逐句暂停</option>
              </select>
            </label>
            <label>
              语速
              <select value={speed} onChange={(e) => setSpeed(e.target.value)}>
                {speeds.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="chip-btn rd-push" onClick={() => playAt(0, true)}>
              从头播放
            </button>
          </div>
          <div className="rd-video-row">
            <select value={current} aria-label="跳转到句子" onChange={(e) => playAt(Number(e.target.value))}>
              {sentences.map((s, i) => (
                <option key={s.id} value={i}>
                  第 {i + 1} / {sentences.length} 句{s.silent ? "（无台词）" : ""}
                </option>
              ))}
            </select>
            <button type="button" className="chip-btn" disabled={current === 0} onClick={() => playAt(current - 1)}>
              上一句
            </button>
            <button type="button" className="chip-btn is-on" onClick={() => playAt(current)}>
              重播本句
            </button>
            <button type="button" className="chip-btn" disabled={current === sentences.length - 1} onClick={() => playAt(current + 1)}>
              下一句
            </button>
            <button type="button" className={`chip-btn${dictating ? " is-on" : ""}`} aria-expanded={dictating} disabled={sentences[current]?.silent} title={sentences[current]?.silent ? "此处无台词" : undefined} onClick={() => toggleDictation()}>
              {dictating ? "退出听写" : "听写本句"}
            </button>
            {sid && (
              <a className="chip-btn rd-push" href={href({ page: "read", book: book.id, lesson: lesson.id, s: sid })} onClick={onClose}>
                精读本句
              </a>
            )}
          </div>
          {dictating && (
            <form
              className="rd-video-dict"
              onSubmit={(e) => {
                e.preventDefault();
                video.current?.pause();
                const v = drafts[current] ?? "";
                setEmpty(!v.trim());
                setChecked(v.trim() ? v : null);
                if (!v.trim()) input.current?.focus();
              }}
            >
              <label htmlFor="rd-video-answer">听完自动暂停，输入听到的{sourceLabel}，按回车核对。</label>
              <div className="rd-lab-dict-row">
                <input ref={input} id="rd-video-answer" lang={ja ? "ja" : "en"} autoComplete="off" spellCheck={false} maxLength={600} value={drafts[current] ?? ""} onChange={(e) => (setDrafts({ ...drafts, [current]: e.target.value }), setChecked(null))} />
                <button className="btn btn-terra rd-lab-check">核对</button>
              </div>
              <div role="status">
                {empty && <p className="rd-muted">请先输入听写内容。</p>}
                {checked !== null && <DiffView target={sentences[current].text} user={checked} />}
              </div>
            </form>
          )}
        </section>
      )}
      <footer className="rd-video-foot">
        {ja ? "日语朗读课文视频" : "Ava 美音合成朗读"}
        {media.download && (
          <a href={contentUrl(media.download)} download>
            下载双语 MP4
          </a>
        )}
      </footer>
    </div>
  );
}
