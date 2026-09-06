"""核打击推演 API 层测试：要素解析/组装的纯逻辑 + 路由级（全部外部 I/O 打桩）。

外部依赖（Open-Meteo 气象、Open-Meteo 高程、Overpass 人口与设施）**全部打桩**，
这里验证的是"取到数据后怎么用"以及"取不到数据时不能把整个推演打挂"。
"""

from __future__ import annotations

import httpx
import pytest

from app.api.v1 import simulation as sim


@pytest.fixture(autouse=True)
def clear_cache():
    sim._cache.clear()
    yield
    sim._cache.clear()


# ── 风向换算 ──────────────────────────────────────────────────────────────────

def test_downwind_bearing_is_opposite_of_meteorological_wind_direction():
    """气象学的风向是"风从哪儿来"，沉降羽流要指向"风吹到哪儿去"——差 180°。
    这一步搞反会让羽流精确地画到完全错误的一侧，且看起来毫无异常。"""
    assert sim.downwind_bearing(0) == 180      # 北风 → 羽流向南
    assert sim.downwind_bearing(270) == 90     # 西风 → 羽流向东
    assert sim.downwind_bearing(180) == 0      # 南风 → 羽流向北


def test_downwind_bearing_normalized_into_range():
    assert 0 <= sim.downwind_bearing(359) < 360
    assert 0 <= sim.downwind_bearing(-30) < 360


# ── OSM 聚落解析 ──────────────────────────────────────────────────────────────

def test_parse_place_reads_explicit_population_tag():
    el = {"type": "node", "lat": 39.9, "lon": 116.4,
          "tags": {"place": "city", "name": "测试市", "population": "1200000"}}
    p = sim.parse_place(el)
    assert p["population"] == 1200000
    assert p["kind"] == "city"
    assert p["name"] == "测试市"


def test_parse_place_falls_back_to_typical_population_by_kind():
    """OSM 上大量聚落没有 population 标签，按聚落等级给缺省量级，
    但必须在结果里标出这是估计值，不能让前端把它当实测数据展示。"""
    el = {"type": "node", "lat": 1, "lon": 1, "tags": {"place": "village", "name": "某村"}}
    p = sim.parse_place(el)
    assert p["population"] == sim.DEFAULT_POPULATION["village"]
    assert p["population_estimated"] is True


def test_parse_place_marks_tagged_population_as_not_estimated():
    el = {"type": "node", "lat": 1, "lon": 1, "tags": {"place": "town", "population": "8000"}}
    assert sim.parse_place(el)["population_estimated"] is False


def test_parse_place_handles_malformed_population_tag():
    el = {"type": "node", "lat": 1, "lon": 1, "tags": {"place": "town", "population": "约八千"}}
    p = sim.parse_place(el)
    assert p["population"] == sim.DEFAULT_POPULATION["town"]
    assert p["population_estimated"] is True


def test_parse_place_rejects_non_place_and_coordinateless_elements():
    assert sim.parse_place({"type": "node", "lat": 1, "lon": 1, "tags": {"amenity": "hospital"}}) is None
    assert sim.parse_place({"type": "node", "tags": {"place": "city"}}) is None


def test_parse_place_uses_way_center():
    el = {"type": "way", "center": {"lat": 5.0, "lon": 6.0}, "tags": {"place": "town"}}
    p = sim.parse_place(el)
    assert (p["lat"], p["lon"]) == (5.0, 6.0)


# ── 关键设施解析 ──────────────────────────────────────────────────────────────

def test_parse_facility_classifies_known_categories():
    cases = [
        ({"amenity": "hospital", "name": "市医院"}, "医疗"),
        ({"power": "plant", "name": "电厂"}, "电力"),
        ({"aeroway": "aerodrome", "name": "机场"}, "航空"),
        ({"amenity": "fire_station", "name": "消防站"}, "应急"),
        ({"amenity": "police", "name": "公安分局"}, "警察"),
        ({"amenity": "townhall", "name": "市政府"}, "政府"),
        ({"office": "government", "name": "某局办公楼"}, "政府"),
        ({"landuse": "military", "name": "某部驻地"}, "军事"),
        ({"military": "base", "name": "某基地"}, "军事"),
        ({"military": "airfield", "name": "某军用机场"}, "军事"),
    ]
    for tags, expected in cases:
        f = sim.parse_facility({"type": "node", "lat": 1, "lon": 1, "tags": tags})
        assert f is not None and f["category"] == expected, f"{tags} 应归类为 {expected}"


def test_parse_facility_ignores_unclassified():
    assert sim.parse_facility({"type": "node", "lat": 1, "lon": 1, "tags": {"place": "city"}}) is None


def test_parse_facility_skips_unnamed():
    """无名要素在结果清单里没有情报价值，只会淹没有名字的关键设施。"""
    assert sim.parse_facility({"type": "node", "lat": 1, "lon": 1, "tags": {"amenity": "hospital"}}) is None


# ── 效应几何组装 ──────────────────────────────────────────────────────────────

def test_build_effect_features_are_valid_polygons_ordered_outward():
    result = sim.compute_effects(lat=39.9, lon=116.4, yield_kt=300, burst="air",
                                 fission_fraction=0.5, visibility=1.0, wind_kmh=20, wind_from_deg=270)
    polys = [f for f in result["features"] if f["geometry"]["type"] == "Polygon"]
    assert polys, "必须生成效应多边形"
    for f in polys:
        ring = f["geometry"]["coordinates"][0]
        assert ring[0] == ring[-1], "GeoJSON 多边形外环必须闭合"
        assert len(ring) >= 4
        assert f["properties"]["effect"] and f["properties"]["label"]
    radii = [f["properties"]["radius_km"] for f in polys
             if f["properties"]["effect"] == "overpressure"]
    # features 顺序即绘制顺序：必须先大后小，内圈才能盖在外圈之上而不被淹没
    assert radii == sorted(radii, reverse=True), "效应环必须按半径降序排列，否则内圈会被外圈覆盖"


def test_airburst_produces_no_fallout_features():
    result = sim.compute_effects(lat=0, lon=0, yield_kt=1000, burst="air",
                                 fission_fraction=0.5, visibility=1.0, wind_kmh=30, wind_from_deg=0)
    assert not [f for f in result["features"] if f["properties"]["effect"] == "fallout"]
    assert result["summary"]["fallout"] == []


def test_surface_burst_produces_fallout_downwind():
    """北风(风从北来)下，沉降羽流的质心必须落在爆心以南。"""
    result = sim.compute_effects(lat=0, lon=0, yield_kt=1000, burst="surface",
                                 fission_fraction=0.5, visibility=1.0, wind_kmh=30, wind_from_deg=0)
    plumes = [f for f in result["features"] if f["properties"]["effect"] == "fallout"]
    assert plumes
    ring = plumes[0]["geometry"]["coordinates"][0]
    cy = sum(lat for _, lat in ring) / len(ring)
    assert cy < -0.1, "羽流没有指向下风向(南)"


def test_surface_burst_includes_crater():
    result = sim.compute_effects(lat=0, lon=0, yield_kt=1000, burst="surface",
                                 fission_fraction=0.5, visibility=1.0, wind_kmh=10, wind_from_deg=0)
    assert result["summary"]["crater"]["radius_km"] > 0
    assert any(f["properties"]["effect"] == "crater" for f in result["features"])


def test_low_visibility_shrinks_thermal_rings_only():
    """能见度只应作用在热辐射上，不能连带改变冲击波半径。"""
    clear = sim.compute_effects(lat=0, lon=0, yield_kt=500, burst="air",
                                fission_fraction=0.5, visibility=1.0, wind_kmh=10, wind_from_deg=0)
    foggy = sim.compute_effects(lat=0, lon=0, yield_kt=500, burst="air",
                                fission_fraction=0.5, visibility=0.5, wind_kmh=10, wind_from_deg=0)
    assert foggy["summary"]["thermal"][0]["radius_km"] < clear["summary"]["thermal"][0]["radius_km"]
    assert foggy["summary"]["overpressure"] == clear["summary"]["overpressure"]


def test_summary_reports_max_effect_radius():
    result = sim.compute_effects(lat=0, lon=0, yield_kt=100, burst="air",
                                 fission_fraction=0.5, visibility=1.0, wind_kmh=10, wind_from_deg=0)
    assert result["max_radius_km"] >= max(r["radius_km"] for r in result["summary"]["overpressure"])


def test_summary_includes_estimated_mushroom_cloud_dimensions():
    result = sim.compute_effects(lat=0, lon=0, yield_kt=300, burst="air",
                                 fission_fraction=0.5, visibility=1.0, wind_kmh=10, wind_from_deg=0)
    cloud = result["summary"]["cloud"]
    assert cloud["cloud_top_m"] > cloud["cloud_base_m"] > 0
    assert cloud["cap_radius_m"] > cloud["stem_radius_m"] > 0
    assert cloud["estimated"] is True
    assert cloud["source"]


# ── 路由级 ────────────────────────────────────────────────────────────────────

def test_weapons_catalog_route():
    data = sim.weapons()
    assert data["count"] == len(data["weapons"]) >= 10
    assert data["disclaimer"]


async def test_nuclear_route_rejects_out_of_range_yield():
    result = await sim.nuclear(lat=0, lon=0, yield_kt=0)
    assert result.status_code == 400


def _stub_env(monkeypatch, *, weather=None, elevation=None, osm=None, fail=False,
              relief=None, fail_batch=False):
    async def fake_weather(lat, lon, at):
        if fail:
            raise RuntimeError("open-meteo down")
        return weather or {"wind_speed_kmh": 20, "wind_from_deg": 270, "cloud_cover": 10,
                           "humidity": 50, "precipitation": 0, "temperature_c": 22,
                           "observed_at": "2026-09-04T00:00Z"}

    async def fake_elev(lat, lon):
        if fail:
            raise RuntimeError("open-meteo down")
        return elevation if elevation is not None else 45.0

    async def fake_osm(bbox):
        if fail:
            raise RuntimeError("overpass down")
        return osm or []

    async def fake_batch(lats, lons):
        if fail or fail_batch:
            return None
        if relief is not None:
            return [relief] * len(lats)
        return [(elevation if elevation is not None else 45.0)] * len(lats)

    monkeypatch.setattr(sim, "_fetch_weather", fake_weather)
    monkeypatch.setattr(sim, "_fetch_elevation", fake_elev)
    monkeypatch.setattr(sim, "_fetch_osm_context", fake_osm)
    monkeypatch.setattr(sim, "_fetch_elevation_batch", fake_batch)


async def test_nuclear_route_composes_all_sources(monkeypatch):
    osm = [
        {"type": "node", "lat": 39.905, "lon": 116.405,
         "tags": {"place": "city", "name": "近爆心市", "population": "2000000"}},
        {"type": "node", "lat": 39.902, "lon": 116.402,
         "tags": {"amenity": "hospital", "name": "中心医院"}},
    ]
    _stub_env(monkeypatch, osm=osm)
    result = await sim.nuclear(lat=39.9, lon=116.4, yield_kt=300, burst="surface")

    assert result["type"] == "FeatureCollection"
    assert result["summary"]["casualties"]["fatalities"] > 0
    assert result["meta"]["elevation_m"] == 45.0
    assert result["meta"]["weather"]["wind_speed_kmh"] == 20
    assert result["summary"]["fire_risk"]["level"]
    assert any(f["name"] == "中心医院" for f in result["summary"]["facilities"])
    assert result["meta"]["sources"]["weather"] == "ok"
    assert result["meta"]["sources"]["population"] == "ok"


async def test_nuclear_route_degrades_gracefully_when_sources_fail(monkeypatch):
    """气象/高程/Overpass 全挂时，核心效应推演仍必须给出结果——物理计算不依赖它们。
    绝不能因为拿不到天气就整体 502，那会把一个完全可用的功能变成不可用。"""
    _stub_env(monkeypatch, fail=True)
    result = await sim.nuclear(lat=39.9, lon=116.4, yield_kt=300, burst="air")

    assert result["type"] == "FeatureCollection"
    assert result["features"], "外部数据失败不应影响效应环生成"
    assert result["meta"]["sources"]["weather"] == "unavailable"
    assert result["meta"]["sources"]["population"] == "unavailable"
    assert result["summary"]["casualties"]["exposed_population"] == 0
    assert result["meta"]["degraded"] is True


async def test_nuclear_route_caches_repeat_queries(monkeypatch):
    calls = {"n": 0}

    async def counting_weather(lat, lon, at):
        calls["n"] += 1
        return {"wind_speed_kmh": 5, "wind_from_deg": 0, "cloud_cover": 0, "humidity": 40,
                "precipitation": 0, "temperature_c": 20, "observed_at": "t"}

    monkeypatch.setattr(sim, "_fetch_weather", counting_weather)

    async def noop_elev(lat, lon):
        return 0.0

    async def noop_osm(bbox):
        return []

    async def noop_batch(lats, lons):
        return [0.0] * len(lats)

    monkeypatch.setattr(sim, "_fetch_elevation", noop_elev)
    monkeypatch.setattr(sim, "_fetch_osm_context", noop_osm)
    monkeypatch.setattr(sim, "_fetch_elevation_batch", noop_batch)

    a = await sim.nuclear(lat=1, lon=1, yield_kt=50, burst="air")
    b = await sim.nuclear(lat=1, lon=1, yield_kt=50, burst="air")
    assert calls["n"] == 1
    assert a == b


async def test_nuclear_route_honours_weapon_id(monkeypatch):
    """按型号 id 选取时，当量与裂变份额都必须取自参考库，而不只是当量。"""
    _stub_env(monkeypatch)
    result = await sim.nuclear(lat=0, lon=0, weapon_id="little-boy", burst="air")
    assert result["meta"]["yield_kt"] == 15
    assert result["meta"]["fission_fraction"] == 1.0
    assert result["meta"]["weapon"]["id"] == "little-boy"


async def test_nuclear_route_rejects_unknown_weapon_id(monkeypatch):
    _stub_env(monkeypatch)
    result = await sim.nuclear(lat=0, lon=0, weapon_id="not-a-real-weapon")
    assert result.status_code == 400


# ── 自定义空爆高度 vs 地形遮挡 ──────────────────────────────────────────────────

async def test_nuclear_route_default_burst_height_is_optimum(monkeypatch):
    _stub_env(monkeypatch, elevation=0.0, relief=0.0)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=300, burst="air")
    assert result["meta"]["burst_height_m"] == round(sim.ne.optimum_burst_height_m(300, 5), 1)
    assert result["meta"]["effective_burst"] == "air"
    assert result["meta"]["terrain_obstructs_burst"] is False


async def test_nuclear_route_low_burst_height_obstructed_by_terrain_becomes_surface(monkeypatch):
    """用户把空爆高度设得很低，而爆心周边地形比这个高度还高——火球会直接触地，
    整场推演应降级为等效接触地爆（弹坑/沉降都要出现），而不是照旧当空爆算。"""
    _stub_env(monkeypatch, elevation=0.0, relief=500.0)  # 周边地形比爆心高 500m
    result = await sim.nuclear(lat=0, lon=0, yield_kt=300, burst="air", burst_height_m=100)
    assert result["meta"]["terrain_obstructs_burst"] is True
    assert result["meta"]["effective_burst"] == "surface"
    assert result["meta"]["burst"] == "air", "用户请求的起爆方式本身不应被覆盖，只是有效效应降级"
    assert result["summary"]["crater"]["radius_km"] > 0
    assert result["summary"]["fallout"], "降级为等效地爆后应出现放射性沉降"


async def test_nuclear_route_high_burst_height_clears_terrain(monkeypatch):
    _stub_env(monkeypatch, elevation=0.0, relief=50.0)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=300, burst="air", burst_height_m=2000)
    assert result["meta"]["terrain_obstructs_burst"] is False
    assert result["meta"]["effective_burst"] == "air"


async def test_nuclear_route_surface_burst_never_checks_terrain_obstruction(monkeypatch):
    """接触地爆本来就贴地，地形遮挡判定只对空爆有意义。"""
    calls = {"n": 0}

    async def counting_batch(lats, lons):
        calls["n"] += 1
        return [0.0] * len(lats)

    _stub_env(monkeypatch, elevation=0.0)
    monkeypatch.setattr(sim, "_fetch_elevation_batch", counting_batch)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=300, burst="surface")
    assert result["meta"]["terrain_obstructs_burst"] is False
    assert result["meta"]["peak_terrain_relief_m"] is None
    assert calls["n"] == 0, "地爆不应该发起地形起伏取样请求"


# ── 地形通视遮蔽对人口暴露与设施毁伤等级的影响 ──────────────────────────────────

async def test_nuclear_route_terrain_shielded_place_has_reduced_exposure(monkeypatch):
    """人口点被地形挡住时，暴露人口应打折而不是全额计入，且要在结果里标出来。"""
    osm = [{"type": "node", "lat": 0.02, "lon": 0.0,
            "tags": {"place": "town", "name": "山后镇", "population": "100000"}}]
    _stub_env(monkeypatch, elevation=0.0, osm=osm, relief=0.0)

    async def blocking_batch(lats, lons):
        # 沿途一个点给出远高于观察点与目标的高程，制造遮挡
        return [900.0] * len(lats)

    monkeypatch.setattr(sim, "_fetch_elevation_batch", blocking_batch)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=1000, burst="surface")
    place = next(p for p in result["summary"]["places"] if p["name"] == "山后镇")
    assert place["terrain_shielded"] is True
    assert place["population_exposed"] < place["population"]
    assert result["meta"]["sources"]["terrain_shielding"] == "ok"


async def test_nuclear_route_visible_place_has_full_exposure(monkeypatch):
    osm = [{"type": "node", "lat": 0.02, "lon": 0.0,
            "tags": {"place": "town", "name": "开阔镇", "population": "50000"}}]
    _stub_env(monkeypatch, elevation=100.0, osm=osm, relief=0.0)

    async def flat_batch(lats, lons):
        return [100.0] * len(lats)

    monkeypatch.setattr(sim, "_fetch_elevation_batch", flat_batch)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=1000, burst="surface")
    place = next(p for p in result["summary"]["places"] if p["name"] == "开阔镇")
    assert place["terrain_shielded"] is False
    assert place["population_exposed"] == place["population"]


async def test_nuclear_route_facility_gets_damage_severity(monkeypatch):
    osm = [{"type": "node", "lat": 0.001, "lon": 0.0,
            "tags": {"amenity": "hospital", "name": "近爆心医院"}}]
    _stub_env(monkeypatch, elevation=0.0, osm=osm, relief=0.0)

    async def flat_batch(lats, lons):
        return [0.0] * len(lats)

    monkeypatch.setattr(sim, "_fetch_elevation_batch", flat_batch)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=1000, burst="surface")
    fac = next(f for f in result["summary"]["facilities"] if f["name"] == "近爆心医院")
    assert fac["damage_severity"] == "全毁"
    assert fac["damage_psi_band"] == 20


async def test_nuclear_route_terrain_shielding_source_marked_skipped_without_targets(monkeypatch):
    """视野内既没有人口点也没有设施时，不该白白发起一轮地形取样请求。"""
    _stub_env(monkeypatch, elevation=0.0, osm=[], relief=0.0)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=300, burst="surface")
    assert result["meta"]["sources"]["terrain_shielding"] == "skipped"


# ── 关键基础设施瘫痪面 ────────────────────────────────────────────────────────

async def test_nuclear_route_infrastructure_outage_reflects_destroyed_substation(monkeypatch):
    osm = [{"type": "node", "lat": 0.001, "lon": 0.0,
            "tags": {"power": "substation", "name": "近爆心变电站"}}]
    _stub_env(monkeypatch, elevation=0.0, osm=osm, relief=0.0)

    async def flat_batch(lats, lons):
        return [0.0] * len(lats)

    monkeypatch.setattr(sim, "_fetch_elevation_batch", flat_batch)
    result = await sim.nuclear(lat=0, lon=0, yield_kt=1000, burst="surface")
    outage = result["summary"]["infrastructure_outage"]
    assert outage["power"]["status"] == "全面瘫痪"
    assert outage["power"]["destroyed_count"] == 1
    assert outage["water"]["status"] == "范围内无相关设施数据"
    assert outage["telecom"]["status"] == "范围内无相关设施数据"


# ── Overpass 多镜像容错（人口/设施查询）─────────────────────────────────────────

@pytest.fixture(autouse=True)
def _reset_overpass_mirror_memory():
    """每个测试独立，不能让上一个测试记住的"可用镜像"串到下一个测试里。"""
    sim._overpass_ok_mirror = None
    yield
    sim._overpass_ok_mirror = None


async def test_fetch_osm_context_falls_back_to_second_mirror(monkeypatch):
    calls: list[str] = []

    async def fake_post(url, query):
        calls.append(url)
        if url == sim._OVERPASS_MIRRORS[0]:
            raise httpx.ConnectError("主站不可达")
        return {"elements": [{"type": "node", "id": 1}]}

    monkeypatch.setattr(sim, "_post_overpass", fake_post)
    elements = await sim._fetch_osm_context((0, 0, 1, 1))
    assert elements == [{"type": "node", "id": 1}]
    assert calls == list(sim._OVERPASS_MIRRORS[:2])


async def test_fetch_osm_context_remembers_successful_mirror(monkeypatch):
    calls: list[str] = []

    async def fake_post(url, query):
        calls.append(url)
        if url == sim._OVERPASS_MIRRORS[0]:
            raise httpx.ConnectError("主站不可达")
        return {"elements": []}

    monkeypatch.setattr(sim, "_post_overpass", fake_post)
    await sim._fetch_osm_context((0, 0, 1, 1))
    await sim._fetch_osm_context((0, 0, 1, 1))
    # 第二次调用应直接命中记住的镜像，不再重试第一个已失败的主站
    assert calls == [sim._OVERPASS_MIRRORS[0], sim._OVERPASS_MIRRORS[1], sim._OVERPASS_MIRRORS[1]]


async def test_fetch_osm_context_all_mirrors_fail_raises(monkeypatch):
    async def always_fail(url, query):
        raise httpx.ConnectError("不可达")

    monkeypatch.setattr(sim, "_post_overpass", always_fail)
    with pytest.raises(httpx.ConnectError):
        await sim._fetch_osm_context((0, 0, 1, 1))


# ── 疏散目的地候选：Overpass 查询与要素解析（人员疏散推演复用同一套镜像容错）───

async def test_fetch_evacuation_targets_falls_back_to_second_mirror(monkeypatch):
    calls: list[str] = []

    async def fake_post(url, query):
        calls.append(url)
        if url == sim._OVERPASS_MIRRORS[0]:
            raise httpx.ConnectError("主站不可达")
        return {"elements": [{"type": "node", "id": 1}]}

    monkeypatch.setattr(sim, "_post_overpass", fake_post)
    elements = await sim._fetch_evacuation_targets((0, 0, 1, 1))
    assert elements == [{"type": "node", "id": 1}]
    assert calls == list(sim._OVERPASS_MIRRORS[:2])


def test_parse_evacuation_target_classifies_shelter_tags():
    for tags in (
        {"emergency": "shelter", "name": "人防工程 A"},
        {"amenity": "shelter", "name": "人防工程 B"},
        {"building": "bunker", "name": "地下掩体"},
        {"military": "bunker", "name": "军用掩体"},
    ):
        el = {"type": "node", "lat": 30.0, "lon": 120.0, "tags": tags}
        target = sim.parse_evacuation_target(el)
        assert target is not None
        assert target["category"] == "shelter"
        assert target["name"] == tags["name"]


def test_parse_evacuation_target_classifies_plaza_tags():
    for tags in (
        {"emergency": "assembly_point"},
        {"leisure": "park", "name": "中山公园"},
        {"landuse": "recreation_ground"},
        {"highway": "pedestrian", "name": "人民广场"},
    ):
        el = {"type": "way", "center": {"lat": 30.0, "lon": 120.0}, "tags": tags}
        target = sim.parse_evacuation_target(el)
        assert target is not None
        assert target["category"] == "plaza"


def test_parse_evacuation_target_classifies_station_tags():
    for value in ("station", "halt"):
        el = {"type": "node", "lat": 30.0, "lon": 120.0, "tags": {"railway": value, "name": "测试站"}}
        target = sim.parse_evacuation_target(el)
        assert target is not None
        assert target["category"] == "station"
        assert target["name"] == "测试站"


def test_parse_evacuation_target_classifies_highway_egress_tags():
    for value in ("motorway", "trunk"):
        el = {"type": "way", "center": {"lat": 30.0, "lon": 120.0}, "tags": {"highway": value}}
        target = sim.parse_evacuation_target(el)
        assert target is not None
        assert target["category"] == "highway"


def test_parse_evacuation_target_does_not_confuse_pedestrian_highway_with_egress():
    """highway=pedestrian 是广场类别，不能被 highway=motorway/trunk 的判定误伤。"""
    el = {"type": "way", "center": {"lat": 30.0, "lon": 120.0}, "tags": {"highway": "pedestrian"}}
    target = sim.parse_evacuation_target(el)
    assert target["category"] == "plaza"


def test_parse_evacuation_target_falls_back_to_generic_label_when_unnamed():
    el = {"type": "node", "lat": 30.0, "lon": 120.0, "tags": {"emergency": "shelter"}}
    target = sim.parse_evacuation_target(el)
    assert target["name"]   # 有兜底通用名，不是空字符串


def test_parse_evacuation_target_returns_none_for_unrelated_tags():
    el = {"type": "node", "lat": 30.0, "lon": 120.0, "tags": {"shop": "bakery", "name": "面包店"}}
    assert sim.parse_evacuation_target(el) is None


def test_parse_evacuation_target_returns_none_without_coordinates():
    el = {"type": "way", "tags": {"emergency": "shelter", "name": "无坐标"}}
    assert sim.parse_evacuation_target(el) is None
