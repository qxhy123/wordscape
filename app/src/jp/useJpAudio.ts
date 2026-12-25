/* 日语工具共享音频播放：顺序播放、重复跟读、倍速、间隔与状态文案。 */
import { useCallback, useEffect, useRef, useState } from "react";
import { bindElementVolume } from "../lib/audioVolume";

export interface JpClip {
  url: string;
  label: string;
  /** 当前播放项的高亮键（卡片／假名格）。 */
  key?: string;
  /** 练习遮罩时由页面自行处理。 */
  meta?: string;
}

export type AudioTone = "idle" | "playing" | "ended" | "error" | "stopped";

export interface AudioStatus {
  text: string;
  tone: AudioTone;
}

export interface PlaySequenceOptions {
  speed?: number;
  repeats?: number;
  /** 同一项重复之间的间隔（毫秒）。 */
  gap?: number;
  /** 多项之间的间隔（毫秒）。 */
  betweenGap?: number;
  playingText?: (clip: JpClip, iteration: number, repeats: number) => string;
  endedText?: (clip: JpClip, repeats: number) => string;
  gapText?: string;
  errorText?: string;
  onClipStart?: (clip: JpClip, iteration: number) => void;
  onStarted?: (clip: JpClip, iteration: number) => void;
  onError?: (clip: JpClip) => void;
}

export interface JpAudioController {
  status: AudioStatus;
  activeKey: string | null;
  play: (clips: JpClip[], options?: PlaySequenceOptions) => Promise<void>;
  stop: (message?: string) => void;
  say: (text: string, tone?: AudioTone) => void;
}

export function useJpAudio(initialText = ""): JpAudioController {
  const [status, setStatus] = useState<AudioStatus>({ text: initialText, tone: "idle" });
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const sleepResolveRef = useRef<(() => void) | null>(null);
  const settleRef = useRef<((ok: boolean) => void) | null>(null);

  const getAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = "none";
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  const abort = useCallback(() => {
    tokenRef.current += 1;
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    const wake = sleepResolveRef.current;
    sleepResolveRef.current = null;
    wake?.();
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        /* 忽略尚未加载元数据时的异常 */
      }
    }
    const settle = settleRef.current;
    settleRef.current = null;
    settle?.(false);
  }, []);

  const say = useCallback((text: string, tone: AudioTone = "idle") => {
    setStatus({ text, tone });
  }, []);

  const stop = useCallback(
    (message?: string) => {
      abort();
      setActiveKey(null);
      if (message) setStatus({ text: message, tone: "stopped" });
      else setStatus((current) => (current.tone === "playing" ? { ...current, tone: "stopped" } : current));
    },
    [abort],
  );

  const play = useCallback(
    async (clips: JpClip[], options: PlaySequenceOptions = {}) => {
      if (!clips.length) return;
      abort();
      const token = tokenRef.current;
      const audio = getAudio();
      const repeats = Math.max(1, options.repeats ?? 1);
      const speed = options.speed ?? 1;
      const gap = options.gap ?? 0;
      const betweenGap = options.betweenGap ?? 0;

      const sleep = (ms: number) =>
        new Promise<void>((resolve) => {
          sleepResolveRef.current = resolve;
          timerRef.current = window.setTimeout(() => {
            timerRef.current = undefined;
            sleepResolveRef.current = null;
            resolve();
          }, ms);
        });

      const playOne = (url: string) =>
        new Promise<boolean>((resolve) => {
          let settled = false;
          const done = (ok: boolean) => {
            if (settled) return;
            settled = true;
            audio.onended = null;
            audio.onerror = null;
            if (settleRef.current === done) settleRef.current = null;
            resolve(ok);
          };
          settleRef.current = done;
          audio.onended = () => done(true);
          audio.onerror = () => done(false);
          audio.src = url;
          bindElementVolume(audio, url);
          audio.playbackRate = speed;
          audio.preservesPitch = true;
          try {
            const started = audio.play();
            if (started && typeof started.then === "function") {
              started.then(
                () => {
                  if (token === tokenRef.current && !options.onStarted) return;
                  if (token === tokenRef.current) options.onStarted?.(activeClip, activeIteration);
                },
                () => done(false),
              );
            }
          } catch {
            done(false);
          }
        });

      let activeClip = clips[0];
      let activeIteration = 1;

      for (let index = 0; index < clips.length; index++) {
        const clip = clips[index];
        activeClip = clip;
        if (token !== tokenRef.current) return;
        for (let iteration = 1; iteration <= repeats; iteration++) {
          if (token !== tokenRef.current) return;
          activeIteration = iteration;
          options.onClipStart?.(clip, iteration);
          setActiveKey(clip.key ?? null);
          setStatus({
            text: options.playingText ? options.playingText(clip, iteration, repeats) : `正在播放：${clip.label}`,
            tone: "playing",
          });
          const ok = await playOne(clip.url);
          if (token !== tokenRef.current) return;
          if (!ok) {
            setActiveKey(null);
            setStatus({ text: options.errorText ?? "读音暂时未能播放，请重试。", tone: "error" });
            options.onError?.(clip);
            return;
          }
          const hasMore = iteration < repeats || index < clips.length - 1;
          if (hasMore) {
            const waitMs = iteration < repeats ? gap : betweenGap;
            if (waitMs > 0) {
              if (options.gapText) setStatus({ text: options.gapText, tone: "playing" });
              await sleep(waitMs);
              if (token !== tokenRef.current) return;
            }
          }
        }
      }
      if (token !== tokenRef.current) return;
      const last = clips[clips.length - 1];
      setActiveKey(null);
      setStatus({
        text: options.endedText ? options.endedText(last, repeats) : `已播放：${last.label}`,
        tone: "ended",
      });
    },
    [abort, getAudio],
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) abort();
    };
    const onPageHide = () => abort();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      abort();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audioRef.current = null;
      }
    };
  }, [abort]);

  return { status, activeKey, play, stop, say };
}
