"""航天发射事件端点测试（Launch Library 2，网络请求全部 mock）。"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.api.v1 import space
from app.api.v1.space import _launch_feature, launches


@pytest.fixture(autouse=True)
def clear_launch_cache():
    space._cache.clear()
    space._launch_inflight.clear()
    yield
    space._cache.clear()
    space._launch_inflight.clear()


def _now_iso(offset_days: float) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=offset_days)).isoformat().replace("+00:00", "Z")


def _sample_item(net_offset_days: float, name: str = "Falcon 9 | Starlink") -> dict:
    return {
        "id": "abc-123", "name": name, "net": _now_iso(net_offset_days),
        "status": {"name": "Go for Launch", "abbrev": "Go"},
        "launch_service_provider": {"name": "SpaceX"},
        "rocket": {"configuration": {"full_name": "Falcon 9 Block 5"}},
        "mission": {"name": "Starlink Group 15-23", "type": "Communications"},
        "pad": {"name": "SLC-4E", "latitude": "34.632", "longitude": "-120.611",
                "location": {"name": "Vandenberg SFB, CA, USA"}},
    }


def test_launch_feature_normalizes_pad_coordinates_and_metadata():
    feat = _launch_feature(_sample_item(2.0))
    assert feat["geometry"] == {"type": "Point", "coordinates": [-120.611, 34.632]}
    assert feat["properties"]["provider"] == "SpaceX"
    assert feat["properties"]["rocket"] == "Falcon 9 Block 5"
    assert feat["properties"]["mission_name"] == "Starlink Group 15-23"
    assert feat["properties"]["status"] == "Go for Launch"
    assert feat["properties"]["location"] == "Vandenberg SFB, CA, USA"


def test_launch_feature_carries_image_url_when_present():
    item = _sample_item(2.0)
    item["image"] = "https://example.com/mission.jpg"
    feat = _launch_feature(item)
    assert feat["properties"]["image"] == "https://example.com/mission.jpg"


def test_launch_feature_image_is_none_when_absent():
    feat = _launch_feature(_sample_item(2.0))
    assert feat["properties"]["image"] is None


def test_launch_feature_rejects_missing_or_invalid_pad_coordinates():
    assert _launch_feature({"id": "x", "pad": {}}) is None
    assert _launch_feature({"id": "x", "pad": {"latitude": "n/a", "longitude": "-120.6"}}) is None


async def test_launches_route_filters_by_days_window(monkeypatch):
    async def fake_fetch() -> dict:
        return {"results": [
            _sample_item(1.0, "近期发射"),
            _sample_item(20.0, "较远发射"),
        ]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fake_fetch)
    result = await launches(days=14, kind="upcoming")

    names = [f["properties"]["name"] for f in result["features"]]
    assert "近期发射" in names
    assert "较远发射" not in names


async def test_launches_route_reuses_single_upstream_fetch_across_days_values(monkeypatch):
    calls = 0

    async def fake_fetch() -> dict:
        nonlocal calls
        calls += 1
        return {"results": [_sample_item(1.0), _sample_item(10.0)]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fake_fetch)
    await launches(days=7, kind="upcoming")
    await launches(days=30, kind="upcoming")

    assert calls == 1


async def test_launches_route_refreshes_expired_cache(monkeypatch):
    calls = 0

    async def fetch() -> dict:
        nonlocal calls
        calls += 1
        return {"results": [_sample_item(1.0, f"Launch {calls}")]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fetch)
    first = await launches(days=14, kind="upcoming")
    monkeypatch.setattr(space, "_LAUNCH_TTL", 0)
    refreshed = await launches(days=14, kind="upcoming")

    assert first["features"][0]["properties"]["name"] == "Launch 1"
    assert refreshed["features"][0]["properties"]["name"] == "Launch 2"


async def test_launches_route_retries_a_failed_fetch(monkeypatch):
    calls = 0

    async def fetch() -> dict:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ConnectError("LL2 unavailable")
        return {"results": [_sample_item(1.0)]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fetch)
    assert (await launches(days=14, kind="upcoming")).status_code == 502
    recovered = await launches(days=14, kind="upcoming")

    assert isinstance(recovered, dict)
    assert recovered["meta"]["count"] == 1


async def test_launches_route_single_flight_under_concurrency(monkeypatch):
    calls = 0

    async def slow_fetch() -> dict:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return {"results": [_sample_item(1.0)]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", slow_fetch)
    results = await asyncio.gather(*[launches(days=14, kind="upcoming") for _ in range(3)])

    assert calls == 1
    assert all(r["features"] for r in results)


async def test_launches_route_returns_502_when_upstream_unavailable(monkeypatch):
    async def fail() -> dict:
        raise httpx.ConnectError("LL2 unavailable")

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fail)
    result = await launches(days=14, kind="upcoming")
    assert result.status_code == 502


# ── 历史发射（kind=previous）────────────────────────────────────────────────

async def test_launches_route_previous_filters_by_recent_window(monkeypatch):
    async def fake_fetch() -> dict:
        return {"results": [
            _sample_item(-1.0, "近期历史发射"),
            _sample_item(-40.0, "很久以前的发射"),
        ]}

    monkeypatch.setattr(space, "_fetch_ll2_previous", fake_fetch)
    result = await launches(days=14, kind="previous")

    names = [f["properties"]["name"] for f in result["features"]]
    assert "近期历史发射" in names
    assert "很久以前的发射" not in names
    assert result["meta"]["kind"] == "previous"


async def test_launches_route_previous_excludes_future_items(monkeypatch):
    """kind=previous 只回溯过去，不该混进还没发生的发射。"""
    async def fake_fetch() -> dict:
        return {"results": [_sample_item(1.0, "尚未发射")]}

    monkeypatch.setattr(space, "_fetch_ll2_previous", fake_fetch)
    result = await launches(days=14, kind="previous")
    assert result["features"] == []


async def test_launches_route_upcoming_and_previous_use_independent_caches(monkeypatch):
    upcoming_calls = 0
    previous_calls = 0

    async def fake_upcoming() -> dict:
        nonlocal upcoming_calls
        upcoming_calls += 1
        return {"results": [_sample_item(1.0)]}

    async def fake_previous() -> dict:
        nonlocal previous_calls
        previous_calls += 1
        return {"results": [_sample_item(-1.0)]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fake_upcoming)
    monkeypatch.setattr(space, "_fetch_ll2_previous", fake_previous)

    await launches(days=14, kind="upcoming")
    await launches(days=14, kind="previous")
    await launches(days=14, kind="upcoming")
    await launches(days=14, kind="previous")

    assert upcoming_calls == 1
    assert previous_calls == 1


async def test_launches_route_returns_502_when_previous_upstream_unavailable(monkeypatch):
    async def fail() -> dict:
        raise httpx.ConnectError("LL2 unavailable")

    monkeypatch.setattr(space, "_fetch_ll2_previous", fail)
    result = await launches(days=14, kind="previous")
    assert result.status_code == 502
