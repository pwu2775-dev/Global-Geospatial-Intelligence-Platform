"""Weather database models."""

from __future__ import annotations

from datetime import datetime

from geoalchemy2 import Geometry
from sqlalchemy import BigInteger, Boolean, DateTime, Float, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class WeatherPoint(Base):
    """Weather observations and forecasts at specific locations."""

    __tablename__ = "weather_points"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    location = mapped_column(Geometry("POINT", srid=4326, spatial_index=True))
    city_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    temperature_2m: Mapped[float | None] = mapped_column(Float, nullable=True)
    apparent_temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    relative_humidity_2m: Mapped[float | None] = mapped_column(Float, nullable=True)
    precipitation: Mapped[float | None] = mapped_column(Float, nullable=True)
    rain: Mapped[float | None] = mapped_column(Float, nullable=True)
    snowfall: Mapped[float | None] = mapped_column(Float, nullable=True)
    pressure_msl: Mapped[float | None] = mapped_column(Float, nullable=True)
    cloud_cover: Mapped[float | None] = mapped_column(Float, nullable=True)
    wind_speed_10m: Mapped[float | None] = mapped_column(Float, nullable=True)
    wind_direction_10m: Mapped[float | None] = mapped_column(Float, nullable=True)
    wind_gusts_10m: Mapped[float | None] = mapped_column(Float, nullable=True)
    weather_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_forecast: Mapped[bool] = mapped_column(Boolean, default=False)
    forecast_hours: Mapped[int | None] = mapped_column(Integer, nullable=True)
    observation_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True
    )
    source: Mapped[str] = mapped_column(String(32), default="open-meteo")
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class WeatherGrid(Base):
    """Weather raster grid data (wind fields, precipitation grids, etc.)."""

    __tablename__ = "weather_grids"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    bbox = mapped_column(Geometry("POLYGON", srid=4326, spatial_index=True))
    grid_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    cell_size_deg: Mapped[float | None] = mapped_column(Float, nullable=True)
    data: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    observation_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True
    )
    source: Mapped[str] = mapped_column(String(32), default="open-meteo")
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
