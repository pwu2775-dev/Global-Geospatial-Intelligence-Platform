"""供水供电异常推演测试：纯计算层（utility_effects）全量单测 + API 层参数校验。

API 层的正常路径需要 Overpass/WRI 网络数据，打桩成本高且与受限通道策略测试
重叠；这里只测参数校验与解析函数，网络链路的降级行为由手动验收覆盖。
"""

from __future__ import annotations

import pytest

from app.api.v1 import utility_simulation as us
from app.services import utility_effects as ue


# ══ 供给侧分类 ═══════════════════════════════════════════════════════════════

def test_classify_supply_covers_power_and_water():
    assert ue.classify_supply({"power": "plant"}) == {
        "utility": "power", "category": "发电站", "kind": "power=plant"}
    assert ue.classify_supply({"power": "substation"})["category"] == "变电站"
    assert ue.classify_supply({"man_made": "water_works"}) == {
        "utility": "water", "category": "自来水厂", "kind": "man_made=water_works"}
    # 新旧两个污水厂标签都收
    assert ue.classify_supply({"man_made": "wastewater_plant"})["category"] == "污水处理厂"
    assert ue.classify_supply({"man_made": "wastewater_facility"})["category"] == "污水处理厂"


def test_classify_supply_rejects_unknown():
    assert ue.classify_supply({"amenity": "hospital"}) is None
    assert ue.classify_supply({}) is None


def test_osm_plant_capacity_parsing():
    assert ue.osm_plant_capacity_mw({"plant:output:electricity": "50 MW"}) == 50.0
    assert ue.osm_plant_capacity_mw({"plant:output:electricity": "50000 kW"}) == pytest.approx(50.0)
    # 多机组求和
    assert ue.osm_plant_capacity_mw({"plant:output:electricity": "5 MW;20 MW"}) == pytest.approx(25.0)
    # 缺失/非法 → None，绝不写 0
    assert ue.osm_plant_capacity_mw({}) is None
    assert ue.osm_plant_capacity_mw({"plant:output:electricity": "unknown"}) is None
    assert ue.osm_plant_capacity_mw({"plant:output:electricity": "0 MW"}) is None


# ══ 需求侧分级 ═══════════════════════════════════════════════════════════════

def test_classify_demand():
    assert ue.classify_demand({"amenity": "hospital"}) == "医疗"
    assert ue.classify_demand({"amenity": "university"}) == "学校"
    assert ue.classify_demand({"amenity": "charging_station"}) == "充电站"
    assert ue.classify_demand({"aeroway": "aerodrome"}) == "机场"
    assert ue.classify_demand({"landuse": "industrial"}) == "工业区"
    assert ue.classify_demand({"power": "plant"}) is None


def test_assess_impact_full_outage_hospital():
    r = ue.assess_demand_impact("医疗", "both", 24.0)
    assert r["impact_level"] == 3          # 停水是医院的严重项
    assert r["power_note"] and r["water_note"]
    assert not r["power_buffer_exceeded"]   # 24h < 48h 备用


def test_assess_impact_buffer_exceeded_after_long_outage():
    short = ue.assess_demand_impact("医疗", "power", 24.0)
    long = ue.assess_demand_impact("医疗", "power", 72.0)
    assert long["power_buffer_exceeded"] and not short["power_buffer_exceeded"]
    assert "超出常见备用缓冲" in long["power_note"]


def test_assess_impact_kind_filtering():
    power_only = ue.assess_demand_impact("医疗", "power", 24.0)
    assert power_only["water_note"] is None
    water_only = ue.assess_demand_impact("充电站", "water", 24.0)
    assert water_only["impact_level"] == 0   # 充电站不依赖供水


def test_assess_impact_no_dependency_no_level():
    # 依赖表里没有的类别一律 0 级，绝不编造影响
    assert ue.assess_demand_impact("未知类别", "both", 48.0)["impact_level"] == 0


# ══ 灾害来源联动 ═════════════════════════════════════════════════════════════

def test_hazard_outage_ratios():
    h = ue.hazard_outage("storm", 1000.0)
    assert h is not None and h["label"] == "台风/风暴"
    assert h["damage_ratio_low"] < h["damage_ratio_high"]
    assert h["affected_capacity_mw_low"] == 300.0   # (0.3, 0.6) × 1000
    assert h["affected_capacity_mw_high"] == 600.0


def test_hazard_outage_without_capacity():
    h = ue.hazard_outage("tsunami", None)
    assert h is not None
    assert h["affected_capacity_mw_low"] is None    # 容量缺失不写 0


def test_hazard_outage_unknown_kind():
    assert ue.hazard_outage("nuclear", 100.0) is None


# ══ 几何/统计 ════════════════════════════════════════════════════════════════

def test_line_length_km():
    # 纬度 1° ≈ 111.19 km
    assert ue.line_length_km([(0.0, 0.0), (1.0, 0.0)]) == pytest.approx(111.19, rel=0.01)
    assert ue.line_length_km([(0.0, 0.0)]) == 0.0
    assert ue.line_length_km([]) == 0.0


def test_bbox_area_km2():
    area = ue.bbox_area_km2(0.0, 0.0, 1.0, 1.0)
    assert area == pytest.approx(111.32 * 111.32, rel=0.01)


def test_dedupe_by_distance_prefers_first():
    # WRI 条目在前（保留），OSM 同位置条目（300 m 内）被去重
    wri = {"name": "WRI 电厂", "lat": 35.0, "lon": 139.0}
    osm_dup = {"name": "OSM 同一电厂", "lat": 35.002, "lon": 139.002}   # ~260 m
    osm_far = {"name": "OSM 另一电厂", "lat": 35.5, "lon": 139.5}
    kept = ue.dedupe_by_distance([wri, osm_dup, osm_far], ("lat", "lon"), 0.3)
    assert [k["name"] for k in kept] == ["WRI 电厂", "OSM 另一电厂"]
    # 缺坐标的条目不参与去重、直接保留
    no_coord = {"name": "无坐标"}
    assert ue.dedupe_by_distance([no_coord, no_coord], ("lat", "lon"), 0.3) == [no_coord, no_coord]


def test_power_fuel_facets_skips_missing_capacity():
    plants = [
        {"primary_fuel": "Coal", "capacity_mw": 100.0},
        {"primary_fuel": "Coal", "capacity_mw": None},
        {"primary_fuel": "Gas", "capacity_mw": 50.0},
    ]
    facets = ue.power_fuel_facets(plants)
    coal = next(f for f in facets if f["fuel"] == "Coal")
    assert coal["plants"] == 2 and coal["capacity_mw"] == 100.0   # 缺失的不写 0


def test_place_population_defaults():
    kind, pop, estimated = ue.parse_place_population({"place": "village"})
    assert (kind, estimated) == ("village", True)
    assert pop == ue.PLACE_POPULATION["village"]
    _, pop2, estimated2 = ue.parse_place_population({"place": "town", "population": "12,345"})
    assert (pop2, estimated2) == (12345, False)
    assert ue.parse_place_population({"place": "isolated_dwelling"}) is None
    assert ue.parse_place_population({"place": "city", "population": "0"})[2] is True


# ══ API 层：bbox 解析与参数校验 ═════════════════════════════════════════════

def test_parse_bbox():
    assert us._parse_bbox("35.0,139.0,35.4,139.4") == (35.0, 139.0, 35.4, 139.4)
    assert us._parse_bbox("35.0,139.0,35.4") is None            # 少于四数
    assert us._parse_bbox("a,b,c,d") is None                    # 非数字
    assert us._parse_bbox("35.4,139.0,35.0,139.4") is None      # 南 > 北
    assert us._parse_bbox("35.0,139.4,35.4,139.0") is None      # 西 > 东
    assert us._parse_bbox("35.0,139.0,36.0,139.4") is None      # 跨度超 0.5°


@pytest.fixture(autouse=True)
def clear_cache():
    us._cache.clear()
    yield
    us._cache.clear()


async def test_simulate_rejects_bad_kind():
    result = await us.simulate(bbox="35.0,139.0,35.4,139.4", kind="gas")
    assert result.status_code == 400


async def test_simulate_rejects_bad_bbox():
    result = await us.simulate(bbox="0,0,10,10")
    assert result.status_code == 400


async def test_simulate_rejects_unknown_source_kind():
    result = await us.simulate(bbox="35.0,139.0,35.4,139.4", source_kind="nuclear")
    assert result.status_code == 400


# ══ 交通设施扩展（地铁/铁路/港口 + 电气化铁路廊道）═══════════════════════════

def test_classify_demand_transport():
    assert ue.classify_demand({"railway": "station", "station": "subway"}) == "地铁"
    assert ue.classify_demand({"railway": "station"}) == "铁路"
    assert ue.classify_demand({"railway": "halt"}) == "铁路"
    assert ue.classify_demand({"landuse": "harbour"}) == "港口"
    assert ue.classify_demand({"amenity": "ferry_terminal"}) == "港口"
    # 分类顺序：subway 优先于一般铁路站
    assert ue.classify_demand({"railway": "station", "station": "light_rail"}) == "铁路"


def test_transport_dependency_impact():
    metro = ue.assess_demand_impact("地铁", "power", 24.0)
    assert metro["impact_level"] == 3          # 牵引供电中断无缓冲
    assert "牵引供电" in (metro["power_note"] or "")
    rail = ue.assess_demand_impact("铁路", "power", 24.0)
    assert rail["impact_level"] == 3
    assert "接触网" in (rail["power_note"] or "")
    port = ue.assess_demand_impact("港口", "both", 24.0)
    assert port["impact_level"] == 3 and port["power_note"] and port["water_note"]
    # 停水场景下地铁仅轻微（运输以停电为主）
    assert ue.assess_demand_impact("地铁", "water", 24.0)["impact_level"] == 1


def test_transport_unnamed_allowed():
    assert "港口" in ue.DEMAND_ALLOW_UNNAMED
    assert "地铁" not in ue.DEMAND_ALLOW_UNNAMED
