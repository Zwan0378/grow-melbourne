"""Unit, provider-parsing, cache, privacy, concurrency and real-data tests (beyond the 15 spec cases)."""
from __future__ import annotations

import json
import logging
import threading
from collections import Counter

import httpx
import pytest

from conftest import DSN, FakeLLM, body, make_client, make_service
from plants.catalog import load_catalog
from plants.config import Settings
from plants.llm import AnthropicClient, ModelUnavailable, OpenAIClient
from plants.store import PostgresPlantStore
from plants.validate import validate_picks

REASONS = {pid: ["Suits a sunny bed."] for pid in "abcdefg"}


# ---------- validate_picks ----------
def pick(i, r="Suits a sunny bed."):
    return {"id": i, "reason": r}


def test_validate_dedupes_keeps_first():
    out = validate_picks({"picks": [pick("a", "first"), pick("a", "second")]}, {"a": ["first", "second"]})
    assert out == [("a", "first")]


def test_validate_drops_unknown_ids_and_url_reasons():
    out = validate_picks({"picks": [pick("zzz"), pick("a", "see https://x.com"), pick("b", "buy at bunnings.com.au"),
                                    pick("c", "go to www.shop.com"), pick("d")]}, REASONS)
    assert [i for i, _ in out] == ["d"]


def test_validate_rejects_overlong_reasons_and_collapses_whitespace():
    out = validate_picks({"picks": [pick("a", "x" * 500), pick("b", "line one\n\nline   two\t!")]}, {"a": ["x" * 500], "b": ["line one line two !"]})
    assert out == [("b", "line one line two !")]


def test_validate_caps_at_five_and_accepts_one_or_two():
    assert len(validate_picks({"picks": [pick(i) for i in "abcdefg"]}, REASONS)) == 5
    assert len(validate_picks({"picks": [pick("a")]}, REASONS)) == 1
    assert len(validate_picks({"picks": [pick("a"), pick("b")]}, REASONS)) == 2


@pytest.mark.parametrize("payload", [None, [], {}, {"picks": "x"}, {"picks": [1, None, {"id": 3, "reason": "x"}, {"id": "a"}]}])
def test_validate_junk_gives_empty(payload):
    assert validate_picks(payload, REASONS) == []


# ---------- provider request / response shapes ----------
def settings(**kw):
    return Settings(api_key="sk-test", model="m-1", **kw)


def test_anthropic_request_and_parse():
    seen = {}

    def handler(req: httpx.Request):
        seen["body"] = json.loads(req.content)
        seen["headers"] = req.headers
        return httpx.Response(200, json={"content": [{"type": "tool_use", "name": "submit_picks", "input": {"picks": [pick("a")]}}],
                                         "usage": {"input_tokens": 900, "output_tokens": 40}})

    r = AnthropicClient(settings(), transport=httpx.MockTransport(handler)).pick("SYS", "USER", timeout_s=5)
    assert r.payload == {"picks": [pick("a")]} and (r.tokens_in, r.tokens_out) == (900, 40)
    b = seen["body"]
    assert b["tool_choice"] == {"type": "tool", "name": "submit_picks"}
    assert b["system"] == "SYS" and b["max_tokens"] == 400 and b["model"] == "m-1"
    assert seen["headers"]["x-api-key"] == "sk-test"


def test_anthropic_text_only_reply_is_unparseable_not_unavailable():
    t = httpx.MockTransport(lambda r: httpx.Response(200, json={"content": [{"type": "text", "text": "hi"}], "usage": {}}))
    assert AnthropicClient(settings(), transport=t).pick("s", "u", timeout_s=5).payload is None


def test_openai_request_and_parse():
    seen = {}

    def handler(req):
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"picks": [pick("a")]})}}],
                                         "usage": {"prompt_tokens": 800, "completion_tokens": 30}})

    r = OpenAIClient(settings(provider="openai"), transport=httpx.MockTransport(handler)).pick("S", "U", timeout_s=5)
    assert r.payload == {"picks": [pick("a")]} and (r.tokens_in, r.tokens_out) == (800, 30)
    rf = seen["body"]["response_format"]
    assert rf["type"] == "json_schema" and rf["json_schema"]["strict"] is True
    assert "maxItems" not in json.dumps(rf["json_schema"]["schema"])


def test_openai_refusal_is_unparseable():
    t = httpx.MockTransport(lambda r: httpx.Response(200, json={"choices": [{"message": {"content": None, "refusal": "no"}}], "usage": {}}))
    assert OpenAIClient(settings(provider="openai"), transport=t).pick("s", "u", timeout_s=5).payload is None


@pytest.mark.parametrize("resp", [httpx.Response(401, json={}), httpx.Response(429, json={}), httpx.Response(500, text="x"), httpx.Response(200, text="<html>")])
def test_provider_http_failures_are_unavailable(resp):
    with pytest.raises(ModelUnavailable):
        AnthropicClient(settings(), transport=httpx.MockTransport(lambda r: resp)).pick("s", "u", timeout_s=5)


# ---------- cache ----------
def cached(llm, **kw):
    return make_client(make_service(llm, cache_enabled=True, **kw))


def test_cache_hit_skips_model_and_returns_same_cards(db):
    llm = FakeLLM()
    c = cached(llm)
    a = c.post("/api/plants", json=body())
    b = c.post("/api/plants", json=body())
    assert a.status_code == b.status_code == 200 and a.json() == b.json()
    assert llm.calls == 1


def test_cache_key_ignores_case_and_whitespace_but_not_inputs():
    llm = FakeLLM()
    c = cached(llm)
    c.post("/api/plants", json=body(description="Sunny   north facing bed with clay"))
    c.post("/api/plants", json=body(description="  sunny north FACING bed with clay "))
    assert llm.calls == 1
    c.post("/api/plants", json=body(description="Sunny north facing bed with clay", nearServiceLines=True))
    assert llm.calls == 2


def test_cache_miss_after_catalog_version_change():
    from conftest import fixture_catalog
    llm = FakeLLM()
    c1 = make_client(make_service(llm, cache_enabled=True))
    c1.post("/api/plants", json=body())
    cat2 = fixture_catalog()
    cat2.version = "otherversion"
    c2 = make_client(make_service(llm, catalog=cat2, cache_enabled=True))
    c2.post("/api/plants", json=body())
    assert llm.calls == 2


def test_failed_requests_are_not_cached():
    llm = FakeLLM(steps=[ModelUnavailable("down"), ("first_n", 3)])
    c = cached(llm)
    assert c.post("/api/plants", json=body()).status_code == 503
    assert c.post("/api/plants", json=body()).status_code == 200


# ---------- the description is never stored or logged ----------
def test_description_not_in_logs_or_tables(db, caplog):
    secret = "ZEBRAFINCH-4417 unit 9 my address is 12 Quokka Road"
    caplog.set_level(logging.DEBUG)
    c = cached(FakeLLM())
    assert c.post("/api/plants", json=body(description=secret)).status_code == 200
    assert c.post("/api/plants", json=body(description=secret)).status_code == 200  # cache path too
    assert "ZEBRAFINCH" not in caplog.text and "Quokka" not in caplog.text
    for table in ("plant_requests", "plant_cache"):
        dump = json.dumps(db.execute(f"SELECT * FROM {table}").fetchall(), default=str)
        assert "ZEBRAFINCH" not in dump and "Quokka" not in dump


# ---------- concurrency ----------
def run_threads(n, fn):
    out, barrier = [], threading.Barrier(n)

    def w():
        barrier.wait()
        out.append(fn())

    ts = [threading.Thread(target=w) for _ in range(n)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    return out


def test_admit_is_exact_under_a_burst(db):
    store = PostgresPlantStore(DSN)
    res = run_threads(30, lambda: store.admit("c" * 64, 10, 60))
    assert sum(r is not None for r in res) == 10


def test_daily_cap_is_exact_under_a_burst(db):
    store = PostgresPlantStore(DSN)
    ids = [store.admit(f"{i:064d}", 10, 60) for i in range(20)]
    res = run_threads(20, lambda: store.claim_model_call(ids.pop(), 5))
    assert Counter(res)[True] == 5


# ---------- the real plants.json ----------
def test_real_catalog_loads_and_every_space_has_options():
    cat = load_catalog()
    assert len(cat.plants) >= 30
    for space in ("bed", "plot", "pots"):
        assert len(cat.filter(space, False, False)) >= 3, space
    # the safety flags actually remove something, and never add
    base = {p.id for p in cat.filter("bed", False, False)}
    assert {p.id for p in cat.filter("bed", True, True)} < base
    for p in cat.plants:
        assert p.sourceUrl.startswith("http") and p.matureSize and p.lightAndSoil


# ---------- Groq (OpenAI-compatible) ----------
from plants.config import GROQ_URL, load_settings  # noqa: E402


def groq_env(**kw):
    return {"PLANTS_LLM_PROVIDER": "groq", "GROQ_API_KEY": "gsk-test", **kw}


def test_groq_defaults():
    s = load_settings(groq_env())
    assert (s.model, s.base_url, s.reasoning_effort, s.max_tokens, s.json_mode) == (
        "openai/gpt-oss-20b", GROQ_URL, "low", 800, "json_schema")
    assert s.api_key == "gsk-test"


def test_groq_non_strict_model_falls_back_to_json_object_without_reasoning_effort():
    s = load_settings(groq_env(PLANTS_LLM_MODEL="llama-3.1-8b-instant"))
    assert (s.json_mode, s.reasoning_effort, s.max_tokens) == ("json_object", None, 400)


def test_groq_env_overrides_and_generic_base_url():
    s = load_settings(groq_env(PLANTS_LLM_REASONING_EFFORT="none", PLANTS_LLM_MAX_TOKENS="500", PLANTS_LLM_BASE_URL="https://x.test/v1/chat/completions"))
    assert (s.reasoning_effort, s.max_tokens, s.base_url) == (None, 500, "https://x.test/v1/chat/completions")


def groq_transport(seen, content=None, finish="stop"):
    def handler(req):
        seen["url"] = str(req.url)
        seen["auth"] = req.headers["authorization"]
        seen["body"] = json.loads(req.content)
        c = json.dumps({"picks": [pick("a")]}) if content is None else content
        return httpx.Response(200, json={"choices": [{"message": {"content": c}, "finish_reason": finish}],
                                         "usage": {"prompt_tokens": 2100, "completion_tokens": 90}})
    return httpx.MockTransport(handler)


def test_groq_strict_request_shape():
    seen = {}
    s = load_settings(groq_env())
    r = OpenAIClient(s, transport=groq_transport(seen)).pick("SYS", "USER", timeout_s=5)
    assert seen["url"] == GROQ_URL and seen["auth"] == "Bearer gsk-test"
    b = seen["body"]
    assert b["model"] == "openai/gpt-oss-20b" and b["reasoning_effort"] == "low" and b["max_completion_tokens"] == 800
    assert b["response_format"]["type"] == "json_schema" and b["response_format"]["json_schema"]["strict"] is True
    assert b["messages"][0]["content"] == "SYS"          # spec prompt untouched in strict mode
    assert r.payload == {"picks": [pick("a")]} and (r.tokens_in, r.tokens_out) == (2100, 90)


def test_groq_json_object_mode_describes_the_shape_in_the_prompt():
    seen = {}
    s = load_settings(groq_env(PLANTS_LLM_MODEL="llama-3.1-8b-instant"))
    OpenAIClient(s, transport=groq_transport(seen)).pick("SYS", "USER", timeout_s=5)
    b = seen["body"]
    assert b["response_format"] == {"type": "json_object"} and "reasoning_effort" not in b
    assert b["messages"][0]["content"].startswith("SYS") and '"picks"' in b["messages"][0]["content"]


def test_cut_off_reply_counts_as_invalid_output_not_unavailable():
    seen = {}
    s = load_settings(groq_env())
    r = OpenAIClient(s, transport=groq_transport(seen, content="", finish="length")).pick("S", "U", timeout_s=5)
    assert r.payload is None
    r = OpenAIClient(s, transport=groq_transport(seen, content='{"picks": [', finish="length")).pick("S", "U", timeout_s=5)
    assert r.payload is None


def test_groq_end_to_end_through_the_api():
    from conftest import fixture_catalog
    seen = {}

    def handler(req):
        user = json.loads(req.content)["messages"][1]["content"]
        from conftest import parse_candidates
        cands = parse_candidates(user)
        seen["n"] = len(cands)
        picks = [{"id": c["id"], "reason": c["reasonChoices"][0]} for c in cands[:3]]
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"picks": picks})}}],
                                         "usage": {"prompt_tokens": 1800, "completion_tokens": 100}})

    client = OpenAIClient(load_settings(groq_env()), transport=httpx.MockTransport(handler))
    c = make_client(make_service(client, catalog=fixture_catalog()))
    r = c.post("/api/plants", json=body())
    assert r.status_code == 200 and len(r.json()) == 3
    assert r.json()[0]["reason"] == fixture_catalog().by_id[r.json()[0]["id"]].lightAndSoil


def test_reason_hyphens_are_normalised():
    out = validate_picks({"picks": [pick("a", "Full\u2011sun tolerant and well\u2010drained")]}, {"a": ["Full-sun tolerant and well-drained"]})
    assert out == [("a", "Full-sun tolerant and well-drained")]


def test_provider_error_text_reaches_the_log_message_but_is_short():
    body = {"error": {"message": "Rate limit reached for model in organization on tokens per minute (TPM): Limit 8000 " + "x" * 400}}
    t = httpx.MockTransport(lambda r: httpx.Response(429, json=body))
    with pytest.raises(ModelUnavailable) as e:
        OpenAIClient(settings(provider="openai"), transport=t).pick("s", "u", timeout_s=5)
    msg = str(e.value)
    assert "HTTP 429" in msg and "tokens per minute" in msg and len(msg) < 260


# ---- 2026-10-03 spec: candidate format, notes, schema check, forbidden claims ---------------------------------

def _real_catalog():
    from plants.catalog import load_catalog
    return load_catalog()


def test_candidates_are_sent_as_json_objects_with_the_spec_fields():
    from conftest import parse_candidates
    from plants.prompt import build_user_message
    from plants.schemas import PlantRequest
    cat = _real_catalog()
    req = PlantRequest(space="bed", nearServiceLines=True, underPowerLines=False, description="north facing, clay soil")
    msg = build_user_message(req, cat.filter("bed", True, False))
    assert "Candidates (JSON):\n[{" in msg
    rows = parse_candidates(msg)
    assert len(rows) == 4
    assert set(rows[0]) == {"id", "commonName", "scientificName", "matureSize", "lightAndSoil", "wildlife", "notes"}


def test_notes_go_to_the_model_unchanged_except_the_maintainer_sentence():
    from conftest import parse_candidates
    from plants.prompt import build_user_message
    from plants.schemas import PlantRequest
    cat = _real_catalog()
    req = PlantRequest(space="bed", nearServiceLines=False, underPowerLines=False, description="north facing, clay soil")
    sent = {r["id"]: r["notes"] for r in parse_candidates(build_user_message(req, cat.filter("bed", False, False)))}
    assert len(sent) == 86
    for p in cat.plants:
        assert "plant_evidence.json" not in sent[p.id]
        assert sent[p.id] == p.notes.replace(" Supplementary field sources are listed in plant_evidence.json.", "").strip()
    # the limitation sentences are still there
    assert any("confirm site clearance" in n for n in sent.values())


def test_compact_candidates_are_smaller_and_keep_the_notes():
    from conftest import parse_candidates
    from plants.prompt import build_user_message
    from plants.schemas import PlantRequest
    cat = _real_catalog()
    req = PlantRequest(space="bed", nearServiceLines=False, underPowerLines=False, description="north facing, clay soil")
    full = build_user_message(req, cat.filter("bed", False, False))
    compact = build_user_message(req, cat.filter("bed", False, False), compact=True)
    assert len(compact) < len(full) * 0.8
    a, b = parse_candidates(full), parse_candidates(compact)
    assert [x["id"] for x in a] == [x["id"] for x in b] and [x["notes"] for x in a] == [x["notes"] for x in b]
    assert load_settings({"PLANTS_COMPACT_CANDIDATES": "1"}).compact_candidates is True
    assert load_settings({}).compact_candidates is False                       # anthropic default
    assert load_settings({"PLANTS_LLM_PROVIDER": "groq"}).compact_candidates is True   # Groq: small token limits
    assert load_settings({"PLANTS_LLM_PROVIDER": "groq", "PLANTS_COMPACT_CANDIDATES": "false"}).compact_candidates is False


def test_real_plants_json_passes_its_schema_and_a_broken_one_is_refused(tmp_path):
    import json as _json
    from plants.catalog import PLANTS_JSON, load_catalog
    assert len(load_catalog().plants) == 86
    data = _json.loads(PLANTS_JSON.read_text(encoding="utf-8"))
    data[0]["near_services_ok"] = "yes"          # a string where the schema wants a boolean
    bad = tmp_path / "plants.json"
    bad.write_text(_json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError, match="plants.schema.json"):
        load_catalog(bad)
    data[0]["near_services_ok"] = True
    data[0]["extra"] = 1                          # additionalProperties is false
    bad.write_text(_json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError, match="plants.schema.json"):
        load_catalog(bad)


def test_the_app_refuses_to_start_with_a_bad_plants_table(tmp_path):
    import json as _json
    from plants.catalog import PLANTS_JSON, load_catalog
    data = _json.loads(PLANTS_JSON.read_text(encoding="utf-8"))
    del data[3]["sourceUrl"]
    bad = tmp_path / "plants.json"
    bad.write_text(_json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError):
        load_catalog(bad)


@pytest.mark.parametrize("reason", [
    "Safe for pipes and power lines.",
    "Its roots are shallow, so it suits the area near the pipe.",
    "Root depth is short.",
    "Approved for planting near services.",
    "Roots will not reach the pipes.",
    "Under power lines this tree is safe.",
    "It will never damage underground cables.",
    "This shrub is harmless to nearby drains.",
])
def test_reasons_that_claim_safety_or_root_depth_are_dropped(reason):
    assert validate_picks({"picks": [pick("a", reason), pick("b", "Tolerates clay soil and full sun.")]}, {"a": ["Full sun."], "b": ["Tolerates clay soil and full sun."]}) == [("b", "Tolerates clay soil and full sun.")]


@pytest.mark.parametrize("reason", [
    "Provides safe nesting for small birds.",
    "A lower-risk candidate near water or sewer pipes; confirm local requirements.",
    "Low-height screen only; confirm site clearance with the distributor.",
    "Its roots like draining soil.",
    "Safe to handle without gloves. Grows well near a fence.",
])
def test_reviewed_reason_choices_are_not_dropped(reason):
    assert validate_picks({"picks": [pick("a", reason)]}, {"a": [reason]}) == [("a", reason)]
