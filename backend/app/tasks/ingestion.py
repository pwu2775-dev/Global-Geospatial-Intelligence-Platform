"""Celery tasks for periodic data ingestion.

Scheduled tasks:
- fetch_opensky_states: every 10 seconds — fetch live ADS-B data
- fetch_openmeteo_weather: every 15 minutes — fetch weather for monitored cities
- cleanup_old_positions: every 5 minutes — remove stale aircraft positions
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone

from celery import shared_task
from celery.schedules import crontab
from geoalchemy2.shape import from_shape
from redis.exceptions import RedisError
from shapely.geometry import Point
from sqlalchemy import delete, func, insert

from app.config import settings
from app.core.celery_app import celery_app, run_async_task
from app.core.redis import close_redis, redis_client
from app.models.aircraft import AircraftPosition
from app.models.weather import WeatherPoint
from app.tasks.cleanup import cleanup_old_weather
from app.services.openmeteo import DEFAULT_CITIES, openmeteo_client
from app.services.opensky import opensky_client

logger = logging.getLogger(__name__)
_AIRCRAFT_BATCH_SIZE = 500


async def _publish_update(channel: str, payload: dict) -> None:
    try:
        async with asyncio.timeout(2):
            await redis_client.publish(channel, json.dumps(payload))
    except (RedisError, TimeoutError) as exc:
        # PostGIS has committed; retrying the whole task would insert the snapshot twice.
        logger.warning("Could not publish %s (%s)", channel, type(exc).__name__)


@celery_app.on_after_finalize.connect
def setup_periodic_tasks(sender, **kwargs):
    """Register periodic tasks with Celery Beat."""
    sender.add_periodic_task(
        settings.opensky_ingest_interval,
        fetch_opensky_states.s(),
        name="fetch-opensky-states",
    )
    sender.add_periodic_task(
        settings.openmeteo_ingest_interval,
        fetch_openmeteo_weather.s(),
        name="fetch-openmeteo-weather",
    )
    sender.add_periodic_task(
        300.0,
        cleanup_old_positions.s(),
        name="cleanup-old-positions",
    )
    sender.add_periodic_task(
        crontab(hour=3, minute=15),
        cleanup_old_weather.s(),
        name="cleanup-old-weather",
    )


@shared_task(
    name="fetch_opensky_states",
    bind=True,
    max_retries=3,
    autoretry_for=(Exception,),
    retry_backoff=30,
    retry_backoff_max=300,
    retry_jitter=True,
    soft_time_limit=120,
    time_limit=150,
)
def fetch_opensky_states(self):
    """Fetch current aircraft states from OpenSky and store in PostGIS."""
    async def _fetch():
        states = await opensky_client.get_all_states()
        if not states:
            logger.info("No aircraft states received from OpenSky")
            return {"count": 0}

        from app.core.database import async_session_factory

        inserted = 0
        statement = insert(AircraftPosition).execution_options(render_nulls=True)
        batch = []
        async with async_session_factory() as session:
            for state in states:
                # Skip aircraft without valid position
                if state.latitude is None or state.longitude is None:
                    continue

                point = from_shape(
                    Point(state.longitude, state.latitude), srid=4326
                )
                last_contact = datetime.fromtimestamp(
                    state.last_contact, tz=timezone.utc
                )

                batch.append({
                    "icao24": state.icao24,
                    "callsign": state.callsign,
                    "origin_country": state.origin_country,
                    "location": point,
                    "altitude": state.altitude,
                    "velocity": state.velocity,
                    "heading": state.heading,
                    "vertical_rate": state.vertical_rate,
                    "on_ground": state.on_ground,
                    "squawk": state.squawk,
                    "spi": state.spi,
                    "time_position": state.time_position,
                    "last_contact": last_contact,
                    "source": "opensky",
                })
                inserted += 1

                if len(batch) == _AIRCRAFT_BATCH_SIZE:
                    await session.execute(statement, batch)
                    batch = []

            if batch:
                await session.execute(statement, batch)
            await session.commit()

        # Publish count to Redis for WebSocket broadcasting
        await _publish_update(
            "aircraft:update",
            {"count": inserted, "timestamp": datetime.now(timezone.utc).isoformat()},
        )

        logger.info("Ingested %d aircraft positions from OpenSky", inserted)
        return {"count": inserted}

    return run_async_task(_fetch, opensky_client.close, close_redis)


@shared_task(
    name="fetch_openmeteo_weather",
    bind=True,
    max_retries=3,
    autoretry_for=(Exception,),
    retry_backoff=60,
    retry_backoff_max=600,
    retry_jitter=True,
    soft_time_limit=180,
    time_limit=210,
)
def fetch_openmeteo_weather(self):
    """Fetch weather data for all monitored cities and store in PostGIS."""
    async def _fetch():
        weather_data_list = await openmeteo_client.get_weather_for_cities(
            DEFAULT_CITIES
        )

        if not weather_data_list:
            logger.info("No weather data received from Open-Meteo")
            return {"count": 0}

        from app.core.database import async_session_factory

        async with async_session_factory() as session:
            for wd in weather_data_list:
                point = from_shape(Point(wd.longitude, wd.latitude), srid=4326)

                weather_point = WeatherPoint(
                    location=point,
                    city_name=wd.city_name,
                    country_code=wd.country_code,
                    temperature_2m=wd.temperature_2m,
                    apparent_temperature=wd.apparent_temperature,
                    relative_humidity_2m=wd.relative_humidity_2m,
                    precipitation=wd.precipitation,
                    rain=wd.rain,
                    snowfall=wd.snowfall,
                    pressure_msl=wd.pressure_msl,
                    cloud_cover=wd.cloud_cover,
                    wind_speed_10m=wd.wind_speed_10m,
                    wind_direction_10m=wd.wind_direction_10m,
                    wind_gusts_10m=wd.wind_gusts_10m,
                    weather_code=wd.weather_code,
                    is_forecast=wd.is_forecast,
                    forecast_hours=wd.forecast_hours,
                    observation_time=wd.observation_time,
                    source="open-meteo",
                )
                session.add(weather_point)

            await session.commit()

        await _publish_update(
            "weather:update",
            {"cities": len(weather_data_list), "timestamp": datetime.now(timezone.utc).isoformat()},
        )

        logger.info(
            "Ingested weather data for %d cities", len(weather_data_list)
        )
        return {"count": len(weather_data_list)}

    return run_async_task(_fetch, openmeteo_client.close, close_redis)


@shared_task(
    name="cleanup_old_positions",
    bind=True,
)
def cleanup_old_positions(self):
    """Remove aircraft positions older than 1 hour."""
    async def _cleanup():
        from app.core.database import async_session_factory

        cutoff = datetime.now(timezone.utc).timestamp() - 3600

        async with async_session_factory() as session:
            result = await session.execute(
                delete(AircraftPosition).where(
                    AircraftPosition.last_contact
                    < func.to_timestamp(cutoff)
                )
            )
            await session.commit()
            deleted = result.rowcount
            if deleted:
                logger.info("Cleaned up %d old aircraft positions", deleted)
            return {"deleted": deleted}


    return run_async_task(_cleanup)
