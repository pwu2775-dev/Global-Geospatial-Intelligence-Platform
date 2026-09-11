"""CBERS-4A/WPM STAC scene catalogue endpoint tests (network mocked)."""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.api.v1 import humanitarian


@pytest.fixture(autouse=True)
def clear_cbers4a_cache():
    humanitarian._cache.clear()
    getattr(humanitarian, "_cbers4a_inflight", {}).clear()
    yield
    humanitarian._cache.clear()
    getattr(humanitarian, "_cbers4a_inflight", {}).clear()


def sample_catalogue() -> dict:
    return {
        "features": [{
            "id": "CBERS_4A_WPM_20260829_205_134_L4",
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[-47.84, -17.21], [-46.77, -17.21], [-46.77, -16.16], [-47.84, -17.21]]],
            },
            "properties": {"datetime": "2026-08-29T13:04:42.000000Z", "eo:cloud_cover": None},
            "assets": {
                "thumbnail": {"href": "https://data.inpe.br/bdc/data/scene.png"},
                "BAND0": {"href": "https://data.inpe.br/bdc/data/scene_BAND0.tif"},
            },
        }],
    }


async def test_cbers4a_search_normalizes_real_stac_fields(monkeypatch):
    captured: dict = {}

    async def fake_fetch(payload: dict) -> dict:
        captured.update(payload)
        return sample_catalogue()

    monkeypatch.setattr(humanitarian, "_fetch_cbers4a_catalogue", fake_fetch, raising=False)
    result = await humanitarian.cbers4a_scenes(
        south=-17.3, west=-48.0, north=-16.0, east=-46.7,
        start="2026-08-20", end="2026-08-31",
    )

    assert captured == {
        "collections": ["CB4A-WPM-L4-DN-1"],
        "bbox": [-48.0, -17.3, -46.7, -16.0],
        "datetime": "2026-08-20T00:00:00Z/2026-08-31T23:59:59Z",
        "limit": 100,
    }
    scene = result["scenes"][0]
    assert scene["captured_at"] == "2026-08-29T13:04:42.000000Z"
    assert scene["cloud_cover"] is None
    assert scene["gsd_m"] == 2
    assert scene["thumbnail_url"] == "https://data.inpe.br/bdc/data/scene.png"
    assert scene["geometry"]["type"] == "Polygon"
    assert "INPE" in scene["attribution"]


async def test_cbers4a_search_rejects_invalid_or_oversized_bbox():
    inverted = await humanitarian.cbers4a_scenes(-16, -48, -17, -47, "2026-08-20", "2026-08-31")
    large = await humanitarian.cbers4a_scenes(-17, -48, -13, -47, "2026-08-20", "2026-08-31")
    assert inverted.status_code == 400
    assert large.status_code == 400


async def test_cbers4a_search_returns_502_when_catalogue_is_unavailable(monkeypatch):
    async def fail(_: dict) -> dict:
        raise httpx.ConnectError("catalogue unavailable")

    monkeypatch.setattr(humanitarian, "_fetch_cbers4a_catalogue", fail, raising=False)
    result = await humanitarian.cbers4a_scenes(-17.3, -48, -16, -46.7, "2026-08-20", "2026-08-31")
    assert result.status_code == 502
    assert "CBERS-4A" in result.body.decode()


async def test_cbers4a_search_single_flight(monkeypatch):
    calls = 0

    async def slow(_: dict) -> dict:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return sample_catalogue()

    monkeypatch.setattr(humanitarian, "_fetch_cbers4a_catalogue", slow, raising=False)
    results = await asyncio.gather(*[
        humanitarian.cbers4a_scenes(-17.3, -48, -16, -46.7, "2026-08-20", "2026-08-31")
        for _ in range(3)
    ])
    assert calls == 1
    assert all(result["scenes"] for result in results)
