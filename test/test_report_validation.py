import pytest
from pydantic import ValidationError

from server.report_validation import ReportDraft, resolve_suburb_key


VALID_DRAFT = {
    "lat": -37.8136,
    "lng": 144.9631,
    "street": "Example Street",
    "reason": "No shade on the footpath",
    "suburbKey": "melbourne",
}

CONTEXT = {
    "melbourne": {"lat": -37.8136, "lng": 144.9631},
    "footscray": {"lat": -37.7990, "lng": 144.8990},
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


@pytest.mark.parametrize("field", ["createdAt", "unexpectedField"])
def test_unknown_client_fields_are_rejected(field):
    with pytest.raises(ValidationError):
        ReportDraft.model_validate({
            **VALID_DRAFT,
            field: "2099-01-01T00:00:00Z",
        })


def test_server_resolves_nearest_suburb_from_coordinates():
    assert resolve_suburb_key(-37.8136, 144.9631, CONTEXT) == "melbourne"


def test_outside_supported_suburb_coverage_is_rejected():
    assert resolve_suburb_key(-38.55, 145.60, CONTEXT) is None
