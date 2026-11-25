"""Maintenance cleanup tasks."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from celery import shared_task
from sqlalchemy import delete, func

from app.core.celery_app import run_async_task
from app.models.weather import WeatherPoint

logger = logging.getLogger(__name__)


@shared_task(
    name="cleanup_old_weather",
    bind=True,
)
def cleanup_old_weather(self, max_age_hours: int = 48):
    """Remove weather observations older than max_age_hours."""
    async def _cleanup():
        from app.core.database import async_session_factory

        cutoff = datetime.now(timezone.utc).timestamp() - (max_age_hours * 3600)

        async with async_session_factory() as session:
            result = await session.execute(
                delete(WeatherPoint).where(
                    WeatherPoint.observation_time < func.to_timestamp(cutoff)
                )
            )
            await session.commit()
            deleted = result.rowcount
            if deleted:
                logger.info(
                    "Cleaned up %d old weather observations", deleted
                )
            return {"deleted": deleted}

    return run_async_task(_cleanup)
