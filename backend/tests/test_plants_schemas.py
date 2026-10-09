"""Request/response contract tests for backend/plants/schemas.py (no model, no database rows)."""
# ==================== 文件头注释（Epic 7 中文注释）====================
# 作用：补充 schemas.py 的单元测试 —— 请求体清洗（clean_description）、PlantRequest 字段边界、pots 自动清除安全勾选、
#   OUTPUT_SCHEMA 与 strict_subset 的关系。只测纯函数/pydantic 模型，不调用模型，也不依赖业务链路。
# 数据流提示：这些规则就是 POST /api/plants 的第一道门（router.find_plants 的 PlantRequest 解析，失败返回 422）。
# 相关文件：backend/plants/schemas.py、backend/plants/router.py、backend/tests/test_plants_acceptance.py（08 系列已测 HTTP 层）。
# ====================================================================
from __future__ import annotations

import pytest
from pydantic import ValidationError

from plants.schemas import OUTPUT_SCHEMA, PlantRequest, clean_description, strict_subset

VALID = {"space": "bed", "nearServiceLines": False, "underPowerLines": False, "description": "x" * 10}


# 验证：换行/回车/制表符被换成空格，其它控制字符被删掉，首尾空白被去掉。
def test_clean_description_replaces_whitespace_controls_and_drops_other_controls():
    assert clean_description("a\r\nb\tc") == "a  b c"
    assert clean_description("  hi\x00there\x07  ") == "hithere"


# 验证：中文、emoji 等正常字符原样保留（不是控制字符）。
def test_clean_description_keeps_ordinary_unicode():
    assert clean_description("朝北，黏土，想吸引小鸟 🐦") == "朝北，黏土，想吸引小鸟 🐦"


# 验证：长度按「清洗之后」算 —— 全是控制字符的 10 个字符清洗后为空，应被拒绝。
def test_length_is_checked_after_cleaning():
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "description": "\x00" * 10})
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "description": " " * 12})


# 验证：description 长度边界 10 和 500 可通过，9 和 501 被拒绝。
@pytest.mark.parametrize("n,ok", [(9, False), (10, True), (500, True), (501, False)])
def test_description_length_boundaries(n, ok):
    if ok:
        assert len(PlantRequest(**{**VALID, "description": "y" * n}).description) == n
    else:
        with pytest.raises(ValidationError):
            PlantRequest(**{**VALID, "description": "y" * n})


# 验证：布尔字段是严格布尔，字符串 "true"、数字 1 都不接受（防止前端传错类型被悄悄放行）。
@pytest.mark.parametrize("bad", ["true", "false", 1, 0, None])
def test_safety_flags_are_strict_booleans(bad):
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "nearServiceLines": bad})
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "underPowerLines": bad})


# 验证：space 只允许 bed / plot / pots，大小写不同也算非法。
@pytest.mark.parametrize("space", ["Bed", "garden", "", "pot"])
def test_space_must_be_one_of_the_three_values(space):
    with pytest.raises(ValidationError):
        PlantRequest(**{**VALID, "space": space})


# 验证：space=pots 时两个安全勾选被强制置 False；其它 space 保持用户输入。
def test_pots_clears_the_safety_flags_but_other_spaces_keep_them():
    pots = PlantRequest(**{**VALID, "space": "pots", "nearServiceLines": True, "underPowerLines": True})
    assert (pots.nearServiceLines, pots.underPowerLines) == (False, False)
    plot = PlantRequest(**{**VALID, "space": "plot", "nearServiceLines": True, "underPowerLines": True})
    assert (plot.nearServiceLines, plot.underPowerLines) == (True, True)


# 验证：strict_subset 递归去掉 minItems / maxItems / maxLength，且不修改原 schema。
def test_strict_subset_strips_limits_without_mutating_the_original():
    strict = strict_subset(OUTPUT_SCHEMA)
    picks = strict["properties"]["picks"]
    assert "minItems" not in picks and "maxItems" not in picks
    assert "maxLength" not in picks["items"]["properties"]["reason"]
    assert OUTPUT_SCHEMA["properties"]["picks"]["maxItems"] == 5
    assert OUTPUT_SCHEMA["properties"]["picks"]["items"]["properties"]["reason"]["maxLength"] == 200


# 验证：strict_subset 保留其余结构（required / additionalProperties / type），否则严格结构化输出会失效。
def test_strict_subset_keeps_the_rest_of_the_schema():
    strict = strict_subset(OUTPUT_SCHEMA)
    assert strict["required"] == ["picks"] and strict["additionalProperties"] is False
    item = strict["properties"]["picks"]["items"]
    assert item["required"] == ["id", "reason"] and item["additionalProperties"] is False
