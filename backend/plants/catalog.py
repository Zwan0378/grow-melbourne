"""The plant table: backend/plants/data/plants.json, loaded once at startup and filtered in memory."""
from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

PLANTS_JSON = Path(__file__).resolve().parent / "data" / "plants.json"
PLANTS_SCHEMA = Path(__file__).resolve().parent / "data" / "plants.schema.json"
Space = Literal["bed", "plot", "pots"]


class Plant(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    commonName: str = Field(min_length=1)
    scientificName: str = Field(min_length=1)
    matureSize: str = Field(min_length=1)
    lightAndSoil: str = Field(min_length=1)
    wildlife: str = Field(min_length=1)
    plantingWindow: str = Field(min_length=1)
    source: str = Field(min_length=1)
    sourceUrl: str = Field(pattern=r"^https?://")
    lastChecked: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    spaces: list[Space] = Field(min_length=1)
    near_services_ok: bool
    under_powerlines_ok: bool
    notes: str = ""

    @field_validator("spaces")
    @classmethod
    def _unique_spaces(cls, v):
        if len(set(v)) != len(v):
            raise ValueError("duplicate entries in spaces")
        return v


class Catalog:
    def __init__(self, plants: list[Plant], version: str):
        ids = [p.id for p in plants]
        if len(ids) != len(set(ids)):
            dupes = sorted({i for i in ids if ids.count(i) > 1})
            raise ValueError(f"duplicate plant ids in plants.json: {dupes}")
        self.plants = plants
        self.by_id = {p.id: p for p in plants}
        self.version = version  # changes whenever the table changes, so cached answers expire with it

    def filter(self, space: str, near_service_lines: bool, under_power_lines: bool) -> list[Plant]:
        """The hard filter. It only reads the flags written in the table. The model never sees a
        plant this removes, so the model cannot put one back."""
        return [
            p for p in self.plants
            if space in p.spaces
            and (not near_service_lines or p.near_services_ok)
            and (not under_power_lines or p.under_powerlines_ok)
        ]


def check_against_schema(data, schema_path: Path = PLANTS_SCHEMA) -> None:
    """The spec asks for plants.json to be checked against plants.schema.json when the app starts, and for
    the app to refuse to start if it does not pass."""
    import jsonschema

    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    errors = sorted(jsonschema.Draft202012Validator(schema).iter_errors(data), key=lambda e: list(e.path))
    if errors:
        shown = "; ".join(f"{'/'.join(map(str, e.path)) or '(root)'}: {e.message}" for e in errors[:5])
        raise ValueError(f"plants.json does not match plants.schema.json ({len(errors)} problem(s)): {shown}")


def load_catalog(path: Path = PLANTS_JSON, schema_path: Path | None = PLANTS_SCHEMA) -> Catalog:
    raw = path.read_bytes()
    data = json.loads(raw)
    if schema_path is not None:
        check_against_schema(data, schema_path)
    plants = [Plant.model_validate(item) for item in data]
    return Catalog(plants, hashlib.sha256(raw).hexdigest()[:12])


@lru_cache(maxsize=1)
def get_catalog() -> Catalog:
    return load_catalog()
