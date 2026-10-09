"""Tests for backend/plants/deadline.py: the one deadline shared by database work, the model call and cleanup."""
# ==================== 文件头注释（Epic 7 中文注释）====================
# 作用：补充 Deadline 的单元测试 —— after/remaining/check 的基本语义，以及 run() 在「正常完成 / 超时被取消 / 抽象异常透传 /
#   已过期直接拒绝」几种情况下的行为，和超时时 abort 回调是否被调用。
# 数据流提示：service.recommend 每次请求建一个 Deadline，store 的每次 SQL 与 llm 的每次调用都用 remaining() 限时；
#   超时抛 DeadlineExceeded，由 service/router 转成 503。这里不涉及数据库，纯时间逻辑。
# 相关文件：backend/plants/deadline.py、backend/plants/store.py、backend/plants/service.py、test/test_plant_regressions.py（集成层的超时用例）。
# ====================================================================
from __future__ import annotations

import asyncio
import time

import pytest

from plants.deadline import Deadline, DeadlineExceeded


# 验证：after(秒数) 的 remaining 不超过设定值且大于 0；负数被当作 0（立刻过期）。
def test_after_sets_remaining_and_clamps_negative_to_zero():
    d = Deadline.after(5)
    assert 4.5 < d.remaining() <= 5
    assert Deadline.after(-3).remaining() == 0.0


# 验证：未过期时 check() 不抛错；过期后抛 DeadlineExceeded。
def test_check_raises_only_after_expiry():
    Deadline.after(5).check()
    with pytest.raises(DeadlineExceeded):
        Deadline.after(0).check()


# 验证：remaining 随时间单调递减，且不会变成负数。
def test_remaining_decreases_and_never_goes_negative():
    d = Deadline.after(0.05)
    first = d.remaining()
    time.sleep(0.08)
    assert first > 0
    assert d.remaining() == 0.0


# 验证：run() 在期限内返回协程结果。
def test_run_returns_the_result_when_fast_enough():
    async def op():
        await asyncio.sleep(0.01)
        return 42
    assert Deadline.after(2).run(op) == 42


# 验证：run() 超时抛 DeadlineExceeded，并调用 abort 回调一次（数据库场景用它先关 socket）。
def test_run_times_out_and_calls_abort_once():
    calls = []

    async def slow():
        await asyncio.sleep(5)

    start = time.monotonic()
    with pytest.raises(DeadlineExceeded):
        Deadline.after(0.1).run(slow, abort=lambda: calls.append("abort"))
    assert calls == ["abort"] and time.monotonic() - start < 2


# 验证：期限已过时 run() 在启动操作前就失败，操作根本没有被执行，abort 也不会被调用。
def test_run_refuses_to_start_when_already_expired():
    started, aborted = [], []

    async def op():
        started.append(1)

    with pytest.raises(DeadlineExceeded):
        Deadline.after(0).run(op, abort=lambda: aborted.append(1))
    assert started == [] and aborted == []


# 验证：操作自身抛出的异常原样传出（不会被包装成 DeadlineExceeded）。
def test_run_propagates_the_operations_own_errors():
    async def boom():
        raise KeyError("db said no")

    with pytest.raises(KeyError):
        Deadline.after(2).run(boom)


# 验证：操作刚好跑完但已经超过期限时，返回前的 check() 仍然抛 DeadlineExceeded（不会把迟到的结果当成功）。
def test_run_rejects_a_result_that_arrives_after_the_deadline():
    async def barely():
        time.sleep(0.15)  # blocks the loop on purpose, so the timer cannot cancel it before it returns
        return "late"

    with pytest.raises(DeadlineExceeded):
        Deadline.after(0.05).run(barely)
