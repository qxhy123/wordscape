#!/usr/bin/env python3
"""Verify NCE lesson modernization data integrity and per-sentence audio completeness."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "data"
LESSONS_DIR = DATA_DIR / "lessons"
AUDIO_DIR = ROOT / "public" / "audio" / "us"

FORBIDDEN_TERM_RE = re.compile(
    r"\b("
    r"orientals?|dustman|dustmen|cheques?|policeman|policemen|"
    r"aeroplanes?|aerodrome|faxes?|greengroce'?s?|greengrocer'?s?|"
    r"keyboard\s+operators?|megacycles|thousand\s+million|aphides|"
    r"aquaplane|chambermaid|foremen|medical\s+men|busmen|firemen|"
    r"headmaster'?s?|spokeswoman|spokesmen|workman'?s?|workmen|"
    r"newspaper\s+men|ice\s+cream\s+man|shop\s+assistants?|petrol|"
    r"typist|typewriters?|cd-roms?|electricity\s+board|hospital\s+exchange|"
    r"x-ray\s+plates|public\s+house|dining-room|drawing\s+room|"
    r"hard\s+by|amongst|dear\s+me|good\s+heavens|how\s+do\s+you\s+do|"
    r"beg\s+your\s+pardon|how\s+are\s+you\s+all\s+keeping|"
    r"business\s+man|methylated\s+alcohol|seamen|artistes|"
    r"registered\s+letter|postman"
    r")\b",
    re.IGNORECASE,
)


def main() -> int:
    check_audio = "--skip-audio" not in sys.argv
    errors: list[str] = []

    words = {w["id"] for w in json.loads((DATA_DIR / "words.json").read_text(encoding="utf-8"))}
    books = json.loads((DATA_DIR / "books.json").read_text(encoding="utf-8"))
    units_by_id = {u["id"]: u for u in books["units"]}

    # 1. Vocab link integrity
    bad_vocab = []
    for u in books["units"]:
        for wid in u.get("vocab", []):
            if wid not in words:
                bad_vocab.append((u["id"], wid))
    if bad_vocab:
        errors.append(f"{len(bad_vocab)} broken vocab IDs (sample: {bad_vocab[:10]})")

    # 2. Lesson text & timestamp & audio checks
    total_lines = 0
    missing_audio = []
    small_audio = []
    bad_ts = []
    leftover_terms = []
    bad_numbers = []
    sentence_audio_units = 0
    bad_num_re = re.compile(r"(?<=\d),\s+(?=\d{3}(?!\d))|[￡￥＄]|£\d{4,}\b")

    for bk in ("b1", "b2", "b3", "b4"):
        lessons = json.loads((LESSONS_DIR / f"{bk}.json").read_text(encoding="utf-8"))
        for uid, lesson in lessons.items():
            u = units_by_id.get(uid)
            if not u:
                errors.append(f"lesson {uid} missing from books.json")
                continue
            if u.get("sentenceAudio"):
                sentence_audio_units += 1
            elif check_audio:
                errors.append(f"unit {uid} missing sentenceAudio=true")

            lines = lesson.get("lines", [])
            prev_end = -0.01
            for idx, line in enumerate(lines):
                total_lines += 1
                en = line.get("en", "")
                for m in FORBIDDEN_TERM_RE.finditer(en):
                    leftover_terms.append((uid, idx, m.group(0)))
                for m in bad_num_re.finditer(en):
                    bad_numbers.append((uid, idx, m.group(0)))
                t = line.get("t", -1)
                end = line.get("end", -1)
                if not (isinstance(t, (int, float)) and isinstance(end, (int, float)) and end > t >= 0):
                    bad_ts.append((uid, idx, t, end))
                elif check_audio and t < prev_end - 0.02:
                    bad_ts.append((uid, idx, t, prev_end))
                prev_end = end

                if check_audio:
                    mp3 = AUDIO_DIR / uid / f"{idx:03d}.mp3"
                    if not mp3.exists():
                        missing_audio.append(f"{uid}/{idx:03d}.mp3")
                    elif mp3.stat().st_size < 1000:
                        small_audio.append((f"{uid}/{idx:03d}.mp3", mp3.stat().st_size))

    if leftover_terms:
        errors.append(f"{len(leftover_terms)} leftover dated terms: {leftover_terms[:20]}")
    if bad_numbers:
        errors.append(f"{len(bad_numbers)} malformed numbers/currencies: {bad_numbers[:20]}")
    if bad_ts:
        errors.append(f"{len(bad_ts)} invalid timestamps: {bad_ts[:10]}")
    if missing_audio:
        errors.append(f"{len(missing_audio)} missing mp3s (sample: {missing_audio[:10]})")
    if small_audio:
        errors.append(f"{len(small_audio)} undersized mp3s: {small_audio[:10]}")

    print(
        f"Checked {len(units_by_id)} units, {total_lines} lines, "
        f"{sentence_audio_units} sentenceAudio units, {len(bad_vocab)} bad vocab refs."
    )
    if check_audio:
        print(f"Audio: {total_lines - len(missing_audio)}/{total_lines} present, {len(small_audio)} undersized.")
    if errors:
        print("FAIL:")
        for e in errors:
            print(" -", e)
        return 1
    print("OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
