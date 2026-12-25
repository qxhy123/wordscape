import { ensureAudioContextRunning } from "./audioTrim";

export const AUDIO_VOL_MIN = 0;
export const AUDIO_VOL_MAX = 2;
export const AUDIO_VOL_STEP = 0.05;
export const AUDIO_VOL_DEFAULT = 1;

export function clampAudioVolume(v: number): number {
  if (!Number.isFinite(v)) return AUDIO_VOL_DEFAULT;
  return Math.max(AUDIO_VOL_MIN, Math.min(AUDIO_VOL_MAX, Math.round(v * 100) / 100));
}

function readPersistedVolume(): number {
  try {
    if (typeof localStorage === "undefined") return AUDIO_VOL_DEFAULT;
    const raw = localStorage.getItem("nce-atlas:settings");
    if (!raw) return AUDIO_VOL_DEFAULT;
    const parsed = JSON.parse(raw) as { audioVolume?: unknown };
    return typeof parsed.audioVolume === "number" ? clampAudioVolume(parsed.audioVolume) : AUDIO_VOL_DEFAULT;
  } catch {
    return AUDIO_VOL_DEFAULT;
  }
}

let masterVolume = readPersistedVolume();
let outputCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
const wiredElements = new WeakSet<HTMLAudioElement>();
const nativeFallbackElements = new Set<HTMLAudioElement>();

function isCorsSafeUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("/") || url.startsWith("data:") || url.startsWith("blob:")) return true;
  if (typeof location !== "undefined" && url.startsWith(location.origin)) return true;
  return /^https:\/\/cdn\.jsdelivr\.net\//.test(url);
}

/**
 * Shared master GainNode -> gentle soft-knee limiter -> AudioContext.destination.
 * Allows boosting volume up to 200% without harsh digital clipping.
 */
export function getAudioOutputNode(ctx: AudioContext): AudioNode {
  if (outputCtx !== ctx || !masterGain) {
    outputCtx = ctx;
    const gain = ctx.createGain();
    gain.gain.value = masterVolume;

    if (typeof ctx.createDynamicsCompressor === "function") {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      gain.connect(limiter);
      limiter.connect(ctx.destination);
    } else {
      gain.connect(ctx.destination);
    }
    masterGain = gain;
  }
  return masterGain;
}

export function getMasterAudioVolume(): number {
  return masterVolume;
}

export function setMasterAudioVolume(v: number): void {
  const clamped = clampAudioVolume(v);
  masterVolume = clamped;
  if (masterGain && outputCtx && outputCtx.state !== "closed") {
    try {
      masterGain.gain.setTargetAtTime(clamped, outputCtx.currentTime, 0.015);
    } catch {
      masterGain.gain.value = clamped;
    }
  }
  // Keep any un-wired cross-origin fallback elements in sync (capped natively at 1.0).
  const nativeVol = Math.min(1, clamped);
  for (const el of nativeFallbackElements) {
    if (el.ended) {
      nativeFallbackElements.delete(el);
      continue;
    }
    try {
      el.volume = nativeVol;
    } catch {
      /* ignore */
    }
  }
}

/**
 * Route an HTMLAudioElement through the shared Web Audio gain + soft limiter chain
 * when CORS-safe, enabling live 0%–200% volume control. Falls back to native
 * HTMLAudioElement.volume (0%–100%) if Web Audio or CORS is unavailable.
 */
export function bindElementVolume(audio: HTMLAudioElement, url: string, volume?: number): void {
  if (volume !== undefined) {
    setMasterAudioVolume(volume);
  }
  if (wiredElements.has(audio)) {
    audio.volume = 1;
    ensureAudioContextRunning();
    return;
  }

  const corsSafe = isCorsSafeUrl(url);
  if (corsSafe) {
    const isRemote = /^https?:\/\//.test(url) && !(typeof location !== "undefined" && url.startsWith(location.origin));
    if (isRemote && !audio.crossOrigin) {
      audio.crossOrigin = "anonymous";
    }
    const ctx = ensureAudioContextRunning();
    if (ctx && typeof ctx.createMediaElementSource === "function") {
      try {
        const src = ctx.createMediaElementSource(audio);
        src.connect(getAudioOutputNode(ctx));
        wiredElements.add(audio);
        audio.volume = 1;
        return;
      } catch {
        /* fall through to native element volume */
      }
    }
  }

  try {
    audio.volume = Math.min(1, masterVolume);
    nativeFallbackElements.add(audio);
    audio.addEventListener(
      "ended",
      () => {
        nativeFallbackElements.delete(audio);
      },
      { once: true },
    );
  } catch {
    /* ignore */
  }
}

export function formatVolumePct(v: number): string {
  return `${Math.round(clampAudioVolume(v) * 100)}%`;
}
