import type { LessonLine } from "../atlas/types";

export interface SentenceBound {
  start: number;
  end: number;
}

export interface DecodedLessonAudio {
  url: string;
  buffer: AudioBuffer;
  bounds: SentenceBound[];
}

const FRAME_SEC = 0.01; // 10ms RMS analysis frame
const LEAD_IN_FRAMES = 4; // 40ms consonant-safe lead-in before detected onset
const RELEASE_FRAMES = 7; // 70ms release tail after detected offset
const MIN_LINE_FRAMES = 12; // 120ms minimum slice duration
const VALLEY_SEARCH_FRAMES = 45; // ±450ms search window for mid-speech LRC splits
const EOF_EXTEND_FRAMES = 200; // allow extending final sentence up to +2.0s if LRC ended early
const EOF_SILENCE_RUN = 20; // 200ms sustained silence marks end of final sentence
const MAX_CACHE_ENTRIES = 4;

let sharedCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedCtx && sharedCtx.state !== "closed") return sharedCtx;
  const Ctor =
    window.AudioContext ??
    ("webkitAudioContext" in window && typeof window.webkitAudioContext === "function"
      ? (window.webkitAudioContext as typeof AudioContext)
      : undefined);
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function ensureAudioContextRunning(): AudioContext | null {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {
      /* ignore autoplay resume error */
    });
  }
  return ctx;
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Compute silence-trimmed, non-overlapping sentence boundaries directly from
 * the decoded PCM waveform so single-sentence playback and loops never drag
 * audio from neighbouring sentences or chop late/early LRC boundaries.
 */
export function analyzeSentenceBounds(buffer: AudioBuffer, lines: LessonLine[]): SentenceBound[] {
  const n = lines.length;
  if (!n) return [];

  const duration = buffer.duration;
  const sr = buffer.sampleRate;
  const hop = Math.max(1, Math.round(sr * FRAME_SEC));
  const nFrames = Math.floor(buffer.length / hop);

  if (nFrames < 10) {
    return lines.map((l) => {
      const s = clampNum(l.t, 0, Math.max(0, duration - 0.05));
      const e = clampNum(l.end > l.t ? l.end : l.t + 1, s + 0.05, duration);
      return { start: s, end: e };
    });
  }

  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const rms = new Float32Array(nFrames);

  for (let f = 0; f < nFrames; f++) {
    let sum = 0;
    const base = f * hop;
    for (let i = 0; i < hop; i++) {
      const s = ch1 ? 0.5 * (ch0[base + i] + ch1[base + i]) : ch0[base + i];
      sum += s * s;
    }
    rms[f] = Math.sqrt(sum / hop);
  }

  // Adaptive speech detection thresholds from the recording's own dynamics.
  const sorted = Float32Array.from(rms).sort();
  const noiseFloor = sorted[Math.floor(sorted.length * 0.1)] || 1e-6;
  const speechRef = sorted[Math.floor(sorted.length * 0.8)] || 1e-4;
  const speechThresh = Math.max(noiseFloor * 4.5, speechRef * 0.045);

  const smoothEnergy = (f: number): number => {
    let sum = 0;
    let count = 0;
    for (let d = -1; d <= 1; d++) {
      const k = f + d;
      if (k >= 0 && k < nFrames) {
        sum += rms[k];
        count++;
      }
    }
    return count ? sum / count : 0;
  };

  const findQuietValley = (center: number, lo: number, hi: number): number => {
    const a = clampInt(lo, 0, nFrames - 1);
    const b = clampInt(hi, a, nFrames - 1);
    let best = clampInt(center, a, b);
    let bestScore = Infinity;
    for (let f = a; f <= b; f++) {
      const score = smoothEnergy(f) + Math.abs(f - center) * 1e-6;
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  };

  // Step 1: shared split points between every adjacent sentence pair (guarantees zero overlap).
  const splits = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const fRaw = clampInt(Math.round(lines[i].t / FRAME_SEC), 0, nFrames - 1);
    if (i === 0) {
      splits[0] = Math.max(0, fRaw - 5);
    } else {
      const prevEnd = lines[i - 1].end > lines[i - 1].t ? lines[i - 1].end : lines[i].t;
      const curEnd = lines[i].end > lines[i].t ? lines[i].end : lines[i].t + 1;
      const prevMid = Math.round(((lines[i - 1].t + prevEnd) * 0.5) / FRAME_SEC);
      const nextMid = Math.round(((lines[i].t + curEnd) * 0.5) / FRAME_SEC);
      const lo = Math.max(splits[i - 1] + MIN_LINE_FRAMES, prevMid, fRaw - VALLEY_SEARCH_FRAMES);
      const hi = Math.min(nFrames - 1, nextMid, fRaw + VALLEY_SEARCH_FRAMES);
      // Keep quiet LRC splits; snap mid-speech LRC splits to the quietest nearby valley.
      const keepRaw = fRaw >= lo && fRaw <= hi && rms[fRaw] < speechThresh;
      splits[i] = keepRaw ? fRaw : findQuietValley(fRaw, Math.min(lo, hi), Math.max(lo, hi));
    }
  }

  // Allow extending the final sentence if its LRC end timestamp landed mid-speech.
  const lastLine = lines[n - 1];
  const lastRawEnd = clampInt(
    Math.round((lastLine.end > lastLine.t ? lastLine.end : duration) / FRAME_SEC),
    splits[n - 1] + MIN_LINE_FRAMES,
    nFrames - 1,
  );
  let lastSplit = lastRawEnd;
  if (rms[lastRawEnd] >= speechThresh) {
    let quietRun = 0;
    const limit = Math.min(nFrames - 1, lastRawEnd + EOF_EXTEND_FRAMES);
    for (let f = lastRawEnd; f <= limit; f++) {
      if (rms[f] < speechThresh) {
        quietRun++;
        if (quietRun >= EOF_SILENCE_RUN) {
          lastSplit = f - Math.floor(EOF_SILENCE_RUN / 2);
          break;
        }
      } else {
        quietRun = 0;
      }
    }
    if (lastSplit === lastRawEnd) lastSplit = limit;
  }
  splits[n] = lastSplit;

  // Step 2: trim dead air inside each disjoint [splits[i], splits[i + 1]] region.
  return lines.map((line, i) => {
    const sBound = splits[i];
    const eBound = Math.max(sBound + MIN_LINE_FRAMES, splits[i + 1]);

    let onset = -1;
    for (let f = sBound; f <= eBound && f < nFrames; f++) {
      if (rms[f] >= speechThresh) {
        const strong =
          rms[f] >= speechThresh * 1.4 || (f + 1 <= eBound && f + 1 < nFrames && rms[f + 1] >= speechThresh);
        if (strong) {
          onset = f;
          break;
        }
      }
    }

    let offset = -1;
    for (let f = Math.min(eBound, nFrames - 1); f >= sBound; f--) {
      if (rms[f] >= speechThresh) {
        const strong = rms[f] >= speechThresh * 1.4 || (f - 1 >= sBound && rms[f - 1] >= speechThresh);
        if (strong) {
          offset = f;
          break;
        }
      }
    }

    if (onset < 0 || offset < 0 || offset < onset) {
      const s = clampNum(line.t, 0, Math.max(0, duration - 0.05));
      const e = clampNum(line.end > line.t ? line.end : line.t + 1, s + 0.05, duration);
      return { start: s, end: e };
    }

    const trimS = Math.max(sBound, onset - LEAD_IN_FRAMES);
    const trimE = Math.min(eBound, Math.max(trimS + MIN_LINE_FRAMES, offset + RELEASE_FRAMES));
    const start = clampNum(trimS * FRAME_SEC, 0, Math.max(0, duration - 0.05));
    const end = clampNum(trimE * FRAME_SEC, start + 0.05, duration);
    return { start, end };
  });
}

const decodedCache = new Map<string, DecodedLessonAudio>();
const inflightCache = new Map<string, Promise<DecodedLessonAudio | null>>();

function rememberDecoded(key: string, entry: DecodedLessonAudio) {
  if (decodedCache.has(key)) decodedCache.delete(key);
  decodedCache.set(key, entry);
  while (decodedCache.size > MAX_CACHE_ENTRIES) {
    const oldest = decodedCache.keys().next().value;
    if (oldest !== undefined) decodedCache.delete(oldest);
    else break;
  }
}

export function getCachedLessonAudio(unitKey: string): DecodedLessonAudio | null {
  return decodedCache.get(unitKey) ?? null;
}

export async function loadDecodedLessonAudio(
  unitKey: string,
  urls: string[],
  lines: LessonLine[],
): Promise<DecodedLessonAudio | null> {
  const existing = decodedCache.get(unitKey);
  if (existing && existing.bounds.length === lines.length) return existing;

  const inflight = inflightCache.get(unitKey);
  if (inflight) return inflight;

  const task = (async (): Promise<DecodedLessonAudio | null> => {
    const ctx = getAudioContext();
    if (!ctx || !urls.length) return null;

    for (const url of urls) {
      try {
        const resp = await fetch(url, { mode: "cors", credentials: "omit" });
        if (!resp.ok) continue;
        const arr = await resp.arrayBuffer();
        const buffer = await ctx.decodeAudioData(arr);
        const bounds = analyzeSentenceBounds(buffer, lines);
        const entry: DecodedLessonAudio = { url, buffer, bounds };
        rememberDecoded(unitKey, entry);
        return entry;
      } catch {
        // Try next candidate URL; if all fail, caller falls back to HTMLAudioElement.
      }
    }
    return null;
  })().finally(() => {
    inflightCache.delete(unitKey);
  });

  inflightCache.set(unitKey, task);
  return task;
}
