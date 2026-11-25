"""Configuration and runtime tests for Celery ingestion reliability."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

from redis.exceptions import ConnectionError as RedisConnectionError

from app.core import database
from app.services.openmeteo import OpenMeteoClient
from app.tasks import ingestion


def test_ingestion_tasks_have_real_retry_policy():
    for task in (ingestion.fetch_opensky_states, ingestion.fetch_openmeteo_weather):
        assert task.autoretry_for == (Exception,)
        assert task.retry_backoff
        assert task.retry_jitter is True
        assert task.soft_time_limit is not None
        assert task.time_limit is not None


def test_beat_registers_both_cleanup_tasks():
    calls = []

    class Sender:
        def add_periodic_task(self, schedule, signature, name):
            calls.append(name)

    ingestion.setup_periodic_tasks(Sender())

    assert "cleanup-old-positions" in calls
    assert "cleanup-old-weather" in calls


def test_aircraft_ingestion_commits_once_and_survives_redis_failure(monkeypatch):
    state = SimpleNamespace(
        latitude=22.0, longitude=113.0, last_contact=1_700_000_000, icao24="abc123",
        callsign=None, origin_country="test", altitude=1000, velocity=None, heading=None,
        vertical_rate=None, on_ground=False, squawk=None, spi=False, time_position=None,
    )
    client = SimpleNamespace(get_all_states=AsyncMock(return_value=[state] * 501), close=AsyncMock())
    monkeypatch.setattr(ingestion, "opensky_client", client)
    publish = AsyncMock(side_effect=RedisConnectionError("unavailable"))
    close_redis = AsyncMock()
    monkeypatch.setattr(ingestion.redis_client, "publish", publish)
    monkeypatch.setattr(ingestion.redis_client, "aclose", close_redis)
    dispose = AsyncMock()
    monkeypatch.setattr(database, "engine", SimpleNamespace(dispose=dispose))

    session = MagicMock()
    session.__aenter__.return_value = session
    session.commit = AsyncMock()
    session.execute = AsyncMock()
    monkeypatch.setattr(database, "async_session_factory", lambda: session)

    assert ingestion.fetch_opensky_states.run() == {"count": 501}
    session.commit.assert_awaited_once()
    assert [len(call.args[1]) for call in session.execute.await_args_list] == [500, 1]
    publish.assert_awaited_once()
    client.close.assert_awaited_once()
    close_redis.assert_awaited_once()
    dispose.assert_awaited_once()


async def test_city_forecasts_overlap_with_bounded_concurrency(monkeypatch):
    client = OpenMeteoClient()
    active = high_watermark = 0
    cities = [(str(i), "AA", 1.0, 2.0) for i in range(12)]

    async def forecast(*, city_name, **kwargs):
        nonlocal active, high_watermark
        active += 1
        high_watermark = max(active, high_watermark)
        await asyncio.sleep(0)
        active -= 1
        return city_name if city_name != "3" else None

    monkeypatch.setattr(client, "get_forecast", forecast)
    assert await client.get_weather_for_cities(cities) == [c[0] for c in cities if c[0] != "3"]
    assert 1 < high_watermark <= 5
