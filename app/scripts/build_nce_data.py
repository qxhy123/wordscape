#!/usr/bin/env python3
"""
Build static NCE Atlas data files from raw NCE 1-4 sources and word-atlas.json:
  - public/data/books.json
  - public/data/lessons/b1.json .. b4.json
  - public/data/words.json
"""

from __future__ import annotations

import html
import json
import math
import os
import re
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = Path("/tmp/nce-data")
WORD_ATLAS_PATH = Path("/tmp/word-atlas-ref/data/word-atlas.json")
OUT_DIR = ROOT / "public" / "data"
LESSONS_DIR = OUT_DIR / "lessons"

MEDIA_IMG = 1
MEDIA_UK = 2
MEDIA_US = 4
MEDIA_EX = 8

CEFR_LABELS = ["第一册", "第二册", "第三册", "第四册"]

TOPICS: list[list[str]] = [
    ["daily", "日常生活"],
    ["arts", "艺术文化"],
    ["city", "城市交通"],
    ["economy", "经济商业"],
    ["education", "教育学习"],
    ["emotion", "情感性格"],
    ["environment", "环境生态"],
    ["government", "政治法律"],
    ["health", "健康医疗"],
    ["history", "历史人文"],
    ["media", "传媒资讯"],
    ["nature", "自然生物"],
    ["science", "科学研究"],
    ["society", "社会生活"],
    ["sport", "运动休闲"],
    ["technology", "科技数码"],
    ["thinking", "思维逻辑"],
    ["travel", "旅行地理"],
    ["work", "职场工作"],
    ["general", "综合词汇"],
]

BOOK_CONFIGS: list[dict[str, Any]] = [
    {
        "id": 1,
        "title": "新概念英语第一册",
        "enTitle": "First Things First",
        "zhSubtitle": "英语初阶",
        "level": "第一册",
        "cefrBand": "A1–A2",
        "tagline": "从零构建英语语感与日常会话根基",
        "description": "72 组双课对话（Lesson 1–144），覆盖日常交际、基本时态与核心句型，打牢语音与基础语法。",
        "lessonTotal": 144,
        "groups": [
            {"id": "b1-g1", "title": "第一阶段 · 日常寒暄与基础句型", "from": 1, "to": 18, "note": "Lesson 1–36 · be 动词、there be、现在进行时"},
            {"id": "b1-g2", "title": "第二阶段 · 生活场景与一般时态", "from": 19, "to": 36, "note": "Lesson 37–72 · 一般现在时、一般过去时与情态动词"},
            {"id": "b1-g3", "title": "第三阶段 · 完成时态与日常叙事", "from": 37, "to": 54, "note": "Lesson 73–108 · 现在完成时、一般将来时与比较级"},
            {"id": "b1-g4", "title": "第四阶段 · 从句入门与综合对话", "from": 55, "to": 72, "note": "Lesson 109–144 · 宾语从句、定语从句与被动语态"},
        ],
    },
    {
        "id": 2,
        "title": "新概念英语第二册",
        "enTitle": "Practice and Progress",
        "zhSubtitle": "实践与进步",
        "level": "第二册",
        "cefrBand": "A2–B1",
        "tagline": "96 篇经典短文，系统掌握英语语法与写作骨架",
        "description": "由浅入深分为四个单元，每篇以幽默精炼的小故事串联核心语法、固定搭配与句式变换。",
        "lessonTotal": 96,
        "groups": [
            {"id": "b2-g1", "title": "Unit 1 · 基础叙事与核心时态", "from": 1, "to": 24, "note": "Lesson 1–24 · 简单句、并列句与常用时态"},
            {"id": "b2-g2", "title": "Unit 2 · 复合句与语态拓展", "from": 25, "to": 48, "note": "Lesson 25–48 · 状语从句、被动语态与间接引语"},
            {"id": "b2-g3", "title": "Unit 3 · 进阶句型与非谓语动词", "from": 49, "to": 72, "note": "Lesson 49–72 · 分词、动名词、虚拟条件与复杂句"},
            {"id": "b2-g4", "title": "Unit 4 · 综合运用与地道表达", "from": 73, "to": 96, "note": "Lesson 73–96 · 高频语法回顾与语篇衔接"},
        ],
    },
    {
        "id": 3,
        "title": "新概念英语第三册",
        "enTitle": "Developing Skills",
        "zhSubtitle": "培养技能",
        "level": "第三册",
        "cefrBand": "B1–B2",
        "tagline": "60 篇精读美文，锤炼长难句分析与篇章写作",
        "description": "围绕逻辑连贯与文体修辞展开，涵盖叙事、议论与说明文体，显著提升阅读速度与表达精准度。",
        "lessonTotal": 60,
        "groups": [
            {"id": "b3-g1", "title": "Unit 1 · 叙事张力与句式变化", "from": 1, "to": 20, "note": "Lesson 1–20 · 段落衔接、倒装与强调结构"},
            {"id": "b3-g2", "title": "Unit 2 · 议论思辨与长难句剖析", "from": 21, "to": 40, "note": "Lesson 21–40 · 复杂定语、独立主格与逻辑过渡"},
            {"id": "b3-g3", "title": "Unit 3 · 篇章精读与修辞鉴赏", "from": 41, "to": 60, "note": "Lesson 41–60 · 高阶词汇搭配与书面语体"},
        ],
    },
    {
        "id": 4,
        "title": "新概念英语第四册",
        "enTitle": "Fluency in English",
        "zhSubtitle": "流利英语",
        "level": "第四册",
        "cefrBand": "B2–C1",
        "tagline": "48 篇名家原典，直达学术阅读与思想表达自由",
        "description": "精选哲学、科学、历史、艺术与社会领域经典散文，培养批判性阅读与母语级语感。",
        "lessonTotal": 48,
        "groups": [
            {"id": "b4-g1", "title": "Unit 1 · 文明探源与科学观察", "from": 1, "to": 12, "note": "Lesson 1–12 · 人类学、自然与科学方法"},
            {"id": "b4-g2", "title": "Unit 2 · 社会思潮与教育观察", "from": 13, "to": 24, "note": "Lesson 13–24 · 经济、教育与现代生活"},
            {"id": "b4-g3", "title": "Unit 3 · 技术演进与文化批评", "from": 25, "to": 36, "note": "Lesson 25–36 · 科技史、传播与人文视角"},
            {"id": "b4-g4", "title": "Unit 4 · 哲学思辨与美学散文", "from": 37, "to": 48, "note": "Lesson 37–48 · 经典思想与高阶修辞"},
        ],
    },
]

# ---------- Helpers ----------

TS_RE = re.compile(r"^\[(\d+):(\d+(?:\.\d+)?)\](.*)$")
TS_MALFORMED_SEC_RE = re.compile(r"^\[(\d+\.\d+)\](.*)$")


def parse_lrc_time(line: str) -> tuple[float | None, str]:
    s = line.strip()
    m = TS_RE.match(s)
    if m:
        mins = int(m.group(1))
        secs = float(m.group(2))
        return round(mins * 60.0 + secs, 2), m.group(3).strip()
    m2 = TS_MALFORMED_SEC_RE.match(s)
    if m2:
        secs = float(m2.group(1))
        return round(secs, 2), m2.group(2).strip()
    return None, s


def split_bilingual(text: str) -> tuple[str, str]:
    if "|" in text:
        en, zh = text.split("|", 1)
        return en.strip(), zh.strip()
    return text.strip(), ""


def normalize_slug(w: str) -> str:
    s = w.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "word"


def normalize_ipa(raw: Any) -> str:
    if not raw:
        return ""
    s = str(raw).strip()
    if not s:
        return ""
    if s.startswith("[") and s.endswith("]"):
        s = "/" + s[1:-1].strip() + "/"
    elif not s.startswith("/"):
        s = f"/{s}/"
    return s


POS_RE = re.compile(
    r"^(n\.|v\.|vt\.|vi\.|adj\.|adv\.|prep\.|conj\.|pron\.|int\.|num\.|art\.|aux\.|abbr\.|pl\.|det\.|modal\s+v\.|phr\.)\s*(.*)$",
    re.IGNORECASE,
)


def parse_xlsx_senses(meaning: Any) -> list[dict[str, str]]:
    if not meaning:
        return [{"pos": "", "zh": "（暂无释义）", "en": ""}]
    senses: list[dict[str, str]] = []
    for raw_line in str(meaning).splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m = POS_RE.match(line)
        if m:
            pos = m.group(1).lower()
            zh = m.group(2).strip()
            senses.append({"pos": pos, "zh": zh or line, "en": ""})
        else:
            senses.append({"pos": "", "zh": line, "en": ""})
    return senses or [{"pos": "", "zh": str(meaning).strip(), "en": ""}]


# ---------- Fetch Chinese Titles from ncego.com ----------

def fetch_ncego_titles(book: int) -> dict[int, str]:
    """Fetch authentic Chinese lesson titles from ncego.com/books/nce{book}."""
    url = f"https://ncego.com/books/nce{book}"
    titles: dict[int, str] = {}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (NCE-Atlas-Builder)"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            body = resp.read().decode("utf-8", errors="replace")
        pattern = re.compile(
            r"Lesson\s+(\d+)\b[\s\S]{0,250}?<small[^>]*>([\s\S]{1,120}?)</small>",
            re.IGNORECASE,
        )
        for m in pattern.finditer(body):
            num = int(m.group(1))
            zh = html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
            if zh and re.search(r"[\u4e00-\u9fff]", zh):
                titles[num] = zh
    except Exception:
        pass
    return titles


# ---------- LRC Parsing ----------

def parse_unit_lrc(book: int, unit_idx: int, lrc_path: Path) -> dict[str, Any]:
    raw_lines: list[tuple[float, str, str]] = []
    text = lrc_path.read_text(encoding="utf-8", errors="replace")
    for raw in text.splitlines():
        t, rest = parse_lrc_time(raw)
        if t is None or not rest:
            continue
        en, zh = split_bilingual(rest)
        if not en and not zh:
            continue
        # Strip Book 1 unit 21 junk first line "English | 英语"
        if en.strip().lower() == "english" and zh.strip() == "英语":
            continue
        raw_lines.append((t, en, zh))

    title_zh = ""
    question_en = ""
    question_zh = ""
    idx = 0

    if book == 1:
        # Strip "Lesson N"
        if idx < len(raw_lines) and re.match(r"^lesson\s+\d+", raw_lines[idx][1], re.I):
            idx += 1
        # Extract title line if followed by "Listen to the tape..."
        if idx < len(raw_lines):
            # Look ahead for "Listen to the tape"
            listen_idx = None
            for k in range(idx, min(idx + 3, len(raw_lines))):
                if "listen to the tape" in raw_lines[k][1].lower():
                    listen_idx = k
                    break
            if listen_idx is not None:
                if listen_idx > idx:
                    title_zh = raw_lines[idx][2]
                idx = listen_idx + 1
                # Next line is listening question
                if idx < len(raw_lines) and (raw_lines[idx][1].endswith("?") or raw_lines[idx][2].endswith("？")):
                    question_en = raw_lines[idx][1]
                    question_zh = raw_lines[idx][2]
                    idx += 1
    elif book == 2:
        if idx < len(raw_lines) and (raw_lines[idx][1].endswith("?") or raw_lines[idx][2].endswith("？")):
            question_en = raw_lines[idx][1]
            question_zh = raw_lines[idx][2]
            idx += 1
    else:
        # Book 3 & 4
        if idx < len(raw_lines) and re.match(r"^lesson\s+\d+", raw_lines[idx][1], re.I):
            idx += 1
        # Title line (usually not ending with ? and short)
        if idx < len(raw_lines) and not raw_lines[idx][1].endswith("?") and len(raw_lines[idx][1]) < 80:
            title_zh = raw_lines[idx][2]
            idx += 1
        # Question line
        if idx < len(raw_lines) and (raw_lines[idx][1].endswith("?") or raw_lines[idx][2].endswith("？")):
            question_en = raw_lines[idx][1]
            question_zh = raw_lines[idx][2]
            idx += 1

    body = raw_lines[idx:]
    lines: list[dict[str, Any]] = []
    for i, (t, en, zh) in enumerate(body):
        t_clean = max(0.0, round(t, 2))
        if lines and t_clean < lines[-1]["t"]:
            t_clean = lines[-1]["t"]
        lines.append({"t": t_clean, "end": t_clean, "en": en, "zh": zh})

    for i, ln in enumerate(lines):
        est = max(2.5, len(ln["en"]) * 0.08)
        if i + 1 < len(lines) and lines[i + 1]["t"] > ln["t"]:
            ln["end"] = round(lines[i + 1]["t"], 2)
        else:
            ln["end"] = round(ln["t"] + est, 2)

    duration = lines[-1]["end"] if lines else 0.0
    return {
        "titleZh": title_zh,
        "questionEn": question_en,
        "questionZh": question_zh,
        "lines": lines,
        "duration": duration,
    }


# ---------- Notes Parsing ----------

def parse_book_notes(book: int, unit_count: int, md_path: Path) -> dict[int, str]:
    """Return mapping unit_idx (0-based) -> cleaned markdown notes."""
    text = md_path.read_text(encoding="utf-8", errors="replace")
    # Split by top-level "# " headers
    sections: list[tuple[str, list[str]]] = []
    cur_header: str | None = None
    cur_body: list[str] = []
    for line in text.splitlines():
        if re.match(r"^#\s+", line):
            if cur_header is not None:
                sections.append((cur_header, cur_body))
            cur_header = line.lstrip("#").strip()
            cur_body = []
        else:
            cur_body.append(line)
    if cur_header is not None:
        sections.append((cur_header, cur_body))

    notes_by_unit: dict[int, list[str]] = defaultdict(list)

    for header, body_lines in sections:
        if not re.search(r"lesso+n", header, re.I):
            continue
        # Extract lesson numbers, supporting ranges like "2-4", "5-15" and lists like "55&56", "33&34&35"
        lesson_nums: list[int] = []
        for rm in re.finditer(r"(\d+)\s*[-–—]\s*(\d+)", header):
            a, b = int(rm.group(1)), int(rm.group(2))
            if a <= b and b - a <= 20:
                lesson_nums.extend(range(a, b + 1))
        if not lesson_nums:
            lesson_nums = [int(x) for x in re.findall(r"\d+", header)]
        if not lesson_nums:
            continue

        # Clean boilerplate headers like "#### Main knowledge"
        cleaned: list[str] = []
        for bl in body_lines:
            if re.match(r"^#{1,6}\s*main\s+knowledge\s*$", bl.strip(), re.I):
                continue
            cleaned.append(bl)
        content = "\n".join(cleaned).strip()
        content = re.sub(r"\n{3,}", "\n\n", content)
        if not content:
            continue

        target_units: set[int] = set()
        for n in lesson_nums:
            if book == 1:
                ui = (n - 1) // 2
            else:
                ui = n - 1
            if 0 <= ui < unit_count:
                target_units.add(ui)

        for ui in sorted(target_units):
            notes_by_unit[ui].append(content)

    return {ui: "\n\n---\n\n".join(parts) for ui, parts in notes_by_unit.items()}


# ---------- Stemming & Monotonic DP Vocab Alignment ----------

TOKEN_RE = re.compile(r"[a-zA-Z]+(?:'[a-zA-Z]+)?")


def simple_stems(word: str) -> set[str]:
    w = word.lower().strip()
    out = {w}
    if len(w) <= 2:
        return out
    if w.endswith("ies") and len(w) > 4:
        out.add(w[:-3] + "y")
    if w.endswith("es") and len(w) > 3:
        out.add(w[:-2])
    if w.endswith("s") and not w.endswith("ss") and len(w) > 3:
        out.add(w[:-1])
    if w.endswith("ied") and len(w) > 4:
        out.add(w[:-3] + "y")
    if w.endswith("ed") and len(w) > 4:
        out.add(w[:-2])
        out.add(w[:-1])
    if w.endswith("ing") and len(w) > 5:
        out.add(w[:-3])
        out.add(w[:-3] + "e")
    if w.endswith("er") and len(w) > 4:
        out.add(w[:-2])
    if w.endswith("est") and len(w) > 5:
        out.add(w[:-3])
    if w.endswith("ly") and len(w) > 4:
        out.add(w[:-2])
    return out


def align_vocab_to_units(
    vocab_words: list[str],
    unit_texts: list[str],
) -> list[int]:
    """
    Monotonic sequence DP alignment mapping each vocab word (in textbook order)
    to its unit index 0..U-1.
    """
    m = len(vocab_words)
    u = len(unit_texts)
    if m == 0 or u == 0:
        return []

    unit_lower = [t.lower() for t in unit_texts]
    unit_tokens: list[set[str]] = []
    unit_stems: list[set[str]] = []
    for t in unit_lower:
        toks = set(TOKEN_RE.findall(t))
        unit_tokens.append(toks)
        st = set()
        for tk in toks:
            st.update(simple_stems(tk))
        unit_stems.append(st)

    # Precompute match score matrix: match_score[i][j]
    # Strong bonus for exact token/phrase match, medium for stem match
    scores: list[list[float]] = []
    for i, raw_w in enumerate(vocab_words):
        w = raw_w.lower().strip()
        w_clean = re.sub(r"\([^)]*\)", "", w).strip()
        w_stems = simple_stems(w_clean) if " " not in w_clean else set()
        row = [0.0] * u
        for j in range(u):
            if " " in w_clean or "-" in w_clean:
                if w_clean and w_clean in unit_lower[j]:
                    row[j] = 10.0
                else:
                    parts = [p for p in TOKEN_RE.findall(w_clean) if len(p) > 2]
                    if parts and all(p in unit_tokens[j] for p in parts):
                        row[j] = 6.0
            else:
                if w_clean in unit_tokens[j]:
                    row[j] = 10.0
                elif w_stems & unit_stems[j]:
                    row[j] = 6.0
        scores.append(row)

    # Monotonic DP: dp[i][j] = best score assigning word i to unit j with a[0]<=...<=a[i]=j
    # Add tiny positional prior so unmatched words distribute smoothly along the diagonal
    NEG_INF = -1e18
    dp = [[NEG_INF] * u for _ in range(m)]
    parent = [[0] * u for _ in range(m)]

    for j in range(u):
        expected = 0.0
        prior = -0.05 * abs(j - expected)
        dp[0][j] = scores[0][j] + prior

    for i in range(1, m):
        expected = (i / max(1, m - 1)) * (u - 1)
        best_prev_val = NEG_INF
        best_prev_j = 0
        for j in range(u):
            # Transition from k <= j: running prefix max of dp[i-1][k]
            if dp[i - 1][j] > best_prev_val:
                best_prev_val = dp[i - 1][j]
                best_prev_j = j
            prior = -0.02 * abs(j - expected)
            # Slight preference for staying in same unit or advancing by 1
            step_bonus = 0.15 if (j == best_prev_j or j == best_prev_j + 1) else 0.0
            dp[i][j] = best_prev_val + scores[i][j] + prior + step_bonus
            parent[i][j] = best_prev_j

    # Backtrack
    best_last = max(range(u), key=lambda j: dp[m - 1][j])
    result = [0] * m
    cur = best_last
    for i in range(m - 1, -1, -1):
        result[i] = cur
        cur = parent[i][cur]
    return result


# ---------- Main Build ----------

def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    LESSONS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Load wychl_data.json
    with open(RAW_DIR / "wychl_data.json", encoding="utf-8") as f:
        wychl = json.load(f)
    us_books = wychl["us_books"]

    # 2. Load word-atlas.json
    with open(WORD_ATLAS_PATH, encoding="utf-8") as f:
        wa_list: list[dict[str, Any]] = json.load(f)

    wa_by_lower: dict[str, dict[str, Any]] = {}
    for item in wa_list:
        key = item["w"].lower().strip()
        if key not in wa_by_lower:
            wa_by_lower[key] = item

    # Unambiguous stem fallback map for word-atlas
    wa_stem_candidates: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in wa_list:
        w = item["w"].lower().strip()
        if " " not in w:
            for st in simple_stems(w):
                if st != w:
                    wa_stem_candidates[st].append(item)
    wa_by_stem: dict[str, dict[str, Any]] = {
        st: items[0] for st, items in wa_stem_candidates.items() if len(items) == 1
    }

    valid_topics = {t[0] for t in TOPICS}

    # 3. Parse all 4 books' lessons, LRC, Chinese titles, notes, and xlsx vocab
    all_units: list[dict[str, Any]] = []
    books_meta: list[dict[str, Any]] = []

    # Word registry: keyed by lowercase word
    word_records: dict[str, dict[str, Any]] = {}
    used_ids: set[str] = set()

    def get_or_create_word(
        raw_w: str,
        book: int,
        unit_id: str,
        xlsx_uk: Any = None,
        xlsx_us: Any = None,
        xlsx_meaning: Any = None,
        wa_override: dict[str, Any] | None = None,
    ) -> str:
        key = raw_w.lower().strip()
        if key in word_records:
            rec = word_records[key]
            if book not in rec["books"]:
                rec["books"].append(book)
                rec["books"].sort()
            if unit_id not in rec["units"]:
                rec["units"].append(unit_id)
            return rec["id"]

        wa = wa_override or wa_by_lower.get(key)
        if wa is None and " " not in key:
            for st in simple_stems(key):
                if st in wa_by_lower:
                    wa = wa_by_lower[st]
                    break
            if wa is None:
                wa = wa_by_stem.get(key)

        base_id = wa["id"] if wa else normalize_slug(raw_w)
        wid = base_id
        suffix = 2
        while wid in used_ids:
            wid = f"{base_id}-{suffix}"
            suffix += 1
        used_ids.add(wid)

        if wa:
            topic = wa.get("topic", "general")
            if topic not in valid_topics:
                topic = "general"
            ex = wa.get("ex") or []
            m_flags = MEDIA_IMG | MEDIA_UK | MEDIA_US | (MEDIA_EX if ex else 0)
            rec = {
                "id": wid,
                "w": raw_w.strip() if wa_override is None else wa["w"],
                "uk": wa.get("uk") or normalize_ipa(xlsx_uk),
                "us": wa.get("us") or normalize_ipa(xlsx_us),
                "senses": wa.get("senses") or parse_xlsx_senses(xlsx_meaning),
                "ex": ex,
                "col": wa.get("col") or [],
                "fam": wa.get("fam") or [],
                "syn": wa.get("syn") or [],
                "ant": wa.get("ant") or [],
                "tip": wa.get("tip") or "",
                "cefr": CEFR_LABELS[book - 1],
                "topic": topic,
                "m": m_flags,
                "atlasId": wa["id"],
                "books": [book],
                "units": [unit_id],
            }
            if wa.get("note"):
                rec["note"] = wa["note"]
        else:
            rec = {
                "id": wid,
                "w": raw_w.strip(),
                "uk": normalize_ipa(xlsx_uk),
                "us": normalize_ipa(xlsx_us),
                "senses": parse_xlsx_senses(xlsx_meaning),
                "ex": [],
                "col": [],
                "fam": [],
                "syn": [],
                "ant": [],
                "tip": "",
                "cefr": CEFR_LABELS[book - 1],
                "topic": "general",
                "m": 0,
                "books": [book],
                "units": [unit_id],
            }

        word_records[key] = rec
        return wid

    # Track running text word frequency for extra word-atlas enrichment
    lesson_text_wa_hits: Counter[str] = Counter()
    lesson_text_wa_books: dict[str, set[int]] = defaultdict(set)
    lesson_text_wa_units: dict[str, list[str]] = defaultdict(list)

    for b_idx, cfg in enumerate(BOOK_CONFIGS):
        book_id: int = cfg["id"]
        raw_units = us_books[b_idx]["units"]
        unit_count = len(raw_units)

        print(f"Processing Book {book_id} ({unit_count} units)...")
        ncego_titles = fetch_ncego_titles(book_id)
        notes_map = parse_book_notes(book_id, unit_count, RAW_DIR / "notes" / f"nce{book_id}.md")

        book_lessons_payload: dict[str, dict[str, Any]] = {}
        book_unit_summaries: list[dict[str, Any]] = []
        unit_texts_for_dp: list[str] = []

        for ui, u_raw in enumerate(raw_units):
            num = ui + 1
            unit_id = f"b{book_id}-{num:02d}"
            lrc_path = RAW_DIR / "lrc" / f"b{book_id}_{ui}.lrc"
            parsed = parse_unit_lrc(book_id, ui, lrc_path)

            if book_id == 1:
                l_from = 2 * num - 1
                l_to = 2 * num
                l_label = f"Lesson {l_from}–{l_to}"
                title_zh = ncego_titles.get(l_from) or parsed["titleZh"] or u_raw["title"]
            else:
                l_from = num
                l_to = num
                l_label = f"Lesson {num}"
                title_zh = ncego_titles.get(num) or parsed["titleZh"] or u_raw["title"]

            notes_md = notes_map.get(ui, "")
            summary: dict[str, Any] = {
                "id": unit_id,
                "book": book_id,
                "num": num,
                "lessonLabel": l_label,
                "lessonFrom": l_from,
                "lessonTo": l_to,
                "titleEn": u_raw["title"],
                "titleZh": title_zh,
                "lineCount": len(parsed["lines"]),
                "duration": parsed["duration"],
                "vocab": [],
                "hasNotes": bool(notes_md),
                "audio": u_raw["audio"],
            }
            if parsed["questionEn"]:
                summary["questionEn"] = parsed["questionEn"]
            if parsed["questionZh"]:
                summary["questionZh"] = parsed["questionZh"]

            book_unit_summaries.append(summary)
            book_lessons_payload[unit_id] = {
                "lines": parsed["lines"],
                "notes": notes_md,
            }

            full_en = " ".join(
                [u_raw["title"], parsed["questionEn"]] + [ln["en"] for ln in parsed["lines"]]
            )
            unit_texts_for_dp.append(full_en)

            # Collect running text word-atlas hits
            seen_in_unit: set[str] = set()
            for tok in TOKEN_RE.findall(full_en.lower()):
                if len(tok) < 2:
                    continue
                if tok in wa_by_lower:
                    lesson_text_wa_hits[tok] += 1
                    lesson_text_wa_books[tok].add(book_id)
                    if tok not in seen_in_unit:
                        seen_in_unit.add(tok)
                        lesson_text_wa_units[tok].append(unit_id)

        # Parse xlsx vocab and align via monotonic DP
        wb = openpyxl.load_workbook(RAW_DIR / "xlsx" / f"book{book_id}.xlsx", read_only=True)
        ws = wb.active
        xlsx_rows = list(ws.iter_rows(values_only=True))
        vocab_rows = [
            r for r in xlsx_rows[1:] if r and r[0] and str(r[0]).strip()
        ]
        vocab_words = [str(r[0]).strip() for r in vocab_rows]
        aligned_units = align_vocab_to_units(vocab_words, unit_texts_for_dp)

        book_vocab_ids: set[str] = set()
        for row, target_ui in zip(vocab_rows, aligned_units):
            w_str = str(row[0]).strip()
            uk_raw = row[1] if len(row) > 1 else None
            us_raw = row[2] if len(row) > 2 else None
            meaning_raw = row[3] if len(row) > 3 else None
            unit_id = book_unit_summaries[target_ui]["id"]
            wid = get_or_create_word(
                w_str,
                book=book_id,
                unit_id=unit_id,
                xlsx_uk=uk_raw,
                xlsx_us=us_raw,
                xlsx_meaning=meaning_raw,
            )
            if wid not in book_unit_summaries[target_ui]["vocab"]:
                book_unit_summaries[target_ui]["vocab"].append(wid)
            book_vocab_ids.add(wid)

        # Write public/data/lessons/b{book_id}.json
        with open(LESSONS_DIR / f"b{book_id}.json", "w", encoding="utf-8") as f:
            json.dump(book_lessons_payload, f, ensure_ascii=False, separators=(",", ":"))

        all_units.extend(book_unit_summaries)
        books_meta.append(
            {
                "id": book_id,
                "title": cfg["title"],
                "enTitle": cfg["enTitle"],
                "zhSubtitle": cfg["zhSubtitle"],
                "level": cfg["level"],
                "cefrBand": cfg["cefrBand"],
                "tagline": cfg["tagline"],
                "description": cfg["description"],
                "unitCount": unit_count,
                "lessonTotal": cfg["lessonTotal"],
                "vocabCount": len(book_vocab_ids),
                "groups": cfg["groups"],
            }
        )

    # 4. Add all additional word-atlas entries appearing in lesson texts (not in xlsx)
    extra_added = 0
    for tok, _freq in lesson_text_wa_hits.most_common():
        if tok in word_records:
            continue
        wa = wa_by_lower[tok]
        books_sorted = sorted(lesson_text_wa_books[tok])
        units_list = lesson_text_wa_units[tok][:12]
        if not books_sorted or not units_list:
            continue
        get_or_create_word(
            wa["w"],
            book=books_sorted[0],
            unit_id=units_list[0],
            wa_override=wa,
        )
        rec = word_records[tok]
        rec["books"] = books_sorted
        rec["units"] = units_list
        extra_added += 1

    # 4b. Retain all remaining Word Atlas IELTS entries so the full 7,298-word atlas is preserved.
    ielts_cefr_order = {"A1": 0, "A2": 1, "B1": 2, "B2": 3, "C1": 4, "C2": 5}
    linked_atlas_ids = {r["atlasId"] for r in word_records.values() if r.get("atlasId")}
    ielts_extra: list[dict[str, Any]] = []
    for wa in wa_list:
        wa_id = wa["id"]
        key = wa["w"].lower().strip()
        if wa_id in linked_atlas_ids or key in word_records:
            continue
        wid = wa_id
        suffix = 2
        while wid in used_ids:
            wid = f"{wa_id}-{suffix}"
            suffix += 1
        used_ids.add(wid)
        linked_atlas_ids.add(wa_id)
        topic = wa.get("topic", "general")
        if topic not in valid_topics:
            topic = "general"
        ex = wa.get("ex") or []
        m_flags = MEDIA_IMG | MEDIA_UK | MEDIA_US | (MEDIA_EX if ex else 0)
        rec = {
            "id": wid,
            "w": wa["w"],
            "uk": wa.get("uk") or "",
            "us": wa.get("us") or "",
            "senses": wa.get("senses") or [],
            "ex": ex,
            "col": wa.get("col") or [],
            "fam": wa.get("fam") or [],
            "syn": wa.get("syn") or [],
            "ant": wa.get("ant") or [],
            "tip": wa.get("tip") or "",
            "cefr": wa.get("cefr") or "B2",
            "topic": topic,
            "m": m_flags,
            "atlasId": wa_id,
            "books": [],
            "units": [],
        }
        if wa.get("note"):
            rec["note"] = wa["note"]
        word_records[key] = rec
        ielts_extra.append(rec)

    # 5. Finalize and write words.json and books.json
    words_list = list(word_records.values())
    words_list.sort(
        key=lambda e: (
            e["books"][0] if e["books"] else 10 + ielts_cefr_order.get(e["cefr"], 9),
            e["w"].lower(),
        )
    )

    with open(OUT_DIR / "words.json", "w", encoding="utf-8") as f:
        json.dump(words_list, f, ensure_ascii=False, separators=(",", ":"))

    books_payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "topics": TOPICS,
        "cefr": CEFR_LABELS + ["A1", "A2", "B1", "B2", "C1", "C2"],
        "books": books_meta,
        "units": all_units,
    }
    with open(OUT_DIR / "books.json", "w", encoding="utf-8") as f:
        json.dump(books_payload, f, ensure_ascii=False, separators=(",", ":"))

    # Verification summary
    enriched = sum(1 for w in words_list if w.get("atlasId"))
    word_ids = {w["id"] for w in words_list}
    missing_refs = [
        (u["id"], vid)
        for u in all_units
        for vid in u["vocab"]
        if vid not in word_ids
    ]
    print(f"Done! Books: {len(books_meta)}, Units: {len(all_units)}")
    print(f"Words: {len(words_list)} (enriched with atlasId: {enriched}, extra lesson words: {extra_added})")
    print(f"Missing unit.vocab refs: {len(missing_refs)}")
    assert len(books_meta) == 4
    assert len(all_units) == 276
    assert len(missing_refs) == 0


if __name__ == "__main__":
    main()
