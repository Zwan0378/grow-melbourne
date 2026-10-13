"""Request/response contract for POST /api/plants (field names are fixed by the frontend)."""
from __future__ import annotations

import unicodedata
from typing import Literal

from pydantic import BaseModel, Field, StrictBool, field_validator, model_validator

from .validate import REASON_KEYS

# Newlines and tabs become spaces so words stay apart; every other control character is dropped.
_WHITESPACE_CONTROLS = "\r\n\t"


def clean_description(value: str) -> str:
    kept = []
    for ch in value:
        if ch in _WHITESPACE_CONTROLS:
            kept.append(" ")
        elif unicodedata.category(ch) != "Cc":
            kept.append(ch)
    return "".join(kept).strip()


class PlantRequest(BaseModel):
    space: Literal["bed", "plot", "pots"]
    nearServiceLines: StrictBool
    underPowerLines: StrictBool
    description: str = Field(min_length=10, max_length=500)

    @field_validator("description", mode="before")
    @classmethod
    def _clean(cls, v):
        # Clean first, then Field() checks the length of what is left.
        return clean_description(v) if isinstance(v, str) else v

    @model_validator(mode="after")
    def _pots_ignore_safety_checks(self):
        if self.space == "pots":
            self.nearServiceLines = False
            self.underPowerLines = False
        return self


class PlantCard(BaseModel):
    id: str
    commonName: str
    scientificName: str
    matureSize: str
    lightAndSoil: str
    wildlife: str
    reason: str
    plantingWindow: str
    source: str
    sourceUrl: str


# What the model must return. Keys beyond type/properties/required are not enforced by every
# provider, so the code re-checks all of them (see validate.py); the schema just steers the model.
OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "picks": {
            "type": "array",
            "minItems": 1,
            "maxItems": 5,
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "reason": {"type": "string", "enum": list(REASON_KEYS)},
                },
                "required": ["id", "reason"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["picks"],
    "additionalProperties": False,
}


def strict_subset(schema):
    """OpenAI strict structured outputs reject minItems/maxItems/maxLength, so send a copy without
    them. The code enforces those limits itself either way."""
    if isinstance(schema, dict):
        return {k: strict_subset(v) for k, v in schema.items() if k not in {"minItems", "maxItems", "maxLength"}}
    if isinstance(schema, list):
        return [strict_subset(v) for v in schema]
    return schema
