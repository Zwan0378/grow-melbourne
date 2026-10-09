"""Extra cases for backend/plants/validate.py: reason cleaning, the 'no guarantees' filter, and validate_picks edge cases."""
# ==================== 文件头注释（Epic 7 中文注释）====================
# 作用：补充 validate.py 的单元测试 —— clean_reason 的字符归一化；assures_a_service 对「管线/电线安全担保、根系深度断言、
#   审批已完成」类 reason 的拦截，以及对「限制说明 / 野生动物栖息」类正常 reason 的放行；validate_picks 的畸形输入与顺序/上限。
# 数据流提示：这是 PlantService.recommend 第 5 步（validate.validate_picks），模型返回的 picks 必须全部通过这里才会变成卡片。
#   现有 test_plants_units.py 已测基础用例，这里只加不重复的边界。
# 相关文件：backend/plants/validate.py、backend/plants/service.py、backend/tests/test_plants_units.py。
# ====================================================================
from __future__ import annotations

import pytest

from plants.validate import MAX_PICKS, MAX_REASON, assures_a_service, clean_reason, validate_picks

IDS = set("abcdefg")


# 验证：clean_reason 把不换行空格、零宽字符、非连字符 (U+2011)、弯引号统一成普通字符，并折叠空白。
def test_clean_reason_normalises_unicode_and_whitespace():
    assert clean_reason("Full‑sun  ​plant here\n") == "Full-sun plant here"
    assert clean_reason("It’s fine") == "It's fine"


# 验证：纯空白的 reason 清洗后为空串。
def test_clean_reason_of_blank_text_is_empty():
    assert clean_reason(" \n\t  ") == ""


# 验证：这些「担保管线/电线安全、根系浅、已获批准、无需审批」的说法都应被判定为担保。
@pytest.mark.parametrize("reason", [
    "Safe for pipes and power lines.",
    "Roots are shallow so fine near pipes.",
    "Has non-invasive roots.",
    "No approval is required near services.",
    "It is not a problem for drains.",
    "Suitable for use under power lines.",
    "Won't damage pipes.",
    "Approved for planting.",
])
def test_utility_guarantees_are_detected(reason):
    assert assures_a_service(reason)


# 验证：这些普通说明、明确写出「未确认」的限制、野生动物栖息用语都不应被误伤。
@pytest.mark.parametrize("reason", [
    "Tolerates clay and part shade.",
    "Good for small birds and a sunny bed.",
    "Compact size suits your narrow plot.",
    "Provides safe nesting for small birds.",
    "Asset-owner clearance is not confirmed for pipes.",
])
def test_ordinary_and_limitation_reasons_are_not_flagged(reason):
    assert not assures_a_service(reason)


# 验证：被拦截的 reason 对应的 pick 整条被丢弃，不影响同批里正常的 pick。
def test_guarantee_reasons_drop_only_their_own_pick():
    out = validate_picks({"picks": [
        {"id": "a", "reason": "Safe for pipes and power lines."},
        {"id": "b", "reason": "Tolerates clay and part shade."},
    ]}, IDS)
    assert out == [("b", "Tolerates clay and part shade.")]


# 验证：被丢弃（非法 id / 重复）的 pick 不占用 5 个名额；返回顺序保持模型的顺序。
def test_cap_counts_only_accepted_picks_and_order_is_kept():
    picks = [{"id": "zzz", "reason": "no such plant"}] + [{"id": c, "reason": f"ok {c}"} for c in "gfedcba"]
    out = validate_picks({"picks": picks}, IDS)
    assert [i for i, _ in out] == list("gfedc") and len(out) == MAX_PICKS


# 验证：超长 reason 截断到 200 字符以内，且截断后不留尾随空格。
def test_truncation_leaves_no_trailing_space():
    out = validate_picks({"picks": [{"id": "a", "reason": "x" * 198 + " y y"}]}, IDS)
    reason = out[0][1]
    assert len(reason) <= MAX_REASON and reason == reason.rstrip()


# 验证：畸形条目（空白 reason、reason 非字符串、id 非字符串、非 dict、缺字段）全部被忽略而不是抛异常。
def test_malformed_items_are_ignored_not_raised():
    payload = {"picks": [{"id": "a", "reason": "   "}, {"id": "b", "reason": 5}, {"id": 3, "reason": "x"},
                         "junk", None, {"id": "c"}, {"reason": "no id"}]}
    assert validate_picks(payload, IDS) == []


# 验证：payload 顶层不是 dict、picks 不是 list、或为空列表时，都返回空。
@pytest.mark.parametrize("payload", [None, [], "picks", {"picks": "a"}, {"picks": {}}, {"picks": []}, {"other": 1}])
def test_non_conforming_payloads_give_empty(payload):
    assert validate_picks(payload, IDS) == []


# 验证：候选集为空时（硬过滤后无植物）没有任何 pick 能通过。
def test_empty_candidate_set_accepts_nothing():
    assert validate_picks({"picks": [{"id": "a", "reason": "fine"}]}, set()) == []
