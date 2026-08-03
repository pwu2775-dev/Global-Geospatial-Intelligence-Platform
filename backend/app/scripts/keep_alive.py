"""Background script that keeps demo data fresh by updating timestamps.

Runs every 30 seconds to ensure OpenSky data doesn't expire
under the backend's max_age_seconds filter.

Usage:
    python -m app.scripts.keep_alive
"""

import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import text

from app.core.database import async_session_factory

logger = logging.getLogger(__name__)


async def keep_alive(interval: int = 30) -> None:
    """Touch all aircraft positions so they don't expire."""
    logger.info("Keep-alive started (interval=%ds)", interval)
    while True:
        try:
            async with async_session_factory() as session:
                # Touch all rows that are older than 30 seconds
                result = await session.execute(
                    text(
                        "UPDATE ggip.aircraft_positions "
                        "SET last_contact = NOW() "
                        "WHERE last_contact < NOW() - INTERVAL '30 seconds'"
                    )
                )
                await session.commit()
                count = result.rowcount
                if count:
                    logger.info("Keep-alive: refreshed %d aircraft timestamps", count)
        except Exception as e:
            logger.error("Keep-alive error: %s", e)
        await asyncio.sleep(interval)


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(message)s",
        datefmt="%H:%M:%S",
    )
    asyncio.run(keep_alive())
