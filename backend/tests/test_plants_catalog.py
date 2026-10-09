"""Hard-filter and loading tests for backend/plants/catalog.py (the safety filter that runs before any model call)."""
# ==================== 文件头注释（Epic 7 中文注释）====================
# 作用：补充 catalog.py 的单元测试 —— Catalog.filter 的 space × 两个安全标志全组合、重复 id 拒绝、Plant 字段校验、
#   load_catalog 的版本号（内容哈希）稳定性与 schema 校验开关。
# 数据流提示：filter 是 PlantService.recommend 的第 2 步；模型只能看到 filter 的输出，所以这里保护的是「安全硬过滤」。
# 使用的辅助：conftest 的 plant / fixture_catalog；真实 plants.json 来自 backend/plants/data/。
# 相关文件：backend/plants/catalog.py、backend/plants/data/plants.json、backend/tests/conftest.py。
# ====================================================================
from __future__ import annotations

import json
import shutil

import pytest
from pydantic import ValidationError

from conftest import fixture_catalog, plant
from plants.catalog import PLANTS_JSON, PLANTS_SCHEMA, Catalog, Plant, load_catalog


def ids(plants):
    return {p.id for p in plants}


# 验证：不勾任何安全框时，bed 返回所有含 bed 的植物（safe-1..6 + tall-tree + deep-roots + low-wide 共 9 株，不含只能盆栽的 pot-only）。
def test_filter_without_safety_flags_returns_every_plant_for_the_space():
    cat = fixture_catalog()
    assert ids(cat.filter("bed", False, False)) == {f"safe-{i}" for i in range(1, 7)} | {"tall-tree", "deep-roots", "low-wide"}


# 验证：只勾「靠近管线」时，去掉 near_services_ok=False 的植物（tall-tree、deep-roots）。
def test_filter_near_service_lines_removes_plants_not_ok_near_services():
    got = ids(fixture_catalog().filter("bed", True, False))
    assert "tall-tree" not in got and "deep-roots" not in got and "low-wide" in got


# 验证：只勾「电线下」时，去掉 under_powerlines_ok=False 的植物（tall-tree、low-wide）。
def test_filter_under_power_lines_removes_plants_not_ok_under_wires():
    got = ids(fixture_catalog().filter("bed", False, True))
    assert "tall-tree" not in got and "low-wide" not in got and "deep-roots" in got


# 验证：两个都勾时只剩两项都 OK 的植物（safe-1..6），两个标志取交集而不是并集。
def test_filter_both_flags_is_the_intersection():
    assert ids(fixture_catalog().filter("bed", True, True)) == {f"safe-{i}" for i in range(1, 7)}


# 验证：space 过滤独立生效 —— pots 只返回含 pots 的植物，pot-only 不会出现在 bed。
def test_filter_respects_space():
    cat = fixture_catalog()
    assert "pot-only" in ids(cat.filter("pots", False, False))
    assert "pot-only" not in ids(cat.filter("bed", False, False))
    assert "tall-tree" not in ids(cat.filter("pots", False, False))


# 验证：未知 space 返回空列表而不是报错（上游 schema 已限制，这里是兜底）。
def test_filter_unknown_space_is_empty():
    assert fixture_catalog().filter("balcony", False, False) == []


# 验证：filter 不修改 catalog 本身，重复调用结果一致，by_id 能按 id 查到。
def test_filter_is_pure_and_by_id_matches():
    cat = fixture_catalog()
    first = [p.id for p in cat.filter("plot", True, True)]
    assert first == [p.id for p in cat.filter("plot", True, True)]
    assert len(cat.plants) == 10 and cat.by_id["safe-1"] is cat.plants[0]


# 验证：重复 id 会在构造 Catalog 时直接抛错，并在信息里指出重复的 id。
def test_duplicate_ids_are_rejected():
    with pytest.raises(ValueError, match="dup"):
        Catalog([plant("dup"), plant("dup"), plant("ok")], "v")


# 验证：Plant 的 id 必须是小写字母/数字加连字符；sourceUrl 必须 http(s)；spaces 不能为空或重复；多余字段被拒绝。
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


# 验证：真实 plants.json 的版本号是内容哈希 —— 同一文件两次加载一致，内容变一个字节就变。
def test_catalog_version_is_a_content_hash(tmp_path):
    copy = tmp_path / "plants.json"
    shutil.copy(PLANTS_JSON, copy)
    v1 = load_catalog(copy, PLANTS_SCHEMA).version
    assert v1 == load_catalog(copy, PLANTS_SCHEMA).version and len(v1) == 12
    copy.write_text(copy.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    assert load_catalog(copy, PLANTS_SCHEMA).version != v1


# 验证：传 schema_path=None 时跳过 JSON Schema 检查，但 Plant 字段校验仍然生效。
def test_schema_check_can_be_skipped_but_plant_validation_still_runs(tmp_path):
    data = json.loads(PLANTS_JSON.read_text(encoding="utf-8"))
    data[0]["sourceUrl"] = "not-a-url"
    bad = tmp_path / "plants.json"
    bad.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValidationError):
        load_catalog(bad, None)


# 验证：真实表中每株植物的 id 唯一，且所有 sourceUrl 都是 http(s)（数据质量的快速护栏）。
def test_real_catalog_ids_are_unique_and_urls_are_http():
    cat = load_catalog()
    assert len(cat.by_id) == len(cat.plants) > 0
    assert all(p.sourceUrl.startswith(("http://", "https://")) for p in cat.plants)
