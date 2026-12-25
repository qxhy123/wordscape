import { Volume1, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  AUDIO_VOL_MAX,
  AUDIO_VOL_MIN,
  AUDIO_VOL_STEP,
  clampAudioVolume,
  formatVolumePct,
  setMasterAudioVolume,
} from "../lib/audioVolume";
import { store, useStore } from "../store/store";

const PRESETS = [1, 1.3, 1.6, 2] as const;

export function VolumeControl({ className = "" }: { className?: string }) {
  const rawVolume = useStore((s) => s.settings.audioVolume);
  const volume = clampAudioVolume(rawVolume ?? 1);
  const [open, setOpen] = useState(false);
  const lastNonZeroRef = useRef(volume > 0 ? volume : 1);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (volume > 0) lastNonZeroRef.current = volume;
    setMasterAudioVolume(volume);
  }, [volume]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const applyVolume = (next: number) => {
    const clamped = clampAudioVolume(next);
    setMasterAudioVolume(clamped);
    store.settings({ audioVolume: clamped });
  };

  const toggleMute = () => {
    if (volume > 0) {
      lastNonZeroRef.current = volume;
      applyVolume(0);
    } else {
      applyVolume(lastNonZeroRef.current || 1);
    }
  };

  const Icon = volume <= 0.001 ? VolumeX : volume < 0.7 ? Volume1 : Volume2;
  const pct = Math.round(volume * 100);
  const boosted = volume > 1.01;
  const muted = volume <= 0.001;
  const fillPct = (volume / AUDIO_VOL_MAX) * 100;

  return (
    <div className={`vol-wrap ${className}`.trim()} ref={wrapRef}>
      <button
        type="button"
        className={`vol-trigger${boosted ? " is-boosted" : ""}${muted ? " is-muted" : ""}${open ? " is-open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`调节音量（当前 ${pct}%）`}
        title={`音量 ${pct}%（可放大至 200%）`}
      >
        <Icon size={15} />
        <span className="vol-trigger-pct">{pct}%</span>
      </button>

      {open && (
        <div className="vol-popover" role="dialog" aria-label="音量调节">
          <div className="vol-pop-head">
            <button
              type="button"
              className="vol-mute-btn"
              onClick={toggleMute}
              aria-label={muted ? "取消静音" : "静音"}
              title={muted ? "取消静音" : "静音"}
            >
              <Icon size={15} />
            </button>
            <span className="vol-pop-title">播放音量</span>
            <strong className={`vol-pop-val${boosted ? " is-boosted" : ""}`}>
              {formatVolumePct(volume)}
            </strong>
          </div>

          <div className="vol-slider-wrap">
            <div className="vol-slider-track" aria-hidden="true">
              <i style={{ width: `${fillPct}%` }} />
              <span className="vol-slider-tick" title="100% 原始响度" />
              <span className="vol-slider-thumb" style={{ left: `${fillPct}%` }} />
            </div>
            <input
              type="range"
              className="vol-slider-input"
              min={AUDIO_VOL_MIN}
              max={AUDIO_VOL_MAX}
              step={AUDIO_VOL_STEP}
              value={volume}
              onChange={(e) => applyVolume(Number(e.target.value))}
              aria-label="音量滑块（0% 到 200%）"
            />
          </div>

          <div className="vol-presets" role="group" aria-label="快捷音量档位">
            {PRESETS.map((p) => {
              const active = Math.abs(volume - p) < 0.02;
              return (
                <button
                  key={p}
                  type="button"
                  className={active ? "is-on" : ""}
                  onClick={() => applyVolume(p)}
                >
                  {Math.round(p * 100)}%
                </button>
              );
            })}
          </div>
          <p className="vol-hint">最高放大至 200% · 内置防破音限幅</p>
        </div>
      )}
    </div>
  );
}
