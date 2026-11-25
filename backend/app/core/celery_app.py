"""Celery application configuration."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from contextlib import AsyncExitStack
from typing import TypeVar

from celery import Celery

from app.config import settings

celery_app = Celery(
    "ggip",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=["app.tasks.ingestion", "app.tasks.cleanup"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    broker_connection_retry_on_startup=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
)


_Result = TypeVar("_Result")


def run_async_task(
    operation: Callable[[], Awaitable[_Result]],
    *close_resources: Callable[[], Awaitable[None]],
) -> _Result:
    """Close pooled connections on the same event loop that used them."""
    from app.core.database import engine

    async def run() -> _Result:
        async with AsyncExitStack() as stack:
            stack.push_async_callback(engine.dispose)
            for close in close_resources:
                stack.push_async_callback(close)
            return await operation()

    return asyncio.run(run())
