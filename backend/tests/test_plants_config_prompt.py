"""Tests for config.load_settings, prompt building and router.client_ip (the small pieces around the model call)."""
# ------------------------------------------------------------
# Unit tests for the small pieces around the model call:
#   1) config.load_settings: environment variables -> Settings defaults, keys, booleans, temperature;
#   2) prompt: build_user_message structure, model_notes, full vs compact candidate payloads;
#   3) router.client_ip: header order used for rate limiting.
# Data flow: load_settings is read in router.get_service; the prompt text is built in step 5 of PlantService.recommend;
# the client_ip value is salted and hashed into client_hash for rate limiting (step 1).
# Related: backend/plants/config.py, backend/plants/prompt.py, backend/plants/router.py, backend/tests/test_plants_units.py.
# ------------------------------------------------------------
from __future__ import annotations

from types import SimpleNamespace

import pytest

from conftest import fixture_catalog, parse_candidates
from plants.config import load_settings
from plants.prompt import COMPACT_FIELDS, MODEL_FIELDS, build_user_message, candidate_payload, model_notes
from plants.router import client_ip
from plants.schemas import PlantRequest


def req(**kw):
    return PlantRequest(**{"space": "bed", "nearServiceLines": True, "underPowerLines": False,
                           "description": "Faces north, clay soil, wants small birds", **kw})


# ---------- config.load_settings ----------
# Defaults from an empty environment: Anthropic, 10/min, 60/day, 1000/day site cap, cache on for 24 h, not compact.
def test_default_settings_from_an_empty_environment():
    s = load_settings({})
    assert (s.provider, s.model, s.api_key) == ("anthropic", "claude-haiku-4-5", None)
    assert (s.rate_per_minute, s.rate_per_day, s.daily_cap) == (10, 60, 1000)
    assert s.cache_enabled and s.cache_ttl_hours == 24 and not s.compact_candidates
    assert s.temperature == 0.25 and s.max_tokens == 400


# PLANTS_LLM_API_KEY wins over the provider's own key variable, which is used as the fallback.
def test_api_key_precedence():
    assert load_settings({"PLANTS_LLM_API_KEY": "own", "ANTHROPIC_API_KEY": "other"}).api_key == "own"
    assert load_settings({"ANTHROPIC_API_KEY": "fallback"}).api_key == "fallback"
    assert load_settings({"PLANTS_LLM_PROVIDER": "groq", "GROQ_API_KEY": "g"}).api_key == "g"
    assert load_settings({"PLANTS_LLM_PROVIDER": "openai", "OPENAI_API_KEY": "o"}).api_key == "o"


# Provider names are case- and whitespace-insensitive.
def test_provider_is_normalised():
    assert load_settings({"PLANTS_LLM_PROVIDER": "  GROQ "}).provider == "groq"


# Temperature can be none/empty (omit the parameter) or a number.
@pytest.mark.parametrize("raw,expected", [("none", None), ("", None), ("0.3", 0.3), ("0", 0.0)])
def test_temperature_parsing(raw, expected):
    assert load_settings({"PLANTS_LLM_TEMPERATURE": raw}).temperature == expected


# Boolean variables accept 1/true/yes/on (any case); anything else is False.
@pytest.mark.parametrize("raw,expected", [("1", True), ("TRUE", True), (" yes ", True), ("on", True), ("0", False), ("off", False), ("", False)])
def test_cache_flag_parsing(raw, expected):
    assert load_settings({"PLANTS_CACHE_ENABLED": raw}).cache_enabled is expected


# Numeric environment variables override the rate-limit and budget defaults.
def test_numeric_overrides():
    s = load_settings({"PLANTS_RATE_PER_MINUTE": "3", "PLANTS_RATE_PER_DAY": "7", "PLANTS_DAILY_CAP": "50",
                       "PLANTS_MODEL_TIMEOUT_S": "2.5", "PLANTS_REQUEST_BUDGET_S": "4", "PLANTS_CACHE_TTL_HOURS": "1"})
    assert (s.rate_per_minute, s.rate_per_day, s.daily_cap) == (3, 7, 50)
    assert (s.model_timeout_s, s.request_budget_s, s.cache_ttl_hours) == (2.5, 4.0, 1)


# A non-numeric value fails loudly with ValueError instead of silently using the default.
def test_bad_number_in_the_environment_fails_loudly():
    with pytest.raises(ValueError):
        load_settings({"PLANTS_DAILY_CAP": "lots"})


# ---------- prompt ----------
# model_notes removes only the maintainer sentence (plant_evidence.json) and strips the rest.
def test_model_notes_removes_only_the_maintainer_sentence():
    assert model_notes("Tolerates clay. Supplementary field sources are listed in plant_evidence.json.") == "Tolerates clay."
    assert model_notes("  plain note ") == "plain note"
    assert model_notes("") == ""


# Full candidates are objects keyed by MODEL_FIELDS; compact ones are arrays in COMPACT_FIELDS order; neither leaks internal fields.
def test_candidate_payload_shapes_do_not_leak_internal_fields():
    plants = fixture_catalog().plants[:2]
    full = candidate_payload(plants)
    assert list(full[0]) == list(MODEL_FIELDS) and "sourceUrl" not in full[0] and "near_services_ok" not in full[0]
    compact = candidate_payload(plants, compact=True)
    assert len(compact[0]) == len(COMPACT_FIELDS) and compact[0][0] == plants[0].id


# The user message has the space, both yes/no flags, the description in triple quotes, and candidate JSON that parses back.
def test_user_message_structure_round_trips():
    plants = fixture_catalog().plants[:3]
    msg = build_user_message(req(), plants)
    assert "Space: garden bed" in msg and "Near underground services: yes" in msg and "Under power lines: no" in msg
    assert '"""\nFaces north, clay soil, wants small birds\n"""' in msg
    assert [c["id"] for c in parse_candidates(msg)] == [p.id for p in plants]


# A pots request is labelled 'pots only' and both flags read 'no' (PlantRequest already cleared them).
def test_pots_message_label_and_cleared_flags():
    msg = build_user_message(req(space="pots", nearServiceLines=True, underPowerLines=True), fixture_catalog().plants[:1])
    assert "Space: pots only" in msg and "Near underground services: no" in msg and "Under power lines: no" in msg


# The compact message is shorter and still parses to the same ids in the same order.
def test_compact_message_is_shorter_with_the_same_ids():
    plants = fixture_catalog().plants
    full, compact = build_user_message(req(), plants), build_user_message(req(), plants, compact=True)
    assert len(compact) < len(full)
    assert [c["id"] for c in parse_candidates(compact)] == [p.id for p in plants]


# Non-ASCII descriptions go into the message verbatim (ensure_ascii=False), not as \uXXXX escapes.
def test_non_ascii_description_is_kept_verbatim():
    assert "\u671d\u5317\u7684\u9ecf\u571f\u82b1\u56ed" in build_user_message(req(description="\u671d\u5317\u7684\u9ecf\u571f\u82b1\u56ed\uff0c\u60f3\u5438\u5f15\u5c0f\u9e1f"), fixture_catalog().plants[:1])


# ---------- router.client_ip ----------
def fake_request(headers=None, host="9.9.9.9"):
    return SimpleNamespace(headers=headers or {}, client=SimpleNamespace(host=host) if host else None)


# x-vercel-forwarded-for beats x-forwarded-for, and only the first comma-separated address is used.
def test_client_ip_header_priority_and_first_hop():
    r = fake_request({"x-vercel-forwarded-for": "1.1.1.1, 2.2.2.2", "x-forwarded-for": "3.3.3.3"})
    assert client_ip(r) == "1.1.1.1"
    assert client_ip(fake_request({"x-forwarded-for": " 4.4.4.4 , 5.5.5.5"})) == "4.4.4.4"


# With no proxy headers the socket address is used; with no client at all the result is 'unknown'.
def test_client_ip_falls_back_to_socket_then_unknown():
    assert client_ip(fake_request()) == "9.9.9.9"
    assert client_ip(fake_request(host=None)) == "unknown"
