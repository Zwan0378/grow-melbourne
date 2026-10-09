"""Tests for backend/plants/deadline.py: the one deadline shared by database work, the model call and cleanup."""
# ------------------------------------------------------------
# Unit tests for Deadline: after/remaining/check semantics, and run() when the operation finishes, times out,
# raises its own error, or starts already expired (including whether the abort callback is called).
# Data flow: service.recommend creates one Deadline per request; every SQL call and model call is limited by remaining();
# expiry raises DeadlineExceeded, which service/router turn into a 503. No database involved, pure timing logic.
# Related: backend/plants/deadline.py, backend/plants/store.py, backend/plants/service.py, test/test_plant_regressions.py.
# ------------------------------------------------------------
from __future__ import annotations

import asyncio
import time

import pytest

from plants.deadline import Deadline, DeadlineExceeded


# after(seconds) leaves 0 < remaining <= seconds; a negative value is treated as 0 (already expired).
def test_after_sets_remaining_and_clamps_negative_to_zero():
    d = Deadline.after(5)
    assert 4.5 < d.remaining() <= 5
    assert Deadline.after(-3).remaining() == 0.0


# check() is silent before expiry and raises DeadlineExceeded after it.
def test_check_raises_only_after_expiry():
    Deadline.after(5).check()
    with pytest.raises(DeadlineExceeded):
        Deadline.after(0).check()


# remaining() only goes down and never below zero.
def test_remaining_decreases_and_never_goes_negative():
    d = Deadline.after(0.05)
    first = d.remaining()
    time.sleep(0.08)
    assert first > 0
    assert d.remaining() == 0.0


# run() returns the coroutine's result when it finishes in time.
def test_run_returns_the_result_when_fast_enough():
    async def op():
        await asyncio.sleep(0.01)
        return 42
    assert Deadline.after(2).run(op) == 42


# run() raises DeadlineExceeded on timeout and calls the abort callback exactly once.
def test_run_times_out_and_calls_abort_once():
    calls = []

    async def slow():
        await asyncio.sleep(5)

    start = time.monotonic()
    with pytest.raises(DeadlineExceeded):
        Deadline.after(0.1).run(slow, abort=lambda: calls.append("abort"))
    assert calls == ["abort"] and time.monotonic() - start < 2


# An already-expired deadline fails before the operation starts; the operation never runs and abort is not called.
def test_run_refuses_to_start_when_already_expired():
    started, aborted = [], []

    async def op():
        started.append(1)

    with pytest.raises(DeadlineExceeded):
        Deadline.after(0).run(op, abort=lambda: aborted.append(1))
    assert started == [] and aborted == []


# The operation's own exceptions propagate unchanged (not wrapped in DeadlineExceeded).
def test_run_propagates_the_operations_own_errors():
    async def boom():
        raise KeyError("db said no")

    with pytest.raises(KeyError):
        Deadline.after(2).run(boom)


# A result that arrives after the deadline is rejected by the final check() instead of counted as success.
def test_run_rejects_a_result_that_arrives_after_the_deadline():
    async def barely():
        time.sleep(0.15)  # blocks the loop on purpose, so the timer cannot cancel it before it returns
        return "late"

    with pytest.raises(DeadlineExceeded):
        Deadline.after(0.05).run(barely)
