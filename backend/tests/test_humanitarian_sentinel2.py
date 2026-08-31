"""Sentinel-2 STAC scene catalogue endpoint tests (network mocked)."""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.api.v1 import humanitarian
from app.api.v1.humanitarian import sentinel2_scenes


@pytest.fixture(autouse=True)
def clear_scene_cache():
    humanitarian._cache.clear()
    humanitarian._sentinel_inflight.clear()
    yield
    humanitarian._cache.clear()
    humanitarian._sentinel_inflight.clear()


def sample_catalogue() -> dict:
    return {
        "features": [{
            "id": "S2B_45RVM_20260827_0_L2A",
            "geometry": {"type": "Polygon", "coordinates": [[[85.7, 28.1], [86.0, 28.1], [86.0, 28.4], [85.7, 28.1]]]},
            "properties": {"datetime": "2026-08-27T04:58:21Z", "eo:cloud_cover": 12.3},
            "assets": {"thumbnail": {"href": "https://sentinel-cogs.s3.us-west-2.amazonaws.com/thumb.jpg"}},
        }],
    }


async def test_scene_search_passes_bbox_dates_and_cloud_filter(monkeypatch):
    captured: dict = {}

    async def fake_fetch(payload: dict) -> dict:
        captured.update(payload)
        return sample_catalogue()

    monkeypatch.setattr(humanitarian, "_fetch_sentinel_catalogue", fake_fetch)
    result = await sentinel2_scenes(
        south=28.0, west=85.5, north=28.5, east=86.0,
        start="2026-08-20", end="2026-08-31", max_cloud=20,
    )

    assert captured["bbox"] == [85.5, 28.0, 86.0, 28.5]
    assert captured["datetime"] == "2026-08-20T00:00:00Z/2026-08-31T23:59:59Z"
    assert captured["query"]["eo:cloud_cover"]["lte"] == 20
    scene = result["scenes"][0]
    assert scene["captured_at"] == "2026-08-27T04:58:21Z"
    assert scene["cloud_cover"] == 12.3
    assert scene["thumbnail_url"].startswith("https://sentinel-cogs")
    assert scene["geometry"]["type"] == "Polygon"
    assert "Copernicus Sentinel" in scene["attribution"]


async def test_scene_search_rejects_invalid_or_oversized_bbox():
    inverted = await sentinel2_scenes(30, 85, 29, 86, "2026-08-20", "2026-08-31", 50)
    large = await sentinel2_scenes(28, 85, 32, 86, "2026-08-20", "2026-08-31", 50)
    assert inverted.status_code == 400
    assert large.status_code == 400


async def test_scene_search_returns_502_when_catalogue_is_unavailable(monkeypatch):
    async def fail(_: dict) -> dict:
        raise httpx.ConnectError("catalogue unavailable")

    monkeypatch.setattr(humanitarian, "_fetch_sentinel_catalogue", fail)
    result = await sentinel2_scenes(28, 85, 28.5, 85.5, "2026-08-20", "2026-08-31", 50)
    assert result.status_code == 502
    assert "Sentinel-2" in result.body.decode()


async def test_scene_search_single_flight(monkeypatch):
    calls = 0

    async def slow(_: dict) -> dict:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return sample_catalogue()

    monkeypatch.setattr(humanitarian, "_fetch_sentinel_catalogue", slow)
    results = await asyncio.gather(*[
        sentinel2_scenes(28, 85, 28.5, 85.5, "2026-08-20", "2026-08-31", 50)
        for _ in range(3)
    ])
    assert calls == 1
    assert all(result["scenes"] for result in results)
