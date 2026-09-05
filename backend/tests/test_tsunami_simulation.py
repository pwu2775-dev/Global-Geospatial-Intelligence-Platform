"""海啸传播推演 API 层测试：纯计算组合层，无任何外部 I/O，不需要打桩。

验证的是 API 组合层职责：参数校验（magnitude 与 tsunami_id 二选一 / 未知 id 400）、
参考库取参（含参考库缺字段时的兜底）、到达时间圈 GeoJSON 组装、
摘要（近场爬高/各距离爬高与预警等级、meta 结构）以及 10 分钟内存缓存命中。
纯计算逻辑本身在 test_tsunami_effects.py 里已完整覆盖，这里不重复。
"""

from __future__ import annotations

import pytest

from app.api.v1 import tsunami_simulation as tsu
from app.services.tsunami_effects import (
    ARRIVAL_TIME_HOURS,
    DEFAULT_OCEAN_DEPTH_M,
    DISCLAIMER,
    TSUNAMI_CATALOG,
    arrival_time_radius_km,
    nearfield_runup_m,
    runup_at_distance_m,
    tsunami_magnitude_estimate,
    warning_level,
)


@pytest.fixture(autouse=True)
def clear_cache():
    tsu._cache.clear()
    yield
    tsu._cache.clear()


def _catalog_entry(ts_id: str) -> dict:
    return next(t for t in TSUNAMI_CATALOG if t["id"] == ts_id)


# ── 参考库路由 ────────────────────────────────────────────────────────────────

def test_catalog_route_returns_full_reference_library():
    data = tsu.catalog()
    assert data["count"] == len(data["tsunamis"]) == len(TSUNAMI_CATALOG)
    assert data["disclaimer"] == DISCLAIMER


# ── 参数校验 ──────────────────────────────────────────────────────────────────

async def test_simulate_requires_magnitude_or_tsunami_id():
    result = await tsu.simulate(lat=39.9, lon=116.4)
    assert result.status_code == 400


async def test_simulate_rejects_unknown_tsunami_id():
    result = await tsu.simulate(lat=0, lon=0, tsunami_id="not-a-real-tsunami")
    assert result.status_code == 400


# ── 无显著海啸：仍 200，不是错误 ──────────────────────────────────────────────

async def test_inland_earthquake_produces_no_tsunami_but_still_200():
    result = await tsu.simulate(lat=34.0, lon=108.0,
                                magnitude=7.5, depth_km=10.0, is_undersea=False)
    assert isinstance(result, dict), "内陆地震不是错误，必须正常返回 FeatureCollection"
    assert result["type"] == "FeatureCollection"
    assert result["features"] == []
    summary = result["summary"]
    assert summary["produces_tsunami"] is False
    assert summary["nearfield_runup_m"] == 0.0
    assert summary["tsunami_magnitude"] == 0.0
    assert summary["note"] == "内陆地震/海啸震级过低，未产生显著海啸"
    assert result["meta"]["degraded"] is False
    assert result["meta"]["tsunami"] is None


async def test_catalog_event_without_magnitude_reports_model_not_applicable():
    """参考库中无矩震级的事件（喀拉喀托为火山型海啸特例）：
    不属本模型适用范围，按"未产生显著海啸"如实返回 200 并给出说明，而不是 400。"""
    result = await tsu.simulate(lat=-6.1, lon=105.4, tsunami_id="1883-krakatoa")
    assert isinstance(result, dict)
    assert result["features"] == []
    assert result["summary"]["produces_tsunami"] is False
    assert result["summary"]["note"] == tsu._NO_MAGNITUDE_NOTE
    assert result["meta"]["tsunami"]["id"] == "1883-krakatoa"


# ── 到达时间圈组装 ────────────────────────────────────────────────────────────

async def test_large_shallow_undersea_earthquake_produces_arrival_features():
    result = await tsu.simulate(lat=38.3, lon=142.4,
                                magnitude=9.0, depth_km=20.0, is_undersea=True)
    assert isinstance(result, dict)
    assert result["summary"]["produces_tsunami"] is True
    assert result["summary"]["note"] is None

    features = result["features"]
    assert len(features) == len(ARRIVAL_TIME_HOURS)
    for f in features:
        assert f["type"] == "Feature"
        assert f["geometry"]["type"] == "Polygon"
        props = f["properties"]
        assert props["effect"] == "tsunami-arrival"
        assert props["label"] == f"预计到达时间 {props['hours']} 小时"
        ring = f["geometry"]["coordinates"][0]
        assert ring[0] == ring[-1], "GeoJSON 多边形外环必须闭合"

    # 到达时间越长半径越大；features 顺序即绘制顺序：由外向内，内圈不盖外圈
    hours = [f["properties"]["hours"] for f in features]
    radii = [f["properties"]["radius_km"] for f in features]
    assert hours == list(reversed(ARRIVAL_TIME_HOURS))
    assert radii == sorted(radii, reverse=True)
    # 半径数值与纯计算层的浅水波速公式逐档一致
    expected = {h: round(arrival_time_radius_km(DEFAULT_OCEAN_DEPTH_M, h), 1)
                for h in ARRIVAL_TIME_HOURS}
    for f in features:
        assert f["properties"]["radius_km"] == expected[f["properties"]["hours"]]


async def test_summary_values_match_pure_computation_layer():
    """API 层只做组装，数值必须与纯计算层完全一致（含 meta 结构）。"""
    magnitude, depth_km = 9.0, 29.0
    result = await tsu.simulate(lat=38.3, lon=142.4,
                                magnitude=magnitude, depth_km=depth_km,
                                is_undersea=True)
    mt = tsunami_magnitude_estimate(magnitude, depth_km, True)
    nearfield = nearfield_runup_m(mt)

    summary = result["summary"]
    assert summary["tsunami_magnitude"] == round(mt, 2)
    assert summary["nearfield_runup_m"] == round(nearfield, 2)

    estimates = summary["runup_estimates"]
    assert [e["distance_km"] for e in estimates] == [100, 500, 1000, 2000]
    for e in estimates:
        r = runup_at_distance_m(nearfield, e["distance_km"])
        assert e["runup_m"] == round(r, 2)
        assert e["warning_level"] == warning_level(r)

    meta = result["meta"]
    assert meta["epicenter"] == {"lat": 38.3, "lon": 142.4}
    assert meta["magnitude"] == magnitude
    assert meta["depth_km"] == depth_km
    assert meta["is_undersea"] is True
    assert meta["assumed_ocean_depth_m"] == DEFAULT_OCEAN_DEPTH_M
    assert meta["sources"] == {}
    assert meta["degraded"] is False
    assert meta["disclaimer"] == DISCLAIMER


# ── 参考库驱动 ────────────────────────────────────────────────────────────────

async def test_simulate_takes_all_parameters_from_catalog():
    """按 tsunami_id 选取时，震级/深度/is_undersea 全部取自参考库（显式传参被覆盖）。"""
    entry = _catalog_entry("2011-japan")
    result = await tsu.simulate(lat=38.3, lon=142.4, magnitude=1.0,
                                depth_km=10.0, is_undersea=False,
                                tsunami_id="2011-japan")
    assert result["meta"]["magnitude"] == entry["magnitude"]
    assert result["meta"]["depth_km"] == entry["depth_km"]
    assert result["meta"]["is_undersea"] is entry["is_undersea"]
    assert result["meta"]["tsunami"]["id"] == "2011-japan"
    assert result["summary"]["produces_tsunami"] is True


async def test_catalog_entry_missing_depth_keeps_query_default():
    """参考库条目缺深度（1755 里斯本）时，保留调用方显式传入值/参数默认值，不强填 None。"""
    await tsu.simulate(lat=38.7, lon=-9.5, tsunami_id="1755-lisbon")
    result = await tsu.simulate(lat=38.7, lon=-9.5, tsunami_id="1755-lisbon")
    assert result["meta"]["magnitude"] == _catalog_entry("1755-lisbon")["magnitude"]
    assert result["meta"]["depth_km"] == 20.0
    assert result["summary"]["produces_tsunami"] is True


# ── 缓存 ──────────────────────────────────────────────────────────────────────

async def test_repeat_query_hits_cache():
    a = await tsu.simulate(lat=1, lon=1, magnitude=8.5)
    b = await tsu.simulate(lat=1, lon=1, magnitude=8.5)
    assert a == b
    assert b is a, "缓存命中应直接返回缓存里的同一个结果对象"
    assert len(tsu._cache) == 1


async def test_different_magnitude_bypasses_cache():
    await tsu.simulate(lat=1, lon=1, magnitude=8.5)
    await tsu.simulate(lat=1, lon=1, magnitude=9.0)
    assert len(tsu._cache) == 2


async def test_different_is_undersea_bypasses_cache():
    """is_undersea 参与缓存键（同样经纬度震级，海底/内陆结果完全不同）。"""
    await tsu.simulate(lat=1, lon=1, magnitude=8.5, is_undersea=True)
    await tsu.simulate(lat=1, lon=1, magnitude=8.5, is_undersea=False)
    assert len(tsu._cache) == 2
