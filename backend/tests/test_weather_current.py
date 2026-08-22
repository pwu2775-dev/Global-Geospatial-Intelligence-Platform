"""Tests for weather database response conversion."""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from geoalchemy2.shape import from_shape
from shapely.geometry import Point

from app.api.v1 import weather


@pytest.mark.asyncio
async def test_current_weather_converts_geoalchemy_wkb_to_coordinates(monkeypatch):
    observation_time = datetime(2026, 8, 22, tzinfo=timezone.utc)
    db_weather = SimpleNamespace(
        location=from_shape(Point(121.4737, 31.2304), srid=4326),
        city_name="Shanghai",
        country_code="CN",
        temperature_2m=29.5,
        apparent_temperature=32.0,
        relative_humidity_2m=70.0,
        precipitation=0.0,
        rain=0.0,
        snowfall=0.0,
        pressure_msl=1008.0,
        cloud_cover=40.0,
        wind_speed_10m=5.0,
        wind_direction_10m=120.0,
        wind_gusts_10m=8.0,
        weather_code=2,
        observation_time=observation_time,
        source="database",
    )

    async def fake_near(self, lat, lon):
        return db_weather

    monkeypatch.setattr(weather.GeoService, "get_weather_near_point", fake_near)

    response = await weather.get_current_weather(lat=31.23, lon=121.47, db=object())

    assert response.latitude == pytest.approx(31.2304)
    assert response.longitude == pytest.approx(121.4737)
    assert response.observation_time == observation_time
