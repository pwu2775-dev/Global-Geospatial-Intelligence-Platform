"""Geographic query service for spatial operations on PostGIS data."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from geoalchemy2 import functions as geo_func
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.aircraft import AircraftPosition, AircraftTrack
from app.models.geo import Infrastructure, POI
from app.models.weather import WeatherGrid, WeatherPoint

logger = logging.getLogger(__name__)


class GeoService:
    """Service for spatial queries against the PostGIS database."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ---- Aircraft Queries ----

    async def get_aircraft_in_bbox(
        self,
        min_lon: float,
        min_lat: float,
        max_lon: float,
        max_lat: float,
        max_age_seconds: int = 3600,
        limit: int = 1000,
        offset: int = 0,
    ) -> list[AircraftPosition]:
        """Get aircraft positions within a bounding box.

        Default max_age of 1 hour for MVP. In production this should
        be much shorter (e.g. 60-120s) with a live data pipeline.
        """
        bbox_wkt = (
            f"POLYGON(({min_lon} {min_lat},{max_lon} {min_lat},"
            f"{max_lon} {max_lat},{min_lon} {max_lat},{min_lon} {min_lat}))"
        )
        cutoff = datetime.now(timezone.utc) - timedelta(seconds=max_age_seconds)

        stmt = (
            select(AircraftPosition)
            .where(
                geo_func.ST_Within(
                    AircraftPosition.location,
                    geo_func.ST_GeomFromText(bbox_wkt, 4326),
                ),
                AircraftPosition.last_contact >= cutoff,
            )
            .order_by(AircraftPosition.last_contact.desc())
            .limit(limit)
            .offset(offset)
        )

        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_aircraft_by_icao24(self, icao24: str) -> AircraftPosition | None:
        """Get the latest position for a specific aircraft."""
        stmt = (
            select(AircraftPosition)
            .where(AircraftPosition.icao24 == icao24)
            .order_by(AircraftPosition.last_contact.desc())
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_aircraft_stats(self) -> dict:
        """Get aggregate statistics about current aircraft data."""
        cutoff = datetime.now(timezone.utc) - timedelta(hours=1)

        total_result = await self.session.execute(
            select(func.count(AircraftPosition.id)).where(
                AircraftPosition.last_contact >= cutoff
            )
        )
        total_online = total_result.scalar() or 0

        country_result = await self.session.execute(
            select(
                AircraftPosition.origin_country,
                func.count(AircraftPosition.id),
            )
            .where(AircraftPosition.last_contact >= cutoff)
            .group_by(AircraftPosition.origin_country)
            .order_by(func.count(AircraftPosition.id).desc())
            .limit(20)
        )
        by_country = {
            row[0] or "unknown": row[1] for row in country_result.all()
        }

        alt_result = await self.session.execute(
            select(
                func.avg(AircraftPosition.altitude),
                func.max(AircraftPosition.altitude),
            ).where(
                AircraftPosition.altitude.isnot(None),
                AircraftPosition.last_contact >= cutoff,
            )
        )
        avg_alt, max_alt = alt_result.one()

        return {
            "total_online": total_online,
            "by_country": by_country,
            "avg_altitude": float(avg_alt) if avg_alt else 0.0,
            "max_altitude": float(max_alt) if max_alt else 0.0,
            "updated_at": datetime.now(timezone.utc),
        }

    # ---- Weather Queries ----

    async def get_weather_near_point(
        self, lat: float, lon: float, max_age_hours: int = 3
    ) -> WeatherPoint | None:
        """Get the most recent weather observation near a point."""
        cutoff = datetime.now(timezone.utc) - timedelta(hours=max_age_hours)

        stmt = (
            select(WeatherPoint)
            .where(WeatherPoint.observation_time >= cutoff)
            .order_by(
                geo_func.ST_Distance(
                    WeatherPoint.location,
                    geo_func.ST_SetSRID(
                        geo_func.ST_MakePoint(lon, lat), 4326
                    ),
                )
            )
            .limit(1)
        )

        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_weather_in_bbox(
        self,
        min_lon: float,
        min_lat: float,
        max_lon: float,
        max_lat: float,
        max_age_hours: int = 3,
        limit: int = 100,
    ) -> list[WeatherPoint]:
        """Get weather observations within a bounding box."""
        bbox_wkt = (
            f"POLYGON(({min_lon} {min_lat},{max_lon} {min_lat},"
            f"{max_lon} {max_lat},{min_lon} {max_lat},{min_lon} {min_lat}))"
        )
        cutoff = datetime.now(timezone.utc) - timedelta(hours=max_age_hours)

        stmt = (
            select(WeatherPoint)
            .where(
                geo_func.ST_Within(
                    WeatherPoint.location,
                    geo_func.ST_GeomFromText(bbox_wkt, 4326),
                ),
                WeatherPoint.observation_time >= cutoff,
            )
            .order_by(WeatherPoint.observation_time.desc())
            .limit(limit)
        )

        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    # ---- Infrastructure Queries ----

    async def get_infrastructure_near_point(
        self,
        lat: float,
        lon: float,
        radius_meters: float = 50000,
        facility_type: str | None = None,
        limit: int = 50,
    ) -> list[Infrastructure]:
        """Get infrastructure facilities within a radius of a point."""
        point = geo_func.ST_SetSRID(geo_func.ST_MakePoint(lon, lat), 4326)

        stmt = select(Infrastructure).where(
            geo_func.ST_DWithin(
                Infrastructure.location,
                point,
                radius_meters / 111320.0,
            )
        )

        if facility_type:
            stmt = stmt.where(Infrastructure.facility_type == facility_type)

        stmt = stmt.limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    # ---- POI Queries ----

    async def get_pois_near_point(
        self,
        lat: float,
        lon: float,
        radius_meters: float = 10000,
        category: str | None = None,
        limit: int = 100,
    ) -> list[POI]:
        """Get points of interest near a location."""
        point = geo_func.ST_SetSRID(geo_func.ST_MakePoint(lon, lat), 4326)

        stmt = select(POI).where(
            geo_func.ST_DWithin(
                POI.location,
                point,
                radius_meters / 111320.0,
            )
        )

        if category:
            stmt = stmt.where(POI.category == category)

        stmt = stmt.order_by(
            geo_func.ST_Distance(POI.location, point)
        ).limit(limit)

        result = await self.session.execute(stmt)
        return list(result.scalars().all())
