from __future__ import annotations

import pytest

from quota import QuotaConfig, QuotaExceeded, QuotaGuard


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_call_quota_rejects_when_full_and_recovers_after_window() -> None:
    clock = FakeClock()
    guard = QuotaGuard(QuotaConfig(calls_per_minute=2), clock=clock)
    guard.check_call("token-a")
    guard.check_call("token-a")

    with pytest.raises(QuotaExceeded) as exc_info:
        guard.check_call("token-a")
    assert exc_info.value.retry_after_s == pytest.approx(60.0)

    clock.advance(60.0)
    guard.check_call("token-a")


def test_call_limit_is_a_sliding_window_not_two_fixed_buckets() -> None:
    clock = FakeClock()
    guard = QuotaGuard(QuotaConfig(calls_per_minute=2), clock=clock)
    guard.check_call("token-a")
    guard.check_call("token-a")
    clock.advance(59.0)

    with pytest.raises(QuotaExceeded):
        guard.check_call("token-a")


def test_retry_after_is_when_the_oldest_record_leaves_the_window() -> None:
    clock = FakeClock()
    guard = QuotaGuard(QuotaConfig(calls_per_minute=2), clock=clock)
    guard.check_call("token-a")
    clock.advance(12.5)
    guard.check_call("token-a")
    clock.advance(3.25)

    with pytest.raises(QuotaExceeded) as exc_info:
        guard.check_call("token-a")
    assert exc_info.value.retry_after_s == pytest.approx(44.25)


def test_unknown_source_uses_default_budget_and_tokens_are_isolated() -> None:
    clock = FakeClock()
    guard = QuotaGuard(
        QuotaConfig(external_budget_per_hour={"default": 2, "overpass": 1}),
        clock=clock,
    )
    guard.check_external("token-a", "unknown-source")
    guard.check_external("token-a", "another-source")

    with pytest.raises(QuotaExceeded):
        guard.check_external("token-a", "unlisted")
    guard.check_external("token-b", "unlisted")


def test_snapshot_reports_actual_remaining_limits() -> None:
    clock = FakeClock()
    guard = QuotaGuard(
        QuotaConfig(calls_per_minute=3, external_budget_per_hour={"overpass": 2, "default": 4}),
        clock=clock,
    )
    guard.check_call("token-a")
    guard.check_external("token-a", "overpass")
    guard.check_external("token-a", "unlisted", n=2)

    assert guard.snapshot("token-a") == {
        "calls_remaining": 2,
        "external_remaining": {"overpass": 1, "default": 2},
    }


def test_check_call_prunes_expired_entries_for_other_tokens() -> None:
    clock = FakeClock()
    guard = QuotaGuard(QuotaConfig(), clock=clock)
    guard.check_call("expired-call")
    guard.check_external("expired-external", "overpass")
    clock.advance(3600.0)

    guard.check_call("active")

    assert "expired-call" not in guard._calls
    assert ("expired-external", "overpass") not in guard._external
