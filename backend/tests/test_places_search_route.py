"""Route-level tests for GET /places/search — viewbox parsing and pass-through.

Doesn't touch the database, so builds its own client instead of the shared
`client` fixture (which requires GGIP_TEST_DATABASE_URL).
"""

from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.services.nominatim import GeocodingResult, nominatim_client


@pytest_asyncio.fixture
async def search_client():
    from app.main import app

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


@pytest.fixture
def capture_search(monkeypatch):
    calls = []

    async def fake_search(query, limit=10, language="en", viewbox=None, bounded=False):
        calls.append(
            {"query": query, "limit": limit, "language": language, "viewbox": viewbox, "bounded": bounded}
        )
        return [
            GeocodingResult(
                display_name="Beijing, China",
                lat=39.9,
                lon=116.4,
                category="place",
                type="city",
                importance=0.9,
                osm_id=1,
                address={},
                bbox=[39.4, 40.4, 115.9, 116.9],
            )
        ]

    monkeypatch.setattr(nominatim_client, "search", fake_search)
    return calls


@pytest.mark.asyncio
async def test_search_passes_language_through(search_client, capture_search):
    resp = await search_client.get("/api/v1/places/search", params={"q": "beijing", "language": "zh-CN,zh,en"})
    assert resp.status_code == 200
    assert capture_search[0]["language"] == "zh-CN,zh,en"


@pytest.mark.asyncio
async def test_search_parses_viewbox_into_tuple(search_client, capture_search):
    resp = await search_client.get(
        "/api/v1/places/search",
        params={"q": "x", "viewbox": "116.0,39.5,117.0,40.5"},
    )
    assert resp.status_code == 200
    assert capture_search[0]["viewbox"] == (116.0, 39.5, 117.0, 40.5)


@pytest.mark.asyncio
async def test_search_bounded_requires_viewbox_to_take_effect(search_client, capture_search):
    resp = await search_client.get("/api/v1/places/search", params={"q": "x", "bounded": "true"})
    assert resp.status_code == 200
    # no viewbox provided -> bounded must not be silently passed as true
    assert capture_search[0]["bounded"] is False


@pytest.mark.asyncio
async def test_search_bounded_with_viewbox_passed_through(search_client, capture_search):
    resp = await search_client.get(
        "/api/v1/places/search",
        params={"q": "x", "viewbox": "1,2,3,4", "bounded": "true"},
    )
    assert resp.status_code == 200
    assert capture_search[0]["bounded"] is True


@pytest.mark.asyncio
async def test_search_malformed_viewbox_ignored_not_500(search_client, capture_search):
    resp = await search_client.get(
        "/api/v1/places/search",
        params={"q": "x", "viewbox": "not,a,valid,box"},
    )
    assert resp.status_code == 200
    assert capture_search[0]["viewbox"] is None


@pytest.mark.asyncio
async def test_search_response_includes_bbox_and_place_type(search_client, capture_search):
    resp = await search_client.get("/api/v1/places/search", params={"q": "beijing"})
    body = resp.json()
    assert body[0]["bbox"] == [39.4, 40.4, 115.9, 116.9]
    assert body[0]["place_type"] == "city"


@pytest.mark.asyncio
async def test_search_response_includes_disaster_tags(search_client, monkeypatch):
    async def fake_search(*_args, **_kwargs):
        return [GeocodingResult(
            display_name="Rasuwa, Nepal", lat=28.1, lon=85.3, category="place", type="village",
            importance=0.5, osm_id=2, address={},
            hazard_tags={"hazard": "landslide", "damage:event": "2026 Nepal Floods", "damage:date": "2026-08-26"},
        )]

    monkeypatch.setattr(nominatim_client, "search", fake_search)
    body = (await search_client.get("/api/v1/places/search", params={"q": "Rasuwa"})).json()[0]
    assert body["is_disaster"] is True
    assert body["hazard_tags"]["damage:event"] == "2026 Nepal Floods"


@pytest.mark.asyncio
async def test_search_response_keeps_non_disaster_result_compatible(search_client, capture_search):
    body = (await search_client.get("/api/v1/places/search", params={"q": "beijing"})).json()[0]
    assert body["is_disaster"] is False
    assert body["hazard_tags"] is None


@pytest.mark.asyncio
async def test_search_historical_uses_ohm_client_and_returns_period(search_client, monkeypatch):
    from app.services.nominatim import ohm_nominatim_client

    async def fake_search(query, limit=10, language="en", viewbox=None, bounded=False):
        return [GeocodingResult(display_name="Constantinople", lat=41.0, lon=28.98, category="place", type="city",
                                importance=0.2, osm_id=1, address={}, period="0330 – 1929")]

    monkeypatch.setattr(ohm_nominatim_client, "search", fake_search)
    resp = await search_client.get("/api/v1/places/search-historical", params={"q": "Constantinople"})
    assert resp.status_code == 200
    body = resp.json()
    assert body[0]["period"] == "0330 – 1929"
    assert body[0]["place_type"] == "city"
