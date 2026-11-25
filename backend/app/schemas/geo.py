"""Pydantic schemas for geographic entities."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class POIResponse(BaseModel):
    """Schema for a Point of Interest."""

    id: int
    name: str
    longitude: float
    latitude: float
    category: Optional[str] = None
    subcategory: Optional[str] = None
    tags: dict = Field(default_factory=dict)
    source: Optional[str] = None

    model_config = {"from_attributes": True}


class PlaceSearchResult(BaseModel):
    """Schema for a geocoded place search result."""

    display_name: str
    lat: float
    lon: float
    category: Optional[str] = None
    place_type: Optional[str] = None
    importance: Optional[float] = None
    # [min_lat, max_lat, min_lon, max_lon]; present when the source can express
    # an extent (country/city/...), lets the client fit-to-bounds instead of
    # always flying to a fixed zoom around a single point.
    bbox: Optional[list[float]] = None
    is_disaster: bool = False
    hazard_tags: Optional[dict[str, str]] = None
    # 历史检索：要素有效期（如 "1204 – 1261"），其余检索为 None。
    period: Optional[str] = None


class ReverseGeocodeResult(BaseModel):
    """Schema for reverse geocoding result."""

    display_name: str
    address: dict = Field(default_factory=dict)
    lat: float
    lon: float


class InfrastructureResponse(BaseModel):
    """Schema for an infrastructure facility."""

    id: int
    name: str
    longitude: float
    latitude: float
    facility_type: str
    subtype: Optional[str] = None
    tags: dict = Field(default_factory=dict)

    model_config = {"from_attributes": True}


class BBoxQueryParams(BaseModel):
    """Bounding box query parameters."""

    bbox: str = Field(
        description="Bounding box: min_lon,min_lat,max_lon,max_lat"
    )
    limit: int = Field(default=100, ge=1, le=10000)
    offset: int = Field(default=0, ge=0)
