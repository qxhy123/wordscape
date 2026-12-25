#!/usr/bin/env python3
"""Assemble Modern Family Album USA (Brooklyn Days) — 54 episodes, 10 acts, 4 native English accents."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from spoken_cast import ACTS, CAST
from spoken_ep_01_03 import EPISODES as EP_01_03
from spoken_ep_04_06 import EPISODES as EP_04_06
from spoken_ep_07_09 import EPISODES as EP_07_09
from spoken_ep_10_12 import EPISODES as EP_10_12
from spoken_ep_13_15 import EPISODES as EP_13_15
from spoken_ep_16_18 import EPISODES as EP_16_18
from spoken_ep_19_21 import EPISODES as EP_19_21
from spoken_ep_22_24 import EPISODES as EP_22_24
from spoken_ep_25_27 import EPISODES as EP_25_27
from spoken_ep_28_30 import EPISODES as EP_28_30
from spoken_ep_31_33 import EPISODES as EP_31_33
from spoken_ep_34_36 import EPISODES as EP_34_36
from spoken_ep_37_39 import EPISODES as EP_37_39
from spoken_ep_40_42 import EPISODES as EP_40_42
from spoken_ep_43_45 import EPISODES as EP_43_45
from spoken_ep_46_48 import EPISODES as EP_46_48
from spoken_ep_49_51 import EPISODES as EP_49_51
from spoken_ep_52_54 import EPISODES as EP_52_54

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "spoken.json"
# Extra dialogue written for 言洲, inserted into the upstream scripts:
# {"sp-01": [{"after": <original line index>, "lines": [{speaker, en, zh, note?}, ...]}, ...]}
EXTRA = Path(__file__).resolve().parent / "spoken_extra.json"


def merge_extra(ep: dict, inserts: list[dict]) -> None:
    """Insert extra lines after original line indices.

    Original lines keep their upstream mp3 names (000.mp3 …) so deployed audio and
    caches stay valid; inserted lines get their own names (x01.mp3 …) in script order.
    """
    original = ep["lines"]
    for i, line in enumerate(original):
        line["audio"] = f"audio/spoken/{ep['id']}/{i:03d}.mp3"
    speakers = {l["speaker"] for l in original}
    blocks: dict[int, list[dict]] = {}
    for block in inserts:
        after = block["after"]
        assert 0 <= after < len(original), f"{ep['id']}: insert after {after} is out of range"
        assert after not in blocks, f"{ep['id']}: two inserts after line {after}"
        assert block["lines"], f"{ep['id']}: empty insert after line {after}"
        for line in block["lines"]:
            assert line["speaker"] in speakers, f"{ep['id']}: inserted speaker {line['speaker']} is not in this episode"
        blocks[after] = block["lines"]
    merged: list[dict] = []
    extra_n = 0
    for i, line in enumerate(original):
        merged.append(line)
        for new in blocks.get(i, []):
            extra_n += 1
            merged.append({**new, "audio": f"audio/spoken/{ep['id']}/x{extra_n:02d}.mp3"})
    ep["lines"] = merged


def main() -> int:
    cast_by_id = {c["id"]: c for c in CAST}
    cast_ids = set(cast_by_id)
    episodes = [
        *EP_01_03,
        *EP_04_06,
        *EP_07_09,
        *EP_10_12,
        *EP_13_15,
        *EP_16_18,
        *EP_19_21,
        *EP_22_24,
        *EP_25_27,
        *EP_28_30,
        *EP_31_33,
        *EP_34_36,
        *EP_37_39,
        *EP_40_42,
        *EP_43_45,
        *EP_46_48,
        *EP_49_51,
        *EP_52_54,
    ]
    episodes.sort(key=lambda e: int(e["num"]))
    extra = json.loads(EXTRA.read_text(encoding="utf-8")) if EXTRA.exists() else {}
    unknown = set(extra) - {ep["id"] for ep in episodes}
    assert not unknown, f"spoken_extra.json has unknown episodes: {sorted(unknown)}"
    for ep in episodes:
        merge_extra(ep, extra.get(ep["id"], []))

    seen_ids: set[str] = set()
    for ep in episodes:
        assert ep["id"] not in seen_ids, f"duplicate episode id {ep['id']}"
        seen_ids.add(ep["id"])
        assert ep["lines"], f"{ep['id']} has no lines"
        for i, line in enumerate(ep["lines"]):
            assert line["speaker"] in cast_ids, f"{ep['id']} line {i}: unknown speaker {line['speaker']}"
            assert line["en"].strip() and line["zh"].strip(), f"{ep['id']} line {i}: empty text"
            line["idx"] = i
            line.setdefault("dur", 0.0)
        ep.setdefault("duration", 0.0)
        ep["lineCount"] = len(ep["lines"])
        ep["speakers"] = list(dict.fromkeys(l["speaker"] for l in ep["lines"] if l["speaker"] != "host"))
        ep["exprCount"] = len(ep.get("expressions", []))
        ep["drillCount"] = len(ep.get("drills", []))
        ep["phoneticCount"] = len(ep.get("phonetics", []))
        if not ep.get("accents"):
            derived: list[str] = []
            for sid in ep["speakers"]:
                acc = cast_by_id[sid].get("accent")
                if acc and acc not in derived:
                    derived.append(acc)
            ep["accents"] = derived

    all_accents: list[str] = []
    for c in CAST:
        acc = c.get("accent")
        if acc and acc not in all_accents:
            all_accents.append(acc)

    payload = {
        "id": "brooklyn-days",
        "title": "现代版走遍美国",
        "enTitle": "Brooklyn Days",
        "subtitle": f"2026 纽约与跨国实景口语剧 · {len(episodes)} 集 {len(ACTS)} 幕 · {len(all_accents)} 种真实口音",
        "season": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "cast": CAST,
        "acts": ACTS,
        "accents": all_accents,
        "episodeCount": len(episodes),
        "lineCount": sum(ep["lineCount"] for ep in episodes),
        "exprCount": sum(ep["exprCount"] for ep in episodes),
        "drillCount": sum(ep["drillCount"] for ep in episodes),
        "phoneticCount": sum(ep["phoneticCount"] for ep in episodes),
        "episodes": episodes,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"Wrote {OUT} ({payload['episodeCount']} episodes, {payload['lineCount']} lines, "
        f"{payload['exprCount']} expressions, {payload['drillCount']} drills, "
        f"{payload['phoneticCount']} phonetics, {len(all_accents)} accents)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
