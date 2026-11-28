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
    osint._big_cache.clear()   # rd3d 键在大条目缓存里
    yield
    osint._cache.clear()
    osint._big_cache.clear()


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


# ── 车道数 / 单行 / 人行横道（2026-09-26） ────────────────────────────────────

from app.api.v1.osint import _parse_road3d_crossings, _road3d_lanes, _road3d_oneway  # noqa: E402


def test_lanes_uses_tag_and_marks_it_tagged():
    assert _road3d_lanes({"highway": "primary", "lanes": "3"}) == (3, True)
    assert _road3d_lanes({"highway": "primary", "lanes": "2;3"}) == (2, True)


def test_lanes_default_by_class_is_marked_untagged():
    assert _road3d_lanes({"highway": "motorway"}) == (4, False)
    assert _road3d_lanes({"highway": "tertiary"}) == (2, False)
    assert _road3d_lanes({"highway": "primary_link"}) == (1, False)


def test_lanes_malformed_or_absurd_tag_falls_back_to_default():
    assert _road3d_lanes({"highway": "secondary", "lanes": "abc"}) == (2, False)
    assert _road3d_lanes({"highway": "secondary", "lanes": "0"}) == (2, False)
    assert _road3d_lanes({"highway": "secondary", "lanes": "40"}) == (2, False)


def test_oneway_from_tag_link_and_motorway_implicit():
    assert _road3d_oneway({"highway": "primary", "oneway": "yes"}) is True
    assert _road3d_oneway({"highway": "primary", "oneway": "-1"}) is True
    assert _road3d_oneway({"highway": "primary", "oneway": "no"}) is False
    assert _road3d_oneway({"highway": "motorway"}) is True
    assert _road3d_oneway({"highway": "motorway", "oneway": "no"}) is False
    assert _road3d_oneway({"highway": "primary"}) is False


def _road(way_id, nodes, coords, **tags):
    return {"type": "way", "id": way_id, "nodes": nodes,
            "geometry": [{"lon": x, "lat": y} for x, y in coords],
            "tags": {"highway": "primary", **tags}}


def test_parse_includes_lane_props():
    f = _parse_road3d_elements([_road(1, [1, 2], [(0, 0), (0, 0.001)], lanes="3", oneway="yes")])[0]
    assert f["properties"]["lanes"] == 3
    assert f["properties"]["lanes_tagged"] is True
    assert f["properties"]["oneway"] is True


def test_crossing_node_gets_walk_bearing_perpendicular_to_road():
    # 南北向道路（bearing 0），上有一个 crossing 节点 → 行人过街方向为东西（90°/270°）
    road = _road(1, [10, 11, 12], [(0, 0), (0, 0.001), (0, 0.002)], lanes="2")
    node = {"type": "node", "id": 11, "lat": 0.001, "lon": 0, "tags": {"highway": "crossing"}}
    out = _parse_road3d_crossings([road, node])
    assert len(out) == 1
    p = out[0]["properties"]
    assert out[0]["geometry"] == {"type": "Point", "coordinates": [0, 0.001]}
    assert p["kind"] == "crossing"
    assert round(p["walk_bearing"]) in (90, 270)
    assert p["length_m"] > 6  # 2 车道约 6.5m + 余量


def test_crossing_unmarked_or_off_network_is_skipped():
    road = _road(1, [10, 11], [(0, 0), (0, 0.001)])
    unmarked = {"type": "node", "id": 10, "lat": 0, "lon": 0, "tags": {"highway": "crossing", "crossing": "unmarked"}}
    stray = {"type": "node", "id": 99, "lat": 5, "lon": 5, "tags": {"highway": "crossing"}}
    assert _parse_road3d_crossings([road, unmarked, stray]) == []


def test_crossing_takes_elevation_of_its_road():
    road = _road(1, [10, 11], [(0, 0), (0, 0.001)], bridge="yes")
    node = {"type": "node", "id": 10, "lat": 0, "lon": 0, "tags": {"highway": "crossing"}}
    assert _parse_road3d_crossings([road, node])[0]["properties"]["elevation"] == 6.0


def test_footway_crossing_way_becomes_point_along_its_own_axis():
    way = {"type": "way", "id": 5, "nodes": [1, 2], "tags": {"highway": "footway", "footway": "crossing"},
           "geometry": [{"lon": 0, "lat": 0}, {"lon": 0.0002, "lat": 0}]}  # 东西向约 22m
    out = _parse_road3d_crossings([way])
    assert len(out) == 1
    p = out[0]["properties"]
    assert round(p["walk_bearing"]) == 90
    assert 20 < p["length_m"] < 24


# ── Overpass 多镜像容错 ─────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_overpass_falls_back_to_next_mirror_and_remembers_it(monkeypatch):
    calls: list[str] = []

    class FakeResp:
        def __init__(self, ok): self.ok = ok
        def raise_for_status(self):
            if not self.ok:
                raise httpx.HTTPStatusError("504", request=None, response=None)  # type: ignore[arg-type]
        def json(self): return {"elements": [1]}

    class FakeClient:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def post(self, url, **k):
            calls.append(url)
            return FakeResp(ok="kumi" in url)

    monkeypatch.setattr(osint.httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(osint, "_overpass_ok", None)
    assert (await osint._fetch_overpass_raw("q")) == {"elements": [1]}
    assert calls == ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
    calls.clear()
    await osint._fetch_overpass_raw("q")
    assert calls == ["https://overpass.kumi.systems/api/interpreter"]   # 记住了可用镜像


@pytest.mark.asyncio
async def test_overpass_all_mirrors_fail_raises(monkeypatch):
    class FakeClient:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def post(self, url, **k): raise httpx.ConnectError("x")
    monkeypatch.setattr(osint.httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(osint, "_overpass_ok", None)
    with pytest.raises(httpx.ConnectError):
        await osint._fetch_overpass_raw("q")
