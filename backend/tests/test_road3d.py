"""三维路网(/osint/roads3d)测试：纯解析逻辑 + 路由级 bbox 校验/缓存(httpx 全部 mock)。"""

from __future__ import annotations

import httpx
import pytest

from app.api.v1 import osint
from app.api.v1.osint import (
    _parse_road3d_elements, _road3d_elevation, _road3d_width, roads3d,
)


@pytest.fixture(autouse=True)
def clear_cache():
    osint._cache.clear()
    yield
    osint._cache.clear()


# ── _road3d_elevation ────────────────────────────────────────────────────────

def test_elevation_uses_layer_tag_directly():
    assert _road3d_elevation({"layer": "2"}) == 12.0
    assert _road3d_elevation({"layer": "-1"}) == -6.0


def test_elevation_defaults_to_bridge_when_layer_missing():
    assert _road3d_elevation({"bridge": "yes"}) == 6.0
    assert _road3d_elevation({"bridge": "viaduct"}) == 6.0


def test_elevation_defaults_to_tunnel_when_layer_missing():
    assert _road3d_elevation({"tunnel": "yes"}) == -6.0


def test_elevation_ground_level_when_no_relevant_tags():
    assert _road3d_elevation({}) == 0.0
    assert _road3d_elevation({"bridge": "no"}) == 0.0


def test_elevation_malformed_layer_falls_back_to_bridge_tunnel_logic():
    assert _road3d_elevation({"layer": "not-a-number", "bridge": "yes"}) == 6.0
    assert _road3d_elevation({"layer": "abc"}) == 0.0


def test_elevation_layer_with_trailing_junk_uses_first_token():
    assert _road3d_elevation({"layer": "1;2"}) == 6.0


# ── _road3d_width ────────────────────────────────────────────────────────────

def test_width_known_highway_class():
    assert _road3d_width({"highway": "motorway"}) == 8.0
    assert _road3d_width({"highway": "residential"}) == 3.5  # 不在表里，走默认


def test_width_falls_back_to_lanes():
    assert _road3d_width({"highway": "unclassified", "lanes": "3"}) == pytest.approx(6.0)


def test_width_default_when_nothing_known():
    assert _road3d_width({}) == 3.5


def test_width_malformed_lanes_falls_back_to_default():
    assert _road3d_width({"lanes": "many"}) == 3.5


# ── _parse_road3d_elements ───────────────────────────────────────────────────

def test_parse_builds_linestring_with_properties():
    elements = [{
        "type": "way", "tags": {"highway": "primary", "bridge": "yes", "name": "Test Ave"},
        "geometry": [{"lat": 39.9, "lon": 116.4}, {"lat": 39.91, "lon": 116.41}],
    }]
    feats = _parse_road3d_elements(elements)
    assert len(feats) == 1
    f = feats[0]
    assert f["geometry"]["type"] == "LineString"
    assert f["geometry"]["coordinates"] == [[116.4, 39.9], [116.41, 39.91]]
    assert f["properties"]["elevation"] == 6.0
    assert f["properties"]["bridge"] is True
    assert f["properties"]["tunnel"] is False
    assert f["properties"]["name"] == "Test Ave"


def test_parse_skips_non_way_and_wayless_geometry():
    elements = [
        {"type": "node", "tags": {}, "geometry": [{"lat": 1, "lon": 1}]},
        {"type": "way", "tags": {}, "geometry": None},
        {"type": "way", "tags": {}},
    ]
    assert _parse_road3d_elements(elements) == []


def test_parse_skips_single_point_ways():
    elements = [{"type": "way", "tags": {}, "geometry": [{"lat": 1, "lon": 1}]}]
    assert _parse_road3d_elements(elements) == []


def test_parse_skips_points_with_missing_coords():
    elements = [{
        "type": "way", "tags": {},
        "geometry": [{"lat": 1, "lon": 1}, {"lat": None, "lon": None}, {"lat": 2, "lon": 2}],
    }]
    feats = _parse_road3d_elements(elements)
    assert feats[0]["geometry"]["coordinates"] == [[1, 1], [2, 2]]


# ── /roads3d route ───────────────────────────────────────────────────────────

async def test_route_rejects_invalid_bbox():
    result = await roads3d(bbox="not,valid")
    assert result.status_code == 400


async def test_route_rejects_oversized_bbox():
    result = await roads3d(bbox="-1,-1,5,5")
    assert result["features"] == []
    assert "note" in result


async def test_route_fetches_and_caches(monkeypatch):
    calls = 0

    async def fake_fetch(query: str) -> dict:
        nonlocal calls
        calls += 1
        assert "highway" in query
        return {"elements": [{
            "type": "way", "tags": {"highway": "motorway", "bridge": "yes"},
            "geometry": [{"lat": 39.9, "lon": 116.4}, {"lat": 39.91, "lon": 116.41}],
        }]}

    monkeypatch.setattr(osint, "_fetch_overpass_raw", fake_fetch)
    r1 = await roads3d(bbox="116.30,39.80,116.35,39.85")
    assert r1["meta"]["count"] == 1
    assert r1["features"][0]["properties"]["elevation"] == 6.0

    r2 = await roads3d(bbox="116.30,39.80,116.35,39.85")
    assert calls == 1  # 第二次命中缓存，未重新请求
    assert r2 == r1


async def test_route_returns_upstream_error_on_failure(monkeypatch):
    async def fail(query: str) -> dict:
        raise httpx.ConnectError("overpass down")

    monkeypatch.setattr(osint, "_fetch_overpass_raw", fail)
    result = await roads3d(bbox="116.30,39.80,116.35,39.85")
    assert result.status_code == 502
