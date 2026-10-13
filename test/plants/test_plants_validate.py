"""Extra cases for backend/plants/validate.py: reason cleaning and validate_picks edge cases."""
# ------------------------------------------------------------
# Extra cases for validate.py: clean_reason on catalogue text, and validate_picks edge cases.
# Data flow: this is step 5 of PlantService.recommend; every pick the model returns must pass here to become a card.
# A pick is an id plus the name of a reason field ("light", "wildlife", "size"); the card text comes from the catalogue.
# test_plants_units.py already covers the basics; this file only adds boundaries that are not repeated there.
# Related: backend/plants/validate.py, backend/plants/reasons.py, backend/plants/service.py.
# ------------------------------------------------------------
from __future__ import annotations

import pytest

from plants.validate import MAX_PICKS, clean_reason, validate_picks

CHOICES = {pid: {"light": f"Light {pid}.", "wildlife": f"Birds {pid}.", "size": f"Size {pid}."} for pid in "abcdefg"}


# clean_reason normalises non-breaking spaces, zero-width characters, U+2011 hyphens and curly quotes, and collapses whitespace.
def test_clean_reason_normalises_unicode_and_whitespace():
    assert clean_reason("Full‑sun  ​plant here\n") == "Full-sun plant here"
    assert clean_reason("It’s fine") == "It's fine"


# A reason that is only whitespace cleans to an empty string.
def test_clean_reason_of_blank_text_is_empty():
    assert clean_reason(" \n\t  ") == ""


# Each of the three field names passes, and the pair returned is the id with that name.
@pytest.mark.parametrize("key", ["light", "wildlife", "size"])
def test_each_reason_field_name_passes(key):
    assert validate_picks({"picks": [{"id": "a", "reason": key}]}, CHOICES) == [("a", key)]


# Anything that is not exactly a field name the candidate has is dropped, and drops only its own pick.
@pytest.mark.parametrize("reason", ["Light a.", "Safe for pipes and power lines.", "LIGHT", "light ", "colour", "", "0"])
def test_free_text_or_unknown_field_drops_only_its_own_pick(reason):
    out = validate_picks({"picks": [{"id": "a", "reason": reason}, {"id": "b", "reason": "wildlife"}]}, CHOICES)
    assert out == [("b", "wildlife")]


# A field the candidate lacks (empty or over-long in the table) cannot be named for it.
def test_missing_field_cannot_be_named():
    choices = {"a": {"light": "Sun."}, "b": {"light": "Sun.", "size": "1 m."}}
    assert validate_picks({"picks": [{"id": "a", "reason": "size"}, {"id": "b", "reason": "size"}]}, choices) == [("b", "size")]


# Dropped picks (unknown id or duplicate) do not use up the five slots, and the model's order is kept.
def test_cap_counts_only_accepted_picks_and_order_is_kept():
    picks = [{"id": "zzz", "reason": "light"}] + [{"id": c, "reason": "light"} for c in "gfedcba"]
    out = validate_picks({"picks": picks}, CHOICES)
    assert [i for i, _ in out] == list("gfedc") and len(out) == MAX_PICKS


# Malformed items (non-string reason or id, non-dict, missing fields) are ignored, never raised.
def test_malformed_items_are_ignored_not_raised():
    payload = {"picks": [{"id": "b", "reason": 0}, {"id": 3, "reason": "light"}, "junk", None, {"id": "c"}, {"reason": "light"}]}
    assert validate_picks(payload, CHOICES) == []


# A non-dict payload, a non-list picks, or an empty list all give an empty result.
@pytest.mark.parametrize("payload", [None, [], "picks", {"picks": "a"}, {"picks": {}}, {"picks": []}, {"other": 1}])
def test_non_conforming_payloads_give_empty(payload):
    assert validate_picks(payload, CHOICES) == []


# With an empty candidate set (nothing survived the hard filter) no pick can pass.
def test_empty_candidate_set_accepts_nothing():
    assert validate_picks({"picks": [{"id": "a", "reason": "light"}]}, {}) == []
