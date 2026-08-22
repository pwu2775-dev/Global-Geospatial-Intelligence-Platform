"""Query-shape tests for nearby weather observations."""

from __future__ import annotations

from app.models.weather import WeatherPoint
from app.services.geo_service import GeoService


def test_weather_near_point_uses_distance_limit_and_newest_tiebreaker():
    statement = GeoService.weather_near_point_statement(
        lat=31.23,
        lon=121.47,
        cutoff=WeatherPoint.observation_time,
        max_distance_km=100,
    )
    sql = str(statement.compile()).lower()

    assert "st_dwithin" in sql
    assert "st_distance" in sql
    assert "observation_time desc" in sql
