from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass


@dataclass(slots=True)
class _Window:
    started_at: float
    count: int = 0


class FixedWindowRateLimiter:
    """Small process-local guard for expensive AI endpoints.

    It is deliberately not presented as distributed production quota control.
    A multi-instance deployment must replace it with a shared edge or Redis
    limiter before it can make global rate-limit guarantees.
    """

    def __init__(self, max_requests: int, window_seconds: float):
        self._max_requests = max(1, max_requests)
        self._window_seconds = max(1.0, window_seconds)
        self._windows: dict[str, _Window] = {}
        self._lock = asyncio.Lock()

    async def allow(self, key: str) -> bool:
        now = time.monotonic()
        async with self._lock:
            current = self._windows.get(key)
            if current is None or now - current.started_at >= self._window_seconds:
                self._windows[key] = _Window(started_at=now, count=1)
                return True
            if current.count >= self._max_requests:
                return False
            current.count += 1
            return True
