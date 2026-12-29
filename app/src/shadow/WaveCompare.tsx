import { AudioWaveform } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import "../styles/shadow-wave.css";
import type { Take } from "./storage";

const BUCKETS = 120;
const URL_CACHE_MAX = 16;
const VIEW_W = 720;
const VIEW_H = 156;
const X0 = 6;
const X1 = 714;
const TRACK_W = X1 - X0;
const BAND_H = 60;
const NATIVE_Y = 10;
const NATIVE_CY = 40;
const MINE_Y = 86;
const MINE_CY = 116;
const TRACK_AMP = 23;
const TICK_STEPS = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];

interface Peaks {
  duration: number;
  peaks: Float32Array;
}

type TrackState =
  | { status: "loading" }
  | { status: "ready"; duration: number; peaks: Float32Array }
  | { status: "error" };

const urlCache = new Map<string, Peaks>();
const blobCache = new WeakMap<Blob, Peaks>();

function ready(p: Peaks): TrackState {
  return { status: "ready", duration: p.duration, peaks: p.peaks };
}

function rememberUrl(url: string, data: Peaks) {
  urlCache.delete(url);
  urlCache.set(url, data);
  while (urlCache.size > URL_CACHE_MAX) {
    const oldest = urlCache.keys().next().value;
    if (oldest === undefined) break;
    urlCache.delete(oldest);
  }
}

function createAnalysisContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    ("webkitAudioContext" in window && typeof window.webkitAudioContext === "function"
      ? (window.webkitAudioContext as typeof AudioContext)
      : undefined);
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/** 解码一次音频并只保留分桶峰值，AudioBuffer 随即释放。 */
async function decodePeaks(ctx: AudioContext, bytes: ArrayBuffer): Promise<Peaks> {
  const buffer = await ctx.decodeAudioData(bytes);
  const { duration, length, numberOfChannels } = buffer;
  if (!Number.isFinite(duration) || duration <= 0 || length <= 0) throw new Error("empty audio");
  const peaks = new Float32Array(BUCKETS);
  const channels = Math.min(numberOfChannels, 2);
  const span = length / BUCKETS;
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < BUCKETS; i++) {
      const start = Math.floor(i * span);
      const end = Math.min(length, Math.max(start + 1, Math.floor((i + 1) * span)));
      let peak = peaks[i];
      for (let j = start; j < end; j++) {
        const v = Math.abs(data[j]);
        if (v > peak) peak = v;
      }
      peaks[i] = peak;
    }
  }
  let max = 0;
  for (let i = 0; i < BUCKETS; i++) if (peaks[i] > max) max = peaks[i];
  if (max > 0) for (let i = 0; i < BUCKETS; i++) peaks[i] /= max;
  return { duration, peaks };
}

function waveGeometry(
  peaks: Float32Array | null,
  x: number,
  width: number,
  cy: number,
): { d: string; sw: number } | null {
  if (!peaks || width <= 0) return null;
  const n = peaks.length;
  const step = width / n;
  const sw = Math.max(0.7, step * 0.62);
  let d = "";
  for (let i = 0; i < n; i++) {
    const p = peaks[i];
    if (p <= 0) continue;
    const px = x + (i + 0.5) * step;
    const h = Math.max(0.8, p * TRACK_AMP);
    d += `M${px.toFixed(2)} ${(cy - h).toFixed(2)}V${(cy + h).toFixed(2)}`;
  }
  return d ? { d, sw: Number(sw.toFixed(2)) } : null;
}

function durationText(sec: number): string {
  const v = Math.max(0, Number.isFinite(sec) ? sec : 0);
  return `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)}s`;
}

function rateText(rate: number): string {
  return `${Number.isInteger(rate) ? rate : Number(rate.toFixed(2))}×`;
}

function tickText(t: number): string {
  if (t === 0) return "0";
  const s = t < 10 ? t.toFixed(2).replace(/\.?0+$/, "") : String(Math.round(t));
  return `${s}s`;
}

export function WaveCompare({ url, take, rate }: { url: string; take?: Take; rate: number }) {
  if (!take) {
    return (
      <section className="sw-card sw-empty" aria-label="波形对比">
        <span className="sw-empty-icon" aria-hidden="true">
          <AudioWaveform size={20} />
        </span>
        <div>
          <h3 className="sw-title">波形对比</h3>
          <p className="sw-empty-text">还没有本句录音。录一遍后，这里会用真实波形对齐原声与你的录音，只对照不打分。</p>
        </div>
      </section>
    );
  }
  return <WaveCard key={`${url}|${take.lesson}|${take.sid}|${take.at}`} url={url} take={take} rate={rate} />;
}

function WaveCard({ url, take, rate }: { url: string; take: Take; rate: number }) {
  const blob = take.blob;
  const [native, setNative] = useState<TrackState>(() => {
    const hit = urlCache.get(url);
    return hit ? ready(hit) : { status: "loading" };
  });
  const [mine, setMine] = useState<TrackState>(() => {
    const hit = blobCache.get(blob);
    return hit ? ready(hit) : { status: "loading" };
  });

  useEffect(() => {
    const cachedNative = urlCache.get(url);
    const cachedMine = blobCache.get(blob);
    if (cachedNative) setNative(ready(cachedNative));
    else setNative({ status: "loading" });
    if (cachedMine) setMine(ready(cachedMine));
    else setMine({ status: "loading" });
    if (cachedNative && cachedMine) return;

    const abort = new AbortController();
    let cancelled = false;
    let ctx: AudioContext | null = null;

    const release = () => {
      const current = ctx;
      ctx = null;
      if (current && current.state !== "closed") void current.close().catch(() => {});
    };

    const decode = (bytes: ArrayBuffer): Promise<Peaks> => {
      if (!ctx) ctx = createAnalysisContext();
      if (!ctx) throw new Error("AudioContext unavailable");
      return decodePeaks(ctx, bytes);
    };

    const loadNative = async () => {
      if (cachedNative) return;
      try {
        const res = await fetch(url, { mode: "cors", credentials: "omit", signal: abort.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bytes = await res.arrayBuffer();
        if (cancelled) return;
        const peaks = await decode(bytes);
        if (cancelled) return;
        rememberUrl(url, peaks);
        setNative(ready(peaks));
      } catch {
        if (!cancelled) setNative({ status: "error" });
      }
    };

    const loadMine = async () => {
      if (cachedMine) return;
      try {
        const bytes = await blob.arrayBuffer();
        if (cancelled) return;
        const peaks = await decode(bytes);
        if (cancelled) return;
        blobCache.set(blob, peaks);
        setMine(ready(peaks));
      } catch {
        if (!cancelled) setMine({ status: "error" });
      }
    };

    void Promise.all([loadNative(), loadMine()]).finally(release);

    return () => {
      cancelled = true;
      abort.abort();
      release();
    };
  }, [url, blob]);

  const r = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const nativeRaw = native.status === "ready" ? native.duration : 0;
  const nativeDur = nativeRaw / r;
  const storedDur = Number.isFinite(take.duration) && take.duration > 0 ? take.duration : 0;
  const mineDur = mine.status === "ready" ? mine.duration : storedDur;
  const hasNative = native.status === "ready" && nativeDur > 0;
  const hasMine = mine.status === "ready" && mineDur > 0;
  const total = Math.max(nativeDur, mineDur, 0);
  const showChart = total > 0 && (hasNative || hasMine);

  const totalRef = total || 1;
  const nativePeaks = native.status === "ready" ? native.peaks : null;
  const minePeaks = mine.status === "ready" ? mine.peaks : null;
  const nativeWidth = showChart ? TRACK_W * (nativeDur / totalRef) : 0;
  const mineWidth = showChart ? TRACK_W * (mineDur / totalRef) : 0;
  const nativeWave = useMemo(
    () => waveGeometry(nativePeaks, X0, nativeWidth, NATIVE_CY),
    [nativePeaks, nativeWidth],
  );
  const mineWave = useMemo(
    () => waveGeometry(minePeaks, X0, mineWidth, MINE_CY),
    [minePeaks, mineWidth],
  );

  const ticks = useMemo(() => {
    if (total <= 0) return [];
    const step = TICK_STEPS.find((s) => total / s <= 4) ?? 60;
    const out: number[] = [];
    for (let t = 0; t <= total + 1e-6; t += step) {
      if (t > 0 && total - t < step * 0.35) break;
      out.push(Number(t.toFixed(2)));
    }
    return out;
  }, [total]);

  let extra: { x: number; w: number; y: number } | null = null;
  if (hasNative && hasMine && total > 0 && Math.abs(mineDur - nativeDur) > 0.05) {
    if (mineDur > nativeDur) {
      const x = X0 + (nativeDur / total) * TRACK_W;
      extra = { x, w: ((mineDur - nativeDur) / total) * TRACK_W, y: MINE_Y };
    } else {
      const x = X0 + (mineDur / total) * TRACK_W;
      extra = { x, w: ((nativeDur - mineDur) / total) * TRACK_W, y: NATIVE_Y };
    }
  }

  const diff = hasNative && hasMine ? mineDur - nativeDur : null;
  const gapText =
    diff === null
      ? null
      : Math.abs(diff) <= 0.05
        ? "与原声时长一致"
        : diff > 0
          ? `比原声多 ${durationText(diff)}`
          : `比原声少 ${durationText(-diff)}`;

  const chartLabel =
    showChart
      ? [
          "原声与我的录音双轨波形对比",
          hasNative ? `原声 ${durationText(nativeDur)}` : "",
          mineDur > 0 ? `我的录音 ${durationText(mineDur)}` : "",
          gapText ?? "",
        ]
          .filter(Boolean)
          .join("，")
      : "";

  const notes: string[] = [];
  if (native.status === "error") notes.push("原声波形不可用（无法解码或跨域受限），仅显示时长与录音波形");
  if (mine.status === "error") notes.push("录音波形不可用（格式可能不受支持），仅显示时长");
  if (showChart && (native.status === "loading" || mine.status === "loading")) notes.push("正在解析波形…");

  return (
    <section className="sw-card" aria-label="波形对比">
      <header className="sw-head">
        <h3 className="sw-title">
          <AudioWaveform size={16} aria-hidden="true" />
          波形对比
        </h3>
        <div className="sw-chips">
          <span className="sw-chip sw-chip-native">
            <i aria-hidden="true" />
            原声 <b>{hasNative ? durationText(nativeDur) : "—"}</b>
            {hasNative && r !== 1 ? (
              <small>
                {durationText(nativeRaw)} · {rateText(r)}
              </small>
            ) : null}
          </span>
          <span className="sw-chip sw-chip-mine">
            <i aria-hidden="true" />
            我的 <b>{mineDur > 0 ? durationText(mineDur) : "—"}</b>
          </span>
        </div>
      </header>

      {showChart ? (
        <div className="sw-chart">
          <div className="sw-canvas">
            <span className="sw-tag sw-tag-native" aria-hidden="true">
              原声
            </span>
            <span className="sw-tag sw-tag-mine" aria-hidden="true">
              我的
            </span>
            <svg className="sw-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={chartLabel}>
              <rect className="sw-band" x="0" y={NATIVE_Y} width={VIEW_W} height={BAND_H} rx="12" />
              <rect className="sw-band" x="0" y={MINE_Y} width={VIEW_W} height={BAND_H} rx="12" />
              {extra ? (
                <rect className="sw-extra" x={extra.x} y={extra.y} width={extra.w} height={BAND_H} rx="8" />
              ) : null}
              {ticks.map((t) => {
                const x = X0 + (t / totalRef) * TRACK_W;
                return <line key={t} className="sw-grid" x1={x} x2={x} y1={NATIVE_Y} y2={MINE_Y + BAND_H} />;
              })}
              <line className="sw-base" x1={X0} x2={X1} y1={NATIVE_CY} y2={NATIVE_CY} />
              <line className="sw-base" x1={X0} x2={X1} y1={MINE_CY} y2={MINE_CY} />
              {nativeWave ? (
                <path className="sw-wave-native" d={nativeWave.d} strokeWidth={nativeWave.sw} />
              ) : null}
              {mineWave ? <path className="sw-wave-mine" d={mineWave.d} strokeWidth={mineWave.sw} /> : null}
              {extra ? (
                <line
                  className="sw-marker"
                  x1={extra.x}
                  x2={extra.x}
                  y1={NATIVE_Y - 4}
                  y2={MINE_Y + BAND_H + 4}
                />
              ) : null}
            </svg>
          </div>
          <div className="sw-axis" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} style={{ left: `${((X0 + (t / totalRef) * TRACK_W) / VIEW_W) * 100}%` }}>
                {tickText(t)}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="sw-state" role="status">
          {native.status === "loading" || mine.status === "loading"
            ? "正在解析波形…"
            : "波形暂时无法解析，仅保留时长信息。"}
        </div>
      )}

      {gapText && showChart ? <p className="sw-summary">时长差：{gapText}</p> : null}
      {notes.length > 0 ? (
        <p className="sw-note" role="status">
          {notes.join("；")}。
        </p>
      ) : null}
    </section>
  );
}
