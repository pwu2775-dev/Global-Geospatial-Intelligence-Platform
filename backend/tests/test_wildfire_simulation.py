"""野火蔓延推演 API 层测试：路由级验证，外部 I/O（Open-Meteo 气象、Overpass
聚落/设施）全部打桩。这里验证"取到数据后怎么用"以及"取不到数据时不能把
整个推演打挂"——与核打击推演同一降级哲学：气象/聚落都是增强项，核心火场
几何照常返回。
"""

from __future__ import annotations

import pytest

from app.api.v1 import wildfire_simulation as ws
from app.services import nuclear_effects as ne
from app.services import wildfire_effects as we


@pytest.fixture(autouse=True)
def clear_cache():
    ws._cache.clear()
    yield
    ws._cache.clear()


# 默认打桩气象：西风(风从 270° 来) 30 km/h → 下风方位角 90°（火场向东蔓延）
_WX = {"wind_speed_kmh": 30.0, "wind_from_deg": 270.0, "temperature_c": 28.0,
       "humidity": 25.0, "precipitation": 0.0, "cloud_cover": 10.0,
       "observed_at": "2026-09-04T00:00Z", "mode": "current"}


def _stub(monkeypatch, *, weather=None, osm=None, fail_weather=False, fail_osm=False):
    async def fake_weather(lat, lon, at):
        if fail_weather:
            raise RuntimeError("open-meteo down")
        return weather or dict(_WX)

    async def fake_osm(bbox):
        if fail_osm:
            raise RuntimeError("overpass down")
        return osm if osm is not None else []

    monkeypatch.setattr(ws, "_fetch_weather", fake_weather)
    monkeypatch.setattr(ws, "_fetch_osm_context", fake_osm)


# ── 情景参考库路由 ────────────────────────────────────────────────────────────

def test_scenarios_route_returns_presets_with_disclaimer():
    data = ws.scenarios()
    assert data["count"] == len(data["scenarios"]) >= 6
    assert data["disclaimer"]


# ── 参数校验 ──────────────────────────────────────────────────────────────────

async def test_simulate_requires_moisture_or_scenario():
    """fuel_moisture_pct 与 scenario_id 至少给一个，否则 400。"""
    result = await ws.simulate(lat=0.0, lon=0.0)
    assert result.status_code == 400


async def test_simulate_rejects_unknown_scenario_id():
    result = await ws.simulate(lat=0.0, lon=0.0, scenario_id="not-a-real-scenario")
    assert result.status_code == 400


async def test_simulate_rejects_unparseable_hours():
    result = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0, hours="abc")
    assert result.status_code == 400


async def test_simulate_rejects_non_positive_hours():
    """含 0 或负数的时间步没有物理意义，必须拒绝。"""
    r1 = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0, hours="1,-2")
    assert r1.status_code == 400
    r2 = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0, hours="0")
    assert r2.status_code == 400
    r3 = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0, hours="")
    assert r3.status_code == 400


# ── 气象源失败：效应照常返回，只标记降级 ───────────────────────────────────────

async def test_simulate_weather_failure_degrades_but_returns_features(monkeypatch):
    """气象拿不到时用兜底假设值继续算，绝不能整体 502——火场几何不依赖实时数据。"""
    _stub(monkeypatch, fail_weather=True)
    result = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0)

    assert result["type"] == "FeatureCollection"
    assert result["features"], "气象源失败不应影响火场椭圆生成"
    assert result["meta"]["sources"]["weather"] == "unavailable"
    assert result["meta"]["degraded"] is True
    assert result["meta"]["weather"]["mode"] == "fallback"


# ── 聚落/设施源失败：只降级增强项 ─────────────────────────────────────────────

async def test_simulate_population_failure_degrades_but_returns_features(monkeypatch):
    _stub(monkeypatch, fail_osm=True)
    result = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0)

    assert result["features"], "聚落源失败不应影响火场椭圆生成"
    assert result["meta"]["sources"]["weather"] == "ok"
    assert result["meta"]["sources"]["population"] == "unavailable"
    assert result["meta"]["degraded"] is True
    assert result["summary"]["affected_places"] == []
    assert result["summary"]["affected_facilities"] == []
    assert result["summary"]["affected_population"] == 0


# ── 正常路径 ──────────────────────────────────────────────────────────────────

@pytest.fixture()
def sample_osm():
    """下风村在最大时间步（12h）火场椭圆内（起火点以东约 2.2km）；上风镇在
    起火点以西约 55km，远在火场外；医院在起火点以东约 1.1km，也在椭圆内。"""
    return [
        {"type": "node", "lat": 0.0, "lon": 0.02,
         "tags": {"place": "village", "name": "下风村", "population": "800"}},
        {"type": "node", "lat": 0.0, "lon": -0.5,
         "tags": {"place": "town", "name": "上风镇", "population": "20000"}},
        {"type": "node", "lat": 0.0, "lon": 0.01,
         "tags": {"amenity": "hospital", "name": "中心医院"}},
    ]


async def test_simulate_normal_path(monkeypatch, sample_osm):
    _stub(monkeypatch, osm=sample_osm)
    result = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0)

    assert result["type"] == "FeatureCollection"
    # 默认 hours="1,3,6,12" → 4 个火场椭圆，大圈（小时数大）先画以便小圈叠在上层
    polys = result["features"]
    assert len(polys) == 4
    assert [f["properties"]["hours"] for f in polys] == [12.0, 6.0, 3.0, 1.0]
    for f in polys:
        assert f["properties"]["effect"] == "wildfire"
        assert f["properties"]["area_km2"] > 0
        ring = f["geometry"]["coordinates"][0]
        assert ring[0] == ring[-1], "GeoJSON 多边形外环必须闭合"

    # 西风 → 下风方位角 90°（东）
    assert result["meta"]["downwind_bearing"] == pytest.approx(90.0)
    assert result["meta"]["ignition_point"] == {"lat": 0.0, "lon": 0.0}
    assert result["meta"]["fuel_moisture_pct"] == 10.0
    assert result["meta"]["scenario"] is None
    assert result["meta"]["sources"] == {"weather": "ok", "population": "ok"}
    assert result["meta"]["degraded"] is False
    assert "不是火险预报或消防调度依据" in result["meta"]["disclaimer"]

    # 速率结构：顺风 > 侧翼 > 逆风
    rates = result["summary"]["spread_rates"]
    assert rates["head_mh"] > rates["flank_mh"] > rates["backing_mh"] > 0
    assert rates["lb_ratio"] > 1.0

    # 时间步面积严格单调递增（速率恒定，火场持续扩张）
    areas = [s["area_km2"] for s in result["summary"]["steps"]]
    assert [s["hours"] for s in result["summary"]["steps"]] == [1.0, 3.0, 6.0, 12.0]
    assert all(b > a for a, b in zip(areas, areas[1:])), "area_km2 必须随时间步递增"

    # 受影响聚落/设施：下风村与中心医院在 12h 椭圆内，上风镇不在
    names = {p["name"] for p in result["summary"]["affected_places"]}
    assert "下风村" in names
    assert "上风镇" not in names
    assert result["summary"]["affected_population"] == 800
    fac_names = {f["name"] for f in result["summary"]["affected_facilities"]}
    assert "中心医院" in fac_names


async def test_simulate_later_step_contains_earlier(monkeypatch):
    """后一个时间步的火场必须完全包含更早的时间步（速率恒定时自然成立）：
    把 1h 椭圆环上的每个顶点放进 12h 椭圆里做归一化距离判定。半轴加 2%
    容差是为了吸收"平面椭圆 + 逐点球面展开"近似带来的微小形变。"""
    _stub(monkeypatch)
    result = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=10.0)
    rates = result["summary"]["spread_rates"]
    bearing = result["meta"]["downwind_bearing"]
    ring_1h = next(f["geometry"]["coordinates"][0] for f in result["features"]
                   if f["properties"]["hours"] == 1.0)
    p12 = we.fire_ellipse_params(rates["head_mh"], rates["backing_mh"],
                                 rates["flank_mh"], hours=12.0)
    clat, clon = ne.destination_point(0.0, 0.0, bearing, p12["focal_offset_km"])
    for pt in ring_1h:
        assert we.point_in_fire_ellipse(pt[1], pt[0], clat, clon, bearing,
                                        p12["semi_major_km"] * 1.02,
                                        p12["semi_minor_km"] * 1.02), \
            f"1h 火场顶点 {pt} 应落在 12h 火场之内"


async def test_simulate_scenario_id_resolves_moisture_from_library(monkeypatch):
    _stub(monkeypatch)
    result = await ws.simulate(lat=0.0, lon=0.0, scenario_id="dry-grass")
    scenario = next(s for s in we.WILDFIRE_SCENARIOS if s["id"] == "dry-grass")
    assert result["meta"]["fuel_moisture_pct"] == scenario["fuel_moisture_pct"]
    assert result["meta"]["scenario"]["id"] == "dry-grass"


async def test_simulate_explicit_moisture_overrides_scenario(monkeypatch):
    """显式 fuel_moisture_pct 优先于 scenario_id 的参考值（用户手动指定为准），
    但 meta.scenario 仍记录所选情景。"""
    _stub(monkeypatch)
    result = await ws.simulate(lat=0.0, lon=0.0, fuel_moisture_pct=20.0,
                               scenario_id="dry-grass")
    assert result["meta"]["fuel_moisture_pct"] == 20.0
    assert result["meta"]["scenario"]["id"] == "dry-grass"


# ── 缓存：同参数第二次调用不再请求气象 ────────────────────────────────────────

async def test_simulate_caches_repeat_queries(monkeypatch):
    calls = {"n": 0}

    async def counting_weather(lat, lon, at):
        calls["n"] += 1
        return dict(_WX)

    async def empty_osm(bbox):
        return []

    monkeypatch.setattr(ws, "_fetch_weather", counting_weather)
    monkeypatch.setattr(ws, "_fetch_osm_context", empty_osm)

    a = await ws.simulate(lat=1.0, lon=1.0, fuel_moisture_pct=10.0)
    b = await ws.simulate(lat=1.0, lon=1.0, fuel_moisture_pct=10.0)
    assert calls["n"] == 1, "第二次调用应命中缓存，不重复请求气象"
    assert a == b
