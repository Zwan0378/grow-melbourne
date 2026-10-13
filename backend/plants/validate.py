"""Only screened candidate IDs and a named catalogue field may pass as a reason."""
from __future__ import annotations

import unicodedata
from collections.abc import Mapping
from typing import Any

MAX_PICKS = 5
MAX_REASON = 200
# the model names the field that explains a pick; the interface shows that field's catalogue text
REASON_KEYS = ("light", "wildlife", "size")
_HYPHENS = {"\u2010": "-", "\u2011": "-"}


def clean_reason(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).replace("\u2019", "'")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Cf")
    text = "".join(_HYPHENS.get(ch, ch) for ch in text)
    return " ".join(text.split())


def validate_picks(payload: Any, candidate_reasons: Mapping[str, Mapping[str, str]]) -> list[tuple[str, str]]:
    """Keep model order; return (id, reason key) pairs.

    The mapping is built from the server's catalogue, never from model output, so a pick can only
    name a screened candidate and one of the reason fields that candidate actually has.
    """
    if not isinstance(payload, dict) or not isinstance(payload.get("picks"), list):
        return []
    seen: set[str] = set()
    out: list[tuple[str, str]] = []
    for item in payload["picks"]:
        if not isinstance(item, dict):
            continue
        pid, key = item.get("id"), item.get("reason")
        if not isinstance(pid, str) or not isinstance(key, str):
            continue
        if pid not in candidate_reasons or pid in seen or key not in candidate_reasons[pid]:
            continue
        seen.add(pid)
        out.append((pid, key))
        if len(out) == MAX_PICKS:
            break
    return out
