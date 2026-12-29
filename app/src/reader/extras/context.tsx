// 精读页扩展的共享上下文：课文数据、逐句听读引擎、盲听状态、全局快捷键。
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { CourseBook, CourseIndex, RawLesson } from "../../course/data";
import { useCourseProgress } from "../../course/progress";
import { SentenceAudioEngine, type AudioSnapshot } from "./audioEngine";
import { getCourseEngine, pauseCourseAudio, retainEngine } from "./playback";
import "../../styles/read-extras.css";

export type ExtrasSurface = "read" | "lesson" | "listen";

export interface ReadExtrasProps {
  book: CourseBook;
  index: CourseIndex;
  lesson: RawLesson;
  /** 当前挂载面：read 精读、lesson 课堂、listen 独立听力。 */
  surface?: ExtrasSurface;
  /** loadCourseLesson().timeline：课文视频逐句时间轴。 */
  timeline?: Record<string, unknown> | null;
  /** 当前（选中 / 朗读中）的句子。 */
  activeSentenceId?: string | null;
  /** 朗读推进到新句子时回调（用于同步选中与 URL）。 */
  onActiveSentence?: (id: string) => void;
  children?: ReactNode;
}

interface Ctx {
  book: CourseBook;
  index: CourseIndex;
  lesson: RawLesson;
  timeline: Record<string, unknown> | null;
  activeSentenceId: string | null;
  engine: SentenceAudioEngine;
  blind: boolean;
  toggleBlind: () => void;
  peeked: Set<string>;
  togglePeek: (id: string) => void;
  /** 课文视频打开时暂停听读与快捷键。 */
  videoOpen: boolean;
  setVideoOpen: (open: boolean) => void;
}

const ExtrasContext = createContext<Ctx | null>(null);

export function useReadExtras(): Ctx {
  const c = useContext(ExtrasContext);
  if (!c) throw new Error("ReadExtrasProvider missing");
  return c;
}

/** 允许在 Provider 之外读取上下文（如全局迷你播放器包装层）。 */
export function useOptionalExtras(): Ctx | null {
  return useContext(ExtrasContext);
}

export const useAudioSnapshot = (): AudioSnapshot => {
  const { engine } = useReadExtras();
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot);
};

/** 给自绘原文区用：点原句播放走同一个播放器。 */
export function useSentenceAudioControl() {
  const { engine } = useReadExtras();
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  return {
    playSentence: useCallback((id: string) => engine.playSentence(id), [engine]),
    playingId: snap.playingId,
    currentId: snap.currentId,
    hasAudio: engine.hasAudio,
  };
}

/** 盲听：给精读根节点加 `rd-blind`，偷看的句卡加 `rd-peek`。 */
export function useBlindListening() {
  const { blind, toggleBlind, peeked, togglePeek } = useReadExtras();
  return { blind, toggleBlind, isPeeked: (id: string) => peeked.has(id), togglePeek };
}

const BLIND_KEY = "nce-blind-listening";
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export function ReadExtrasProvider({ book, index, lesson, surface = "read", timeline = null, activeSentenceId = null, onActiveSentence, children }: ReadExtrasProps) {
  const cb = useRef(onActiveSentence);
  cb.current = onActiveSentence;
  const surfaceRef = useRef(surface);
  surfaceRef.current = surface;
  const { reader: doneReader } = useCourseProgress();
  const doneRef = useRef(doneReader);
  doneRef.current = doneReader;
  const engine = useMemo(() => getCourseEngine(book, index, lesson), [book, index, lesson]);
  useEffect(() => retainEngine(engine), [engine]);

  // 共享引擎的宿主回调随本 Provider 挂载/卸载，避免跨页面残留；滚动定位仅限精读页。
  useEffect(() => {
    const host = engine.host;
    const prevSentence = host.onSentence;
    const prevDone = host.isLessonDone;
    const onSentence = (id: string, playing: boolean, follow: boolean) => {
      cb.current?.(id);
      if (surfaceRef.current !== "read" || !playing || !follow) return;
      const el = document.querySelector(`[data-sentence-id="${CSS.escape(id)}"]`);
      el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    // 投影中的 0 表示已完成但日期未知，同样要计入“只播已完成课文”。
    const isLessonDone = (lessonId: string) => {
      const raw = doneRef.current[book.lang === "ja" ? "jpCompleted" : "nceCompleted"]?.[book.key]?.[lessonId];
      return typeof raw === "number" && Number.isFinite(raw) && raw >= 0;
    };
    host.onSentence = onSentence;
    host.isLessonDone = isLessonDone;
    return () => {
      if (host.onSentence === onSentence) host.onSentence = prevSentence;
      if (host.isLessonDone === isLessonDone) host.isLessonDone = prevDone;
    };
  }, [engine, book.lang, book.key]);

  const [blind, setBlind] = useState(() => {
    try {
      return localStorage.getItem(BLIND_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [peeked, setPeeked] = useState<Set<string>>(() => new Set());
  const [videoOpen, setVideoOpenState] = useState(false);
  const videoOpenRef = useRef(false);
  const setVideoOpen = useCallback((open: boolean) => {
    videoOpenRef.current = open;
    setVideoOpenState(open);
    if (open) pauseCourseAudio();
    window.dispatchEvent(new CustomEvent("course-video", { detail: open }));
  }, []);
  // 卸载时恢复全局播放器接管（视频打开状态不残留）。
  useEffect(
    () => () => {
      if (!videoOpenRef.current) return;
      videoOpenRef.current = false;
      window.dispatchEvent(new CustomEvent("course-video", { detail: false }));
    },
    [],
  );
  const toggleBlind = useCallback(() => {
    setBlind((b) => {
      try {
        localStorage.setItem(BLIND_KEY, b ? "0" : "1");
      } catch {
        // ignore
      }
      return !b;
    });
    setPeeked(new Set());
  }, []);
  const togglePeek = useCallback((id: string) => {
    setPeeked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  useEffect(() => setPeeked(new Set()), [lesson.id]);

  // 快捷键：空格 播/停 · ←/→ 上/下一句 · R 重播 · L 单句循环 · S 慢速 · G 留白跟读 · B 盲听（仅精读页）
  useEffect(() => {
    if (surface !== "read") return;
    const onKey = (e: KeyboardEvent) => {
      if (videoOpen || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (document.querySelector("[role=dialog][aria-modal=true], .sheet-backdrop")) return;
      const p = engine.getSnapshot().prefs;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const act: Record<string, () => void> = {
        " ": () => engine.toggle(),
        ArrowRight: () => engine.step(1),
        ArrowLeft: () => engine.step(-1),
        r: () => engine.replay(),
        l: () => engine.toggleSentenceLoop(),
        s: () => engine.setPrefs({ speed: p.speed === "1" ? "0.8" : "1" }),
        g: () => engine.setPrefs({ shadowGap: !p.shadowGap }),
        b: toggleBlind,
      };
      const f = act[k];
      if (!f) return;
      if (k === " " && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      f();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [engine, toggleBlind, videoOpen, surface]);

  const value = useMemo<Ctx>(
    () => ({ book, index, lesson, timeline, activeSentenceId, engine, blind, toggleBlind, peeked, togglePeek, videoOpen, setVideoOpen }),
    [book, index, lesson, timeline, activeSentenceId, engine, blind, toggleBlind, peeked, togglePeek, videoOpen],
  );
  return <ExtrasContext.Provider value={value}>{children}</ExtrasContext.Provider>;
}
