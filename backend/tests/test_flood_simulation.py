"""洪水淹没推演 API 层测试：路由级验证，外部 I/O（批量高程、Overpass 聚落/设施）
全部打桩。这里验证"数据怎么用"以及失败时的降级策略——注意与核打击推演不同：
高程是淹没分析的核心输入，整体拿不到时必须 502 如实报错，而不是静默返回
"淹没 0 格"的假结果；聚落/设施是增强项，失败只标记 unavailable。
"""

from __future__ import annotations

import json

import pytest

from app.api.v1 import flood_simulation as fs


@pytest.fixture(autouse=True)
def clear_cache():
    fs._cache.clear()
    yield
    fs._cache.clear()


# ── 地形打桩：以中心为最低点的碗形地形，离中心越远高程越高 ─────────────────────

_BOWL_C = 2e5   # 高程 = C·(lat²+lon²)，单位米；配合赤道处小半径使用


def _bowl_elevation(lat: float, lon: float) -> float:
    return _BOWL_C * (lat * lat + lon * lon)


def _stub(monkeypatch, *, terrain=None, osm=None, fail_batch=False, fail_osm=False):
    terrain = terrain or (lambda la, lo: 0.0)

    async def fake_batch(lats, lons):
        if fail_batch:
            return None
        return [terrain(la, lo) for la, lo in zip(lats, lons, strict=True)]

    async def fake_osm(bbox):
        if fail_osm:
            raise RuntimeError("overpass down")
        return osm if osm is not None else []

    monkeypatch.setattr(fs, "_fetch_elevation_batch", fake_batch)
    monkeypatch.setattr(fs, "_fetch_osm_context", fake_osm)


# ── 情景参考库路由 ────────────────────────────────────────────────────────────

def test_scenarios_route_returns_presets_with_disclaimer():
    data = fs.scenarios()
    assert data["count"] == len(data["scenarios"]) >= 6
    assert data["disclaimer"]


# ── 参数校验 ──────────────────────────────────────────────────────────────────

async def test_simulate_requires_rise_m_or_scenario_id():
    result = await fs.simulate(lat=0.0, lon=0.0)
    assert result.status_code == 400


async def test_simulate_rejects_unknown_scenario_id():
    result = await fs.simulate(lat=0.0, lon=0.0, scenario_id="not-a-real-scenario")
    assert result.status_code == 400


async def test_simulate_rejects_non_positive_rise_m():
    result = await fs.simulate(lat=0.0, lon=0.0, rise_m=0.0)
    assert result.status_code == 400


# ── 高程失败：核心输入缺失，必须 502 ──────────────────────────────────────────

async def test_simulate_returns_502_when_elevation_unavailable(monkeypatch):
    """与核打击推演"气象拿不到还能算"不同：没有高程就没有淹没分析，
    绝不能静默返回"淹没 0 格"——那会让读图的人误以为这里安全。"""
    _stub(monkeypatch, fail_batch=True)
    result = await fs.simulate(lat=0.0, lon=0.0, rise_m=2.0)
    assert result.status_code == 502
    body = json.loads(result.body)
    assert body["features"] == []
    assert body["error"]


# ── 聚落/设施源失败：只降级增强项，淹没结果照常返回 ───────────────────────────

async def test_simulate_population_failure_does_not_block_flood_result(monkeypatch):
    _stub(monkeypatch, fail_osm=True)
    result = await fs.simulate(lat=0.0, lon=0.0, rise_m=1.0)
    assert isinstance(result, dict) and result["type"] == "FeatureCollection"
    assert result["features"], "聚落源失败不应影响淹没面生成"
    assert result["meta"]["sources"]["elevation"] == "ok"
    assert result["meta"]["sources"]["population"] == "unavailable"
    assert result["meta"]["degraded"] is True
    assert result["summary"]["affected_places"] == []
    assert result["summary"]["affected_population"] == 0


# ── 正常路径：碗形地形，中心低四周高 ──────────────────────────────────────────

@pytest.fixture()
def bowl_osm():
    """一个落在碗底附近的聚落（应被淹）、一个落在碗边的聚落（不应被淹），
    加一处碗底附近的医院设施。"""
    return [
        {"type": "node", "lat": 0.006, "lon": 0.0,
         "tags": {"place": "town", "name": "低洼镇", "population": "100000"}},
        {"type": "node", "lat": 0.07, "lon": 0.07,
         "tags": {"place": "village", "name": "高地村", "population": "500"}},
        {"type": "node", "lat": 0.0, "lon": 0.006,
         "tags": {"amenity": "hospital", "name": "中心医院"}},
    ]


async def test_simulate_normal_path_bowl_terrain(monkeypatch, bowl_osm):
    _stub(monkeypatch, terrain=_bowl_elevation, osm=bowl_osm)
    result = await fs.simulate(lat=0.0, lon=0.0, rise_m=200.0, radius_km=8.0)

    assert result["type"] == "FeatureCollection"
    assert len(result["features"]) > 0, "碗底周边应被淹出一块连续区域"
    # 面积必须与淹没格子数自洽：面积 = 格子数 × 单格面积
    cell_km = 2 * 8.0 / (fs._RESOLUTION - 1)
    assert result["summary"]["flooded_area_km2"] == pytest.approx(
        len(result["features"]) * cell_km ** 2, abs=0.01)
    # 碗有边界，不可能全网格淹没——否则连通性/阈值计算有问题
    assert len(result["features"]) < fs._RESOLUTION * fs._RESOLUTION

    assert result["meta"]["base_elevation_m"] == 0.0, "碗底中心高程应为 0"
    assert result["meta"]["scenario"] is None
    assert result["meta"]["sources"] == {"elevation": "ok", "population": "ok"}
    assert result["meta"]["degraded"] is False

    town = next(p for p in result["summary"]["affected_places"] if p["name"] == "低洼镇")
    village = next(p for p in result["summary"]["affected_places"] if p["name"] == "高地村")
    assert town["flooded"] is True
    assert town["depth_category"] == "深度淹没（多层建筑受影响）"
    assert village["flooded"] is False
    assert village["depth_category"] == "未淹没"
    # 受影响人口只加总 flooded=true 的聚落
    assert result["summary"]["affected_population"] == 100000

    hos = next(f for f in result["summary"]["affected_facilities"] if f["name"] == "中心医院")
    assert hos["category"] == "医疗"
    assert hos["flooded"] is True


async def test_simulate_scenario_id_resolves_rise_m(monkeypatch):
    _stub(monkeypatch)
    result = await fs.simulate(lat=0.0, lon=0.0, scenario_id="river-flood-1m")
    scenario = next(s for s in fs.FLOOD_SCENARIOS if s["id"] == "river-flood-1m")
    assert result["meta"]["rise_m"] == scenario["rise_m"]
    assert result["meta"]["scenario"]["id"] == "river-flood-1m"
    # 平地高程 0，水位上涨 1m 后整张网格都应被淹
    assert len(result["features"]) == fs._RESOLUTION * fs._RESOLUTION


# ── 缓存：同参数第二次调用不再请求高程 ────────────────────────────────────────

async def test_simulate_caches_repeat_queries(monkeypatch):
    calls = {"n": 0}

    async def counting_batch(lats, lons):
        calls["n"] += 1
        return [0.0] * len(lats)

    async def empty_osm(bbox):
        return []

    monkeypatch.setattr(fs, "_fetch_elevation_batch", counting_batch)
    monkeypatch.setattr(fs, "_fetch_osm_context", empty_osm)

    a = await fs.simulate(lat=1.0, lon=1.0, rise_m=2.0)
    b = await fs.simulate(lat=1.0, lon=1.0, rise_m=2.0)
    assert calls["n"] == 1, "第二次调用应命中缓存，不重复请求批量高程"
    assert a == b
