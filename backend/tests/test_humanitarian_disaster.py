"""GET /humanitarian/osm-disaster — 受控 Overpass 查询与几何归一化测试。

不打真实网络：通过 monkeypatch 替换 _fetch_overpass_elements。
"""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.api.v1 import humanitarian
from app.api.v1.humanitarian import osm_disaster


@pytest.fixture(autouse=True)
def _clear_cache():
    humanitarian._cache.clear()
    humanitarian._disaster_inflight.clear()
    yield
    humanitarian._cache.clear()
    humanitarian._disaster_inflight.clear()


async def test_rejects_inverted_bbox():
    resp = await osm_disaster(south=30.0, west=121.0, north=29.0, east=120.0)
    assert resp.status_code == 400
    assert "bbox" in resp.body.decode()


async def test_rejects_oversized_span():
    resp = await osm_disaster(south=20.0, west=100.0, north=24.0, east=104.0)
    assert resp.status_code == 400
    assert "范围过大" in resp.body.decode()


async def test_accepts_span_with_float_epsilon(monkeypatch):
    """前端 bbox 由视口中心 ±1.5° 计算，跨度常是 3.0000000000000036——
    不得因浮点尾数被 400（曾导致灾害图层陷入 400-重试死循环）。"""
    async def fake_fetch(query: str) -> list[dict]:
        return []

    monkeypatch.setattr(humanitarian, "_fetch_overpass_elements", fake_fetch)
    resp = await osm_disaster(
        south=26.849984318221615, west=84.1199999999989,
        north=29.849984318221615, east=87.1199999999989,
    )
    assert not (hasattr(resp, "status_code") and resp.status_code == 400)


def _sample_elements() -> list[dict]:
    closed_ring = [
        {"lon": 85.0, "lat": 28.0}, {"lon": 85.0, "lat": 28.05},
        {"lon": 85.05, "lat": 28.05}, {"lon": 85.0, "lat": 28.0},
    ]
    return [
        # 标注点（两个 selector 同时命中同一元素 → 应去重）
        {"type": "node", "id": 1, "lat": 28.2, "lon": 85.8,
         "tags": {"name": "受灾点", "damage:type": "landslide", "damage:date": "2026-08-26"}},
        {"type": "node", "id": 1, "lat": 28.2, "lon": 85.8, "tags": {}},
        # 闭合 way → Polygon
        {"type": "way", "id": 2, "geometry": closed_ring,
         "tags": {"damage:event": "2026 Nepal Floods"}},
        # 开放 way（受损路段）→ LineString
        {"type": "way", "id": 3,
         "geometry": [{"lon": 85.0, "lat": 28.0}, {"lon": 85.1, "lat": 28.1}],
         "tags": {"damage:type": "road_damage"}},
        # 关系：闭合成员 → MultiPolygon；未闭合成员 → 同一关系的 MultiLineString
        {"type": "relation", "id": 4,
         "members": [
             {"type": "way", "geometry": closed_ring},
             {"type": "way", "geometry": [
                 {"lon": 85.2, "lat": 28.2}, {"lon": 85.3, "lat": 28.3}]},
         ],
         "tags": {"name": "2026年中尼边境泥石流", "damage:event": "2026 Nepal Floods",
                  "damage:type": "landslide", "damage:date": "2026-08-26"}},
    ]


async def test_normalizes_geometry_and_dedupes(monkeypatch):
    calls: list[str] = []

    async def fake_fetch(query: str) -> list[dict]:
        calls.append(query)
        return _sample_elements()

    monkeypatch.setattr(humanitarian, "_fetch_overpass_elements", fake_fetch)
    res = await osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5)

    # 服务端构造受控查询，调用方输入不进入 Overpass QL
    assert calls and "damage:event" in calls[0] and "out geom" in calls[0]

    geoms = {f["geometry"]["type"] for f in res["features"]}
    assert res["meta"]["count"] == 5
    assert geoms == {"Point", "Polygon", "LineString", "MultiPolygon", "MultiLineString"}

    rel = next(f for f in res["features"] if f["properties"]["osm_id"] == 4
               and f["geometry"]["type"] == "MultiPolygon")
    assert rel["properties"]["event"] == "2026 Nepal Floods"
    assert rel["properties"]["dtype"] == "landslide"
    assert rel["properties"]["date"] == "2026-08-26"
    assert rel["properties"]["source"] == "OSM 社区制图"


async def test_caches_by_bbox(monkeypatch):
    calls = {"n": 0}

    async def fake_fetch(query: str) -> list[dict]:
        calls["n"] += 1
        return []

    monkeypatch.setattr(humanitarian, "_fetch_overpass_elements", fake_fetch)
    first = await osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5)
    second = await osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5)
    assert calls["n"] == 1
    assert first == second
    humanitarian._cache.clear()  # Simulate an expired response without waiting for TTL.
    assert await osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5) == first
    assert calls["n"] == 2


async def test_concurrent_same_bbox_single_flight(monkeypatch):
    """慢镜像下一次查询 45-120s：同一 bbox 的并发请求必须合并为一次上游查询，
    而不是各自排队把单槽信号量堵死（曾让前端 120s 超时必死）。"""
    calls = {"n": 0}

    async def slow_fetch(query: str) -> list[dict]:
        calls["n"] += 1
        await asyncio.sleep(0.05)
        return []

    monkeypatch.setattr(humanitarian, "_fetch_overpass_elements", slow_fetch)
    r1, r2, r3 = await asyncio.gather(
        osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5),
        osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5),
        osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5),
    )
    assert calls["n"] == 1
    for r in (r1, r2, r3):
        assert r["meta"]["count"] == 0


async def test_upstream_failure_returns_502(monkeypatch):
    """上游不可达必须是 5xx：200+空集合会被前端当成"该区域没有灾害标注"静默渲染。"""
    async def failing_fetch(query: str) -> list[dict]:
        raise httpx.ConnectError("all mirrors unreachable")

    monkeypatch.setattr(humanitarian, "_fetch_overpass_elements", failing_fetch)
    resp = await osm_disaster(south=28.0, west=85.0, north=28.5, east=85.5)
    assert resp.status_code == 502
    assert "暂不可达" in resp.body.decode()
