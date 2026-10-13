"""Request/response contract tests for backend/plants/schemas.py (no model, no database rows)."""
# ------------------------------------------------------------
# Unit tests for schemas.py: clean_description, PlantRequest field boundaries, pots clearing the safety flags,
# and the relationship between OUTPUT_SCHEMA and strict_subset. Pure functions and pydantic models only.
# Data flow: these rules are the first gate of POST /api/plants (PlantRequest parsing in router.find_plants; failure is a 422).
# Related: backend/plants/schemas.py, backend/plants/router.py, backend/tests/test_plants_acceptance.py (08 series covers the HTTP layer).
# ------------------------------------------------------------
from __future__ import annotations

import pytest
from pydantic import ValidationError

from plants.schemas import OUTPUT_SCHEMA, PlantRequest, clean_description, strict_subset

# "Faces north, clay soil, want to attract small birds" in Chinese, plus an emoji
ZH = "\u671d\u5317\uff0c\u9ecf\u571f\uff0c\u60f3\u5438\u5f15\u5c0f\u9e1f \U0001f426"
VALID = {"space": "bed", "nearServiceLines": False, "underPowerLines": False, "description": "x" * 10}


# Newline, carriage return and tab become spaces; other control characters are dropped; the ends are stripped.
def test_clean_description_replaces_whitespace_controls_and_drops_other_controls():
    assert clean_description("a\r\nb\tc") == "a  b c"
    assert clean_description("  hi\x00there\x07  ") == "hithere"


# Ordinary Unicode such as Chinese and emoji is kept as is (not a control character).
def test_clean_description_keeps_ordinary_unicode():
    assert clean_description(ZH) == ZH


# Length is checked after cleaning: ten control characters or spaces clean to nothing and are rejected.
def test_length_is_checked_after_cleaning():
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "description": "\x00" * 10})
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "description": " " * 12})


# Description length boundaries: 10 and 500 pass, 9 and 501 are rejected.
@pytest.mark.parametrize("n,ok", [(9, False), (10, True), (500, True), (501, False)])
def test_description_length_boundaries(n, ok):
    if ok:
        assert len(PlantRequest(**{**VALID, "description": "y" * n}).description) == n
    else:
        with pytest.raises(ValidationError):
            PlantRequest(**{**VALID, "description": "y" * n})


# The flags are strict booleans: the string 'true' or the number 1 is not accepted.
@pytest.mark.parametrize("bad", ["true", "false", 1, 0, None])
def test_safety_flags_are_strict_booleans(bad):
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "nearServiceLines": bad})
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "underPowerLines": bad})


# space must be exactly bed, plot or pots; different case is invalid.
@pytest.mark.parametrize("space", ["Bed", "garden", "", "pot"])
def test_space_must_be_one_of_the_three_values(space):
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "space": space})


# space=pots forces both safety flags to False; other spaces keep what the user sent.
def test_pots_clears_the_safety_flags_but_other_spaces_keep_them():
    pots = PlantRequest(**{**VALID, "space": "pots", "nearServiceLines": True, "underPowerLines": True})
    assert (pots.nearServiceLines, pots.underPowerLines) == (False, False)
    plot = PlantRequest(**{**VALID, "space": "plot", "nearServiceLines": True, "underPowerLines": True})
    assert (plot.nearServiceLines, plot.underPowerLines) == (True, True)


# strict_subset recursively removes minItems / maxItems / maxLength and leaves the original schema untouched.
def test_strict_subset_strips_limits_without_mutating_the_original():
    strict = strict_subset(OUTPUT_SCHEMA)
    picks = strict["properties"]["picks"]
    assert "minItems" not in picks and "maxItems" not in picks
    assert "maxLength" not in picks["items"]["properties"]["reason"]
    assert OUTPUT_SCHEMA["properties"]["picks"]["maxItems"] == 5
    assert OUTPUT_SCHEMA["properties"]["picks"]["items"]["properties"]["reason"]["maxLength"] == 200


# strict_subset keeps the rest of the structure (required, additionalProperties, type).
def test_strict_subset_keeps_the_rest_of_the_schema():
    strict = strict_subset(OUTPUT_SCHEMA)
    assert strict["required"] == ["picks"] and strict["additionalProperties"] is False
    item = strict["properties"]["picks"]["items"]
    assert item["required"] == ["id", "reason"] and item["additionalProperties"] is False
