"""Only screened candidate IDs and complete catalogue-backed reasons may pass."""
from __future__ import annotations

import unicodedata
from collections.abc import Collection, Mapping
from typing import Any

MAX_PICKS = 5
MAX_REASON = 200
_HYPHENS = {"\u2010": "-", "\u2011": "-"}


def clean_reason(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).replace("’", "'")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Cf")
    text = "".join(_HYPHENS.get(ch, ch) for ch in text)
    return " ".join(text.split())


def validate_picks(payload: Any, candidate_reasons: Mapping[str, Collection[str]]) -> list[tuple[str, str]]:
    """Keep model order; compare the whole reason, never a truncated prefix.

    The mapping is built from the server's catalogue, never from model output.
    This also rejects paraphrased, cross-sentence and implied unsupported claims.
    """
    if not isinstance(payload, dict) or not isinstance(payload.get("picks"), list):
        return []
    seen: set[str] = set()
    out: list[tuple[str, str]] = []
    for item in payload["picks"]:
        if not isinstance(item, dict):
            continue
        pid, reason = item.get("id"), item.get("reason")
        if not isinstance(pid, str) or not isinstance(reason, str):
            continue
        if pid not in candidate_reasons or pid in seen:
            continue
        seen.add(pid)
        reason = clean_reason(reason)
        if not reason or len(reason) > MAX_REASON or reason not in candidate_reasons[pid]:
            continue
        out.append((pid, reason))
        if len(out) == MAX_PICKS:
            break
    return out
