"""Extra cases for backend/plants/validate.py: reason cleaning, the 'no guarantees' filter, and validate_picks edge cases."""
# ------------------------------------------------------------
# Extra cases for validate.py: reason cleaning, the 'no guarantees' filter, and validate_picks edge cases.
# Data flow: this is step 5 of PlantService.recommend; every pick the model returns must pass here to become a card.
# test_plants_units.py already covers the basics; this file only adds boundaries that are not repeated there.
# Related: backend/plants/validate.py, backend/plants/service.py, backend/tests/test_plants_units.py.
# ------------------------------------------------------------
from __future__ import annotations

import pytest

from plants.validate import MAX_PICKS, MAX_REASON, assures_a_service, clean_reason, validate_picks

IDS = set("abcdefg")


# clean_reason normalises non-breaking spaces, zero-width characters, U+2011 hyphens and curly quotes, and collapses whitespace.
def test_clean_reason_normalises_unicode_and_whitespace():
    assert clean_reason("Full\u2011sun  \u200bplant\u00a0here\n") == "Full-sun plant here"
    assert clean_reason("It\u2019s fine") == "It's fine"


# A reason that is only whitespace cleans to an empty string.
def test_clean_reason_of_blank_text_is_empty():
    assert clean_reason(" \n\t \u00a0") == ""


# Utility guarantees (safe for pipes or lines, shallow roots, approved, no approval needed) are all flagged.
@pytest.mark.parametrize("reason", [
    "Safe for pipes and power lines.",
    "Roots are shallow so fine near pipes.",
    "Has non-invasive roots.",
    "No approval is required near services.",
    "It is not a problem for drains.",
    "Suitable for use under power lines.",
    "Won't damage pipes.",
    "Approved for planting.",
])
def test_utility_guarantees_are_detected(reason):
    assert assures_a_service(reason)


# Ordinary descriptions, explicit 'not confirmed' limitations and wildlife-habitat wording are not flagged.
@pytest.mark.parametrize("reason", [
    "Tolerates clay and part shade.",
    "Good for small birds and a sunny bed.",
    "Compact size suits your narrow plot.",
    "Provides safe nesting for small birds.",
    "Asset-owner clearance is not confirmed for pipes.",
])
def test_ordinary_and_limitation_reasons_are_not_flagged(reason):
    assert not assures_a_service(reason)


# A flagged reason drops only its own pick; other picks in the same reply survive.
def test_guarantee_reasons_drop_only_their_own_pick():
    out = validate_picks({"picks": [
        {"id": "a", "reason": "Safe for pipes and power lines."},
        {"id": "b", "reason": "Tolerates clay and part shade."},
    ]}, IDS)
    assert out == [("b", "Tolerates clay and part shade.")]


# Dropped picks (unknown id or duplicate) do not use up the five slots, and the model's order is kept.
def test_cap_counts_only_accepted_picks_and_order_is_kept():
    picks = [{"id": "zzz", "reason": "no such plant"}] + [{"id": c, "reason": f"ok {c}"} for c in "gfedcba"]
    out = validate_picks({"picks": picks}, IDS)
    assert [i for i, _ in out] == list("gfedc") and len(out) == MAX_PICKS


# Over-long reasons are cut to at most 200 characters without a trailing space.
def test_truncation_leaves_no_trailing_space():
    out = validate_picks({"picks": [{"id": "a", "reason": "x" * 198 + " y y"}]}, IDS)
    reason = out[0][1]
    assert len(reason) <= MAX_REASON and reason == reason.rstrip()


# Malformed items (blank reason, non-string reason or id, non-dict, missing fields) are ignored, never raised.
def test_malformed_items_are_ignored_not_raised():
    payload = {"picks": [{"id": "a", "reason": "   "}, {"id": "b", "reason": 5}, {"id": 3, "reason": "x"},
                         "junk", None, {"id": "c"}, {"reason": "no id"}]}
    assert validate_picks(payload, IDS) == []


# A non-dict payload, a non-list picks, or an empty list all give an empty result.
@pytest.mark.parametrize("payload", [None, [], "picks", {"picks": "a"}, {"picks": {}}, {"picks": []}, {"other": 1}])
def test_non_conforming_payloads_give_empty(payload):
    assert validate_picks(payload, IDS) == []


# With an empty candidate set (nothing survived the hard filter) no pick can pass.
def test_empty_candidate_set_accepts_nothing():
    assert validate_picks({"picks": [{"id": "a", "reason": "fine"}]}, set()) == []
