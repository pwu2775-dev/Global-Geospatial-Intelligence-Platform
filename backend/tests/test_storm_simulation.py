"""风暴影响推演 API 层测试：路由级验证。本接口不需要任何外部网络请求
（所有输入都是用户手动指定的台风参数），纯计算即可，因此不涉及打桩。
"""

from __future__ import annotations

import pytest

from app.api.v1 import storm_simulation as ss
from app.services import storm_effects as se


@pytest.fixture(autouse=True)
def clear_cache():
    ss._cache.clear()
    yield
    ss._cache.clear()


async def test_simulate_rejects_nonpositive_max_wind():
    result = await ss.simulate(lat=0.0, lon=0.0, max_wind_kmh=0.0)
    assert result.status_code == 400


async def test_simulate_rejects_nonpositive_radius():
    result = await ss.simulate(lat=0.0, lon=0.0, max_wind_kmh=150.0, radius_of_max_wind_km=0.0)
    assert result.status_code == 400


async def test_simulate_normal_path():
    result = await ss.simulate(lat=20.0, lon=130.0, max_wind_kmh=180.0,
                               radius_of_max_wind_km=40.0)
    assert result["type"] == "FeatureCollection"
    assert result["summary"]["category"] == se.saffir_simpson_category(180.0)
    assert len(result["features"]) == len(se.WIND_THRESHOLDS_KMH)
    for f in result["features"]:
        assert f["properties"]["effect"] == "wind-radius"
        ring = f["geometry"]["coordinates"][0]
        assert ring[0] == ring[-1]

    # 64kt 风圈半径 < 50kt < 34kt（单调性）
    radii = {f["properties"]["threshold"]: f["properties"]["radius_km"] for f in result["features"]}
    assert radii["64kt"] < radii["50kt"] < radii["34kt"]

    assert result["meta"]["max_wind_kmh"] == 180.0
    assert result["meta"]["radius_of_max_wind_km"] == 40.0
    assert result["meta"]["sources"] == {}
    assert result["meta"]["degraded"] is False
    assert "官方气象预警产品" in result["meta"]["disclaimer"]

    surge = result["summary"]["storm_surge_m"]
    assert surge["low"] <= surge["high"]
    assert result["summary"]["precipitation_estimate_mm"] > 0
    assert result["summary"]["category_label"]


async def test_simulate_slower_forward_speed_yields_more_precipitation():
    fast = await ss.simulate(lat=0.0, lon=0.0, max_wind_kmh=150.0,
                             radius_of_max_wind_km=40.0, forward_speed_kmh=40.0)
    slow = await ss.simulate(lat=0.0, lon=0.0, max_wind_kmh=150.0,
                             radius_of_max_wind_km=40.0, forward_speed_kmh=5.0)
    assert slow["summary"]["precipitation_estimate_mm"] > fast["summary"]["precipitation_estimate_mm"]


async def test_simulate_caches_repeat_queries():
    a = await ss.simulate(lat=1.0, lon=1.0, max_wind_kmh=150.0, radius_of_max_wind_km=40.0)
    b = await ss.simulate(lat=1.0, lon=1.0, max_wind_kmh=150.0, radius_of_max_wind_km=40.0)
    assert a == b
    assert len(ss._cache) == 1
