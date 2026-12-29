// 系统媒体控件（锁屏 / 耳机 / 通知栏）：把逐句听读引擎接到 Media Session API，复用引擎写入的元数据。
import { useEffect } from "react";
import { sentenceText } from "../../course/data";
import type { SentenceAudioEngine } from "./audioEngine";

const ACTIONS = ["play", "pause", "stop", "previoustrack", "nexttrack", "seekto", "seekforward", "seekbackward"] as const;
const SEEK_STEP = 10;

/** 当前持有系统媒体控件的实例；旧实例卸载时不得覆盖新实例的 handler 与状态。 */
let owner: symbol | null = null;

function mediaSession(): MediaSession | null {
  try {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !navigator.mediaSession) return null;
    return navigator.mediaSession;
  } catch {
    return null;
  }
}

function bind(ms: MediaSession, action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
  try {
    ms.setActionHandler(action, handler);
  } catch {
    // 浏览器不支持该动作时降级忽略
  }
}

function setPlaybackState(ms: MediaSession, state: MediaSessionPlaybackState) {
  try {
    ms.playbackState = state;
  } catch {
    // ignore
  }
}

function clearPosition(ms: MediaSession) {
  try {
    ms.setPositionState();
  } catch {
    // ignore
  }
}

/** 按引擎快照恢复当前句元数据（格式同引擎 mark）；内容未变时不重建 MediaMetadata。 */
function syncMetadata(ms: MediaSession, engine: SentenceAudioEngine, sid: string | null): void {
  if (!sid || typeof MediaMetadata === "undefined") return;
  const s = engine.sentences.find((x) => x.id === sid);
  if (!s) return;
  const title = sentenceText(s);
  const artist = `${engine.lesson.id} · ${engine.lesson.title}`;
  const album = engine.book.title;
  try {
    const cur = ms.metadata;
    if (cur && cur.title === title && cur.artist === artist && cur.album === album) return;
    ms.metadata = new MediaMetadata({ title, artist, album });
  } catch {
    // ignore
  }
}

export function useMediaControls(engine: SentenceAudioEngine, videoOpen: boolean): void {
  // 卸载或换引擎：只释放仍由自己持有的控件/元数据，避免覆盖新实例或视频接管后的状态。
  useEffect(() => {
    const mine = Symbol("media-controls");
    owner = mine;
    return () => {
      if (owner !== mine) return;
      owner = null;
      const ms = mediaSession();
      if (!ms) return;
      for (const action of ACTIONS) bind(ms, action, null);
      setPlaybackState(ms, "none");
      clearPosition(ms);
      try {
        const meta = ms.metadata;
        if (!meta || (meta.album === engine.book.title && typeof meta.artist === "string" && meta.artist.startsWith(`${engine.lesson.id} · `))) {
          ms.metadata = null;
        }
      } catch {
        // ignore
      }
    };
  }, [engine]);

  // 课文视频打开时让出系统媒体控件，关闭后重新接管。
  useEffect(() => {
    if (videoOpen) return;
    const ms = mediaSession();
    const mine = owner;
    if (!ms || !mine) return;
    let positionSet = false;

    const sync = () => {
      if (owner !== mine) return;
      const s = engine.getSnapshot();
      setPlaybackState(ms, s.playing ? "playing" : s.resumeId || s.canResume ? "paused" : "none");
      syncMetadata(ms, engine, s.playingId ?? s.currentId ?? s.resumeId);
      const total = s.currentId ? engine.duration() : 0;
      if (Number.isFinite(total) && total > 0) {
        const t = engine.time();
        const pos = Math.min(Math.max(0, Number.isFinite(t) ? t : 0), total);
        const rate = Number(s.prefs.speed);
        try {
          ms.setPositionState({ duration: total, playbackRate: Number.isFinite(rate) && rate > 0 ? rate : 1, position: pos });
          positionSet = true;
        } catch {
          // ignore
        }
      } else if (positionSet) {
        clearPosition(ms);
        positionSet = false;
      }
    };

    const seekTo = (seconds: number) => {
      if (owner !== mine || !Number.isFinite(seconds)) return;
      const total = engine.duration();
      const target = Number.isFinite(total) && total > 0 ? Math.min(seconds, total) : seconds;
      engine.seek(Math.max(0, target));
      sync();
    };

    bind(ms, "play", () => {
      if (owner !== mine || engine.getSnapshot().playing) return;
      engine.toggle();
      sync();
    });
    bind(ms, "pause", () => {
      if (owner !== mine || !engine.getSnapshot().playing) return;
      engine.pause();
      sync();
    });
    bind(ms, "stop", () => {
      if (owner !== mine) return;
      engine.resetPlayback();
      sync();
    });
    bind(ms, "previoustrack", () => owner === mine && engine.step(-1));
    bind(ms, "nexttrack", () => owner === mine && engine.step(1));
    bind(ms, "seekto", (d) => {
      if (typeof d.seekTime === "number") seekTo(d.seekTime);
    });
    bind(ms, "seekbackward", (d) => seekTo(engine.time() - (typeof d.seekOffset === "number" ? d.seekOffset : SEEK_STEP)));
    bind(ms, "seekforward", (d) => seekTo(engine.time() + (typeof d.seekOffset === "number" ? d.seekOffset : SEEK_STEP)));

    const unsub = engine.subscribe(sync);
    sync();
    const timer = window.setInterval(sync, 500);
    return () => {
      window.clearInterval(timer);
      unsub();
      if (owner !== mine) return;
      for (const action of ACTIONS) bind(ms, action, null);
      setPlaybackState(ms, "none");
      if (positionSet) clearPosition(ms);
    };
  }, [engine, videoOpen]);
}
