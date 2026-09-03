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
    result = await launches(days=14)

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
    await launches(days=7)
    await launches(days=30)

    assert calls == 1


async def test_launches_route_single_flight_under_concurrency(monkeypatch):
    calls = 0

    async def slow_fetch() -> dict:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return {"results": [_sample_item(1.0)]}

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", slow_fetch)
    results = await asyncio.gather(*[launches(days=14) for _ in range(3)])

    assert calls == 1
    assert all(r["features"] for r in results)


async def test_launches_route_returns_502_when_upstream_unavailable(monkeypatch):
    async def fail() -> dict:
        raise httpx.ConnectError("LL2 unavailable")

    monkeypatch.setattr(space, "_fetch_ll2_upcoming", fail)
    result = await launches(days=14)
    assert result.status_code == 502
