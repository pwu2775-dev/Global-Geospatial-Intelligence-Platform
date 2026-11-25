"""Tests for incremental aircraft track sampling."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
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


def _row(icao24="abc123", lon=120, lat=30, altitude=1000, observed=None,
         heading=270.0, callsign="CCA123 ", velocity=210.5):
    return SimpleNamespace(
        id=1, icao24=icao24, location=from_shape(Point(lon, lat), srid=4326),
        altitude=altitude, last_contact=observed or datetime.now(timezone.utc),
        heading=heading, callsign=callsign, velocity=velocity,
    )


@pytest.mark.asyncio
async def test_track_recorder_uses_watermark_order_and_observation_time(monkeypatch):
    observed = datetime.now(timezone.utc)
    row = _row(observed=observed)
    statements = []
    monkeypatch.setattr(module, "async_session_factory", lambda: Session([row], statements))
    recorder = module.AircraftTrackRecorder()

    await recorder._sample()
    await recorder._sample()

    sql = str(statements[-1].compile()).lower()
    assert "last_contact >" in sql
    assert "order by ggip.aircraft_positions.last_contact asc" in sql
    assert recorder.get_track("abc123") == [
        [120.0, 30.0, 1000, observed.timestamp(), 270.0, "CCA123", 210.5],
    ]


@pytest.mark.asyncio
async def test_get_time_bounds_returns_none_when_no_tracks():
    recorder = module.AircraftTrackRecorder()
    assert recorder.get_time_bounds() is None


@pytest.mark.asyncio
async def test_get_time_bounds_spans_earliest_first_point_to_latest_last_point(monkeypatch):
    base = datetime.now(timezone.utc)
    statements: list = []
    recorder = module.AircraftTrackRecorder()

    monkeypatch.setattr(module, "async_session_factory", lambda: Session([_row(observed=base)], statements))
    await recorder._sample()
    later = base + timedelta(seconds=30)
    monkeypatch.setattr(module, "async_session_factory", lambda: Session([_row(observed=later)], statements))
    await recorder._sample()

    lo, hi = recorder.get_time_bounds()
    assert lo == base.timestamp()
    assert hi == later.timestamp()


@pytest.mark.asyncio
async def test_stationary_aircraft_remains_in_replay_with_bounded_history(monkeypatch):
    newest = datetime.now(timezone.utc)
    oldest = newest - timedelta(seconds=180 * 15)
    rows = [
        _row(observed=oldest + timedelta(seconds=15 * i), altitude=i)
        for i in range(181)
    ]
    monkeypatch.setattr(module, "async_session_factory", lambda: Session(rows, []))
    recorder = module.AircraftTrackRecorder()

    await recorder._sample()

    snapshot = recorder.snapshot_at(newest.timestamp(), tolerance=1)
    assert [(aircraft["icao24"], aircraft["altitude"]) for aircraft in snapshot] == [("abc123", 180)]
    track = recorder.get_track("abc123")
    assert len(track) == 180
    assert track[0][3] == (oldest + timedelta(seconds=15)).timestamp()


@pytest.mark.asyncio
async def test_snapshot_at_returns_nearest_point_within_tolerance(monkeypatch):
    base = datetime.now(timezone.utc)
    statements: list = []
    recorder = module.AircraftTrackRecorder()

    monkeypatch.setattr(module, "async_session_factory", lambda: Session([_row(observed=base)], statements))
    await recorder._sample()
    later = base + timedelta(seconds=30)
    monkeypatch.setattr(
        module, "async_session_factory",
        lambda: Session([_row(lon=121, lat=31, observed=later)], statements),
    )
    await recorder._sample()

    # 请求时刻落在两点之间但更靠近第二点：应取「不晚于该时刻的最新一点」，即第一点
    mid = base.timestamp() + 10
    snap = recorder.snapshot_at(mid, tolerance=60)
    assert snap == [{
        "icao24": "abc123", "lon": 120.0, "lat": 30.0, "altitude": 1000,
        "heading": 270.0, "callsign": "CCA123", "velocity": 210.5,
        "ts": base.timestamp(),
    }]


@pytest.mark.asyncio
async def test_snapshot_at_excludes_aircraft_with_no_point_before_target(monkeypatch):
    base = datetime.now(timezone.utc)
    statements: list = []
    recorder = module.AircraftTrackRecorder()
    monkeypatch.setattr(module, "async_session_factory", lambda: Session([_row(observed=base)], statements))
    await recorder._sample()

    # 请求时刻早于该机唯一一个点：没有"不晚于此刻"的点可用，应被排除
    snap = recorder.snapshot_at(base.timestamp() - 100, tolerance=60)
    assert snap == []


@pytest.mark.asyncio
async def test_snapshot_at_excludes_points_outside_tolerance(monkeypatch):
    base = datetime.now(timezone.utc)
    statements: list = []
    recorder = module.AircraftTrackRecorder()
    monkeypatch.setattr(module, "async_session_factory", lambda: Session([_row(observed=base)], statements))
    await recorder._sample()

    # 唯一一点在请求时刻之前很久，超出容差，应被排除（避免"幽灵飞机"永久悬停）
    snap = recorder.snapshot_at(base.timestamp() + 5000, tolerance=60)
    assert snap == []
