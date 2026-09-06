"""人员疏散推演 API 层测试：外部 I/O（气象/Overpass 人口/Overpass 疏散目的地/
机场缓存/OSRM 路由）全部打桩，验证组合层职责——候选分类分档、气象耦合到耗时、
OSRM 失败时逐候选降级为直线估计（而不是整个请求失败）、10 分钟缓存命中。

纯计算逻辑本身在 test_evacuation_effects.py 已完整覆盖，这里不重复。
"""

from __future__ import annotations

import pytest

from app.api.v1 import evacuation_simulation as evac


@pytest.fixture(autouse=True)
def clear_cache():
    evac._cache.clear()
    yield
    evac._cache.clear()


def _stub_env(monkeypatch, *, weather=None, osm=None, targets=None, airports=None,
              route_by_profile=None, fail_weather=False, fail_osm=False,
              fail_targets=False, fail_airports=False):
    calls = {"weather": 0, "osm": 0, "targets": 0, "airports": 0, "route": 0}

    async def fake_weather(lat, lon, at):
        calls["weather"] += 1
        if fail_weather:
            raise RuntimeError("open-meteo down")
        return weather or {
            "temperature_c": 20.0, "humidity": 55.0, "precipitation": 0.0,
            "cloud_cover": 30.0, "wind_speed_kmh": 10.0, "wind_from_deg": 270.0,
            "observed_at": "2026-01-01T00:00:00Z", "mode": "current",
        }

    async def fake_osm(bbox):
        calls["osm"] += 1
        if fail_osm:
            raise RuntimeError("overpass down")
        return osm if osm is not None else []

    async def fake_targets(bbox):
        calls["targets"] += 1
        if fail_targets:
            raise RuntimeError("overpass down")
        return targets if targets is not None else []

    async def fake_airports(lat, lon, limit=None, max_km=None):
        calls["airports"] += 1
        if fail_airports:
            return []
        return airports or []

    async def fake_route(lon1, lat1, lon2, lat2, profile):
        calls["route"] += 1
        table = route_by_profile or {}
        if profile in table:
            return table[profile]
        return None   # 未显式打桩的 profile 视为 OSRM 不可达 → 走降级路径

    monkeypatch.setattr(evac, "_fetch_weather", fake_weather)
    monkeypatch.setattr(evac, "_fetch_osm_context", fake_osm)
    monkeypatch.setattr(evac, "_fetch_evacuation_targets", fake_targets)
    monkeypatch.setattr(evac, "_nearest_airports", fake_airports)
    monkeypatch.setattr(evac, "_osrm_route", fake_route)
    return calls


# ── 参考库 ────────────────────────────────────────────────────────────────────

def test_catalog_lists_all_categories_and_defaults():
    data = evac.catalog()
    ids = {c["id"] for c in data["categories"]}
    assert ids == {"shelter", "plaza", "station", "airport", "highway"}
    assert data["defaults"]["radius_km"] > 0
    assert data["disclaimer"]


# ── 优雅降级 ──────────────────────────────────────────────────────────────────

async def test_simulate_degrades_gracefully_when_all_sources_fail(monkeypatch):
    _stub_env(monkeypatch, fail_weather=True, fail_osm=True, fail_targets=True, fail_airports=True)
    result = await evac.simulate(lat=30.0, lon=120.0)
    assert isinstance(result, dict), "外部源失败不得返回错误响应"
    assert result["summary"]["population_estimate"] == 0
    assert all(len(v) == 0 for v in result["summary"]["by_category"].values())
    assert result["meta"]["sources"]["weather"] == "unavailable"
    assert result["meta"]["sources"]["population"] == "unavailable"
    assert result["meta"]["sources"]["targets"] == "unavailable"
    assert result["meta"]["degraded"] is True


# ── 人口估算接线 ──────────────────────────────────────────────────────────────

async def test_simulate_computes_population_from_settlements(monkeypatch):
    osm = [{"type": "node", "lat": 30.01, "lon": 120.01,
            "tags": {"place": "village", "name": "近点村", "population": "2000"}}]
    _stub_env(monkeypatch, osm=osm)
    result = await evac.simulate(lat=30.0, lon=120.0, radius_km=5.0)
    assert result["summary"]["population_estimate"] > 0
    assert result["meta"]["sources"]["population"] == "ok"


# ── 候选分类与排序 ────────────────────────────────────────────────────────────

async def test_simulate_routes_shelter_candidate_and_sorts_by_duration(monkeypatch):
    targets = [
        {"type": "node", "lat": 30.001, "lon": 120.001, "tags": {"emergency": "shelter", "name": "近处掩体"}},
        {"type": "node", "lat": 30.02, "lon": 120.02, "tags": {"emergency": "shelter", "name": "远处掩体"}},
    ]
    _stub_env(monkeypatch, targets=targets, route_by_profile={
        "walking": {"geometry": {"type": "LineString", "coordinates": []},
                    "distance_m": 300.0, "duration_s": 240.0},
    })
    result = await evac.simulate(lat=30.0, lon=120.0)
    shelters = result["summary"]["by_category"]["shelter"]
    assert len(shelters) == 2
    assert shelters[0]["name"] == "近处掩体"
    assert shelters[0]["duration_s"] <= shelters[1]["duration_s"]
    assert shelters[0]["routed"] is True


async def test_simulate_falls_back_to_straight_line_estimate_when_osrm_unavailable(monkeypatch):
    targets = [{"type": "node", "lat": 30.001, "lon": 120.001,
                "tags": {"emergency": "shelter", "name": "掩体"}}]
    _stub_env(monkeypatch, targets=targets, route_by_profile={})   # OSRM 全部不可达
    result = await evac.simulate(lat=30.0, lon=120.0)
    shelter = result["summary"]["by_category"]["shelter"][0]
    assert shelter["routed"] is False
    assert shelter["duration_s"] > 0
    assert result["meta"]["sources"]["routing"] == "degraded"


async def test_simulate_includes_nearest_airports_as_candidates(monkeypatch):
    airports = [{"category": "airport", "name": "测试机场", "lat": 30.5, "lon": 120.5, "distance_km": 60.0}]
    _stub_env(monkeypatch, airports=airports, route_by_profile={
        "driving": {"geometry": {"type": "LineString", "coordinates": []},
                    "distance_m": 70000.0, "duration_s": 3600.0},
    })
    result = await evac.simulate(lat=30.0, lon=120.0)
    airport_candidates = result["summary"]["by_category"]["airport"]
    assert len(airport_candidates) == 1
    assert airport_candidates[0]["name"] == "测试机场"
    assert airport_candidates[0]["profile"] == "driving"


async def test_best_overall_picks_fastest_candidate_across_categories(monkeypatch):
    targets = [
        {"type": "node", "lat": 30.001, "lon": 120.001, "tags": {"emergency": "shelter", "name": "近掩体"}},
        {"type": "node", "lat": 30.001, "lon": 120.002, "tags": {"railway": "station", "name": "近车站"}},
    ]
    _stub_env(monkeypatch, targets=targets, route_by_profile={
        "walking": {"geometry": {"type": "LineString", "coordinates": []},
                    "distance_m": 100.0, "duration_s": 60.0},
    })
    result = await evac.simulate(lat=30.0, lon=120.0)
    best = result["summary"]["best_overall"]
    assert best is not None
    assert best["duration_s"] == 60


# ── 缓存 ──────────────────────────────────────────────────────────────────────

async def test_repeat_query_hits_cache_and_calls_sources_once(monkeypatch):
    calls = _stub_env(monkeypatch)
    a = await evac.simulate(lat=1.0, lon=1.0)
    b = await evac.simulate(lat=1.0, lon=1.0)
    assert a == b
    assert calls["weather"] == 1
    assert calls["osm"] == 1
    assert calls["targets"] == 1


async def test_different_radius_bypasses_cache(monkeypatch):
    calls = _stub_env(monkeypatch)
    await evac.simulate(lat=1.0, lon=1.0, radius_km=2.0)
    await evac.simulate(lat=1.0, lon=1.0, radius_km=4.0)
    assert calls["weather"] == 2
