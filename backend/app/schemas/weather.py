"""Pydantic schemas for weather data."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class CurrentWeatherResponse(BaseModel):
    """Current weather at a location."""

    latitude: float
    longitude: float
    city_name: Optional[str] = None
    country_code: Optional[str] = None
    temperature_2m: Optional[float] = None
    apparent_temperature: Optional[float] = None
    relative_humidity_2m: Optional[float] = None
    precipitation: Optional[float] = None
    rain: Optional[float] = None
    snowfall: Optional[float] = None
    pressure_msl: Optional[float] = None
    cloud_cover: Optional[float] = None
    wind_speed_10m: Optional[float] = None
    wind_direction_10m: Optional[float] = None
    wind_gusts_10m: Optional[float] = None
    weather_code: Optional[int] = None
    observation_time: datetime
    source: str = "open-meteo"


class ForecastResponse(BaseModel):
    """Weather forecast for a location."""

    latitude: float
    longitude: float
    city_name: Optional[str] = None
    hourly: list[dict] = Field(default_factory=list)
    daily: list[dict] = Field(default_factory=list)
    # hourly.time 所用地时区的 UTC 偏移秒数（timezone=auto）；供前端把浏览器本地
    # 的天文暗窗对齐到地点本地的逐小时云量上。Open-Meteo 未返回时为 null。
    utc_offset_seconds: Optional[int] = None
    generated_at: datetime


class WeatherLayerInfo(BaseModel):
    """Metadata for a weather visualization layer."""

    id: str
    name: str
    description: str
    unit: str
    colormap: str
    min_value: float
    max_value: float


class WeatherQueryParams(BaseModel):
    """Query parameters for weather endpoints."""

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    forecast_hours: int = Field(default=24, ge=1, le=168)
