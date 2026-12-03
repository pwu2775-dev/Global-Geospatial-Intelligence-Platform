"""实时宏观态势聚合服务测试（合成数据，不联网）。

钉住：snapshot() 聚合 7 个计数、字段齐全、note 存在；flight 的 states 空中/地面拆分；
cyclone 按 STORMNAME 去重；单源失败标 failed 不写 0、不影响其余。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import macro_live as M


@pytest.fixture(autouse=True)
def _clear():
    M.reset_cache()
    yield
    M.reset_cache()


def _install(monkeypatch, handler):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(M.httpx, "AsyncClient", factory)


async def test_flight_count_splits_airborne_and_ground(monkeypatch):
    def handler(request):
        return httpx.Response(200, json={
            "time": 1792805247,
            "states": [
                ["a1", "F1", "CN", 1, 1, 116.0, 40.0, 10000, False],  # 空中
                ["a2", "F2", "US", 1, 1, -98.0, 39.0, 0, True],        # 地面
                ["a3", "F3", "FR", 1, 1, 2.0, 46.0, 8000, False],     # 空中
            ],
        }, request=request)

    _install(monkeypatch, handler)
    out = await M._flight_count()
    assert out["status"] == "ok"
    assert out["value"] == 3
    assert out["airborne"] == 2
    assert out["on_ground"] == 1
    assert out["observed_at"] == 1792805247


async def test_flight_count_failure_marks_failed(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, handler)
    out = await M._flight_count()
    assert out["status"] == "failed"
    assert out["value"] is None


async def test_cyclone_count_dedupes_by_stormname(monkeypatch):
    def handler(request):
        return httpx.Response(200, json={"type": "FeatureCollection", "features": [
            {"properties": {"STORMNAME": "Vance"}},
            {"properties": {"STORMNAME": "Vance"}},   # 同风暴多时次 → 去重
            {"properties": {"STORMNAME": "Polo"}},
            {"properties": {"STORMNAME": "  "}},       # 空名忽略
            {"properties": {}},                        # 无名忽略
        ]}, request=request)

    _install(monkeypatch, handler)
    out = await M._cyclone_count()
    assert out["status"] == "ok"
    assert out["value"] == 2  # Vance + Polo


async def test_snapshot_aggregates_seven_counts(monkeypatch):
    # 直接 monkeypatch 各计数函数，测 snapshot 聚合与字段完整性
    async def ok(**kw):
        return {"status": "ok", "value": 7}

    def ship(bbox=None):  # _ship_count 是同步函数，接 bbox
        return {"status": "unconfigured", "value": None, "note": "未配置"}

    async def flight(bbox=None):
        return {"status": "ok", "value": 7}

    monkeypatch.setattr(M, "_flight_count", flight)
    monkeypatch.setattr(M, "_ship_count", ship)
    monkeypatch.setattr(M, "_quake_count", ok)
    monkeypatch.setattr(M, "_cyclone_count", ok)
    monkeypatch.setattr(M, "_firms_count", ok)
    monkeypatch.setattr(M, "_eonet_count", ok)
    monkeypatch.setattr(M, "_outage_count", ok)

    async def daily():
        return [{"id": "nasdaq", "label": "纳斯达克综合指数", "unit": "点",
                 "source": "Nasdaq/FRED", "value": 26000, "change_pct": -0.3,
                 "date": "2026-10-23", "status": "ok", "mini_history": []}]
    monkeypatch.setattr(M, "_daily_metrics", daily)

    data = await M.snapshot()
    ids = [c["id"] for c in data["counts"]]
    assert ids == ["flights", "ships", "earthquakes", "cyclones", "fires", "outages", "hazards"]
    # 每个计数有 value/status/source/method/coverage 字段
    for c in data["counts"]:
        assert "status" in c and "value" in c and "source" in c and "method" in c and "coverage" in c
    # 船舶未配置走 unconfigured，不写 0
    ships = next(c for c in data["counts"] if c["id"] == "ships")
    assert ships["status"] == "unconfigured" and ships["value"] is None
    # daily 分组存在且带日变化字段
    assert data["daily"][0]["id"] == "nasdaq"
    assert "change_pct" in data["daily"][0]
    assert "观测值非全量" in data["note"]
    assert data["note_id"] == "live.note"
    assert all(all(c.get(f"{field}_id") for field in ("label", "unit", "source", "coverage", "method")) for c in data["counts"])
    scoped = await M.snapshot(bbox=(0, 0, 10, 10))
    assert scoped["counts"][0]["label"] == "范围内在线航班"
    assert scoped["counts"][0]["label_id"] == "live.count.flights.label.bbox"
    assert data["counts"][0]["label_id"] == "live.count.flights.label"


def test_daily_metadata_has_stable_ids_and_keeps_chinese():
    row = M._daily("us_mkt_rate", "美国国债平均利率", "%", "U.S. Treasury FiscalData（月频）", 1, None, None)
    assert row["label"] == "美国国债平均利率"
    assert row["label_id"] == "live.daily.us_mkt_rate.label"
    assert row["source_id"] == "live.daily.us_mkt_rate.source.monthly"
