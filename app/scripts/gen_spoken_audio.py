#!/usr/bin/env python3
"""Generate crisp multi-speaker per-sentence MP3s with edge-tts for Modern Family Album USA.

Features:
- Per-line files: spoken/audio/<epId>/<name>.mp3, named by each line's `audio` path (zero bleed)
- Each character mapped to a distinct neural US English voice
- Leading/trailing silence trimmed via ffmpeg (keep 45ms lead / 80ms tail)
- Exact ffprobe durations written back into public/data/spoken.json
- Idempotent SHA-1 manifest caching (voice + text) so re-runs only synthesize changes;
  an existing file with no manifest entry (e.g. synced from R2) is kept and recorded
- Parallel asyncio synthesis + retry backoff + atomic file writes
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "public" / "data" / "spoken.json"
AUDIO_ROOT = ROOT.parent / "spoken" / "audio"
AUDIO_PREFIX = "audio/spoken/"
MANIFEST_PATH = AUDIO_ROOT / ".manifest.json"
INTER_LINE_GAP = 0.28


PIPELINE_TAG = "v2-natural"


def needs_synthesis(manifest: dict[str, str], key: str, h: str, out_path: Path) -> bool:
    if not out_path.exists() or out_path.stat().st_size < 1000:
        return True
    if key not in manifest:
        manifest[key] = h
        return False
    return manifest[key] != h


def line_path(line: dict[str, Any]) -> tuple[str, Path]:
    rel = line["audio"].removeprefix(AUDIO_PREFIX)
    return rel.removesuffix(".mp3"), AUDIO_ROOT / rel


def line_hash(voice: str, rate: str, text: str) -> str:
    return hashlib.sha1(f"{PIPELINE_TAG}\0{voice}\0{rate}\0{text.strip()}".encode("utf-8")).hexdigest()[:16]


def clean_tts_text(text: str) -> str:
    s = " ".join(text.strip().split())
    s = s.replace("＄", "$").replace("£", "£")
    s = re.sub(r"(?<=\d),\s+(?=\d{3}(?!\d))", ",", s)
    s = re.sub(r"\b(\d{1,2})\.(\d{2})(\s*(?:a\.m\.|p\.m\.))", r"\1:\2\3", s, flags=re.IGNORECASE)
    # Keep em-dashes intact so interruptions produce crisp beats instead of flat comma resets.
    s = re.sub(r"\s*--+\s*", "—", s)
    s = re.sub(r"\s*—\s*", "—", s)
    return s


def build_loudnorm_filter(src_path: Path, ffmpeg: str, prefix_af: str = "") -> str:
    """Measure integrated loudness and return a linear 2-pass loudnorm filter string."""
    target = "loudnorm=I=-16:TP=-1.5:LRA=11"
    measure_af = f"{prefix_af},{target}:print_format=json" if prefix_af else f"{target}:print_format=json"
    probe = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", str(src_path), "-af", measure_af, "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    s = probe.stderr
    if probe.returncode == 0 and "{" in s and "}" in s:
        try:
            j = json.loads(s[s.rfind("{") : s.rfind("}") + 1])
            vals = [j.get("input_i"), j.get("input_tp"), j.get("input_lra"), j.get("input_thresh"), j.get("target_offset")]
            if all(v is not None and str(v) not in ("-inf", "inf", "nan") for v in vals):
                ln = (
                    f"{target}:"
                    f"measured_I={j['input_i']}:measured_TP={j['input_tp']}:"
                    f"measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:"
                    f"offset={j['target_offset']}:linear=true"
                )
                return f"{prefix_af},{ln}" if prefix_af else ln
        except Exception:
            pass
    return f"{prefix_af},{target}" if prefix_af else target


def trim_and_probe(raw_path: Path, out_path: Path, ffmpeg: str, ffprobe: str) -> float:
    tmp_path = out_path.with_suffix(".tmp.mp3")
    # Cap unnatural ~0.9-1.1s mid-sentence robot freezes down to ~0.38s human breath pauses,
    # while keeping gentle head (60ms) / tail (110ms) padding so consonants & decays never clip.
    trim_af = (
        "silenceremove=start_periods=1:start_silence=0.06:start_threshold=-54dB:"
        "stop_periods=-1:stop_duration=0.20:stop_silence=0.18:stop_threshold=-38dB:detection=rms,"
        "areverse,"
        "silenceremove=start_periods=1:start_silence=0.11:start_threshold=-54dB,"
        "areverse"
    )
    af = build_loudnorm_filter(raw_path, ffmpeg, prefix_af=trim_af)
    proc = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(raw_path),
            "-af",
            af,
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "48k",
            "-ac",
            "1",
            "-ar",
            "24000",
            str(tmp_path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0 or not tmp_path.exists() or tmp_path.stat().st_size < 512:
        shutil.copy2(raw_path, tmp_path)
    os.replace(tmp_path, out_path)

    probe = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(out_path),
        ],
        capture_output=True,
        text=True,
    )
    try:
        return round(float(probe.stdout.strip()), 3)
    except Exception:
        return 0.0


async def synthesize_one(
    sem: asyncio.Semaphore,
    text: str,
    voice: str,
    rate: str,
    raw_path: Path,
    retries: int = 4,
) -> None:
    clean = clean_tts_text(text)
    async with sem:
        for attempt in range(1, retries + 1):
            try:
                # Avoid synthetic SSML pitch warping — edge-tts produces metallic artifacts on ±Hz shifts.
                comm = edge_tts.Communicate(clean, voice, rate=rate)
                await comm.save(str(raw_path))
                if raw_path.exists() and raw_path.stat().st_size >= 512:
                    return
                raise RuntimeError("synthesized file too small")
            except Exception:
                if attempt == retries:
                    raise
                await asyncio.sleep(1.2 * attempt)


def probe_duration(path: Path, ffprobe: str) -> float:
    probe = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    try:
        return round(float(probe.stdout.strip()), 3)
    except Exception:
        return 0.0


async def main_async() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--episodes", default="", help="Comma-separated episode IDs (e.g. sp-01,sp-02); empty = all")
    ap.add_argument("--cast", action="store_true", help="Also refresh cast sample MP3s")
    ap.add_argument("--concurrency", type=int, default=10)
    args = ap.parse_args()

    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        print("ffmpeg/ffprobe required in PATH", file=sys.stderr)
        return 1

    data: dict[str, Any] = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    cast_by_id = {c["id"]: c for c in data["cast"]}
    filter_ids = {x.strip() for x in args.episodes.split(",") if x.strip()}

    AUDIO_ROOT.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, str] = {}
    if MANIFEST_PATH.exists():
        try:
            manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        except Exception:
            manifest = {}

    tasks: list[tuple[str, str, str, str, Path, str]] = []
    cast_sample_tasks: list[tuple[str, str, str, str, Path, str]] = []

    for c in data["cast"]:
        cid = c["id"]
        sample_text = c.get("sampleEn")
        if sample_text and (not filter_ids or args.cast):
            out_path = AUDIO_ROOT / "cast" / f"{cid}.mp3"
            out_path.parent.mkdir(parents=True, exist_ok=True)
            voice = c["voice"]
            rate = c.get("rate", "+0%")
            h = line_hash(voice, rate, sample_text)
            key = f"cast/{cid}"
            if needs_synthesis(manifest, key, h, out_path):
                cast_sample_tasks.append((key, sample_text, voice, rate, out_path, h))

    for ep in data["episodes"]:
        ep_id = ep["id"]
        if filter_ids and ep_id not in filter_ids:
            continue
        (AUDIO_ROOT / ep_id).mkdir(parents=True, exist_ok=True)
        for line in ep["lines"]:
            speaker = cast_by_id[line["speaker"]]
            voice = speaker["voice"]
            rate = speaker.get("rate", "+0%")
            text = line["en"]
            key, out_path = line_path(line)
            h = line_hash(voice, rate, text)
            if needs_synthesis(manifest, key, h, out_path):
                tasks.append((key, text, voice, rate, out_path, h))

    total_jobs = len(tasks) + len(cast_sample_tasks)
    print(f"Spoken audio: {total_jobs} to synthesize ({len(cast_sample_tasks)} cast samples, {len(tasks)} dialogue lines)")
    if total_jobs == 0:
        # Still refresh durations cleanly
        pass
    else:
        t0 = time.monotonic()
        sem = asyncio.Semaphore(args.concurrency)
        with tempfile.TemporaryDirectory(prefix="spoken_tts_") as tmpdir:
            tmp_root = Path(tmpdir)
            pool = ThreadPoolExecutor(max_workers=4)
            loop = asyncio.get_running_loop()
            done = 0

            async def run_one(key: str, text: str, voice: str, rate: str, out_path: Path, h: str) -> None:
                nonlocal done
                raw = tmp_root / (key.replace("/", "_") + ".raw.mp3")
                await synthesize_one(sem, text, voice, rate, raw)
                await loop.run_in_executor(pool, trim_and_probe, raw, out_path, ffmpeg, ffprobe)
                manifest[key] = h
                done += 1
                if done % 20 == 0 or done == total_jobs:
                    elapsed = time.monotonic() - t0
                    print(f"[{done}/{total_jobs}] {elapsed:.1f}s ({done / max(elapsed, 0.1):.1f}/s) last={key}", flush=True)

            coros = [
                run_one(key, text, voice, rate, out_path, h)
                for key, text, voice, rate, out_path, h in cast_sample_tasks
            ] + [
                run_one(key, text, voice, rate, out_path, h)
                for key, text, voice, rate, out_path, h in tasks
            ]
            await asyncio.gather(*coros)
            pool.shutdown(wait=True)

    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # Write exact probed durations back into spoken.json
    for ep in data["episodes"]:
        ep_id = ep["id"]
        cursor = 0.0
        all_ok = True
        for idx, line in enumerate(ep["lines"]):
            mp3 = line_path(line)[1]
            if not mp3.exists():
                all_ok = False
                continue
            dur = probe_duration(mp3, ffprobe)
            line["dur"] = round(dur, 2)
            line["t"] = round(cursor, 2)
            line["end"] = round(cursor + dur, 2)
            cursor += dur + (INTER_LINE_GAP if idx < len(ep["lines"]) - 1 else 0.0)
        ep["duration"] = round(max(0.0, cursor), 2)
        ep["sentenceAudio"] = all_ok

    DATA_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Updated {DATA_PATH} ({len(data['episodes'])} episodes).")
    return 0


def main() -> int:
    return asyncio.run(main_async())


if __name__ == "__main__":
    raise SystemExit(main())
