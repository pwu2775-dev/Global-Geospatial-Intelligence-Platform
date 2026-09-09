"""按令牌隔离的滑动窗口配额闸门。

固定时间桶会在边界前后放行两倍流量，恰好会重现上游分钟限流问题；因此这里只保存
实际调用时刻，并按最早可过期的记录计算退避时间，方便 Agent 做有效而非盲目的重试。
"""

from __future__ import annotations

import time
from collections import defaultdict, deque
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field


class QuotaExceeded(Exception):
    def __init__(self, message: str, *, retry_after_s: float) -> None:
        super().__init__(message)
        self.message = message
        self.retry_after_s = retry_after_s


@dataclass(frozen=True)
class QuotaConfig:
    calls_per_minute: int = 60
    external_budget_per_hour: Mapping[str, int] = field(
        default_factory=lambda: {
            "overpass": 60,
            "open_meteo": 120,
            "acled": 30,
            "default": 200,
        },
    )


class QuotaGuard:
    """只保留窗口内时刻，既节省状态也保证阈值随时间连续恢复。"""

    _CALL_WINDOW_S = 60.0
    _EXTERNAL_WINDOW_S = 3600.0

    def __init__(self, config: QuotaConfig, *, clock: Callable[[], float] = time.monotonic) -> None:
        if config.calls_per_minute <= 0:
            raise ValueError("calls_per_minute 必须大于零")
        if "default" not in config.external_budget_per_hour:
            raise ValueError("external_budget_per_hour 必须包含 default 档")
        if any(limit <= 0 for limit in config.external_budget_per_hour.values()):
            raise ValueError("外部信源预算必须大于零")
        self._config = config
        self._clock = clock
        self._calls: dict[str, deque[float]] = defaultdict(deque)
        self._external: dict[tuple[str, str], deque[float]] = defaultdict(deque)

    @staticmethod
    def _prune(records: deque[float], now: float, window_s: float) -> None:
        while records and now - records[0] >= window_s:
            records.popleft()

    @staticmethod
    def _retry_after(records: deque[float], now: float, window_s: float, needed: int) -> float:
        return max(0.0, window_s - (now - records[needed - 1]))

    def _prune_idle(self, now: float) -> None:
        """借正常调用回收空队列，不为低频清理额外引入后台线程或定时器。"""
        for token_id, records in list(self._calls.items()):
            self._prune(records, now, self._CALL_WINDOW_S)
            if not records:
                del self._calls[token_id]
        for key, records in list(self._external.items()):
            self._prune(records, now, self._EXTERNAL_WINDOW_S)
            if not records:
                del self._external[key]

    def check_call(self, token_id: str) -> None:
        now = self._clock()
        self._prune_idle(now)
        records = self._calls[token_id]
        self._prune(records, now, self._CALL_WINDOW_S)
        if len(records) >= self._config.calls_per_minute:
            retry_after_s = self._retry_after(records, now, self._CALL_WINDOW_S, 1)
            raise QuotaExceeded("工具调用已达到每分钟上限", retry_after_s=retry_after_s)
        records.append(now)

    def check_external(self, token_id: str, source_id: str, n: int = 1) -> None:
        if n <= 0:
            raise ValueError("n 必须大于零")
        bucket = source_id if source_id in self._config.external_budget_per_hour else "default"
        limit = self._config.external_budget_per_hour[bucket]
        if n > limit:
            raise ValueError("单次外部请求数不能超过该信源的小时预算")

        now = self._clock()
        records = self._external[(token_id, bucket)]
        self._prune(records, now, self._EXTERNAL_WINDOW_S)
        needed = len(records) + n - limit
        if needed > 0:
            retry_after_s = self._retry_after(records, now, self._EXTERNAL_WINDOW_S, needed)
            raise QuotaExceeded("外部信源请求已达到每小时预算", retry_after_s=retry_after_s)
        records.extend(now for _ in range(n))

    def snapshot(self, token_id: str) -> dict:
        now = self._clock()
        calls = self._calls.get(token_id)
        calls_remaining = self._config.calls_per_minute
        if calls is not None:
            self._prune(calls, now, self._CALL_WINDOW_S)
            calls_remaining -= len(calls)
        external_remaining: dict[str, int] = {}
        for bucket, limit in self._config.external_budget_per_hour.items():
            records = self._external.get((token_id, bucket))
            if records is None:
                external_remaining[bucket] = limit
                continue
            self._prune(records, now, self._EXTERNAL_WINDOW_S)
            external_remaining[bucket] = limit - len(records)
        return {
            "calls_remaining": calls_remaining,
            "external_remaining": external_remaining,
        }
