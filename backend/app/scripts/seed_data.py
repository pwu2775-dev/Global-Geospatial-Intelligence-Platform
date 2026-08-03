"""Seed script to populate the database with sample data.

Usage:
    python -m app.scripts.seed_data
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from geoalchemy2.shape import from_shape
from shapely.geometry import Point
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.database import async_session_factory
from app.models.aircraft import AircraftPosition

logger = logging.getLogger(__name__)


SAMPLE_AIRCRAFT = [
    {
        "icao24": "7c6d70",
        "callsign": "QFA12  ",
        "origin_country": "Australia",
        "lon": 151.1772,
        "lat": -33.9461,
        "altitude": 10668.0,
        "velocity": 241.0,
        "heading": 45.0,
    },
    {
        "icao24": "a1b2c3",
        "callsign": "UAL48  ",
        "origin_country": "United States",
        "lon": -122.3748,
        "lat": 37.6189,
        "altitude": 9144.0,
        "velocity": 220.5,
        "heading": 310.0,
    },
    {
        "icao24": "c80b6f",
        "callsign": "ANZ1   ",
        "origin_country": "New Zealand",
        "lon": 174.7633,
        "lat": -36.8485,
        "altitude": 0.0,
        "velocity": 0.0,
        "heading": 0.0,
        "on_ground": True,
    },
    {
        "icao24": "3c4b26",
        "callsign": "DLH402 ",
        "origin_country": "Germany",
        "lon": 13.4050,
        "lat": 52.5200,
        "altitude": 11582.4,
        "velocity": 255.0,
        "heading": 90.0,
    },
    {
        "icao24": "4b1910",
        "callsign": "SWR39  ",
        "origin_country": "Switzerland",
        "lon": 8.5417,
        "lat": 47.3769,
        "altitude": 10058.4,
        "velocity": 230.0,
        "heading": 135.0,
    },
]


async def seed_aircraft_positions(session: AsyncSession) -> int:
    """Insert sample aircraft positions."""
    now = datetime.now(timezone.utc)
    count = 0

    for ac in SAMPLE_AIRCRAFT:
        point = from_shape(Point(ac["lon"], ac["lat"]), srid=4326)
        position = AircraftPosition(
            icao24=ac["icao24"],
            callsign=ac["callsign"],
            origin_country=ac["origin_country"],
            location=point,
            altitude=ac["altitude"],
            velocity=ac["velocity"],
            heading=ac["heading"],
            on_ground=ac.get("on_ground", False),
            time_position=int(now.timestamp()),
            last_contact=now,
            source="seed",
        )
        session.add(position)
        count += 1

    await session.commit()
    return count


async def main() -> None:
    """Run all seed operations."""
    logger.info("Seeding database with sample data...")

    async with async_session_factory() as session:
        aircraft_count = await seed_aircraft_positions(session)
        logger.info("Inserted %d sample aircraft positions", aircraft_count)

    logger.info("Seeding complete!")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
