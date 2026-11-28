"""全球航班通行量汇总（OpenSky 全量状态向量 → 统计）与机场检索。"""

from __future__ import annotations

import pytest

from app.services import air_traffic as svc
from app.services.opensky import AircraftState


def _s(icao="aaaaaa", country="China", lon=116.0, lat=40.0, alt=10000.0, ground=False, vel=230.0):
    return AircraftState(icao24=icao, callsign="X", origin_country=country, time_position=1, last_contact=1,
                         longitude=lon, latitude=lat, altitude=alt, on_ground=ground, velocity=vel,
                         heading=0, vertical_rate=0, squawk=None, spi=False, position_source=0)


def test_summarize_counts_air_ground_and_unpositioned():
    out = svc.summarize([_s(), _s("b"), _s("c", ground=True, alt=0), _s("d", lon=None, lat=None)])
    assert out["total"] == 4 and out["airborne"] == 3 and out["on_ground"] == 1
    assert out["unpositioned"] == 1


def test_summarize_countries_and_bands():
    out = svc.summarize([_s(country="China", alt=11000), _s(country="China", alt=2000), _s(country="France", alt=9000)])
    assert out["by_country"][0] == {"name": "China", "count": 2}
    bands = {b["label"]: b["count"] for b in out["by_altitude"]}
    assert bands["< 3,000 m"] == 1 and bands["8,000–12,000 m"] == 2


def test_region_of_known_places():
    assert svc.region_of(116.4, 39.9) == "东亚"
    assert svc.region_of(2.3, 48.8) == "欧洲"
    assert svc.region_of(-74, 40.7) == "北美"
    assert svc.region_of(151, -33.8) == "大洋洲"
    assert svc.region_of(-30, -10) in {"南美及中美", "其他 / 海洋"}
    assert svc.region_of(103.8, 1.3) == "东南亚"


def test_average_speed_ignores_missing_and_ground():
    out = svc.summarize([_s(vel=200), _s(vel=None), _s(ground=True, vel=10, alt=0)])
    assert out["avg_speed_kmh"] == 720


@pytest.fixture(autouse=True)
def _reset():
    svc._reset()
    yield
    svc._reset()


@pytest.mark.asyncio
async def test_snapshot_caches_records_history_and_serves_stale(monkeypatch):
    n = {"calls": 0}

    async def fetch():
        n["calls"] += 1
        return [_s(), _s("b")]

    monkeypatch.setattr(svc, "_fetch_states", fetch)
    a = await svc.snapshot()
    b = await svc.snapshot()
    assert n["calls"] == 1 and a["total"] == 2 and b["stale"] is False
    assert len(b["history"]) == 1

    svc._expire()

    async def boom():
        raise RuntimeError("opensky down")

    monkeypatch.setattr(svc, "_fetch_states", boom)
    c = await svc.snapshot()
    assert c["stale"] is True and c["total"] == 2


@pytest.mark.asyncio
async def test_snapshot_empty_upstream_without_cache_raises(monkeypatch):
    async def empty():
        return []

    monkeypatch.setattr(svc, "_fetch_states", empty)
    with pytest.raises(RuntimeError):
        await svc.snapshot()


async def test_snapshot_expired_cache_single_flight(monkeypatch):
    """TTL 到期瞬间的并发请求只发一次上游（per-key 锁 + 双检，审查报告 2.18）。"""
    import asyncio

    svc._reset()
    calls = []

    async def fetch():
        calls.append(1)
        await asyncio.sleep(0.05)   # 放大窗口，让并发请求都聚在锁上
        return [_s(), _s("b")]

    monkeypatch.setattr(svc, "_fetch_states", fetch)
    results = await asyncio.gather(*[svc.snapshot() for _ in range(5)])
    assert len(calls) == 1
    assert all(r["total"] == 2 for r in results)
    svc._reset()
