// 课堂点读适配层：把旧的课堂 useLessonAudio 接口接到精读 / 听力共享的 SentenceAudioEngine 上。
// 有 ReadExtrasProvider 时不再创建第二个音源；无 Provider 时回退原 useLessonAudio。
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { LessonLine, LessonUnit } from "../atlas/types";
import { sentenceText, type RawSentence } from "../course/data";
import type { AudioSnapshot, SentenceAudioEngine } from "../reader/extras/audioEngine";
import type { AudioPrefs } from "../reader/extras/audioPrefs";
import { useOptionalExtras } from "../reader/extras/context";
import {
  useLessonAudio as useLegacyLessonAudio,
  type LessonAudioOptions,
  type LessonAudioState,
  type LoopMode,
} from "./lessonAudio";

export type { LessonAudioOptions, LessonAudioState, LoopMode };
export { LESSON_RATES } from "./lessonAudio";

interface LineMap {
  /** 课堂行下标 → 共享引擎句子 id。 */
  sids: (string | null)[];
  /** 共享引擎句子 id → 课堂行下标。 */
  bySid: Map<string, number>;
}

const NO_LINES: readonly LessonLine[] = [];
const EMPTY_MAP: LineMap = { sids: [], bySid: new Map() };
const LINE_EPSILON = 0.06;
const TICK_MS = 200;

const NO_SNAPSHOT = (): null => null;
const NO_SUBSCRIBE = (_onChange: () => void) => () => {};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function buildLineMap(lines: readonly LessonLine[], sentences: readonly RawSentence[], lessonId?: string): LineMap {
  if (!lines.length) return EMPTY_MAP;
  const ids = sentences.map((s) => s.id);
  const idSet = new Set(ids);
  const used = new Set<string>();
  const textIndex = new Map<string, string>();
  for (const s of sentences) {
    const text = sentenceText(s).trim();
    if (text && !textIndex.has(text)) textIndex.set(text, s.id);
  }
  const sids = lines.map((line, i) => {
    const candidates: string[] = [];
    const direct = typeof line.sid === "string" ? line.sid.trim() : "";
    if (direct) candidates.push(direct);
    // 课堂课号（L01）与逐句 sid（L01-S001）对齐。
    if (lessonId) candidates.push(`${lessonId}-S${String(i + 1).padStart(3, "0")}`);
    const text = (line.en || "").trim();
    if (text) {
      const hit = textIndex.get(text);
      if (hit) candidates.push(hit);
    }
    if (lines.length === sentences.length && ids[i]) candidates.push(ids[i]);
    for (const sid of candidates) {
      if (!idSet.has(sid) || used.has(sid)) continue;
      used.add(sid);
      return sid;
    }
    return null;
  });
  const bySid = new Map<string, number>();
  sids.forEach((sid, i) => {
    if (sid && !bySid.has(sid)) bySid.set(sid, i);
  });
  return { sids, bySid };
}

function durationOfUnit(unit: LessonUnit | undefined): number {
  if (!unit) return 0;
  const raw = Number(unit.duration);
  if (Number.isFinite(raw) && raw > 0) return raw;
  let max = 0;
  for (const line of unit.lines ?? []) {
    if (Number.isFinite(line.end) && line.end > max) max = line.end;
  }
  return max;
}

function findLineIndex(lines: readonly LessonLine[], time: number): number {
  if (!lines.length) return -1;
  if (time < lines[0].t - LINE_EPSILON) return -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (time >= lines[i].t - LINE_EPSILON) return i;
  }
  return 0;
}

function clampLineOffset(line: LessonLine | undefined, offset: number): number {
  if (!line) return Math.max(0, offset);
  const span = line.end > line.t ? line.end - line.t : 0;
  if (span <= 0) return Math.max(0, offset);
  return clamp(offset, 0, Math.max(0, span - 0.05));
}


function activeLineFrom(snap: AudioSnapshot, map: LineMap): number {
  const sid = snap.currentId ?? snap.resumeId;
  if (!sid) return -1;
  return map.bySid.get(sid) ?? -1;
}

function loopLineFor(snap: AudioSnapshot, map: LineMap, lines: readonly LessonLine[], active: number, mode: LoopMode): number | null {
  if (mode !== "line" || !lines.length) return null;
  if (snap.loop === "sentence" && snap.loopSentenceId) {
    const hit = map.bySid.get(snap.loopSentenceId);
    return hit === undefined ? -1 : hit;
  }
  return active >= 0 ? active : 0;
}

function offsetInLine(engine: SentenceAudioEngine, snap: AudioSnapshot, map: LineMap, lines: readonly LessonLine[]): number {
  const sid = snap.currentId;
  if (!sid) return 0;
  const idx = map.bySid.get(sid);
  if (idx === undefined) return Math.max(0, engine.time());
  const local = Math.max(0, engine.time());
  return clampLineOffset(lines[idx], local);
}

function completionKey(snap: AudioSnapshot): string | null {
  if (snap.mode !== "lesson" || (snap.statusState !== "ended" && snap.statusState !== "loop")) return null;
  const complete =
    snap.status.startsWith("整课连读完成") ||
    snap.status.startsWith("整课无限循环") ||
    snap.status.startsWith("📻 本课播完") ||
    snap.status.startsWith("📻 播放列表已播完") ||
    snap.status.startsWith("📻 本册暂无") ||
    snap.status.startsWith("📻 电台续播");
  return complete ? `${snap.statusState}|${snap.status}` : null;
}

function virtualTime(
  engine: SentenceAudioEngine,
  snap: AudioSnapshot,
  map: LineMap,
  lines: readonly LessonLine[],
  total: number,
): number {
  const sid = snap.currentId;
  if (!sid) return 0;
  const idx = map.bySid.get(sid);
  if (idx === undefined) return 0;
  const line = lines[idx];
  if (!line) return 0;
  let local = engine.time();
  if (!Number.isFinite(local) || local < 0) local = 0;
  const span = line.end > line.t ? line.end - line.t : 0;
  if (span > 0) local = Math.min(local, span);
  // 单句播放结束后共享引擎停在句尾；课堂旧行为是回到句首。
  if (snap.mode === "sentence" && !snap.playing && !snap.canResume && !snap.resumeId) local = 0;
  const t = line.t + local;
  return total > 0 ? clamp(t, 0, total) : Math.max(0, t);
}

export function useLessonAudio(unit: LessonUnit | undefined, opts?: LessonAudioOptions): LessonAudioState {
  const extras = useOptionalExtras();
  const engine = extras?.engine ?? null;

  // 共享模式下传 undefined 禁用旧 hook，既遵守 hooks 规则，也避免卸载时打断共享音源。
  const legacy = useLegacyLessonAudio(extras ? undefined : unit, extras ? undefined : opts);

  const snap = useSyncExternalStore<AudioSnapshot | null>(
    engine ? engine.subscribe : NO_SUBSCRIBE,
    engine ? engine.getSnapshot : NO_SNAPSHOT,
    engine ? engine.getSnapshot : NO_SNAPSHOT,
  );

  const [, setTick] = useState(0);
  const [localLoop, setLocalLoopState] = useState<LoopMode>("off");
  const loopRef = useRef<LoopMode>("off");
  const setLocalLoop = (m: LoopMode) => {
    loopRef.current = m;
    setLocalLoopState(m);
  };

  const onLineChangeRef = useRef(opts?.onLineChange);
  onLineChangeRef.current = opts?.onLineChange;
  const onCompleteRef = useRef(opts?.onComplete);
  onCompleteRef.current = opts?.onComplete;

  const lines = unit?.lines ?? NO_LINES;
  const totalDuration = useMemo(() => durationOfUnit(unit), [unit]);
  const lineMap = useMemo(
    () => buildLineMap(lines, engine?.sentences ?? [], unit?.lessonId),
    [lines, engine, unit?.lessonId],
  );

  const activeLineIdx = engine && snap ? activeLineFrom(snap, lineMap) : -1;
  const currentTime = engine && snap ? virtualTime(engine, snap, lineMap, lines, totalDuration) : 0;
  const loopMode: LoopMode = localLoop;
  const loopLineIdx = snap ? loopLineFor(snap, lineMap, lines, activeLineIdx, loopMode) : null;
  const singleLineIdx =
    snap &&
    snap.mode === "sentence" &&
    snap.loop !== "sentence" &&
    (snap.playing || snap.canResume || Boolean(snap.resumeId)) &&
    activeLineIdx >= 0
      ? activeLineIdx
      : null;
  const shadowCountdownMatch = snap && snap.statusState === "gap" && snap.prefs.shadowGap
    ? /剩余\s*([\d.]+)\s*s/.exec(snap.status)
    : null;
  const shadowCountdown = shadowCountdownMatch ? Number(shadowCountdownMatch[1]) || 0 : 0;

  // 切换共享引擎时重置课堂本地循环模式。
  useEffect(() => {
    if (!engine) return;
    const s = engine.getSnapshot();
    setLocalLoop(s.loop === "sentence" ? "line" : s.loop === "lesson" ? "lesson" : "off");
  }, [engine]);

  // 共享播放器 / 播放列表切换循环时同步回课堂。
  useEffect(() => {
    if (!engine || !snap) return;
    if (snap.loop === "sentence") setLocalLoop("line");
    else if (snap.loop === "lesson") setLocalLoop("lesson");
    else if (snap.loop === "range") setLocalLoop("off");
  }, [engine, snap?.loop]);

  // 播放中按约 5fps 刷新整课进度。
  useEffect(() => {
    if (!engine || !snap?.playing) return;
    const timer = window.setInterval(() => setTick((n) => (n + 1) % 1_000_000), TICK_MS);
    return () => window.clearInterval(timer);
  }, [engine, snap?.playing]);

  const lastLineRef = useRef(-1);
  useEffect(() => {
    lastLineRef.current = -1;
  }, [engine]);

  useEffect(() => {
    if (!engine) return;
    if (activeLineIdx === lastLineRef.current) return;
    lastLineRef.current = activeLineIdx;
    if (activeLineIdx >= 0) onLineChangeRef.current?.(activeLineIdx);
  }, [engine, activeLineIdx]);

  // 整课播完 / 整课循环每轮结束 / 电台续播前：触发一次 onComplete。
  const completionRef = useRef<string | null>(null);
  // 挂载 / 切换引擎时把已有状态作为基线，避免刚进课堂就误计一次完成。
  useEffect(() => {
    const s = engine?.getSnapshot();
    completionRef.current = s ? completionKey(s) : null;
  }, [engine]);
  useEffect(() => {
    if (!engine || !snap) return;
    const key = completionKey(snap);
    if (!key) {
      if (snap.playing) completionRef.current = null;
      return;
    }
    if (completionRef.current === key) return;
    completionRef.current = key;
    onCompleteRef.current?.();
  }, [engine, snap]);

  if (!engine || !snap) return legacy;

  const playLine = (idx: number, mode: "once" | "loop" | "continuous" = "once") => {
    if (!lines.length) return;
    const clampedIdx = clamp(Math.round(idx), 0, lines.length - 1);
    const sid = lineMap.sids[clampedIdx];
    const pos = sid ? engine.positionOf(sid) : -1;
    if (pos < 0) return;
    // 显式 once（如听写）始终单次，不受旧单句循环影响。
    const loopLine = mode !== "once" && (mode === "loop" || loopRef.current === "line");
    if (loopLine) {
      setLocalLoop("line");
      void engine.begin(pos, "sentence", "sentence");
      return;
    }
    if (mode === "continuous") {
      void engine.begin(pos, "lesson", loopRef.current === "lesson" ? "lesson" : "off");
      return;
    }
    void engine.begin(pos, "sentence", "off");
  };

  const togglePlay = () => {
    const s = engine.getSnapshot();
    if (s.playing) {
      engine.pause();
      return;
    }
    const loop = loopRef.current;
    const sid = s.currentId ?? s.resumeId;
    const pos = sid ? engine.positionOf(sid) : -1;
    const canContinue = s.canResume || Boolean(s.resumeId);
    if (pos >= 0) {
      const offset = canContinue ? Math.max(0, engine.time()) : 0;
      if (canContinue) {
        if (s.loop === "range" && s.mode === "lesson") {
          engine.continue();
          return;
        }
        if (s.mode === "lesson") {
          const actual: LoopMode = s.loop === "sentence" ? "line" : s.loop === "lesson" ? "lesson" : "off";
          if (actual === loop) {
            engine.continue();
            return;
          }
        } else if (s.mode === "sentence") {
          // 单句暂停后按课堂当前循环模式重起，避免旧 resume 里的单句循环残留。
          if (loop === "line") void engine.begin(pos, "sentence", "sentence", offset);
          else void engine.begin(pos, "sentence", "off", offset);
          return;
        }
      }
      if (loop === "line") void engine.begin(pos, "sentence", "sentence", offset);
      else if (loop === "lesson") void engine.begin(pos, "lesson", "lesson", offset);
      else void engine.begin(pos, "lesson", "off", offset);
      return;
    }
    const start = engine.nextSpoken(0);
    if (start >= 0) {
      if (loop === "line") void engine.begin(start, "sentence", "sentence");
      else if (loop === "lesson") void engine.begin(start, "lesson", "lesson");
      else void engine.begin(start, "lesson", "off");
    } else {
      engine.playLesson(loop === "lesson" ? "lesson" : "off");
    }
  };

  const toggleLineLoop = (idx: number) => {
    if (!lines.length) return;
    const clampedIdx = clamp(Math.round(idx), 0, lines.length - 1);
    const s = engine.getSnapshot();
    const active = activeLineFrom(s, lineMap);
    const mode = loopRef.current;
    const loopIdx = loopLineFor(s, lineMap, lines, active, mode);
    const sid = lineMap.sids[clampedIdx];
    const pos = sid ? engine.positionOf(sid) : -1;
    if (mode === "line" && loopIdx === clampedIdx) {
      setLocalLoop("off");
      if (s.playing && pos >= 0) {
        void engine.begin(pos, "sentence", "off", offsetInLine(engine, s, lineMap, lines));
      } else if (s.loop === "sentence") {
        // 暂停中关闭单句循环：用 stop 清掉引擎循环标记，后续播放由 togglePlay 按课堂模式重起。
        engine.stop("已暂停播放。");
      }
      return;
    }
    playLine(clampedIdx, "loop");
  };

  const stepLine = (dir: -1 | 1) => {
    if (!lines.length) return;
    const s = engine.getSnapshot();
    const active = activeLineFrom(s, lineMap);
    const target =
      dir < 0
        ? active <= 0
          ? 0
          : active - 1
        : active < 0
          ? 0
          : Math.min(lines.length - 1, active + 1);
    playLine(target, loopRef.current === "line" ? "loop" : "continuous");
  };

  const seek = (sec: number) => {
    if (!lines.length) return;
    const lastEnd = lines[lines.length - 1]?.end ?? 0;
    const maxDur = totalDuration > 0 ? totalDuration : lastEnd;
    const target = clamp(sec, 0, maxDur > 0 ? maxDur : Math.max(0, sec));
    const idx = findLineIndex(lines, target);
    const targetIdx = idx >= 0 ? idx : 0;
    const line = lines[targetIdx];
    if (!line) return;
    const sid = lineMap.sids[targetIdx];
    const pos = sid ? engine.positionOf(sid) : -1;
    if (!sid || pos < 0) return;
    const offset = clampLineOffset(line, Math.max(0, target - line.t));
    const s = engine.getSnapshot();
    if (s.playing) {
      if (s.loop === "range") void engine.begin(pos, "lesson", "range", offset);
      else if (loopRef.current === "line") void engine.begin(pos, "sentence", "sentence", offset);
      else void engine.begin(pos, "lesson", loopRef.current === "lesson" ? "lesson" : "off", offset);
    } else {
      // 暂停时直接写入共享断点，精读 / 听力页与全局播放器沿用同一进度。
      engine.setPausedPosition(pos, offset);
    }
    setTick((n) => (n + 1) % 1_000_000);
  };

  const setLoopMode = (m: LoopMode) => {
    setLocalLoop(m);
    const s = engine.getSnapshot();
    if (!s.playing || s.statusState === "gap") return;
    // 单句点播（非循环）中切换顺序/全课：让本句播完再按新循环模式走，不打断原句。
    if (s.mode === "sentence" && s.loop === "off" && m !== "line") return;
    const sid = s.currentId ?? s.resumeId;
    const pos = sid ? engine.positionOf(sid) : -1;
    if (pos < 0) return;
    const offset = offsetInLine(engine, s, lineMap, lines);
    if (m === "line") void engine.begin(pos, "sentence", "sentence", offset);
    else if (m === "lesson") void engine.begin(pos, "lesson", "lesson", offset);
    else void engine.begin(pos, "lesson", "off", offset);
  };

  const setRate = (r: number) => {
    const clamped = clamp(Math.round(r * 100) / 100, 0.5, 2);
    engine.setPrefs({ speed: String(clamped) as AudioPrefs["speed"] });
  };

  const setShadowing = (on: boolean) => {
    engine.setPrefs({ shadowGap: on });
  };

  const stop = () => {
    engine.resetPlayback();
    setTick((n) => (n + 1) % 1_000_000);
  };

  const rawRate = Number(snap.prefs.speed);

  return {
    playing: snap.playing,
    loading: false,
    error: snap.statusState === "error" ? snap.status : null,
    fallbackTts: false,
    currentTime,
    duration: totalDuration,
    activeLineIdx,
    loopLineIdx,
    singleLineIdx,
    rate: Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 1,
    loopMode,
    shadowing: snap.prefs.shadowGap,
    shadowCountdown,
    togglePlay,
    playLine,
    toggleLineLoop,
    prevLine: () => stepLine(-1),
    nextLine: () => stepLine(1),
    seek,
    setRate,
    setLoopMode,
    setShadowing,
    stop,
  };
}
