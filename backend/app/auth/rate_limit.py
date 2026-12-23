"""Per-IP login throttle: 5 attempts per minute with exponential backoff (in memory)."""

from __future__ import annotations

import threading
import time
from collections import deque

MAX_ATTEMPTS = 5
WINDOW_SECONDS = 60
MAX_BACKOFF_SECONDS = 30


class RateLimiter:
    def __init__(
        self, max_attempts: int = MAX_ATTEMPTS, window_seconds: int = WINDOW_SECONDS
    ) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        q = self._failures.setdefault(key, deque())
        while q and now - q[0] > self.window_seconds:
            q.popleft()
        return q

    def blocked_for(self, key: str) -> int:
        """Seconds the key must wait before the next attempt (0 = allowed now)."""
        now = time.monotonic()
        with self._lock:
            q = self._prune(key, now)
            if len(q) < self.max_attempts:
                return 0
            # Exponential backoff: 1 s, 2 s, 4 s ... capped, at least until the window slides.
            excess = len(q) - self.max_attempts
            backoff = min(2**excess, MAX_BACKOFF_SECONDS)
            remaining = int(self.window_seconds - (now - q[0])) + 1
            return max(backoff, min(remaining, MAX_BACKOFF_SECONDS))

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            self._prune(key, now).append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)

    def clear(self) -> None:
        """Forgets every key (tests and test-suite isolation)."""
        with self._lock:
            self._failures.clear()


login_limiter = RateLimiter()
