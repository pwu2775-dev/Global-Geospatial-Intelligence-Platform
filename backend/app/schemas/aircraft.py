"""Pydantic schemas for aircraft data."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class GeoJSONPoint(BaseModel):
    """GeoJSON Point geometry."""

    type: str = "Point"
    coordinates: tuple[float, float]  # [lon, lat]


class AircraftPositionResponse(BaseModel):
    """Schema for a single aircraft position response."""

    icao24: str
    callsign: Optional[str] = None
    origin_country: Optional[str] = None
    longitude: float
    latitude: float
    altitude: Optional[float] = None
    velocity: Optional[float] = None
    heading: Optional[float] = None
    vertical_rate: Optional[float] = None
    on_ground: bool = False
    squawk: Optional[str] = None
    time_position: Optional[int] = None
    last_contact: Optional[datetime] = None
    source: str = "opensky"

    model_config = {"from_attributes": True}


class AircraftStatsResponse(BaseModel):
    """Statistics about current aircraft data."""

    total_online: int
    by_country: dict[str, int]
    avg_altitude: float
    max_altitude: float
    updated_at: datetime


class AircraftLiveQueryParams(BaseModel):
    """Query parameters for live aircraft endpoint."""

    bbox: Optional[str] = Field(
        default=None,
        description="Bounding box: min_lon,min_lat,max_lon,max_lat",
    )
    country: Optional[str] = None
    limit: int = Field(default=1000, ge=1, le=10000)
    offset: int = Field(default=0, ge=0)


class AircraftTrackResponse(BaseModel):
    """Schema for aircraft track (trajectory) response."""

    icao24: str
    callsign: Optional[str] = None
    coordinates: list[list[float]]  # [[lon, lat, alt?, time?], ...]
    start_time: datetime
    end_time: datetime
    num_points: int

    model_config = {"from_attributes": True}
