"""地震烈度推演 API 层测试：外部 I/O（Open-Meteo 高程、Overpass 聚落）全部打桩。

验证的是 API 组合层职责：参数校验、参考库取震级/深度、等震圈 GeoJSON 组装、
外部源失败时的优雅降级（核心计算绝不能因上游挂掉而整体 502）、
人口点伤亡估算接线，以及 10 分钟内存缓存命中。
纯计算逻辑本身在 test_earthquake_effects.py 里已完整覆盖，这里不重复。
"""

from __future__ import annotations

import pytest

from app.api.v1 import earthquake_simulation as eqs
from app.services.earthquake_effects import (
    EARTHQUAKE_CATALOG,
    INTENSITY_LABEL,
    INTENSITY_LEVELS,
    intensity_at_distance,
    site_condition_note,
)


@pytest.fixture(autouse=True)
def clear_cache():
    eqs._cache.clear()
    yield
    eqs._cache.clear()


def _stub_env(monkeypatch, *, elevation=45.0, osm=None, fail_elevation=False, fail_osm=False):
    """打桩高程/Overpass 两个外部源，返回调用计数（供缓存命中断言）。"""
    calls = {"elevation": 0, "osm": 0, "bboxes": []}

    async def fake_elev(lat, lon):
        calls["elevation"] += 1
        if fail_elevation:
            raise RuntimeError("open-meteo down")
        return elevation

    async def fake_osm(bbox):
        calls["osm"] += 1
        calls["bboxes"].append(bbox)
        if fail_osm:
            raise RuntimeError("overpass down")
        return osm if osm is not None else []

    monkeypatch.setattr(eqs, "_fetch_elevation", fake_elev)
    monkeypatch.setattr(eqs, "_fetch_osm_context", fake_osm)
    return calls


# ── 参考库路由 ────────────────────────────────────────────────────────────────

def test_catalog_route_returns_full_reference_library():
    data = eqs.catalog()
    assert data["count"] == len(data["earthquakes"]) == len(EARTHQUAKE_CATALOG)
    assert data["disclaimer"]


# ── 参数校验 ──────────────────────────────────────────────────────────────────

async def test_simulate_requires_magnitude_or_earthquake_id(monkeypatch):
    _stub_env(monkeypatch)
    result = await eqs.simulate(lat=39.9, lon=116.4)
    assert result.status_code == 400


async def test_simulate_rejects_unknown_earthquake_id(monkeypatch):
    _stub_env(monkeypatch)
    result = await eqs.simulate(lat=0, lon=0, earthquake_id="not-a-real-quake")
    assert result.status_code == 400


# ── 参考库驱动 ────────────────────────────────────────────────────────────────

async def test_simulate_takes_magnitude_and_depth_from_catalog(monkeypatch):
    """按 earthquake_id 选取时，震级与深度都必须取自参考库（显式 magnitude 被忽略）。"""
    _stub_env(monkeypatch)
    entry = next(e for e in EARTHQUAKE_CATALOG if e["id"] == "tangshan-1976")
    result = await eqs.simulate(lat=39.6, lon=118.2, magnitude=1.0,
                                earthquake_id="tangshan-1976")
    assert result["meta"]["magnitude"] == entry["magnitude"]
    assert result["meta"]["depth_km"] == entry["depth_km"]
    assert result["meta"]["earthquake"]["id"] == "tangshan-1976"


# ── 等震圈组装 ────────────────────────────────────────────────────────────────

async def test_intensity_ring_features_are_closed_polygons_above_zero_radius(monkeypatch):
    _stub_env(monkeypatch)
    result = await eqs.simulate(lat=31.8, lon=103.6, magnitude=7.0, depth_km=10.0)
    features = result["features"]
    assert features, "M7 浅震至少应有可达地表的烈度圈"
    for f in features:
        props = f["properties"]
        assert props["effect"] == "intensity"
        assert props["radius_km"] > 0
        assert props["label"] == INTENSITY_LABEL[props["level"]]
        ring = f["geometry"]["coordinates"][0]
        assert ring[0] == ring[-1], "GeoJSON 多边形外环必须闭合"
    radii = [f["properties"]["radius_km"] for f in features]
    # features 顺序即绘制顺序：先大后小，内圈才不会被外圈盖掉
    assert radii == sorted(radii, reverse=True)
    # summary 与图形档位数一致
    assert len(result["summary"]["intensity_rings"]) == len(INTENSITY_LEVELS)


async def test_summary_lists_zero_radius_levels_and_20km_fallback_query(monkeypatch):
    """震中烈度够不到的档位不出图，但必须在 summary 里以 radius_km=0 报告；
    全部够不到时聚落查询半径用 20 km 兜底，而不是 0（那会退化成点查询）。"""
    calls = _stub_env(monkeypatch)
    result = await eqs.simulate(lat=0, lon=0, magnitude=4.0)
    assert result["features"] == []
    rings = result["summary"]["intensity_rings"]
    assert len(rings) == len(INTENSITY_LEVELS)
    assert all(r["radius_km"] == 0 for r in rings)
    bbox = calls["bboxes"][-1]
    lat_span = (bbox[2] - bbox[0]) * 111.0   # 兜底 20km → 南北向总跨度约 40km
    assert 30.0 < lat_span < 50.0


# ── 优雅降级 ──────────────────────────────────────────────────────────────────

async def test_simulate_degrades_gracefully_when_all_sources_fail(monkeypatch):
    """高程与聚落源全挂时，烈度圈与伤亡估算（空聚落输入）仍必须正常返回——
    核心计算不依赖它们，绝不能整体 502。"""
    _stub_env(monkeypatch, fail_elevation=True, fail_osm=True)
    result = await eqs.simulate(lat=31.8, lon=103.6, magnitude=8.0, depth_km=19.0)
    assert isinstance(result, dict), "外部源失败不得返回错误响应"
    assert result["features"], "外部数据失败不应影响效应环生成"
    assert result["meta"]["sources"]["elevation"] == "unavailable"
    assert result["meta"]["sources"]["population"] == "unavailable"
    assert result["meta"]["degraded"] is True
    assert result["meta"]["elevation_m"] is None
    assert result["summary"]["casualties"]["exposed_population"] == 0


# ── 正常路径：人口点 → 伤亡估算 ───────────────────────────────────────────────

async def test_simulate_computes_casualties_from_population_places(monkeypatch):
    osm = [
        {"type": "node", "lat": 39.92, "lon": 116.4,
         "tags": {"place": "city", "name": "近震中市", "population": "2000000"}},
        {"type": "node", "lat": 39.96, "lon": 116.45,
         "tags": {"place": "town", "name": "外围镇", "population": "80000"}},
    ]
    _stub_env(monkeypatch, elevation=45.0, osm=osm)
    result = await eqs.simulate(lat=39.9, lon=116.4, magnitude=7.8, depth_km=11.0)

    casualties = result["summary"]["casualties"]
    assert casualties["exposed_population"] > 0
    assert casualties["fatalities"] > 0
    assert casualties["fatalities"] <= casualties["exposed_population"]
    assert [p["name"] for p in casualties["by_place"]] == ["近震中市", "外围镇"]

    assert result["meta"]["sources"]["elevation"] == "ok"
    assert result["meta"]["sources"]["population"] == "ok"
    assert result["meta"]["degraded"] is False
    assert result["meta"]["elevation_m"] == 45.0
    # 震中烈度按到震源的斜距（含深度）衰减，不等于裸 I0 = 1.5M-1
    assert result["meta"]["epicenter_intensity"] == round(
        intensity_at_distance(7.8, 11.0, 0.0), 1)
    assert result["meta"]["earthquake"] is None
    assert result["summary"]["site_note"] == site_condition_note(45.0)


# ── 缓存 ──────────────────────────────────────────────────────────────────────

async def test_repeat_query_hits_cache_and_calls_sources_once(monkeypatch):
    calls = _stub_env(monkeypatch, elevation=10.0)
    a = await eqs.simulate(lat=1, lon=1, magnitude=6.5)
    b = await eqs.simulate(lat=1, lon=1, magnitude=6.5)
    assert a == b
    assert calls["elevation"] == 1
    assert calls["osm"] == 1


async def test_different_magnitude_bypasses_cache(monkeypatch):
    calls = _stub_env(monkeypatch, elevation=10.0)
    await eqs.simulate(lat=1, lon=1, magnitude=6.5)
    await eqs.simulate(lat=1, lon=1, magnitude=7.5)
    assert calls["elevation"] == 2
    assert calls["osm"] == 2
