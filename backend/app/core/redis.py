"""Redis client for caching and pub/sub."""

from __future__ import annotations

import redis.asyncio as aioredis

from app.config import settings

# Async Redis client
redis_client: aioredis.Redis = aioredis.from_url(
    settings.redis_url,
    encoding="utf-8",
    decode_responses=True,
)


async def get_redis() -> aioredis.Redis:
    """FastAPI dependency that provides a Redis client."""
    return redis_client


async def close_redis() -> None:
    """Close the Redis connection."""
    await redis_client.aclose()
