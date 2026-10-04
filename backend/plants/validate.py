"""Step 5: never trust the model. Whatever it returns, only candidate plants can get through."""
from __future__ import annotations

import re
import unicodedata
from typing import Any

MAX_PICKS = 5
MAX_REASON = 200

# http(s) links, www., or a bare domain such as "bunnings.com.au"
_URL = re.compile(r"https?://|www\.|\b[a-z0-9-]+\.(?:com|net|org|edu|gov|io|co|au|nz|uk)\b", re.IGNORECASE)


_SERVICE = re.compile(
    r"\b(?:pipes?|pipework|services?|utilities|drains?|sewers?|power\s*lines?|powerlines?|overhead\s+lines?|wires?|cables?|mains)\b",
    re.IGNORECASE,
)
_ASSURANCE = re.compile(
    r"\b(?:safe|safely|safety|harmless|no\s+(?:risks?|harm|damage|threat|danger|problems?|issues?|concerns?)|risk[- ]free"
    r"|(?:not|never)\s+(?:\w+\s+){0,2}(?:a|an)\s+(?:problem|issue|concern|risk|threat|worry)"
    r"|(?:stays?|staying|remains?|is|are|keeps\s+(?:it|them|itself))\s+(?:well\s+)?(?:clear|away)\s+(?:of|from)"
    r"|(?:won't|will\s+not|never|cannot|can't|do\s+not|does\s+not|doesn't|don't|without|not)\s+(?:\w+\s+){0,3}(?:damag|harm|affect|disturb|interfer|threaten|reach|enter|invad|spread|extend)\w*)\b",
    re.IGNORECASE,
)
_ROOT_CLAIM = re.compile(
    r"\broot\s+depth\b|\b(?:shallow|short|non[- ]invasive|non[- ]aggressive)\s+roots?\b"
    r"|\broots?\b.{0,35}\b(?:shallow|short|non[- ]invasive|non[- ]aggressive|not\s+invasive|not\s+aggressive)\b",
    re.IGNORECASE,
)
_APPROVAL = re.compile(r"\b(?:approved|approval|cleared|clearance\s+(?:is\s+)?(?:given|granted|complete))\b", re.IGNORECASE)
_APPROVAL_EXEMPTION = re.compile(
    r"\bno\s+(?:\w+\s+){0,3}(?:approval|clearance|permission)\s+(?:is\s+)?(?:required|needed|necessary)\b"
    r"|\b(?:approval|clearance|permission)\s+(?:is\s+)?(?:not|never)\s+(?:required|needed|necessary)\b"
    r"|\b(?:do\s+not|don't|does\s+not|doesn't|no\s+need\s+to)\s+(?:need|require|obtain|seek)\s+(?:\w+\s+){0,3}(?:approval|clearance|permission)\b",
    re.IGNORECASE,
)
_SERVICE_SUITABILITY = re.compile(
    r"\b(?:suitable|ideal|perfect|fine|okay|ok|compatible)\s+(?:for|near|around|under|beside|over|next\s+to|with)\s+(?:\w+\s+){0,3}"
    + _SERVICE.pattern, re.IGNORECASE,
)
_CLAUSES = re.compile(r"[.!?;,]|\b(?:and|but|however|although)\b", re.IGNORECASE)
_NEGATED_BEFORE = re.compile(
    r"(?:\b(?:not|no|without)\s+(?:(?:a|an|any|site|local|asset[- ]owner|documented|confirmed|guaranteed)\s+){0,4}"
    r"|\b(?:cannot|can't|do\s+not|don't|never)\s+(?:assume|infer|guarantee|claim|confirm)(?:\s+\w+){0,5}\s+"
    r"|\bno\s+guarantee(?:\s+\w+){0,5}\s+)$", re.IGNORECASE,
)
_UNKNOWN_AFTER = re.compile(
    r"^(?:\s+(?:near|for|around|under|of)\s+[^.!?;,]{1,45}?)?\s*"
    r"(?:(?:is|are|was|were|has|have)\s+)?(?:not\s+(?:been\s+)?"
    r"(?:established|assessed|confirmed|documented|known|guaranteed|proven|determined)|unknown|uncertain|unconfirmed|unverified)\b",
    re.IGNORECASE,
)
_WILDLIFE_SAFETY = re.compile(r"\bsafe\s+(?:nesting|shelter|habitat|refuge)\s+for\s+(?:(?:small|native|local)\s+)?(?:birds|wildlife|insects)\b", re.IGNORECASE)


def _asserted(pattern: re.Pattern, clause: str) -> bool:
    for match in pattern.finditer(clause):
        if not _NEGATED_BEFORE.search(clause[:match.start()]) and not _UNKNOWN_AFTER.search(clause[match.end():]):
            return True
    return False


def assures_a_service(text: str) -> bool:
    """Reject positive utility/root guarantees while retaining explicit limitations.

    Utility context spans the reason, including a question followed by an assurance.
    Negation applies only to its clause, so a warning cannot excuse a later guarantee.
    """
    service_context = bool(_SERVICE.search(text))
    for clause in _CLAUSES.split(text):
        clause = _WILDLIFE_SAFETY.sub("wildlife habitat", clause)
        if _APPROVAL_EXEMPTION.search(clause):
            return True
        if _asserted(_ROOT_CLAIM, clause) or _asserted(_APPROVAL, clause) or _asserted(_SERVICE_SUITABILITY, clause):
            return True
        if (service_context or re.search(r"\broots?\b", text, re.IGNORECASE)) and _asserted(_ASSURANCE, clause):
            return True
    return False


_HYPHENS = {"\u2010": "-", "\u2011": "-"}  # models like to write "full-sun" with a non-breaking hyphen


def clean_reason(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).replace("’", "'")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Cf")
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
        if not reason or _URL.search(reason) or assures_a_service(reason):
            continue
        reason = reason[:MAX_REASON].rstrip()
        # Truncation must not turn a qualification into an unqualified guarantee.
        if assures_a_service(reason):
            continue
        out.append((pid, reason))
        if len(out) == MAX_PICKS:
            break
    return out
