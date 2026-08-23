"""Shared API dependencies."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db

# Common dependency — database session
DBSession = Annotated[AsyncSession, Depends(get_db)]


def parse_bbox(bbox: str) -> tuple[float, float, float, float]:
    """Parse a bbox string into (min_lon, min_lat, max_lon, max_lat).

    Raises HTTPException if the format is invalid.
    """
    try:
        parts = [float(x.strip()) for x in bbox.split(",")]
        if len(parts) != 4:
            raise ValueError("bbox must have exactly 4 values")
        min_lon, min_lat, max_lon, max_lat = parts
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Invalid bbox format. Use: min_lon,min_lat,max_lon,max_lat",
        ) from None

    # Validate ranges
    if min_lon < -180 or min_lon > 180:
        raise HTTPException(status_code=400, detail="min_lon must be between -180 and 180")
    if max_lon < -180 or max_lon > 180:
        raise HTTPException(status_code=400, detail="max_lon must be between -180 and 180")
    if min_lat < -90 or min_lat > 90:
        raise HTTPException(status_code=400, detail="min_lat must be between -90 and 90")
    if max_lat < -90 or max_lat > 90:
        raise HTTPException(status_code=400, detail="max_lat must be between -90 and 90")

    return min_lon, min_lat, max_lon, max_lat
