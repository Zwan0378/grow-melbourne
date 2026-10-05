"""A request deadline shared by database work, model calls and cleanup."""
from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import TypeVar

T = TypeVar("T")


class DeadlineExceeded(Exception):
    pass


@dataclass(frozen=True)
class Deadline:
    expires_at: float

    @classmethod
    def after(cls, seconds: float) -> "Deadline":
        return cls(time.monotonic() + max(0.0, seconds))

    def remaining(self) -> float:
        return max(0.0, self.expires_at - time.monotonic())

    def check(self) -> None:
        if self.remaining() <= 0:
            raise DeadlineExceeded("plant request deadline exceeded")

    def run(self, operation: Callable[[], Awaitable[T]], abort: Callable[[], None] | None = None) -> T:
        """Run cancellable I/O in the existing API worker, without a background worker.

        SelectorEventLoop works with psycopg on Windows as well as on the deployment host.
        On expiry, a database caller closes its socket before cancellation, so psycopg
        cannot start an additional five-second query-cancellation/rollback round trip.
        """
        self.check()
        loop = asyncio.SelectorEventLoop()

        async def bounded() -> T:
            task = asyncio.current_task()
            expired = False
            timer = None

            def expire() -> None:
                nonlocal expired, timer
                # asyncio timers may fire one clock-resolution tick early on Windows.
                # Do not mark the request expired while it still has time remaining.
                if remaining := self.remaining():
                    timer = loop.call_later(remaining, expire)
                    return
                expired = True
                try:
                    if abort is not None:
                        abort()
                finally:
                    task.cancel()

            timer = loop.call_later(self.remaining(), expire)
            try:
                result = await operation()
                self.check()
                return result
            except asyncio.CancelledError:
                if expired:
                    raise DeadlineExceeded("plant request deadline exceeded") from None
                raise
            finally:
                timer.cancel()

        try:
            return loop.run_until_complete(bounded())
        finally:
            # The awaited operation has finished or been cancelled before this point.
            # Do not wait for an OS DNS resolver after its awaiting task was cancelled;
            # it cannot continue on to a database or model call once this loop is closed.
            loop.close()
