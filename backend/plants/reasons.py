"""Catalogue-backed reasons. The model names a field; its text always comes from plants.json."""
from __future__ import annotations

from .catalog import Plant
from .validate import MAX_REASON, clean_reason, validate_picks

REASON_FIELDS = {"light": "lightAndSoil", "wildlife": "wildlife", "size": "matureSize"}
FALLBACK_REASON = "Check the recorded light, soil and mature size before choosing a position."


def reason_choices(plant: Plant) -> dict[str, str]:
    # Keep each field whole: cutting a sentence could remove a qualification.
    choices = {}
    for key, field in REASON_FIELDS.items():
        text = clean_reason(getattr(plant, field))
        if text and len(text) <= MAX_REASON:
            choices[key] = text
    return choices or {"light": FALLBACK_REASON}


def validate_catalog_picks(payload: object, candidates: list[Plant]) -> list[tuple[str, str]]:
    """(id, reason key) pairs for the picks that name a screened candidate and a field it has."""
    return validate_picks(payload, {plant.id: reason_choices(plant) for plant in candidates})
