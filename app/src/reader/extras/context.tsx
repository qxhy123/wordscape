// 精读页扩展的共享上下文：课文数据、逐句听读引擎、盲听状态、全局快捷键。
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { CourseBook, CourseIndex, RawLesson } from "../../course/data";
import { useCourseProgress } from "../../course/progress";
import { go } from "../../lib/router";
import { RADIO_KEY, SentenceAudioEngine, type AudioSnapshot } from "./audioEngine";
import { useMediaControls } from "./useMediaControls";
import "../../styles/read-extras.css";

export interface ReadExtrasProps {
  book: CourseBook;
  index: CourseIndex;
  lesson: RawLesson;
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

export function ReadExtrasProvider({ book, index, lesson, timeline = null, activeSentenceId = null, onActiveSentence, children }: ReadExtrasProps) {
  const cb = useRef(onActiveSentence);
  cb.current = onActiveSentence;
  const { reader: doneReader } = useCourseProgress();
  const doneRef = useRef(doneReader);
  doneRef.current = doneReader;
  const engine = useMemo(
    () =>
      new SentenceAudioEngine(book, index, lesson, {
        onSentence: (id, playing, follow) => {
          cb.current?.(id);
          if (!playing || !follow) return;
          const el = document.querySelector(`[data-sentence-id="${CSS.escape(id)}"]`);
          el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        },
        onAdvance: (next) => go({ page: "read", book: book.id, lesson: next }),
        // 投影中的 0 表示已完成但日期未知，同样要计入“只播已完成课文”。
        isLessonDone: (lessonId) => {
          const raw = doneRef.current[book.lang === "ja" ? "jpCompleted" : "nceCompleted"]?.[book.key]?.[lessonId];
          return typeof raw === "number" && Number.isFinite(raw) && raw >= 0;
        },
      }),
    [book, index, lesson],
  );
  useEffect(() => {
    const onPageHide = () => {
      if (engine.getSnapshot().playing) engine.pause();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      engine.destroy();
    };
  }, [engine]);

  // 电台续播：上一课播完跳过来后自动开播。
  // 标记立即消费以避免残留；ref 延后一拍清理，让 StrictMode 重挂载时能再次开播。
  const radioRef = useRef<string | null>(null);
  useEffect(() => {
    const expected = `${book.id}/${lesson.id}`;
    let mark: string | null = null;
    try {
      mark = sessionStorage.getItem(RADIO_KEY);
    } catch {
      return;
    }
    if (mark !== null) {
      try {
        sessionStorage.removeItem(RADIO_KEY);
      } catch {
        // ignore
      }
    }
    if (mark !== null && mark !== expected) {
      radioRef.current = null;
      return;
    }
    if (mark === expected) radioRef.current = expected;
    if (radioRef.current !== expected) return;
    engine.playLesson();
    const timer = window.setTimeout(() => {
      if (radioRef.current === expected) radioRef.current = null;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [engine, book.id, lesson.id]);

  const [blind, setBlind] = useState(() => {
    try {
      return localStorage.getItem(BLIND_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [peeked, setPeeked] = useState<Set<string>>(() => new Set());
  const [videoOpen, setVideoOpen] = useState(false);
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

  // 快捷键：空格 播/停 · ←/→ 上/下一句 · R 重播 · L 单句循环 · S 慢速 · G 留白跟读 · B 盲听
  useEffect(() => {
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
  }, [engine, toggleBlind, videoOpen]);

  // 系统媒体控件
  useMediaControls(engine, videoOpen);

  const value = useMemo<Ctx>(
    () => ({ book, index, lesson, timeline, activeSentenceId, engine, blind, toggleBlind, peeked, togglePeek, videoOpen, setVideoOpen }),
    [book, index, lesson, timeline, activeSentenceId, engine, blind, toggleBlind, peeked, togglePeek, videoOpen],
  );
  return <ExtrasContext.Provider value={value}>{children}</ExtrasContext.Provider>;
}
