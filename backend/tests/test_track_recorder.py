"""Tests for incremental aircraft track sampling."""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from geoalchemy2.shape import from_shape
from shapely.geometry import Point

from app.services import track_recorder as module


class Result:
    def __init__(self, rows):
        self.rows = rows

    def scalars(self):
        return self

    def all(self):
        return self.rows


class Session:
    def __init__(self, rows, statements):
        self.rows, self.statements = rows, statements

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    async def execute(self, statement):
        self.statements.append(statement)
        return Result(self.rows)


@pytest.mark.asyncio
async def test_track_recorder_uses_watermark_order_and_observation_time(monkeypatch):
    observed = datetime.now(timezone.utc)
    row = SimpleNamespace(
        id=1, icao24="abc123", location=from_shape(Point(120, 30), srid=4326),
        altitude=1000, last_contact=observed,
    )
    statements = []
    monkeypatch.setattr(module, "async_session_factory", lambda: Session([row], statements))
    recorder = module.AircraftTrackRecorder()

    await recorder._sample()
    await recorder._sample()

    sql = str(statements[-1].compile()).lower()
    assert "last_contact >" in sql
    assert "order by ggip.aircraft_positions.last_contact asc" in sql
    assert recorder.get_track("abc123") == [[120.0, 30.0, 1000, observed.timestamp()]]
