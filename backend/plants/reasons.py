"""Catalogue-backed reason choices. Model prose is never a source of plant facts."""
from __future__ import annotations

from .catalog import Plant
from .validate import MAX_REASON, clean_reason, validate_picks


def reason_choices(plant: Plant) -> list[str]:
    # Keep each field whole: cutting a sentence could remove a qualification.
    options = [clean_reason(getattr(plant, field)) for field in ("lightAndSoil", "wildlife", "matureSize")]
    return [text for text in dict.fromkeys(options) if text and len(text) <= MAX_REASON] or [
        "Check the recorded light, soil and mature size before choosing a position."
    ]


def validate_catalog_picks(payload: object, candidates: list[Plant]) -> list[tuple[str, str]]:
    choices = {plant.id: reason_choices(plant) for plant in candidates}
    return validate_picks(payload, choices)
