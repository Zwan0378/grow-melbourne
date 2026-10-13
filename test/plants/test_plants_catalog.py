"""Hard-filter and loading tests for backend/plants/catalog.py (the safety filter that runs before any model call)."""
# ------------------------------------------------------------
# Extra unit tests for catalog.py: Catalog.filter over every space x safety-flag combination, duplicate-id rejection,
# Plant field validation, and the content-hash version / schema-check switch of load_catalog.
# Data flow: filter is step 2 of PlantService.recommend; the model only ever sees its output, so this guards the safety filter.
# Related: backend/plants/catalog.py, backend/plants/data/plants.json, backend/tests/conftest.py.
# ------------------------------------------------------------
from __future__ import annotations

import json
import shutil

import pytest
from pydantic import ValidationError

from conftest import fixture_catalog, plant
from plants.catalog import PLANTS_JSON, PLANTS_SCHEMA, Catalog, Plant, load_catalog


def ids(plants):
    return {p.id for p in plants}


# Without safety flags, bed returns every plant that lists bed (9 plants; pot-only is excluded).
def test_filter_without_safety_flags_returns_every_plant_for_the_space():
    cat = fixture_catalog()
    assert ids(cat.filter("bed", False, False)) == {f"safe-{i}" for i in range(1, 7)} | {"tall-tree", "deep-roots", "low-wide"}


# Near service lines: plants with near_services_ok=False are removed (tall-tree, deep-roots).
def test_filter_near_service_lines_removes_plants_not_ok_near_services():
    got = ids(fixture_catalog().filter("bed", True, False))
    assert "tall-tree" not in got and "deep-roots" not in got and "low-wide" in got


# Under power lines: plants with under_powerlines_ok=False are removed (tall-tree, low-wide).
def test_filter_under_power_lines_removes_plants_not_ok_under_wires():
    got = ids(fixture_catalog().filter("bed", False, True))
    assert "tall-tree" not in got and "low-wide" not in got and "deep-roots" in got


# Both flags together keep only plants that are OK for both (intersection, not union).
def test_filter_both_flags_is_the_intersection():
    assert ids(fixture_catalog().filter("bed", True, True)) == {f"safe-{i}" for i in range(1, 7)}


# The space filter applies on its own: pots returns only plants listing pots.
def test_filter_respects_space():
    cat = fixture_catalog()
    assert "pot-only" in ids(cat.filter("pots", False, False))
    assert "pot-only" not in ids(cat.filter("bed", False, False))
    assert "tall-tree" not in ids(cat.filter("pots", False, False))


# An unknown space gives an empty list rather than an error (the request schema already restricts it).
def test_filter_unknown_space_is_empty():
    assert fixture_catalog().filter("balcony", False, False) == []


# filter does not mutate the catalog, repeated calls agree, and by_id finds plants by id.
def test_filter_is_pure_and_by_id_matches():
    cat = fixture_catalog()
    first = [p.id for p in cat.filter("plot", True, True)]
    assert first == [p.id for p in cat.filter("plot", True, True)]
    assert len(cat.plants) == 10 and cat.by_id["safe-1"] is cat.plants[0]


# Duplicate ids are rejected when the Catalog is built, and the message names the id.
def test_duplicate_ids_are_rejected():
    with pytest.raises(ValueError, match="dup"):
        Catalog([plant("dup"), plant("dup"), plant("ok")], "v")


# Plant ids are lowercase slugs, sourceUrl must be http(s), spaces must be non-empty and unique, extra fields are refused.
@pytest.mark.parametrize("patch", [
    {"id": "Bad_Id"}, {"id": "-lead"}, {"id": "double--dash"},
    {"sourceUrl": "ftp://x"}, {"lastChecked": "01/10/2026"},
    {"spaces": []}, {"spaces": ["bed", "bed"]}, {"spaces": ["balcony"]},
    {"commonName": ""}, {"surprise": 1},
])
def test_plant_model_rejects_bad_fields(patch):
    good = plant("ok").model_dump()
    with pytest.raises(ValidationError):
        Plant.model_validate({**good, **patch})


# The catalog version is a content hash: stable across loads, changes when the file changes.
def test_catalog_version_is_a_content_hash(tmp_path):
    copy = tmp_path / "plants.json"
    shutil.copy(PLANTS_JSON, copy)
    v1 = load_catalog(copy, PLANTS_SCHEMA).version
    assert v1 == load_catalog(copy, PLANTS_SCHEMA).version and len(v1) == 12
    copy.write_text(copy.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    assert load_catalog(copy, PLANTS_SCHEMA).version != v1


# schema_path=None skips the JSON Schema check, but Plant field validation still runs.
def test_schema_check_can_be_skipped_but_plant_validation_still_runs(tmp_path):
    data = json.loads(PLANTS_JSON.read_text(encoding="utf-8"))
    data[0]["sourceUrl"] = "not-a-url"
    bad = tmp_path / "plants.json"
    bad.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValidationError):
        load_catalog(bad, None)


# In the real table every id is unique and every sourceUrl is http(s).
def test_real_catalog_ids_are_unique_and_urls_are_http():
    cat = load_catalog()
    assert len(cat.by_id) == len(cat.plants) > 0
    assert all(p.sourceUrl.startswith(("http://", "https://")) for p in cat.plants)
