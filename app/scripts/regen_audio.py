#!/usr/bin/env python3
"""Generate crisp per-sentence MP3s with edge-tts for NCE books 1-4.

Features:
- Per-sentence files: public/audio/<accent>/<unitId>/<idx:03d>.mp3 (zero bleed)
- Leading/trailing silence trimmed via ffmpeg (50ms lead / 90ms tail)
- Exact ffprobe durations written back into lessons/b*.json and books.json
- Idempotent manifest tracking SHA-1(voice + text) so re-runs only regen changes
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
DATA_DIR = ROOT / "public" / "data"
LESSONS_DIR = DATA_DIR / "lessons"
AUDIO_ROOT = ROOT / "public" / "audio"

INTER_SENTENCE_GAP = 0.35
DEFAULT_VOICE = "en-US-AndrewMultilingualNeural"
DEFAULT_ACCENT = "us"


def line_hash(voice: str, text: str) -> str:
    return hashlib.sha1(f"{voice}\0{text.strip()}".encode("utf-8")).hexdigest()[:16]


def clean_tts_text(text: str) -> str:
    s = " ".join(text.strip().split())
    s = s.replace("￡", "£").replace("￥", "¥").replace("＄", "$")
    s = re.sub(r"(?<=\d),\s+(?=\d{3}(?!\d))", ",", s)
    s = re.sub(r"\b(\d{1,2})\.(\d{2})(\s*(?:a\.m\.|p\.m\.))", r"\1:\2\3", s, flags=re.IGNORECASE)
    s = re.sub(r"\b(\d{1,3}(?:,\d{3})+)-(\d{1,3}(?:,\d{3})+)\b", r"\1 to \2", s)
    s = re.sub(r"\b(\d+)-(\d+)(\s+percent\b)", r"\1 to \2\3", s, flags=re.IGNORECASE)
    return s


def trim_and_probe(raw_path: Path, out_path: Path, ffmpeg: str, ffprobe: str) -> float:
    """Trim excess lead/tail silence (keep 50ms lead, 90ms tail) and return exact duration."""
    tmp_path = out_path.with_suffix(".tmp.mp3")
    af = (
        "silenceremove=start_periods=1:start_silence=0.06:start_threshold=-52dB,"
        "areverse,"
        "silenceremove=start_periods=1:start_silence=0.10:start_threshold=-52dB,"
        "areverse"
    )
    proc = subprocess.run(
        [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(raw_path),
            "-af",
            af,
            "-c:a",
            "libmp3lame",
            "-b:a",
            "48k",
            "-ar",
            "24000",
            "-ac",
            "1",
            str(tmp_path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0 or not tmp_path.exists() or tmp_path.stat().st_size < 512:
        # Fallback: copy raw MP3 intact if silence filter fails on very short interjection.
        shutil.copyfile(raw_path, tmp_path)

    os.replace(tmp_path, out_path)

    probe = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(out_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return round(float(probe.stdout.strip()), 3)


def probe_duration(path: Path, ffprobe: str) -> float:
    probe = subprocess.run(
        [
            ffprobe,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return round(float(probe.stdout.strip()), 3)


async def synth_one(
    sem: asyncio.Semaphore,
    executor: ThreadPoolExecutor,
    ffmpeg: str,
    ffprobe: str,
    voice: str,
    unit_id: str,
    idx: int,
    text: str,
    out_path: Path,
    h: str,
    tmp_dir: Path,
    retries: int = 4,
) -> tuple[str, int, str, float, bool]:
    async with sem:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        raw_path = tmp_dir / f"{unit_id}_{idx:03d}.raw.mp3"
        spoken = clean_tts_text(text)
        last_err: Exception | None = None
        for attempt in range(retries):
            try:
                comm = edge_tts.Communicate(spoken, voice)
                await comm.save(str(raw_path))
                if not raw_path.exists() or raw_path.stat().st_size < 400:
                    raise RuntimeError("empty synthesis output")
                loop = asyncio.get_running_loop()
                dur = await loop.run_in_executor(
                    executor, trim_and_probe, raw_path, out_path, ffmpeg, ffprobe
                )
                try:
                    raw_path.unlink(missing_ok=True)
                except OSError:
                    pass
                return (unit_id, idx, h, dur, True)
            except Exception as exc:
                last_err = exc
                try:
                    raw_path.unlink(missing_ok=True)
                except OSError:
                    pass
                await asyncio.sleep(min(8.0, 0.8 * (2**attempt)))
        raise RuntimeError(f"Failed {unit_id}#{idx} ({spoken[:40]!r}): {last_err}")


async def main_async(args: argparse.Namespace) -> int:
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        print("Error: ffmpeg and ffprobe are required on PATH", file=sys.stderr)
        return 1

    books_path = DATA_DIR / "books.json"
    books_data = json.loads(books_path.read_text(encoding="utf-8"))
    units_by_id: dict[str, dict[str, Any]] = {u["id"]: u for u in books_data["units"]}

    selected_books = [b.strip() for b in args.books.split(",") if b.strip()]
    selected_units = {u.strip() for u in args.units.split(",") if u.strip()} if args.units else None

    accent_dir = AUDIO_ROOT / args.accent
    accent_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = accent_dir / ".manifest.json"
    manifest: dict[str, dict[str, Any]] = {}
    if manifest_path.exists() and not args.force:
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            manifest = {}

    book_payloads: dict[str, dict[str, Any]] = {}
    jobs: list[tuple[str, int, str, Path, str]] = []
    skipped = 0
    existing_durs: dict[tuple[str, int], float] = {}

    for bk in selected_books:
        lp = LESSONS_DIR / f"{bk}.json"
        if not lp.exists():
            continue
        payload = json.loads(lp.read_text(encoding="utf-8"))
        book_payloads[bk] = payload
        for unit_id, lesson in payload.items():
            if selected_units is not None and unit_id not in selected_units:
                continue
            lines = lesson.get("lines", [])
            for idx, line in enumerate(lines):
                en = clean_tts_text(line.get("en", ""))
                if not en:
                    continue
                h = line_hash(args.voice, en)
                out_path = accent_dir / unit_id / f"{idx:03d}.mp3"
                key = f"{unit_id}/{idx:03d}"
                entry = manifest.get(key)
                if (
                    not args.force
                    and entry
                    and entry.get("h") == h
                    and isinstance(entry.get("dur"), (int, float))
                    and out_path.exists()
                    and out_path.stat().st_size >= 400
                ):
                    skipped += 1
                    existing_durs[(unit_id, idx)] = float(entry["dur"])
                    continue
                jobs.append((unit_id, idx, en, out_path, h))

    total = len(jobs)
    print(f"Voice: {args.voice} | Accent: {args.accent} | To synthesize: {total} | Cached: {skipped}", flush=True)

    sem = asyncio.Semaphore(args.concurrency)
    t0 = time.time()
    done = 0
    errors: list[str] = []
    new_durs: dict[tuple[str, int], float] = {}

    def save_manifest() -> None:
        tmp = manifest_path.with_suffix(".tmp.json")
        tmp.write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf-8")
        os.replace(tmp, manifest_path)

    if total > 0:
        with tempfile.TemporaryDirectory(prefix="nce-tts-") as tmp_str:
            tmp_dir = Path(tmp_str)
            with ThreadPoolExecutor(max_workers=max(4, min(8, os.cpu_count() or 4))) as executor:
                tasks = [
                    asyncio.create_task(
                        synth_one(
                            sem,
                            executor,
                            ffmpeg,
                            ffprobe,
                            args.voice,
                            unit_id,
                            idx,
                            en,
                            out_path,
                            h,
                            tmp_dir,
                        )
                    )
                    for (unit_id, idx, en, out_path, h) in jobs
                ]
                for fut in asyncio.as_completed(tasks):
                    try:
                        unit_id, idx, h, dur, _ = await fut
                        manifest[f"{unit_id}/{idx:03d}"] = {"h": h, "dur": dur}
                        new_durs[(unit_id, idx)] = dur
                        done += 1
                        if done % 50 == 0 or done == total:
                            elapsed = time.time() - t0
                            rate = done / max(0.001, elapsed)
                            eta = (total - done) / max(0.001, rate)
                            print(
                                f"[{done}/{total}] {elapsed:.1f}s elapsed ({rate:.1f}/s, ETA {eta:.0f}s) last={unit_id}#{idx} ({dur:.2f}s)",
                                flush=True,
                            )
                            save_manifest()
                    except Exception as exc:
                        errors.append(str(exc))
                        print(f"ERR: {exc}", file=sys.stderr, flush=True)

        save_manifest()

    if errors:
        print(f"Completed with {len(errors)} error(s).", file=sys.stderr)
        return 1

    # Write exact virtual timeline timestamps back into lessons/*.json and books.json.
    if not args.skip_metadata:
        all_durs = {**existing_durs, **new_durs}
        updated_units = 0
        for bk, payload in book_payloads.items():
            changed = False
            for unit_id, lesson in payload.items():
                if selected_units is not None and unit_id not in selected_units:
                    continue
                lines = lesson.get("lines", [])
                if not lines:
                    continue
                all_present = True
                durs: list[float] = []
                for idx in range(len(lines)):
                    d = all_durs.get((unit_id, idx))
                    if d is None:
                        p = accent_dir / unit_id / f"{idx:03d}.mp3"
                        if p.exists():
                            d = probe_duration(p, ffprobe)
                            all_durs[(unit_id, idx)] = d
                        else:
                            all_present = False
                            break
                    durs.append(d)
                if not all_present:
                    continue

                cursor = 0.0
                for idx, d in enumerate(durs):
                    lines[idx]["t"] = round(cursor, 2)
                    lines[idx]["end"] = round(cursor + d, 2)
                    cursor += d + INTER_SENTENCE_GAP
                total_dur = round(max(0.0, cursor - INTER_SENTENCE_GAP), 2)
                if unit_id in units_by_id:
                    units_by_id[unit_id]["duration"] = total_dur
                    units_by_id[unit_id]["sentenceAudio"] = True
                changed = True
                updated_units += 1

            if changed:
                lp = LESSONS_DIR / f"{bk}.json"
                tmp_lp = lp.with_suffix(".tmp.json")
                tmp_lp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                os.replace(tmp_lp, lp)

        if updated_units:
            tmp_bp = books_path.with_suffix(".tmp.json")
            tmp_bp.write_text(json.dumps(books_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            os.replace(tmp_bp, books_path)
        print(f"Updated timestamps & sentenceAudio=true for {updated_units} unit(s).", flush=True)

    print(f"Done in {time.time() - t0:.1f}s.", flush=True)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate per-sentence edge-tts MP3s for NCE books.")
    parser.add_argument("--books", default="b1,b2,b3,b4", help="Comma-separated books (default: b1,b2,b3,b4)")
    parser.add_argument("--units", default="", help="Optional comma-separated unit IDs (e.g. b1-01,b2-01)")
    parser.add_argument("--voice", default=DEFAULT_VOICE, help="edge-tts voice name")
    parser.add_argument("--accent", default=DEFAULT_ACCENT, help="Output accent subfolder (default: us)")
    parser.add_argument("--concurrency", type=int, default=16, help="Max concurrent TTS requests")
    parser.add_argument("--force", action="store_true", help="Regenerate even if manifest matches")
    parser.add_argument("--skip-metadata", action="store_true", help="Do not update books.json or lessons/*.json")
    args = parser.parse_args()
    return asyncio.run(main_async(args))


if __name__ == "__main__":
    raise SystemExit(main())
