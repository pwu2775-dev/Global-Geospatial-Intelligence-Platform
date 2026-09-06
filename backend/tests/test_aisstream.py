"""Tests for AIS ship position history (backs "船舶历史轨迹回放")."""

from __future__ import annotations

import json

import pytest

from app.services import aisstream as module


def _position_msg(mmsi=123456789, lat=30.0, lon=120.0, sog=12.3, cog=45.0, heading=50, name="TEST"):
    return json.dumps({
        "MessageType": "PositionReport",
        "MetaData": {"MMSI": mmsi, "ShipName": name},
        "Message": {"PositionReport": {
            "Latitude": lat, "Longitude": lon, "Sog": sog, "Cog": cog,
            "TrueHeading": heading, "NavigationalStatus": 0,
        }},
    })


def test_handle_position_report_records_a_history_point(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg())
    hist = svc._ships[123456789]["history"]
    assert hist == [[120.0, 30.0, 1000.0, 50, 45.0, 12.3]]


def test_history_append_is_throttled_to_15_seconds(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg(lat=30.0, lon=120.0))
    monkeypatch.setattr(module.time, "time", lambda: 1005.0)
    svc._handle(_position_msg(lat=30.5, lon=120.5))  # moved, but only 5s later
    hist = svc._ships[123456789]["history"]
    assert len(hist) == 1
    # 但实时字段（latitude/longitude）仍然照常更新，不受历史节流影响
    assert svc._ships[123456789]["latitude"] == 30.5


def test_history_append_resumes_after_15_seconds(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg())
    monkeypatch.setattr(module.time, "time", lambda: 1020.0)
    svc._handle(_position_msg(lat=31.0, lon=121.0))
    hist = svc._ships[123456789]["history"]
    assert len(hist) == 2
    assert hist[1][:2] == [121.0, 31.0]


def test_get_time_bounds_returns_none_when_no_history():
    svc = module.AISService()
    assert svc.get_time_bounds() is None


def test_get_time_bounds_spans_earliest_to_latest(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg(mmsi=1))
    monkeypatch.setattr(module.time, "time", lambda: 1030.0)
    svc._handle(_position_msg(mmsi=2))
    lo, hi = svc.get_time_bounds()
    assert lo == 1000.0
    assert hi == 1030.0


def test_snapshot_at_returns_nearest_point_with_identity_fields(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg(name="MSC OSCAR"))
    snap = svc.snapshot_at(1010, tolerance=60)
    assert snap == [{
        "mmsi": 123456789, "lon": 120.0, "lat": 30.0, "ts": 1000.0,
        "heading": 50, "cog": 45.0, "sog": 12.3,
        "name": "MSC OSCAR", "type_name": "未知",
    }]


def test_snapshot_at_excludes_points_outside_tolerance(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg())
    assert svc.snapshot_at(1000 + 5000, tolerance=60) == []


def test_snapshot_at_excludes_ship_with_no_point_before_target(monkeypatch):
    svc = module.AISService()
    monkeypatch.setattr(module.time, "time", lambda: 1000.0)
    svc._handle(_position_msg())
    assert svc.snapshot_at(500, tolerance=60) == []
