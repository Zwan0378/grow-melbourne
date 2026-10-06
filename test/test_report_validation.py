"""Unit tests for validation applied to report submissions."""
import os
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

# Match the API's import path without requiring a live PostgreSQL database.
BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("DATABASE_URL", "postgresql://unused/for-tests")

from server.main import ReportDraft  # noqa: E402


VALID_DRAFT = {
    "lat": -37.8136,
    "lng": 144.9631,
    "street": "Example Street",
    "reason": "No shade on the footpath",
    "suburbKey": "melbourne",
}

def test_known_report_category_is_accepted():
    result = ReportDraft.model_validate(VALID_DRAFT)
    assert result.reason == "No shade on the footpath"


def test_unknown_report_category_is_rejected():
    with pytest.raises(ValidationError):
        ReportDraft.model_validate({
            **VALID_DRAFT,
            "reason": "GM-UNKNOWN-CATEGORY-TEST",
        })


def test_duplicate_report_categories_are_rejected():
    with pytest.raises(ValidationError):
        ReportDraft.model_validate({
            **VALID_DRAFT,
            "reason": "No shade on the footpath | No shade on the footpath",
        })


def test_more_than_four_report_categories_are_rejected():
    with pytest.raises(ValidationError):
        ReportDraft.model_validate({
            **VALID_DRAFT,
            "reason": " | ".join([
                "No shade on the footpath",
                "School or childcare walking route",
                "Shopping strip or high street",
                "Playground or park needs shade",
                "Bus stop or station approach",
            ]),
        })


@pytest.mark.parametrize(("field", "value"), [
    ("lat", -38.61),
    ("lng", 145.66),
])
def test_coordinates_outside_melbourne_bounds_are_rejected(field, value):
    with pytest.raises(ValidationError):
        ReportDraft.model_validate({**VALID_DRAFT, field: value})
