"""Tests for ship replay endpoints. Pure reads of the in-memory AIS service —
no DB dependency, no client/db_session fixture needed (mirrors test_aircraft.py's
replay endpoint tests)."""

from __future__ import annotations

import pytest

from app.api.v1.ships import get_ship_replay_bounds, get_ship_replay_snapshot
from app.services.aisstream import ais_service


@pytest.mark.asyncio
async def test_replay_bounds_unavailable_when_no_history(monkeypatch):
    monkeypatch.setattr(ais_service, "_ships", {})
    assert await get_ship_replay_bounds() == {"available": False}


@pytest.mark.asyncio
async def test_replay_bounds_reflects_history_window(monkeypatch):
    monkeypatch.setattr(ais_service, "_ships", {
        111: {"name": "A", "type_name": "货船", "history": [
            [120.0, 30.0, 1000.0, 90, 90, 12.0],
            [120.1, 30.1, 1030.0, 90, 90, 12.0],
        ]},
    })
    data = await get_ship_replay_bounds()
    assert data == {"available": True, "start_ts": 1000.0, "end_ts": 1030.0}


@pytest.mark.asyncio
async def test_replay_snapshot_returns_positions_at_given_time(monkeypatch):
    monkeypatch.setattr(ais_service, "_ships", {
        111: {"name": "MSC OSCAR", "type_name": "货船", "history": [
            [120.0, 30.0, 1000.0, 90, 90, 12.0],
        ]},
    })
    data = await get_ship_replay_snapshot(at=1010, tolerance=60)
    assert data["count"] == 1
    assert data["ships"][0]["mmsi"] == 111
    assert data["ships"][0]["name"] == "MSC OSCAR"


@pytest.mark.asyncio
async def test_replay_snapshot_excludes_stale_points_beyond_tolerance(monkeypatch):
    monkeypatch.setattr(ais_service, "_ships", {
        111: {"name": "A", "type_name": "货船", "history": [[120.0, 30.0, 1000.0, 90, 90, 12.0]]},
    })
    data = await get_ship_replay_snapshot(at=10000, tolerance=60)
    assert data["count"] == 0
    assert data["ships"] == []
