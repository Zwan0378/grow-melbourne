"""Step 5: never trust the model. Whatever it returns, only candidate plants can get through."""
from __future__ import annotations

import re
from typing import Any

MAX_PICKS = 5
MAX_REASON = 200

# http(s) links, www., or a bare domain such as "bunnings.com.au"
_URL = re.compile(r"https?://|www\.|\b[a-z0-9-]+\.(?:com|net|org|edu|gov|io|co|au|nz|uk)\b", re.IGNORECASE)


# Claims the spec says a reason must never make (3.1): safe for pipes or power lines, root depth, roots that
# will not reach services, approval by an asset owner. The prompt tells the model not to; this catches the ones
# that slip through. Narrow on purpose: "safe nesting for birds" is fine, "safe near pipes" is not.
_FORBIDDEN_CLAIM = re.compile(
    r"\b(?:safe|safely|suitable|ok|okay|fine)\s+(?:for|near|around|beside|under|over|next to)\s+(?:\w+\s+){0,3}(?:pipes?|pipework|services?|drains?|sewers?|power\s*lines?|powerlines?|overhead\s+lines?|wires?|cables?)\b"
    r"|\broot\s+(?:depth|system)s?\b"
    r"|\broots?\b[^.]{0,40}\b(?:shallow|short|non-invasive|not\s+(?:reach|enter|damage|intrude|invade|affect)|won't|will\s+not|do(?:es)?\s+not|never)\b"
    r"|\b(?:approved|approval|cleared|clearance\s+(?:is\s+)?(?:given|granted|complete))\b"
    r"|\bno\s+risk\b|\brisk[- ]free\b",
    re.IGNORECASE,
)


_HYPHENS = {"\u2010": "-", "\u2011": "-"}  # models like to write "full-sun" with a non-breaking hyphen


def clean_reason(text: str) -> str:
    text = "".join(_HYPHENS.get(ch, ch) for ch in text)
    return " ".join(text.split())  # drops newlines/tabs (and non-breaking spaces), doubled spaces, and strips the ends


def validate_picks(payload: Any, candidate_ids: set[str]) -> list[tuple[str, str]]:
    """Returns [(id, reason)] in the model's order. Empty means nothing usable."""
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
        if pid not in candidate_ids or pid in seen:
            continue
        seen.add(pid)  # dedupe first (step 3): the first occurrence of an id is the only one considered
        reason = clean_reason(reason)
        if not reason or _URL.search(reason) or _FORBIDDEN_CLAIM.search(reason):
            continue
        out.append((pid, reason[:MAX_REASON].rstrip()))
        if len(out) == MAX_PICKS:
            break
    return out
