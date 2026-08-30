"""Tests for aircraft API endpoints."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from httpx import AsyncClient

from app.api.v1.aircraft import _yesterday_utc_window


@pytest.mark.asyncio
async def test_yesterday_utc_window_is_full_previous_day():
    """机场航班查询窗口 = 昨日 UTC 整天，epoch 秒、时长恰为 24h（≤2 天限制内）。"""
    begin, end = _yesterday_utc_window(datetime(2026, 8, 30, 15, 30, tzinfo=timezone.utc))
    assert begin == int(datetime(2026, 8, 29, tzinfo=timezone.utc).timestamp())
    assert end == int(datetime(2026, 8, 30, tzinfo=timezone.utc).timestamp())
    assert end - begin == 86400


@pytest.mark.asyncio
async def test_health_check(client: AsyncClient):
    """Test that the health check endpoint returns OK."""
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["version"] == "0.1.0"


@pytest.mark.asyncio
async def test_live_aircraft_empty(client: AsyncClient):
    """Test live aircraft endpoint returns empty when no data."""
    response = await client.get("/api/v1/aircraft/live")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) == 0


@pytest.mark.asyncio
async def test_live_aircraft_with_bbox(client: AsyncClient):
    """Test live aircraft endpoint with bounding box filter."""
    response = await client.get(
        "/api/v1/aircraft/live",
        params={"bbox": "103.0,1.0,104.0,2.0"},
    )
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)


@pytest.mark.asyncio
async def test_aircraft_stats(client: AsyncClient):
    """Test aircraft statistics endpoint."""
    response = await client.get("/api/v1/aircraft/stats")
    assert response.status_code == 200
    data = response.json()
    assert "total_online" in data
    assert data["total_online"] == 0  # No data in test DB


@pytest.mark.asyncio
async def test_aircraft_not_found(client: AsyncClient):
    """Test getting a non-existent aircraft returns 404."""
    response = await client.get("/api/v1/aircraft/abc123")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_map_layers(client: AsyncClient):
    """Test map layers endpoint returns configured layers."""
    response = await client.get("/api/v1/map/layers")
    assert response.status_code == 200
    data = response.json()
    assert "basemaps" in data
    assert "overlays" in data
    assert len(data["basemaps"]) >= 3


@pytest.mark.asyncio
async def test_map_styles(client: AsyncClient):
    """Test map styles endpoint."""
    response = await client.get("/api/v1/map/styles")
    assert response.status_code == 200
    data = response.json()
    assert "styles" in data


@pytest.mark.asyncio
async def test_weather_layers(client: AsyncClient):
    """Test weather layers endpoint."""
    response = await client.get("/api/v1/weather/layers")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) >= 4


@pytest.mark.asyncio
async def test_weather_current_no_data(client: AsyncClient):
    """Test current weather falls back to live API."""
    response = await client.get(
        "/api/v1/weather/current",
        params={"lat": 51.5, "lon": -0.1},
    )
    # May be 200 (live API success) or 503 (API down in CI)
    assert response.status_code in (200, 503)
