"""TomTom traffic flow and incident endpoint tests (network mocked)."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock

import httpx
import pytest

from app.api.v1 import map as map_api


@pytest.fixture(autouse=True)
def clear_traffic_cache():
    map_api._cache.clear()
    map_api._TILE_CACHE.clear()
    getattr(map_api, "_traffic_incidents_inflight", {}).clear()
    yield
    map_api._cache.clear()
    map_api._TILE_CACHE.clear()
    getattr(map_api, "_traffic_incidents_inflight", {}).clear()


async def test_traffic_flow_tile_returns_404_when_tomtom_is_not_configured(monkeypatch):
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: False)

    result = await map_api.traffic_flow_tile(10, 512, 384)

    assert result.status_code == 404
    assert b"TomTom not configured" in result.body


async def test_traffic_flow_tile_rejects_unknown_flow_type(monkeypatch):
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: False)

    result = await map_api.traffic_flow_tile(10, 512, 384, type="unknown")

    assert result.status_code == 400
    assert b"invalid type" in result.body


async def test_traffic_flow_tile_returns_protobuf_and_caches_upstream_response(monkeypatch):
    calls = 0
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: source == "tomtom")

    async def fake_request_with_rotation(source: str, call):
        nonlocal calls
        calls += 1
        assert source == "tomtom"
        return httpx.Response(200, content=b"traffic-vector-tile")

    monkeypatch.setattr(map_api, "request_with_rotation", fake_request_with_rotation)

    first = await map_api.traffic_flow_tile(10, 512, 384)
    second = await map_api.traffic_flow_tile(10, 512, 384)

    assert first.status_code == 200
    assert first.headers["content-type"] == "application/x-protobuf"
    assert first.body == b"traffic-vector-tile"
    assert second.body == b"traffic-vector-tile"
    assert calls == 1


async def test_traffic_flow_tile_bounds_cache_and_serves_recent_stale_tile(monkeypatch):
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: True)
    monkeypatch.setattr(map_api, "_TILE_CACHE_MAX_ENTRIES", 2)
    monkeypatch.setattr(map_api, "_on_tile_upstream_connect_error", AsyncMock())
    upstream_ok = True

    async def fetch(source, call):
        if not upstream_ok:
            raise httpx.ConnectError("upstream unavailable")
        return httpx.Response(200, content=b"tile")

    monkeypatch.setattr(map_api, "request_with_rotation", fetch)
    for x in range(3):
        assert (await map_api.traffic_flow_tile(10, x, 200)).status_code == 200
    assert len(map_api._TILE_CACHE) == 2

    key = ("tomtom-flow", "relative", 10, 2, 200)
    cached_at, *value = map_api._TILE_CACHE[key]
    map_api._TILE_CACHE[key] = (cached_at - 120, *value)
    upstream_ok = False
    stale = await map_api.traffic_flow_tile(10, 2, 200)
    assert stale.status_code == 200
    assert stale.headers["x-ggip-tilecache"] == "stale"
    assert stale.headers["cache-control"] == "public, max-age=0"
    assert (await map_api.traffic_flow_tile(10, 0, 200)).status_code == 502


async def test_traffic_incidents_rejects_invalid_or_oversized_bbox():
    inverted = await map_api.traffic_incidents(south=2, west=1, north=1, east=2)
    large = await map_api.traffic_incidents(south=0, west=0, north=1.6, east=1)

    assert inverted.status_code == 400
    assert large.status_code == 400


async def test_traffic_incidents_returns_not_configured_meta(monkeypatch):
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: False)

    result = await map_api.traffic_incidents(south=52.3, west=4.7, north=52.5, east=4.9)

    assert result["incidents"] == []
    assert result["meta"]["configured"] is False
    assert result["meta"]["bbox"] == [4.7, 52.3, 4.9, 52.5]


def test_traffic_incident_normalizes_chinese_categories_and_missing_events():
    result = map_api._traffic_incident({
        "id": "feature-id",
        "geometry": {"type": "Point", "coordinates": [4.8, 52.4]},
        "properties": {"id": "incident-id", "iconCategory": 6, "magnitudeOfDelay": 3, "delay": 180, "events": []},
    })

    assert result == {
        "id": "incident-id",
        "geometry": {"type": "Point", "coordinates": [4.8, 52.4]},
        "icon_category": 6,
        "icon_category_zh": "拥堵",
        "magnitude_of_delay": 3,
        "magnitude_of_delay_zh": "严重",
        "delay_s": 180,
        "description": None,
    }


async def test_traffic_incidents_returns_502_when_upstream_is_unavailable(monkeypatch):
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: source == "tomtom")

    async def fail(_: list[float]) -> dict:
        raise httpx.ConnectError("TomTom unavailable")

    monkeypatch.setattr(map_api, "_fetch_traffic_incidents", fail)

    result = await map_api.traffic_incidents(south=52.3, west=4.7, north=52.5, east=4.9)

    assert result.status_code == 502
    assert b"TomTom" in result.body


async def test_traffic_incidents_deduplicates_same_bbox_request(monkeypatch):
    calls = 0
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: source == "tomtom")

    async def slow(bbox: list[float]) -> dict:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return {"incidents": [], "meta": {"count": 0, "bbox": bbox, "configured": True}}

    monkeypatch.setattr(map_api, "_fetch_traffic_incidents", slow)

    results = await asyncio.gather(*[
        map_api.traffic_incidents(south=52.3, west=4.7, north=52.5, east=4.9)
        for _ in range(3)
    ])

    assert calls == 1
    assert all(result["meta"]["configured"] is True for result in results)


async def test_traffic_incidents_retries_same_bbox_after_failure(monkeypatch):
    monkeypatch.setattr(map_api.key_store, "is_configured", lambda source: True)
    calls = 0

    async def fetch(bbox):
        nonlocal calls
        calls += 1
        if calls == 1:
            raise httpx.ConnectError("temporary failure")
        return {"incidents": [], "meta": {"count": 0, "bbox": bbox}}

    monkeypatch.setattr(map_api, "_fetch_traffic_incidents", fetch)
    bbox = {"south": 52.3, "west": 4.7, "north": 52.5, "east": 4.9}
    assert (await map_api.traffic_incidents(**bbox)).status_code == 502
    assert (await map_api.traffic_incidents(**bbox))["meta"]["count"] == 0
    assert calls == 2
