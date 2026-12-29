// 全局迷你播放器：离开课程页后继续控制当前课文引擎，并独占系统媒体控件。
import { Headphones, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { AtlasContext } from "../../atlas/context";
import type { Atlas } from "../../atlas/types";
import { href, useLocation, type Route } from "../../lib/router";
import type { SentenceAudioEngine } from "./audioEngine";
import { getActiveEngine, useActiveEngine } from "./playback";
import { useMediaControls } from "./useMediaControls";
import "../../styles/global-player.css";

/** 当前路由是否就是该引擎所在课的精读 / 课堂 / 独立听力页（这些页面已有控件）。 */
function isSameLessonPage(route: Route, engine: SentenceAudioEngine, atlas: Atlas | null): boolean {
  if (route.page === "read" || route.page === "listen") {
    return route.book === engine.book.id && route.lesson === engine.lesson.id;
  }
  if (route.page !== "lesson") return false;
  const unit = atlas?.unitsById.get(route.id);
  if (unit) {
    if (unit.book !== engine.book.id) return false;
    if (unit.lessonId === engine.lesson.id || unit.id === engine.lesson.id) return true;
    const n = engine.lesson.number;
    return typeof n === "number" && n >= unit.lessonFrom && n <= unit.lessonTo;
  }
  // atlas 不可用时按 b3-01 / L01 约定回退。
  const m = /^b(\d+)-(\d+)$/.exec(route.id);
  if (!m || Number(m[1]) !== engine.book.id) return false;
  const no = engine.lesson.number ?? Number(/^L?(\d+)$/.exec(engine.lesson.id)?.[1]);
  if (!Number.isFinite(no)) return false;
  const unitNo = Number(m[2]);
  return engine.book.id === 1 ? unitNo === Math.ceil(no / 2) : unitNo === no;
}

function ActiveGlobalPlayer({ engine, videoOpen }: { engine: SentenceAudioEngine; videoOpen: boolean }) {
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const route = useLocation().route;
  const atlas = useContext(AtlasContext);
  useMediaControls(engine, videoOpen);

  const show = !videoOpen && !isSameLessonPage(route, engine, atlas) && (snap.playing || snap.canResume);

  useEffect(() => {
    document.body.classList.toggle("gp-has-mini", show);
    return () => document.body.classList.remove("gp-has-mini");
  }, [show]);

  if (!show) return null;

  const total = engine.sentences.length;
  const sid = snap.currentId ?? snap.resumeId;
  const pos = sid ? engine.positionOf(sid) : -1;
  const title = `${engine.lesson.id} · ${engine.lesson.title}`;
  const listenHref = href({ page: "listen", book: engine.book.id, lesson: engine.lesson.id });

  return (
    <aside className="gp-bar" aria-label="全局迷你播放器">
      <div className="gp-meta">
        <strong className="gp-title" title={`${engine.book.title} · ${title}`}>
          {title}
        </strong>
        <span className="gp-sub">
          <span className="gp-book">{engine.book.title} · </span>
          第 <b>{pos >= 0 ? pos + 1 : "–"}</b> / {total} 句
        </span>
      </div>
      <div className="gp-actions">
        <button type="button" className="gp-btn" aria-label="上一句" title="上一句" onClick={() => engine.step(-1)}>
          <SkipBack size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="gp-btn gp-play"
          aria-label={snap.playing ? "暂停播放" : snap.canResume ? "继续播放" : "播放"}
          title={snap.playing ? "暂停播放" : snap.canResume ? "继续播放" : "播放"}
          onClick={() => engine.toggle()}
        >
          {snap.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
        <button type="button" className="gp-btn" aria-label="下一句" title="下一句" onClick={() => engine.step(1)}>
          <SkipForward size={17} aria-hidden="true" />
        </button>
        <a className="gp-btn gp-listen" href={listenHref} aria-label={`进入 ${engine.lesson.id} 沉浸听力页`} title="进入沉浸听力页">
          <Headphones size={16} aria-hidden="true" />
          <span className="gp-listen-label">听力</span>
        </a>
        <button type="button" className="gp-btn gp-close" aria-label="关闭并停止播放" title="关闭并清除断点" onClick={() => engine.resetPlayback()}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

export function GlobalPlayer() {
  const engine = useActiveEngine();
  const route = useLocation().route;
  const [videoOpen, setVideoOpen] = useState(false);

  useEffect(() => {
    const onVideo = (e: Event) => setVideoOpen(Boolean((e as CustomEvent<unknown>).detail));
    const onPageHide = () => {
      const active = getActiveEngine();
      if (active?.getSnapshot().playing) active.pause();
    };
    window.addEventListener("course-video", onVideo);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("course-video", onVideo);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  // 影子跟读页自行接管声音与媒体控件：隐藏迷你播放器并卸载控件绑定以让出 mediaSession。
  if (!engine || route.page === "shadow") return null;
  return <ActiveGlobalPlayer engine={engine} videoOpen={videoOpen} />;
}
