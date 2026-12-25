import { useCallback, useEffect, useRef, useState } from "react";
import type { Accent, LessonLine, LessonUnit } from "../atlas/types";
import { contentUrl, lessonAudioUrls, lessonSentenceAudioUrl } from "../config";
import { stopAudio } from "./audio";
import {
  ensureAudioContextRunning,
  getCachedLessonAudio,
  loadDecodedLessonAudio,
  type DecodedLessonAudio,
} from "./audioTrim";
import { bindElementVolume, getAudioOutputNode } from "./audioVolume";
import { duck } from "./sound";

// 合并后的课程逐句录音放在 line.audio（相对站点根目录）；旧 wordscape 包按单元与序号定位。
function sentenceUrl(u: LessonUnit, idx: number): string {
  const rel = u.lines[idx]?.audio;
  return rel ? contentUrl(rel) : lessonSentenceAudioUrl(u.id, idx, "us");
}

export type LoopMode = "off" | "line" | "lesson";

export const LESSON_RATES = [0.65, 0.75, 0.85, 1, 1.15, 1.25, 1.5] as const;

export interface LessonAudioOptions {
  initialRate?: number;
  accent?: Accent;
  onLineChange?: (idx: number) => void;
  onComplete?: () => void;
}

export interface LessonAudioState {
  playing: boolean;
  loading: boolean;
  error: string | null;
  fallbackTts: boolean;
  currentTime: number;
  duration: number;
  activeLineIdx: number;
  loopLineIdx: number | null;
  singleLineIdx: number | null;
  rate: number;
  loopMode: LoopMode;
  shadowing: boolean;
  shadowCountdown: number;
  togglePlay: () => void;
  playLine: (idx: number, mode?: "once" | "loop" | "continuous") => void;
  toggleLineLoop: (idx: number) => void;
  prevLine: () => void;
  nextLine: () => void;
  seek: (sec: number) => void;
  setRate: (r: number) => void;
  setLoopMode: (m: LoopMode) => void;
  setShadowing: (on: boolean) => void;
  stop: () => void;
}

const LINE_EPSILON = 0.06;
const LOOP_GAP_MS = 220;
const SENTENCE_GAP_MS = 320;
const FADE_IN_SEC = 0.008;
const FADE_OUT_SEC = 0.018;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function shadowDurationFor(line: LessonLine): number {
  const span = line.end > line.t ? line.end - line.t : Math.max(1.5, line.en.length * 0.07);
  return clamp(span * 1.15, 1.8, 8);
}

function findLineIndex(lines: LessonLine[], time: number): number {
  if (!lines.length) return -1;
  if (time < lines[0].t - LINE_EPSILON) return -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (time >= lines[i].t - LINE_EPSILON) return i;
  }
  return 0;
}

function cancelSpeech() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return undefined;
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-") === lang);
  return voices.find((v) => /premium|enhanced|natural|google/i.test(v.name)) || voices[0];
}

export function useLessonAudio(unit: LessonUnit | undefined, opts?: LessonAudioOptions): LessonAudioState {
  const initialRate = clamp(opts?.initialRate ?? 1, 0.5, 2);

  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackTts, setFallbackTts] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() => unit?.duration ?? 0);
  const [activeLineIdx, setActiveLineIdx] = useState(-1);
  const [loopLineIdx, setLoopLineIdx] = useState<number | null>(null);
  const [singleLineIdx, setSingleLineIdx] = useState<number | null>(null);
  const [rate, setRateState] = useState(initialRate);
  const [loopMode, setLoopModeState] = useState<LoopMode>("off");
  const [shadowing, setShadowingState] = useState(false);
  const [shadowCountdown, setShadowCountdown] = useState(0);

  // Refs synced with latest state & options so rAF/events never see stale closures.
  const unitRef = useRef<LessonUnit | undefined>(unit);
  unitRef.current = unit;

  const onLineChangeRef = useRef(opts?.onLineChange);
  onLineChangeRef.current = opts?.onLineChange;
  const onCompleteRef = useRef(opts?.onComplete);
  onCompleteRef.current = opts?.onComplete;
  const accentRef = useRef<Accent>(opts?.accent ?? "us");
  accentRef.current = opts?.accent ?? "us";

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const sentenceModeRef = useRef(false);
  const sentenceIdxRef = useRef(-1);
  const sentenceTokenRef = useRef(0);
  const urlsRef = useRef<string[]>([]);
  const urlIdxRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const shadowTimerRef = useRef<number | null>(null);
  const shadowActionRef = useRef<(() => void) | null>(null);
  const waitingTimerRef = useRef<number | null>(null);
  const loopGapTimerRef = useRef<number | null>(null);
  const ttsTokenRef = useRef(0);
  const bufferTokenRef = useRef(0);
  const decodedRef = useRef<DecodedLessonAudio | null>(null);
  const decodedKeyRef = useRef<string>("");
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const bufferGainRef = useRef<GainNode | null>(null);
  const bufferStartRef = useRef<{
    idx: number;
    ctxTime: number;
    offset: number;
    end: number;
    rate: number;
  } | null>(null);

  const playingRef = useRef(false);
  const fallbackTtsRef = useRef(false);
  const rateRef = useRef(initialRate);
  const loopModeRef = useRef<LoopMode>("off");
  const shadowingRef = useRef(false);
  const activeLineRef = useRef(-1);
  const lockedLineRef = useRef(-1);
  const singleStopRef = useRef<number | null>(null);
  const shadowedLineRef = useRef(-1);
  const pendingSeekRef = useRef<number | null>(null);
  const lastUiTimeRef = useRef(-1);
  const seekingLineRef = useRef(false);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearWaitingTimer = useCallback(() => {
    if (waitingTimerRef.current !== null) {
      window.clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = null;
    }
  }, []);

  const clearLoopGapTimer = useCallback(() => {
    if (loopGapTimerRef.current !== null) {
      window.clearTimeout(loopGapTimerRef.current);
      loopGapTimerRef.current = null;
    }
  }, []);

  const preloadSentence = useCallback((u: LessonUnit, idx: number) => {
    if (!sentenceModeRef.current || idx < 0 || idx >= u.lines.length) return;
    if (typeof Audio === "undefined") return;
    if (!preloadAudioRef.current) {
      const pre = new Audio();
      pre.preload = "auto";
      preloadAudioRef.current = pre;
    }
    const url = sentenceUrl(u, idx);
    const pre = preloadAudioRef.current;
    if (pre.dataset.url !== url) {
      pre.dataset.url = url;
      pre.src = url;
      pre.load();
    }
  }, []);

  const stopBufferPlayback = useCallback(() => {
    bufferTokenRef.current++;
    clearLoopGapTimer();
    const src = bufferSourceRef.current;
    bufferSourceRef.current = null;
    if (src) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect();
      } catch {
        /* ignore */
      }
    }
    const gain = bufferGainRef.current;
    bufferGainRef.current = null;
    if (gain) {
      try {
        gain.disconnect();
      } catch {
        /* ignore */
      }
    }
    bufferStartRef.current = null;
  }, [clearLoopGapTimer]);

  const clearShadowTimer = useCallback(() => {
    if (shadowTimerRef.current !== null) {
      window.clearInterval(shadowTimerRef.current);
      shadowTimerRef.current = null;
    }
    shadowActionRef.current = null;
    setShadowCountdown(0);
  }, []);

  const setActiveLine = useCallback((idx: number) => {
    if (activeLineRef.current !== idx) {
      activeLineRef.current = idx;
      setActiveLineIdx(idx);
      if (idx >= 0) onLineChangeRef.current?.(idx);
    }
  }, []);

  const startShadowPause = useCallback(
    (line: LessonLine, onResume: () => void) => {
      clearShadowTimer();
      const dur = shadowDurationFor(line);
      const endAt = performance.now() + dur * 1000;
      shadowActionRef.current = onResume;
      setShadowCountdown(Math.round(dur * 10) / 10);

      shadowTimerRef.current = window.setInterval(() => {
        const rem = (endAt - performance.now()) / 1000;
        if (rem <= 0.02) {
          const action = shadowActionRef.current;
          clearShadowTimer();
          if (playingRef.current && action) action();
        } else {
          setShadowCountdown(Math.round(rem * 10) / 10);
        }
      }, 100);
    },
    [clearShadowTimer],
  );

  // Forward declarations via refs for mutual recursion between audio & TTS helpers.
  const speakLineTtsRef = useRef<(idx: number) => void>(() => {});
  const startRafRef = useRef<() => void>(() => {});

  const finishPlayback = useCallback(() => {
    stopRaf();
    stopBufferPlayback();
    clearShadowTimer();
    clearWaitingTimer();
    clearLoopGapTimer();
    sentenceTokenRef.current++;
    ttsTokenRef.current++;
    cancelSpeech();
    seekingLineRef.current = false;
    singleStopRef.current = null;
    setSingleLineIdx(null);
    playingRef.current = false;
    setPlaying(false);
    setLoading(false);
    duck(false);
  }, [clearLoopGapTimer, clearShadowTimer, clearWaitingTimer, stopBufferPlayback, stopRaf]);

  const finishSingleLine = useCallback(
    (idx: number, line: LessonLine, parkAt?: number) => {
      const targetTime = Math.max(0, parkAt ?? line.t);
      stopRaf();
      stopBufferPlayback();
      clearShadowTimer();
      clearWaitingTimer();
      clearLoopGapTimer();
      sentenceTokenRef.current++;
      ttsTokenRef.current++;
      cancelSpeech();
      seekingLineRef.current = false;
      singleStopRef.current = null;
      setSingleLineIdx(null);
      shadowedLineRef.current = -1;
      playingRef.current = false;
      setPlaying(false);
      setLoading(false);
      duck(false);
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        const localPark = sentenceModeRef.current ? 0 : targetTime;
        if (Math.abs(audio.currentTime - localPark) > 0.04) {
          try {
            audio.currentTime = localPark;
          } catch {
            pendingSeekRef.current = localPark;
          }
        }
      }
      lastUiTimeRef.current = targetTime;
      setCurrentTime(targetTime);
      setActiveLine(idx);
    },
    [clearLoopGapTimer, clearShadowTimer, clearWaitingTimer, setActiveLine, stopBufferPlayback, stopRaf],
  );

  const speakLineTts = useCallback(
    (idx: number) => {
      const u = unitRef.current;
      const lines = u?.lines ?? [];
      if (!lines.length || idx < 0 || idx >= lines.length) {
        finishPlayback();
        return;
      }
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setError("当前浏览器不支持语音朗读");
        finishPlayback();
        return;
      }

      clearShadowTimer();
      ttsTokenRef.current++;
      const token = ttsTokenRef.current;
      cancelSpeech();

      const line = lines[idx];
      lockedLineRef.current = idx;
      setActiveLine(idx);
      setCurrentTime(line.t);
      lastUiTimeRef.current = line.t;

      const utter = new SpeechSynthesisUtterance(line.en);
      const lang = unitRef.current?.lang === "ja" ? "ja-JP" : accentRef.current === "uk" ? "en-GB" : "en-US";
      utter.lang = lang;
      utter.rate = clamp(rateRef.current * 0.95, 0.5, 2);
      const voice = pickVoice(lang);
      if (voice) utter.voice = voice;

      const advanceAfterLine = () => {
        if (token !== ttsTokenRef.current || !playingRef.current) return;
        const mode = loopModeRef.current;
        if (mode === "line") {
          speakLineTtsRef.current(idx);
          return;
        }
        if (singleStopRef.current === idx) {
          finishSingleLine(idx, line);
          return;
        }
        if (idx + 1 < lines.length) {
          speakLineTtsRef.current(idx + 1);
          return;
        }
        onCompleteRef.current?.();
        if (mode === "lesson") {
          speakLineTtsRef.current(0);
        } else {
          finishPlayback();
        }
      };

      utter.onend = () => {
        if (token !== ttsTokenRef.current || !playingRef.current) return;
        if (shadowingRef.current) {
          startShadowPause(line, advanceAfterLine);
        } else {
          advanceAfterLine();
        }
      };

      utter.onerror = (ev) => {
        if (token !== ttsTokenRef.current || !playingRef.current) return;
        if (ev.error === "interrupted" || ev.error === "canceled") return;
        setError("语音朗读失败");
        finishPlayback();
      };

      window.speechSynthesis.speak(utter);
    },
    [clearShadowTimer, finishPlayback, finishSingleLine, setActiveLine, startShadowPause],
  );
  speakLineTtsRef.current = speakLineTts;

  const activateTtsFallback = useCallback(
    (startPlaying: boolean, targetIdx?: number) => {
      stopRaf();
      clearShadowTimer();
      fallbackTtsRef.current = true;
      setFallbackTts(true);
      setLoading(false);
      const u = unitRef.current;
      const lines = u?.lines ?? [];
      if (!lines.length) {
        setError("课文音频暂不可用");
        finishPlayback();
        return;
      }
      setError("录音加载失败，已切换为语音朗读");
      if (startPlaying) {
        stopAudio();
        duck(true);
        playingRef.current = true;
        setPlaying(true);
        const startIdx = clamp(targetIdx ?? Math.max(0, activeLineRef.current), 0, lines.length - 1);
        speakLineTts(startIdx);
      }
    },
    [clearShadowTimer, finishPlayback, speakLineTts, stopRaf],
  );

  const playSentenceFileRef = useRef<(idx: number, offsetWithin?: number) => void>(() => {});

  const playSentenceFile = useCallback(
    (idx: number, offsetWithin = 0) => {
      const u = unitRef.current;
      const audio = audioRef.current;
      if (!u || !audio || !u.lines.length) return;
      const clampedIdx = clamp(Math.round(idx), 0, u.lines.length - 1);
      const line = u.lines[clampedIdx];
      const token = ++sentenceTokenRef.current;
      const url = sentenceUrl(u, clampedIdx);
      const lineDur = line.end > line.t ? line.end - line.t : 0;
      const localOffset = lineDur > 0 ? clamp(offsetWithin, 0, Math.max(0, lineDur - 0.05)) : Math.max(0, offsetWithin);

      clearLoopGapTimer();
      clearWaitingTimer();
      sentenceIdxRef.current = clampedIdx;
      lockedLineRef.current = clampedIdx;
      setActiveLine(clampedIdx);
      setError(null);

      const needSrc = audio.dataset.url !== url;
      if (needSrc) {
        audio.dataset.url = url;
        audio.src = url;
        audio.preload = "auto";
        pendingSeekRef.current = localOffset > 0.04 ? localOffset : null;
        if (audio.readyState < 2) {
          waitingTimerRef.current = window.setTimeout(() => {
            if (token === sentenceTokenRef.current && playingRef.current) setLoading(true);
          }, 160);
        }
      } else {
        pendingSeekRef.current = null;
        try {
          if (Math.abs(audio.currentTime - localOffset) > 0.03) {
            audio.currentTime = localOffset;
          }
        } catch {
          pendingSeekRef.current = localOffset;
        }
      }

      lastUiTimeRef.current = line.t + localOffset;
      setCurrentTime(line.t + localOffset);
      audio.playbackRate = rateRef.current;

      // Prefetch next sentence immediately for seamless continuous playback.
      if (singleStopRef.current === null && loopModeRef.current !== "line" && clampedIdx + 1 < u.lines.length) {
        preloadSentence(u, clampedIdx + 1);
      }

      const p = audio.play();
      if (p) {
        p.then(() => {
          if (token !== sentenceTokenRef.current || !playingRef.current || audioRef.current !== audio) {
            if (audioRef.current === audio) audio.pause();
            return;
          }
          clearWaitingTimer();
          seekingLineRef.current = false;
          setLoading(false);
          startRafRef.current();
        }).catch((err: unknown) => {
          if (token !== sentenceTokenRef.current || audioRef.current !== audio) return;
          const name = err instanceof Error ? err.name : "";
          if (name === "AbortError") return;
          if (name === "NotAllowedError") {
            setError("请点击播放按钮开始收听");
            finishPlayback();
            return;
          }
          activateTtsFallback(true, clampedIdx);
        });
      }
    },
    [activateTtsFallback, clearLoopGapTimer, clearWaitingTimer, finishPlayback, preloadSentence, setActiveLine],
  );
  playSentenceFileRef.current = playSentenceFile;

  const resumeAudio = useCallback(
    (seekTo?: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (sentenceModeRef.current) {
        const u = unitRef.current;
        if (!u || !u.lines.length) return;
        const idx =
          seekTo !== undefined && Number.isFinite(seekTo)
            ? Math.max(0, findLineIndex(u.lines, seekTo))
            : sentenceIdxRef.current >= 0
              ? sentenceIdxRef.current
              : Math.max(0, activeLineRef.current);
        const line = u.lines[idx];
        const offset =
          seekTo !== undefined && Number.isFinite(seekTo)
            ? Math.max(0, seekTo - line.t)
            : audio.dataset.url === sentenceUrl(u, idx) && !audio.ended
              ? Math.max(0, audio.currentTime)
              : 0;
        playSentenceFileRef.current(idx, offset);
        return;
      }
      // Upgrade preload once playback starts so single-line repeats seek straight from buffer.
      if (audio.preload !== "auto") {
        audio.preload = "auto";
      }
      if (seekTo !== undefined && Number.isFinite(seekTo)) {
        const target = Math.max(0, seekTo);
        if (Math.abs(audio.currentTime - target) > 0.04) {
          try {
            audio.currentTime = target;
          } catch {
            pendingSeekRef.current = target;
          }
        }
        lastUiTimeRef.current = target;
        setCurrentTime(target);
      }
      audio.playbackRate = rateRef.current;
      const p = audio.play();
      if (p) {
        p.then(() => {
          if (!playingRef.current || audioRef.current !== audio) {
            audio.pause();
            return;
          }
          clearWaitingTimer();
          seekingLineRef.current = false;
          setLoading(false);
          startRafRef.current();
        }).catch((err: unknown) => {
          if (audioRef.current !== audio) return;
          const name = err instanceof Error ? err.name : "";
          if (name === "AbortError") return;
          if (name === "NotAllowedError") {
            setError("请点击播放按钮开始收听");
            finishPlayback();
            return;
          }
          // Try next CDN URL or fall back to Web Speech TTS.
          if (urlIdxRef.current + 1 < urlsRef.current.length) {
            urlIdxRef.current += 1;
            setLoading(true);
            audio.src = urlsRef.current[urlIdxRef.current];
            audio.load();
            resumeAudio(seekTo);
          } else {
            const lines = unitRef.current?.lines ?? [];
            const idx = seekTo !== undefined ? Math.max(0, findLineIndex(lines, seekTo)) : Math.max(0, activeLineRef.current);
            activateTtsFallback(true, idx);
          }
        });
      }
    },
    [activateTtsFallback, clearWaitingTimer, finishPlayback],
  );

  const playDecodedLineRef = useRef<
    (idx: number, mode: "once" | "loop", decoded: DecodedLessonAudio) => boolean
  >(() => false);

  const playDecodedLine = useCallback(
    (idx: number, mode: "once" | "loop", decoded: DecodedLessonAudio): boolean => {
      const u = unitRef.current;
      const line = u?.lines[idx];
      if (!u || !line) return false;

      const ctx = ensureAudioContextRunning();
      if (!ctx) return false;

      const bound = decoded.bounds[idx] ?? {
        start: Math.max(0, line.t),
        end: Math.min(decoded.buffer.duration, line.end > line.t ? line.end : line.t + 1),
      };
      const rawDur = Math.max(0.05, Math.min(decoded.buffer.duration - bound.start, bound.end - bound.start));
      if (!Number.isFinite(rawDur) || rawDur <= 0.02) return false;

      // Silence HTML5 audio when playing a sample-accurate Web Audio slice.
      audioRef.current?.pause();
      clearWaitingTimer();
      stopBufferPlayback();
      seekingLineRef.current = false;
      setLoading(false);
      setError(null);

      const token = bufferTokenRef.current;
      const rateNow = rateRef.current;
      const playDur = rawDur / rateNow;
      const now = ctx.currentTime;

      const source = ctx.createBufferSource();
      source.buffer = decoded.buffer;
      source.playbackRate.value = rateNow;

      const gain = ctx.createGain();
      const fadeIn = Math.min(FADE_IN_SEC, playDur * 0.2);
      const fadeOut = Math.min(FADE_OUT_SEC, playDur * 0.25);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(1, now + fadeIn);
      gain.gain.setValueAtTime(1, Math.max(now + fadeIn, now + playDur - fadeOut));
      gain.gain.linearRampToValueAtTime(0.0001, now + playDur);

      source.connect(gain);
      gain.connect(getAudioOutputNode(ctx));

      bufferSourceRef.current = source;
      bufferGainRef.current = gain;
      bufferStartRef.current = {
        idx,
        ctxTime: now,
        offset: bound.start,
        end: bound.start + rawDur,
        rate: rateNow,
      };

      lastUiTimeRef.current = bound.start;
      setCurrentTime(bound.start);
      setActiveLine(idx);

      source.onended = () => {
        if (token !== bufferTokenRef.current || !playingRef.current) return;
        bufferSourceRef.current = null;
        bufferGainRef.current = null;
        bufferStartRef.current = null;

        const curMode = loopModeRef.current;
        const stillLooping = curMode === "line" && lockedLineRef.current === idx;

        if (shadowingRef.current) {
          stopRaf();
          shadowedLineRef.current = idx;
          startShadowPause(line, () => {
            shadowedLineRef.current = -1;
            if (loopModeRef.current === "line" && lockedLineRef.current === idx) {
              playDecodedLineRef.current(idx, "loop", decoded);
            } else {
              finishSingleLine(idx, line, bound.start);
            }
          });
          return;
        }

        if (stillLooping || (mode === "loop" && curMode === "line" && lockedLineRef.current === idx)) {
          lastUiTimeRef.current = bound.start;
          setCurrentTime(bound.start);
          clearLoopGapTimer();
          loopGapTimerRef.current = window.setTimeout(() => {
            loopGapTimerRef.current = null;
            if (token !== bufferTokenRef.current || !playingRef.current) return;
            if (loopModeRef.current === "line" && lockedLineRef.current === idx) {
              playDecodedLineRef.current(idx, "loop", decoded);
            } else {
              finishSingleLine(idx, line, bound.start);
            }
          }, LOOP_GAP_MS);
          return;
        }

        finishSingleLine(idx, line, bound.start);
      };

      source.start(now, bound.start, rawDur);
      startRafRef.current();
      return true;
    },
    [clearLoopGapTimer, clearWaitingTimer, finishSingleLine, setActiveLine, startShadowPause, stopBufferPlayback, stopRaf],
  );
  playDecodedLineRef.current = playDecodedLine;

  const handleTimeTick = useCallback(
    (forceUi = false) => {
      // While playing a sample-accurate Web Audio slice, advance UI smoothly from AudioContext clock.
      const bs = bufferStartRef.current;
      if (bs && bufferSourceRef.current) {
        const ctx = ensureAudioContextRunning();
        if (ctx) {
          const t = Math.min(bs.end, bs.offset + Math.max(0, ctx.currentTime - bs.ctxTime) * bs.rate);
          if (forceUi || Math.abs(t - lastUiTimeRef.current) >= 0.025) {
            lastUiTimeRef.current = t;
            setCurrentTime(t);
          }
          setActiveLine(bs.idx);
        }
        return;
      }

      const audio = audioRef.current;
      const u = unitRef.current;
      if (!audio || !u) return;
      const lines = u.lines;

      // Per-sentence local MP3 mode: UI clock maps cleanly to the unit's virtual timeline.
      if (sentenceModeRef.current) {
        const sIdx = sentenceIdxRef.current;
        const line = sIdx >= 0 && sIdx < lines.length ? lines[sIdx] : undefined;
        if (line) {
          const lineDur = line.end > line.t ? line.end - line.t : 0;
          const localT = lineDur > 0 ? Math.min(lineDur, Math.max(0, audio.currentTime)) : Math.max(0, audio.currentTime);
          const vt = line.t + localT;
          if (forceUi || Math.abs(vt - lastUiTimeRef.current) >= 0.025) {
            lastUiTimeRef.current = vt;
            setCurrentTime(vt);
          }
          setActiveLine(sIdx);
        }
        return;
      }

      const t = audio.currentTime;

      if (forceUi || Math.abs(t - lastUiTimeRef.current) >= 0.03) {
        lastUiTimeRef.current = t;
        setCurrentTime(t);
      }

      if (!lines.length || shadowTimerRef.current !== null) return;

      const idx = findLineIndex(lines, t);
      const mode = loopModeRef.current;

      const stopMargin = Math.max(LINE_EPSILON, rateRef.current * 0.05);

      // In single-line loop mode, enforce boundary on the locked line seamlessly.
      if (playingRef.current && mode === "line") {
        const lockIdx = lockedLineRef.current >= 0 && lockedLineRef.current < lines.length ? lockedLineRef.current : Math.max(0, idx);
        lockedLineRef.current = lockIdx;
        const target = lines[lockIdx];
        if (target && target.end > target.t && t >= target.end - stopMargin) {
          if (shadowingRef.current) {
            stopRaf();
            audio.pause();
            shadowedLineRef.current = lockIdx;
            setActiveLine(lockIdx);
            startShadowPause(target, () => {
              shadowedLineRef.current = -1;
              seekingLineRef.current = true;
              resumeAudio(target.t);
            });
          } else {
            seekingLineRef.current = true;
            audio.currentTime = target.t;
            lastUiTimeRef.current = target.t;
            setCurrentTime(target.t);
            setActiveLine(lockIdx);
          }
          return;
        }
        setActiveLine(lockIdx);
        return;
      }

      // Single-sentence once mode: stop cleanly at line end and park at line start (never bleed into next line).
      if (playingRef.current && singleStopRef.current !== null) {
        const singleIdx = singleStopRef.current;
        const target = lines[singleIdx];
        if (!target) {
          singleStopRef.current = null;
          setSingleLineIdx(null);
        } else {
          if (target.end > target.t && t >= target.end - stopMargin) {
            if (shadowingRef.current && shadowedLineRef.current !== singleIdx) {
              stopRaf();
              audio.pause();
              shadowedLineRef.current = singleIdx;
              setActiveLine(singleIdx);
              startShadowPause(target, () => {
                finishSingleLine(singleIdx, target);
              });
            } else {
              finishSingleLine(singleIdx, target);
            }
            return;
          }
          setActiveLine(singleIdx);
          return;
        }
      }

      // Shadowing pause at the end of the current line (loopMode === "off" | "lesson").
      if (playingRef.current && shadowingRef.current) {
        const curIdx = activeLineRef.current >= 0 ? activeLineRef.current : idx;
        if (curIdx >= 0 && curIdx < lines.length && shadowedLineRef.current !== curIdx) {
          const curLine = lines[curIdx];
          if (curLine.end > curLine.t && t >= curLine.end - stopMargin) {
            stopRaf();
            audio.pause();
            shadowedLineRef.current = curIdx;
            setActiveLine(curIdx);
            startShadowPause(curLine, () => {
              if (curIdx + 1 < lines.length) {
                const nextLine = lines[curIdx + 1];
                setActiveLine(curIdx + 1);
                resumeAudio(nextLine.t);
              } else {
                onCompleteRef.current?.();
                if (loopModeRef.current === "lesson") {
                  shadowedLineRef.current = -1;
                  const startAt = lines[0]?.t ?? 0;
                  setActiveLine(lines.length ? 0 : -1);
                  resumeAudio(startAt);
                } else {
                  finishPlayback();
                }
              }
            });
            return;
          }
        }
      }

      if (idx !== activeLineRef.current) {
        setActiveLine(idx);
      }
    },
    [finishPlayback, finishSingleLine, resumeAudio, setActiveLine, startShadowPause, stopRaf],
  );

  const startRaf = useCallback(() => {
    stopRaf();
    if (typeof requestAnimationFrame !== "function") return;
    const step = () => {
      if (!playingRef.current || fallbackTtsRef.current || shadowTimerRef.current !== null) {
        rafRef.current = null;
        return;
      }
      handleTimeTick(false);
      if (playingRef.current && !fallbackTtsRef.current && shadowTimerRef.current === null) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, [handleTimeTick, stopRaf]);
  startRafRef.current = startRaf;

  // Initialize / tear down HTMLAudioElement when unit changes.
  useEffect(() => {
    stopRaf();
    stopBufferPlayback();
    clearShadowTimer();
    clearWaitingTimer();
    ttsTokenRef.current++;
    cancelSpeech();
    playingRef.current = false;
    fallbackTtsRef.current = false;
    activeLineRef.current = -1;
    lockedLineRef.current = -1;
    singleStopRef.current = null;
    shadowedLineRef.current = -1;
    pendingSeekRef.current = null;
    lastUiTimeRef.current = -1;
    seekingLineRef.current = false;
    const unitKey = unit ? `${unit.id}|${unit.audio ?? ""}` : "";
    const isSentenceMode = Boolean(unit?.sentenceAudio && unit.lines.length > 0);
    sentenceModeRef.current = isSentenceMode;
    sentenceIdxRef.current = -1;
    sentenceTokenRef.current++;
    decodedKeyRef.current = unitKey;
    decodedRef.current = !isSentenceMode && unitKey ? getCachedLessonAudio(unitKey) : null;

    setPlaying(false);
    setLoading(false);
    setError(null);
    setFallbackTts(false);
    setCurrentTime(0);
    setActiveLineIdx(-1);
    setLoopLineIdx(null);
    setSingleLineIdx(null);
    setShadowCountdown(0);
    duck(false);

    if (!unit) {
      setDuration(0);
      audioRef.current = null;
      urlsRef.current = [];
      urlIdxRef.current = 0;
      return;
    }

    const fallbackDur = unit.duration || (unit.lines.length ? unit.lines[unit.lines.length - 1].end : 0);
    setDuration(fallbackDur);

    const urls = unit.audio ? lessonAudioUrls(unit.audio) : [];
    urlsRef.current = urls;
    urlIdxRef.current = 0;

    if ((!isSentenceMode && !urls.length) || typeof Audio === "undefined") {
      audioRef.current = null;
      fallbackTtsRef.current = true;
      setFallbackTts(true);
      return;
    }

    const audio = new Audio();
    audio.preload = "auto";
    audio.playbackRate = rateRef.current;
    audioRef.current = audio;

    const onLoadedMetadata = () => {
      if (!sentenceModeRef.current && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      if (pendingSeekRef.current !== null) {
        const target = pendingSeekRef.current;
        pendingSeekRef.current = null;
        try {
          audio.currentTime = target;
        } catch {
          /* ignore */
        }
      }
    };

    const onCanPlay = () => {
      clearWaitingTimer();
      seekingLineRef.current = false;
      setLoading(false);
    };

    const onWaiting = () => {
      if (!playingRef.current) return;
      clearWaitingTimer();
      const delay = seekingLineRef.current ? 220 : 120;
      waitingTimerRef.current = window.setTimeout(() => {
        if (playingRef.current) setLoading(true);
      }, delay);
    };

    const onPlaying = () => {
      clearWaitingTimer();
      seekingLineRef.current = false;
      setLoading(false);
      setError(null);
    };

    const onTimeUpdate = () => {
      handleTimeTick(true);
    };

    const onEnded = () => {
      if (!playingRef.current) return;
      const lines = unitRef.current?.lines ?? [];
      const mode = loopModeRef.current;

      // Per-sentence MP3 mode: exact file EOF, zero bleed, natural pause between loops/lines.
      if (sentenceModeRef.current && lines.length) {
        const curIdx = clamp(sentenceIdxRef.current >= 0 ? sentenceIdxRef.current : activeLineRef.current, 0, lines.length - 1);
        const curLine = lines[curIdx];
        const myToken = sentenceTokenRef.current;

        if (mode === "line") {
          const lockIdx = clamp(lockedLineRef.current >= 0 ? lockedLineRef.current : curIdx, 0, lines.length - 1);
          const lockLine = lines[lockIdx];
          if (shadowingRef.current) {
            stopRaf();
            shadowedLineRef.current = lockIdx;
            startShadowPause(lockLine, () => {
              shadowedLineRef.current = -1;
              playSentenceFileRef.current(lockIdx, 0);
            });
          } else {
            lastUiTimeRef.current = lockLine.t;
            setCurrentTime(lockLine.t);
            clearLoopGapTimer();
            loopGapTimerRef.current = window.setTimeout(() => {
              loopGapTimerRef.current = null;
              if (myToken !== sentenceTokenRef.current || !playingRef.current) return;
              if (loopModeRef.current === "line" && lockedLineRef.current === lockIdx) {
                playSentenceFileRef.current(lockIdx, 0);
              } else {
                finishSingleLine(lockIdx, lockLine, lockLine.t);
              }
            }, LOOP_GAP_MS);
          }
          return;
        }

        if (singleStopRef.current !== null) {
          const singleIdx = clamp(singleStopRef.current, 0, lines.length - 1);
          const singleLine = lines[singleIdx];
          if (shadowingRef.current && shadowedLineRef.current !== singleIdx) {
            stopRaf();
            shadowedLineRef.current = singleIdx;
            setActiveLine(singleIdx);
            startShadowPause(singleLine, () => {
              finishSingleLine(singleIdx, singleLine, singleLine.t);
            });
          } else {
            finishSingleLine(singleIdx, singleLine, singleLine.t);
          }
          return;
        }

        const advanceContinuous = () => {
          if (myToken !== sentenceTokenRef.current || !playingRef.current) return;
          if (curIdx + 1 < lines.length) {
            clearLoopGapTimer();
            loopGapTimerRef.current = window.setTimeout(() => {
              loopGapTimerRef.current = null;
              if (myToken !== sentenceTokenRef.current || !playingRef.current) return;
              playSentenceFileRef.current(curIdx + 1, 0);
            }, SENTENCE_GAP_MS);
            return;
          }
          onCompleteRef.current?.();
          if (loopModeRef.current === "lesson") {
            shadowedLineRef.current = -1;
            clearLoopGapTimer();
            loopGapTimerRef.current = window.setTimeout(() => {
              loopGapTimerRef.current = null;
              if (myToken !== sentenceTokenRef.current || !playingRef.current) return;
              playSentenceFileRef.current(0, 0);
            }, SENTENCE_GAP_MS);
          } else {
            finishPlayback();
          }
        };

        if (shadowingRef.current) {
          stopRaf();
          shadowedLineRef.current = curIdx;
          startShadowPause(curLine, () => {
            shadowedLineRef.current = -1;
            advanceContinuous();
          });
        } else {
          advanceContinuous();
        }
        return;
      }

      if (mode === "line" && lines.length) {
        const lockIdx = clamp(lockedLineRef.current >= 0 ? lockedLineRef.current : activeLineRef.current, 0, lines.length - 1);
        const line = lines[lockIdx];
        if (shadowingRef.current) {
          stopRaf();
          shadowedLineRef.current = lockIdx;
          startShadowPause(line, () => {
            shadowedLineRef.current = -1;
            seekingLineRef.current = true;
            resumeAudio(line.t);
          });
        } else {
          seekingLineRef.current = true;
          resumeAudio(line.t);
        }
        return;
      }

      // Single-sentence once mode ended at EOF (last sentence): park cleanly at line start, do NOT count as full lesson listen.
      if (singleStopRef.current !== null && lines.length) {
        const singleIdx = clamp(singleStopRef.current, 0, lines.length - 1);
        const line = lines[singleIdx];
        if (shadowingRef.current && shadowedLineRef.current !== singleIdx) {
          stopRaf();
          shadowedLineRef.current = singleIdx;
          setActiveLine(singleIdx);
          startShadowPause(line, () => {
            finishSingleLine(singleIdx, line);
          });
        } else {
          finishSingleLine(singleIdx, line);
        }
        return;
      }

      if (shadowingRef.current && lines.length) {
        const lastIdx = lines.length - 1;
        if (shadowedLineRef.current !== lastIdx) {
          stopRaf();
          shadowedLineRef.current = lastIdx;
          setActiveLine(lastIdx);
          startShadowPause(lines[lastIdx], () => {
            onCompleteRef.current?.();
            if (loopModeRef.current === "lesson") {
              shadowedLineRef.current = -1;
              setActiveLine(0);
              resumeAudio(lines[0].t);
            } else {
              finishPlayback();
            }
          });
          return;
        }
      }

      onCompleteRef.current?.();
      if (mode === "lesson") {
        shadowedLineRef.current = -1;
        const startAt = lines[0]?.t ?? 0;
        setActiveLine(lines.length ? 0 : -1);
        resumeAudio(startAt);
      } else {
        finishPlayback();
      }
    };

    const onError = () => {
      if (sentenceModeRef.current) {
        if (playingRef.current) {
          activateTtsFallback(true, Math.max(0, sentenceIdxRef.current));
        }
        return;
      }
      if (urlIdxRef.current + 1 < urlsRef.current.length) {
        urlIdxRef.current += 1;
        const wasPlaying = playingRef.current;
        if (wasPlaying) setLoading(true);
        audio.src = urlsRef.current[urlIdxRef.current];
        audio.load();
        if (wasPlaying) resumeAudio(pendingSeekRef.current ?? audio.currentTime);
      } else {
        activateTtsFallback(playingRef.current);
      }
    };

    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("durationchange", onLoadedMetadata);
    audio.addEventListener("canplay", onCanPlay);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    if (isSentenceMode) {
      const firstUrl = sentenceUrl(unit, 0);
      bindElementVolume(audio, firstUrl);
      audio.dataset.url = firstUrl;
      audio.src = firstUrl;
      sentenceIdxRef.current = 0;
    } else {
      bindElementVolume(audio, urls[0]);
      audio.src = urls[0];
    }

    return () => {
      stopRaf();
      stopBufferPlayback();
      clearShadowTimer();
      clearWaitingTimer();
      clearLoopGapTimer();
      sentenceTokenRef.current++;
      ttsTokenRef.current++;
      cancelSpeech();
      playingRef.current = false;
      duck(false);
      audio.pause();
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("durationchange", onLoadedMetadata);
      audio.removeEventListener("canplay", onCanPlay);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.removeAttribute("src");
      audio.load();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [unit?.id, unit?.audio, unit?.sentenceAudio, activateTtsFallback, clearLoopGapTimer, clearShadowTimer, clearWaitingTimer, finishPlayback, finishSingleLine, handleTimeTick, resumeAudio, setActiveLine, startShadowPause, stopBufferPlayback, stopRaf]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    finishPlayback();
    shadowedLineRef.current = -1;
    lockedLineRef.current = -1;
    sentenceIdxRef.current = -1;
    if (loopModeRef.current === "line") setLoopLineIdx(null);
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
    lastUiTimeRef.current = 0;
    setCurrentTime(0);
    setActiveLine(-1);
  }, [finishPlayback, setActiveLine]);

  const pause = useCallback(() => {
    stopRaf();
    stopBufferPlayback();
    clearShadowTimer();
    clearWaitingTimer();
    clearLoopGapTimer();
    sentenceTokenRef.current++;
    ttsTokenRef.current++;
    cancelSpeech();
    audioRef.current?.pause();
    playingRef.current = false;
    setPlaying(false);
    setLoading(false);
    duck(false);
  }, [clearLoopGapTimer, clearShadowTimer, clearWaitingTimer, stopBufferPlayback, stopRaf]);

  const warmDecodedBuffer = useCallback((u: LessonUnit) => {
    const unitKey = `${u.id}|${u.audio ?? ""}`;
    if (decodedRef.current && decodedKeyRef.current === unitKey) return;
    if (!urlsRef.current.length) return;
    void loadDecodedLessonAudio(unitKey, urlsRef.current, u.lines).then((res) => {
      if (res && decodedKeyRef.current === unitKey) {
        decodedRef.current = res;
      }
    });
  }, []);

  const togglePlay = useCallback(() => {
    const u = unitRef.current;
    if (!u) return;
    if (playingRef.current) {
      pause();
      return;
    }

    stopAudio();
    setError(null);
    duck(true);
    playingRef.current = true;
    setPlaying(true);

    if (fallbackTtsRef.current || !audioRef.current) {
      const idx = loopModeRef.current === "line" && lockedLineRef.current >= 0
        ? lockedLineRef.current
        : Math.max(0, activeLineRef.current);
      speakLineTts(idx);
      return;
    }

    const audio = audioRef.current;
    if (sentenceModeRef.current && u.lines.length) {
      const targetIdx =
        loopModeRef.current === "line" && lockedLineRef.current >= 0
          ? clamp(lockedLineRef.current, 0, u.lines.length - 1)
          : clamp(sentenceIdxRef.current >= 0 ? sentenceIdxRef.current : Math.max(0, activeLineRef.current), 0, u.lines.length - 1);
      if (loopModeRef.current === "line") {
        lockedLineRef.current = targetIdx;
        setLoopLineIdx(targetIdx);
      }
      const sameUrl = audio.dataset.url === sentenceUrl(u, targetIdx);
      const offset = sameUrl && !audio.ended ? Math.max(0, audio.currentTime) : 0;
      playSentenceFile(targetIdx, offset);
      return;
    }

    if (loopModeRef.current === "line" && u.lines.length) {
      const lockIdx = clamp(lockedLineRef.current >= 0 ? lockedLineRef.current : Math.max(0, activeLineRef.current), 0, u.lines.length - 1);
      lockedLineRef.current = lockIdx;
      setLoopLineIdx(lockIdx);
      const cached = decodedRef.current;
      if (cached && cached.bounds.length === u.lines.length) {
        if (playDecodedLine(lockIdx, "loop", cached)) return;
      }
      warmDecodedBuffer(u);
      const line = u.lines[lockIdx];
      const outOfBounds = audio.currentTime < line.t - 0.1 || (line.end > line.t && audio.currentTime >= line.end - LINE_EPSILON);
      if (audio.readyState < 2) setLoading(true);
      resumeAudio(outOfBounds ? line.t : undefined);
      return;
    }

    // Pre-decode lesson PCM in the background so future single-sentence clicks cut cleanly with 0ms lag.
    warmDecodedBuffer(u);

    if (audio.ended) {
      shadowedLineRef.current = -1;
      singleStopRef.current = null;
      setSingleLineIdx(null);
      resumeAudio(0);
    } else {
      if (audio.readyState < 2) setLoading(true);
      resumeAudio();
    }
  }, [pause, playDecodedLine, playSentenceFile, resumeAudio, speakLineTts, warmDecodedBuffer]);

  const playLine = useCallback(
    (idx: number, mode: "once" | "loop" | "continuous" = "once") => {
      const u = unitRef.current;
      if (!u || !u.lines.length) return;
      const clampedIdx = clamp(Math.round(idx), 0, u.lines.length - 1);
      const line = u.lines[clampedIdx];

      stopRaf();
      stopBufferPlayback();
      clearShadowTimer();
      clearWaitingTimer();
      shadowedLineRef.current = -1;
      lockedLineRef.current = clampedIdx;
      setActiveLine(clampedIdx);
      setError(null);

      const effectiveMode: "once" | "loop" | "continuous" =
        mode === "loop"
          ? "loop"
          : loopModeRef.current === "line" && mode !== "continuous"
            ? "loop"
            : mode;

      if (effectiveMode === "loop") {
        loopModeRef.current = "line";
        setLoopModeState("line");
        setLoopLineIdx(clampedIdx);
        singleStopRef.current = null;
        setSingleLineIdx(null);
      } else if (effectiveMode === "once") {
        singleStopRef.current = clampedIdx;
        setSingleLineIdx(clampedIdx);
      } else {
        singleStopRef.current = null;
        setSingleLineIdx(null);
      }

      stopAudio();
      duck(true);
      playingRef.current = true;
      setPlaying(true);

      if (fallbackTtsRef.current || !audioRef.current) {
        speakLineTts(clampedIdx);
        return;
      }

      // Per-sentence local MP3 mode: exact file boundaries, instant start, zero slicing bleed.
      if (sentenceModeRef.current) {
        playSentenceFile(clampedIdx, 0);
        return;
      }

      // Single-sentence once/loop: use sample-accurate, silence-trimmed Web Audio playback.
      if (effectiveMode === "once" || effectiveMode === "loop") {
        const unitKey = `${u.id}|${u.audio ?? ""}`;
        const cached =
          decodedRef.current && decodedKeyRef.current === unitKey
            ? decodedRef.current
            : getCachedLessonAudio(unitKey);
        if (cached && cached.bounds.length === u.lines.length) {
          decodedRef.current = cached;
          if (playDecodedLine(clampedIdx, effectiveMode, cached)) return;
        }

        // Decode once into memory (first click on this lesson), then play with zero bleed.
        const myToken = bufferTokenRef.current;
        audioRef.current.pause();
        setLoading(true);
        ensureAudioContextRunning();
        void loadDecodedLessonAudio(unitKey, urlsRef.current, u.lines).then((res) => {
          if (res && decodedKeyRef.current === unitKey) {
            decodedRef.current = res;
          }
          if (myToken !== bufferTokenRef.current || !playingRef.current) return;
          if (res && res.bounds.length === u.lines.length) {
            if (playDecodedLine(clampedIdx, effectiveMode, res)) return;
          }
          // Network/CORS/decode fallback: use HTMLAudioElement directly.
          seekingLineRef.current = true;
          resumeAudio(line.t);
        });
        return;
      }

      warmDecodedBuffer(u);
      const startAt =
        decodedRef.current && decodedRef.current.bounds[clampedIdx]
          ? decodedRef.current.bounds[clampedIdx].start
          : line.t;
      seekingLineRef.current = true;
      if (audioRef.current.readyState < 2) setLoading(true);
      resumeAudio(startAt);
    },
    [
      clearShadowTimer,
      clearWaitingTimer,
      playDecodedLine,
      playSentenceFile,
      resumeAudio,
      setActiveLine,
      speakLineTts,
      stopBufferPlayback,
      stopRaf,
      warmDecodedBuffer,
    ],
  );

  const toggleLineLoop = useCallback(
    (idx: number) => {
      const u = unitRef.current;
      if (!u || !u.lines.length) return;
      const clampedIdx = clamp(Math.round(idx), 0, u.lines.length - 1);
      const isLoopingThis = loopModeRef.current === "line" && lockedLineRef.current === clampedIdx;

      if (isLoopingThis) {
        // Turn off repeat cleanly: finish the current sentence once instead of abruptly cutting mid-word.
        loopModeRef.current = "off";
        setLoopModeState("off");
        setLoopLineIdx(null);
        if (playingRef.current) {
          singleStopRef.current = clampedIdx;
          setSingleLineIdx(clampedIdx);
        }
        return;
      }

      playLine(clampedIdx, "loop");
    },
    [playLine],
  );

  const prevLine = useCallback(() => {
    const u = unitRef.current;
    if (!u || !u.lines.length) return;
    const target = activeLineRef.current <= 0 ? 0 : activeLineRef.current - 1;
    playLine(target, loopModeRef.current === "line" ? "loop" : "continuous");
  }, [playLine]);

  const nextLine = useCallback(() => {
    const u = unitRef.current;
    if (!u || !u.lines.length) return;
    const target = activeLineRef.current < 0 ? 0 : Math.min(u.lines.length - 1, activeLineRef.current + 1);
    playLine(target, loopModeRef.current === "line" ? "loop" : "continuous");
  }, [playLine]);

  const seek = useCallback(
    (sec: number) => {
      const u = unitRef.current;
      if (!u) return;
      const maxDur = duration || u.duration || 0;
      const target = clamp(sec, 0, maxDur > 0 ? maxDur : Math.max(0, sec));
      stopBufferPlayback();
      clearShadowTimer();
      shadowedLineRef.current = -1;
      singleStopRef.current = null;
      setSingleLineIdx(null);

      const idx = findLineIndex(u.lines, target);
      if (idx >= 0) {
        lockedLineRef.current = idx;
        if (loopModeRef.current === "line") setLoopLineIdx(idx);
      }
      setActiveLine(idx);
      lastUiTimeRef.current = target;
      setCurrentTime(target);

      if (fallbackTtsRef.current || !audioRef.current) {
        if (playingRef.current && u.lines.length) {
          speakLineTts(Math.max(0, idx));
        }
        return;
      }

      const audio = audioRef.current;
      if (sentenceModeRef.current && u.lines.length) {
        const targetIdx = idx >= 0 ? idx : 0;
        const line = u.lines[targetIdx];
        const localOffset = Math.max(0, target - line.t);
        sentenceIdxRef.current = targetIdx;
        if (playingRef.current) {
          playSentenceFile(targetIdx, localOffset);
        } else {
          const url = sentenceUrl(u, targetIdx);
          if (audio.dataset.url !== url) {
            audio.dataset.url = url;
            audio.src = url;
            pendingSeekRef.current = localOffset > 0.04 ? localOffset : null;
          } else {
            try {
              audio.currentTime = localOffset;
            } catch {
              pendingSeekRef.current = localOffset;
            }
          }
        }
        return;
      }

      try {
        audio.currentTime = target;
      } catch {
        pendingSeekRef.current = target;
      }
      if (playingRef.current && audio.paused) {
        resumeAudio(target);
      }
    },
    [clearShadowTimer, duration, playSentenceFile, resumeAudio, setActiveLine, speakLineTts, stopBufferPlayback],
  );

  const setRate = useCallback(
    (r: number) => {
      const clamped = clamp(Math.round(r * 100) / 100, 0.5, 2);
      rateRef.current = clamped;
      setRateState(clamped);
      if (audioRef.current) {
        audioRef.current.playbackRate = clamped;
      }
      const src = bufferSourceRef.current;
      const gain = bufferGainRef.current;
      const bs = bufferStartRef.current;
      if (src && gain && bs) {
        const ctx = ensureAudioContextRunning();
        if (ctx) {
          const now = ctx.currentTime;
          const pos = clamp(bs.offset + Math.max(0, now - bs.ctxTime) * bs.rate, bs.offset, bs.end - 0.02);
          src.playbackRate.setValueAtTime(clamped, now);
          const remPlay = Math.max(0.02, (bs.end - pos) / clamped);
          const fadeOut = Math.min(FADE_OUT_SEC, remPlay * 0.25);
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
          gain.gain.setValueAtTime(1, Math.max(now + 0.004, now + remPlay - fadeOut));
          gain.gain.linearRampToValueAtTime(0.0001, now + remPlay);
          bufferStartRef.current = { idx: bs.idx, ctxTime: now, offset: pos, end: bs.end, rate: clamped };
        }
      }
      if (fallbackTtsRef.current && playingRef.current && shadowTimerRef.current === null && activeLineRef.current >= 0) {
        speakLineTts(activeLineRef.current);
      }
    },
    [speakLineTts],
  );

  const setLoopMode = useCallback((m: LoopMode) => {
    loopModeRef.current = m;
    setLoopModeState(m);
    if (m === "line") {
      const lockIdx = Math.max(0, activeLineRef.current);
      lockedLineRef.current = lockIdx;
      setLoopLineIdx(unitRef.current?.lines.length ? lockIdx : null);
      singleStopRef.current = null;
      setSingleLineIdx(null);
    } else {
      setLoopLineIdx(null);
    }
  }, []);

  const setShadowing = useCallback(
    (on: boolean) => {
      shadowingRef.current = on;
      setShadowingState(on);
      if (!on && shadowTimerRef.current !== null) {
        const action = shadowActionRef.current;
        clearShadowTimer();
        if (playingRef.current && action) action();
      }
    },
    [clearShadowTimer],
  );

  return {
    playing,
    loading,
    error,
    fallbackTts,
    currentTime,
    duration,
    activeLineIdx,
    loopLineIdx,
    singleLineIdx,
    rate,
    loopMode,
    shadowing,
    shadowCountdown,
    togglePlay,
    playLine,
    toggleLineLoop,
    prevLine,
    nextLine,
    seek,
    setRate,
    setLoopMode,
    setShadowing,
    stop,
  };
}
