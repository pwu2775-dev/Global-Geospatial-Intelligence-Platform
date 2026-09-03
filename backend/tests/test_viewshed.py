"""通视/视域分析(Viewshed)测试：几何辅助函数 + 地平线扫描算法 + 路由(高程取数全部 mock)。"""

from __future__ import annotations

import pytest

from app.api.v1 import osint
from app.api.v1.osint import _curvature_drop_m, _destination_point, _haversine_m, _ray_visibility, viewshed


def test_destination_point_travels_the_requested_distance():
    lat, lon = 30.0, 120.0
    for bearing in (0, 45, 90, 135, 180, 225, 270, 315):
        plat, plon = _destination_point(lat, lon, bearing, 5000)
        assert _haversine_m((lon, lat), (plon, plat)) == pytest.approx(5000, rel=1e-3)


def test_destination_point_north_keeps_longitude_and_increases_latitude():
    plat, plon = _destination_point(0.0, 0.0, 0, 10000)
    assert plat > 0
    assert plon == pytest.approx(0.0, abs=1e-9)


def test_destination_point_east_keeps_latitude_and_increases_longitude():
    plat, plon = _destination_point(0.0, 0.0, 90, 10000)
    assert plon > 0
    assert plat == pytest.approx(0.0, abs=1e-6)


def test_curvature_drop_is_zero_at_origin_and_grows_with_distance_squared():
    assert _curvature_drop_m(0) == 0
    d10 = _curvature_drop_m(10000)
    d20 = _curvature_drop_m(20000)
    assert d10 > 0
    # 平方关系：距离翻倍，修正量应约为 4 倍
    assert d20 / d10 == pytest.approx(4.0, rel=1e-6)


def test_ray_visibility_marks_points_hidden_behind_a_closer_ridge():
    # 100m 处的山脊(50m)挡住了 200m(20m) 与 300m(80m，虽然更高但角度仍小于山脊)
    result = _ray_visibility(observer_elev_m=0, samples=[(100, 50), (200, 20), (300, 80)])
    assert result == [True, False, False]


def test_ray_visibility_becomes_visible_again_over_a_taller_rise():
    result = _ray_visibility(observer_elev_m=0, samples=[(100, 10), (200, 50), (300, 20)])
    assert result == [True, True, False]


def test_ray_visibility_flat_terrain_all_visible():
    result = _ray_visibility(observer_elev_m=100, samples=[(100, 100), (200, 100), (300, 100)])
    assert result == [True, True, True]


@pytest.fixture(autouse=True)
def _no_cache_pollution():
    yield


async def test_viewshed_route_marks_points_visible_and_returns_meta(monkeypatch):
    async def fake_batch(lats: list[float], lons: list[float]):
        # 第一个点是观察点自身(高程 0)，其余每条射线只给一个样本，全部持平 → 应全部可见
        return [0.0] + [10.0] * (len(lats) - 1)

    monkeypatch.setattr(osint, "_fetch_elevation_batch", fake_batch)
    result = await viewshed(lat=30.0, lon=120.0, radius_km=1, rays=8, samples_per_ray=1,
                             observer_height_m=1.7, target_height_m=0)

    assert result["type"] == "FeatureCollection"
    assert result["meta"]["count"] == 8
    assert result["meta"]["rays"] == 8
    assert all(f["properties"]["visible"] for f in result["features"])


async def test_viewshed_route_rejects_oversized_sample_grid():
    result = await viewshed(lat=30.0, lon=120.0, radius_km=10, rays=144, samples_per_ray=60,
                             observer_height_m=1.7, target_height_m=0)
    assert result.status_code == 400


async def test_viewshed_route_returns_502_when_elevation_unavailable(monkeypatch):
    async def fail(lats, lons):
        return None

    monkeypatch.setattr(osint, "_fetch_elevation_batch", fail)
    result = await viewshed(lat=30.0, lon=120.0, radius_km=1, rays=8, samples_per_ray=1,
                             observer_height_m=1.7, target_height_m=0)
    assert result.status_code == 502
