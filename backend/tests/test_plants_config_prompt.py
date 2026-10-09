"""Tests for config.load_settings, prompt building and router.client_ip (the small pieces around the model call)."""
# ==================== 文件头注释（Epic 7 中文注释）====================
# 作用：补充三个小模块的单元测试 ——
#   1) config.load_settings：环境变量 → Settings 的默认值、provider 对应的 key/模型、布尔/温度解析；
#   2) prompt：build_user_message 的结构、model_notes 去掉维护者句子、候选 payload 的紧凑/完整两种形状；
#   3) router.client_ip：限流用的客户端 IP 取头顺序。
# 数据流提示：load_settings 在 router.get_service 里读取环境变量；prompt 在 PlantService.recommend 第 5 步构造发给模型的文本；
#   client_ip 的返回值在 service 里被加盐哈希成 client_hash，用于第 1 步限流。
# 相关文件：backend/plants/config.py、backend/plants/prompt.py、backend/plants/router.py、backend/tests/test_plants_units.py（Groq 相关用例已在那里）。
# ====================================================================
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
# 验证：空环境下的默认值（Anthropic、10 次/分、60 次/天、1000 次/日上限、缓存开启 24h、不紧凑）。
def test_default_settings_from_an_empty_environment():
    s = load_settings({})
    assert (s.provider, s.model, s.api_key) == ("anthropic", "claude-haiku-4-5", None)
    assert (s.rate_per_minute, s.rate_per_day, s.daily_cap) == (10, 60, 1000)
    assert s.cache_enabled and s.cache_ttl_hours == 24 and not s.compact_candidates
    assert s.temperature == 0.25 and s.max_tokens == 400


# 验证：PLANTS_LLM_API_KEY 优先于各 provider 自带的 key 变量；只有后者时回退使用后者。
def test_api_key_precedence():
    assert load_settings({"PLANTS_LLM_API_KEY": "own", "ANTHROPIC_API_KEY": "other"}).api_key == "own"
    assert load_settings({"ANTHROPIC_API_KEY": "fallback"}).api_key == "fallback"
    assert load_settings({"PLANTS_LLM_PROVIDER": "groq", "GROQ_API_KEY": "g"}).api_key == "g"
    assert load_settings({"PLANTS_LLM_PROVIDER": "openai", "OPENAI_API_KEY": "o"}).api_key == "o"


# 验证：provider 名称大小写/空白不敏感。
def test_provider_is_normalised():
    assert load_settings({"PLANTS_LLM_PROVIDER": "  GROQ "}).provider == "groq"


# 验证：温度可设为 none / 空串（省略该参数）或具体数字。
@pytest.mark.parametrize("raw,expected", [("none", None), ("", None), ("0.3", 0.3), ("0", 0.0)])
def test_temperature_parsing(raw, expected):
    assert load_settings({"PLANTS_LLM_TEMPERATURE": raw}).temperature == expected


# 验证：布尔环境变量接受 1/true/yes/on（大小写不敏感），其它值视为 False。
@pytest.mark.parametrize("raw,expected", [("1", True), ("TRUE", True), (" yes ", True), ("on", True), ("0", False), ("off", False), ("", False)])
def test_cache_flag_parsing(raw, expected):
    assert load_settings({"PLANTS_CACHE_ENABLED": raw}).cache_enabled is expected


# 验证：限流/预算类数字环境变量能覆盖默认值。
def test_numeric_overrides():
    s = load_settings({"PLANTS_RATE_PER_MINUTE": "3", "PLANTS_RATE_PER_DAY": "7", "PLANTS_DAILY_CAP": "50",
                       "PLANTS_MODEL_TIMEOUT_S": "2.5", "PLANTS_REQUEST_BUDGET_S": "4", "PLANTS_CACHE_TTL_HOURS": "1"})
    assert (s.rate_per_minute, s.rate_per_day, s.daily_cap) == (3, 7, 50)
    assert (s.model_timeout_s, s.request_budget_s, s.cache_ttl_hours) == (2.5, 4.0, 1)


# 验证：数字环境变量写错（非数字）时直接抛 ValueError，而不是悄悄用默认值。
def test_bad_number_in_the_environment_fails_loudly():
    with pytest.raises(ValueError):
        load_settings({"PLANTS_DAILY_CAP": "lots"})


# ---------- prompt ----------
# 验证：model_notes 去掉维护者句子（plant_evidence.json 那句），保留其余内容并 strip。
def test_model_notes_removes_only_the_maintainer_sentence():
    assert model_notes("Tolerates clay. Supplementary field sources are listed in plant_evidence.json.") == "Tolerates clay."
    assert model_notes("  plain note ") == "plain note"
    assert model_notes("") == ""


# 验证：完整模式候选是按 MODEL_FIELDS 的对象；紧凑模式是按 COMPACT_FIELDS 的数组，且都不含 sourceUrl/source 等内部字段。
def test_candidate_payload_shapes_do_not_leak_internal_fields():
    plants = fixture_catalog().plants[:2]
    full = candidate_payload(plants)
    assert list(full[0]) == list(MODEL_FIELDS) and "sourceUrl" not in full[0] and "near_services_ok" not in full[0]
    compact = candidate_payload(plants, compact=True)
    assert len(compact[0]) == len(COMPACT_FIELDS) and compact[0][0] == plants[0].id


# 验证：用户消息包含空间、两个勾选的 yes/no、被三重引号包起来的描述，以及能被解析回来的候选 JSON。
def test_user_message_structure_round_trips():
    plants = fixture_catalog().plants[:3]
    msg = build_user_message(req(), plants)
    assert "Space: garden bed" in msg and "Near underground services: yes" in msg and "Under power lines: no" in msg
    assert '"""\nFaces north, clay soil, wants small birds\n"""' in msg
    assert [c["id"] for c in parse_candidates(msg)] == [p.id for p in plants]


# 验证：pots 请求显示为「pots only」，且不论用户原先勾了什么都是 no/no（PlantRequest 已清除）。
def test_pots_message_label_and_cleared_flags():
    msg = build_user_message(req(space="pots", nearServiceLines=True, underPowerLines=True), fixture_catalog().plants[:1])
    assert "Space: pots only" in msg and "Near underground services: no" in msg and "Under power lines: no" in msg


# 验证：紧凑模式的消息更短，且仍能解析出同样的 id 顺序。
def test_compact_message_is_shorter_with_the_same_ids():
    plants = fixture_catalog().plants
    full, compact = build_user_message(req(), plants), build_user_message(req(), plants, compact=True)
    assert len(compact) < len(full)
    assert [c["id"] for c in parse_candidates(compact)] == [p.id for p in plants]


# 验证：描述里的非 ASCII（中文）原样进入消息（ensure_ascii=False），不会被转义成 \uXXXX。
def test_non_ascii_description_is_kept_verbatim():
    assert "朝北的黏土花园" in build_user_message(req(description="朝北的黏土花园，想吸引小鸟"), fixture_catalog().plants[:1])


# ---------- router.client_ip ----------
def fake_request(headers=None, host="9.9.9.9"):
    return SimpleNamespace(headers=headers or {}, client=SimpleNamespace(host=host) if host else None)


# 验证：x-vercel-forwarded-for 优先于 x-forwarded-for，且只取逗号分隔的第一个地址。
def test_client_ip_header_priority_and_first_hop():
    r = fake_request({"x-vercel-forwarded-for": "1.1.1.1, 2.2.2.2", "x-forwarded-for": "3.3.3.3"})
    assert client_ip(r) == "1.1.1.1"
    assert client_ip(fake_request({"x-forwarded-for": " 4.4.4.4 , 5.5.5.5"})) == "4.4.4.4"


# 验证：没有任何代理头时用 socket 地址；连 client 都没有时返回 "unknown"。
def test_client_ip_falls_back_to_socket_then_unknown():
    assert client_ip(fake_request()) == "9.9.9.9"
    assert client_ip(fake_request(host=None)) == "unknown"
