"""核爆效应纯计算层测试。

断言的是**物理量级的正确性**（对照 Glasstone & Dolan 1977 公开标度曲线上的
已知锚点：广岛 15kt、1 Mt 典型战略弹头），而不是"函数返回了一个数"。
标度律本身是近似模型，容差按各效应的模型精度分别给定并在断言里写明原因。
"""

from __future__ import annotations

import math

import pytest

from app.services import nuclear_effects as ne


# ── 火球 ──────────────────────────────────────────────────────────────────────

def test_fireball_matches_hiroshima_scale():
    """15kt 空爆火球半径约 170~200 m（广岛实测量级）。"""
    r = ne.fireball_radius_km(15, "air")
    assert 0.15 < r < 0.21


def test_fireball_matches_megaton_scale():
    """1 Mt 空爆火球半径约 0.8~1.0 km。"""
    r = ne.fireball_radius_km(1000, "air")
    assert 0.80 < r < 1.05


def test_surface_burst_fireball_larger_than_airburst():
    """地面爆炸因地面反射，火球明显大于同当量空爆。"""
    assert ne.fireball_radius_km(100, "surface") > ne.fireball_radius_km(100, "air") * 1.15


# ── 冲击波超压 ────────────────────────────────────────────────────────────────

@pytest.mark.parametrize(("yield_kt", "psi", "lo", "hi"), [
    # 广岛量级：5 psi 约 1.7 km、20 psi 约 0.7 km（G&D 标度曲线）
    (15, 5, 1.55, 1.95),
    (15, 20, 0.60, 0.80),
    # 1 Mt：5 psi 约 6.6~7.1 km、1 psi 约 17~19 km
    (1000, 5, 6.3, 7.4),
    (1000, 1, 17.0, 19.5),
])
def test_overpressure_radius_matches_published_anchors(yield_kt, psi, lo, hi):
    r = ne.overpressure_radius_km(yield_kt, psi, "air")
    assert lo < r < hi, f"{yield_kt}kt @{psi}psi = {r:.2f}km，超出公开标度曲线区间"


def test_overpressure_decreases_with_higher_psi():
    """超压阈值越高，对应半径必然越小。"""
    radii = [ne.overpressure_radius_km(500, p, "air") for p in ne.OVERPRESSURE_LEVELS]
    assert radii == sorted(radii, reverse=True)


def test_surface_burst_blast_radius_smaller_than_optimum_airburst():
    """同当量下，接触地爆的中等超压范围小于最优起爆高度空爆（能量耦合进地面）。"""
    assert ne.overpressure_radius_km(100, 5, "surface") < ne.overpressure_radius_km(100, 5, "air")


def test_overpressure_follows_cube_root_scaling():
    """当量放大 8 倍，半径应放大约 2 倍（立方根标度律）。"""
    r1 = ne.overpressure_radius_km(100, 5, "air")
    r8 = ne.overpressure_radius_km(800, 5, "air")
    assert r8 / r1 == pytest.approx(2.0, rel=0.02)


def test_unknown_overpressure_level_rejected():
    with pytest.raises(ValueError):
        ne.overpressure_radius_km(100, 7, "air")


# ── 热辐射 ────────────────────────────────────────────────────────────────────

def test_third_degree_burn_radius_anchors():
    """15kt 三度烧伤约 2 km；1 Mt 约 11 km（晴朗大气）。"""
    assert 1.7 < ne.thermal_radius_km(15, 3, 1.0) < 2.3
    assert 10.0 < ne.thermal_radius_km(1000, 3, 1.0) < 12.0


def test_lower_burn_degree_reaches_farther():
    """一度烧伤所需能量更低，作用半径必然大于二度、三度。"""
    r1 = ne.thermal_radius_km(200, 1, 1.0)
    r2 = ne.thermal_radius_km(200, 2, 1.0)
    r3 = ne.thermal_radius_km(200, 3, 1.0)
    assert r1 > r2 > r3


def test_poor_visibility_shrinks_thermal_radius():
    """大气衰减因子直接作用在热辐射半径上——这是本模拟接入实时气象的关键路径。"""
    clear = ne.thermal_radius_km(200, 3, 1.0)
    foggy = ne.thermal_radius_km(200, 3, 0.6)
    assert foggy == pytest.approx(clear * 0.6, rel=1e-9)


# ── 大气能见度因子（由实时气象反算）─────────────────────────────────────────────

def test_visibility_factor_clear_sky_is_unity():
    assert ne.visibility_factor(cloud_cover=0, humidity=30, precipitation=0) == pytest.approx(1.0)


def test_visibility_factor_degrades_with_cloud_and_rain():
    clear = ne.visibility_factor(cloud_cover=0, humidity=30, precipitation=0)
    overcast = ne.visibility_factor(cloud_cover=100, humidity=95, precipitation=5)
    assert overcast < clear
    assert 0.4 <= overcast <= 0.75  # 不应衰减到荒谬的接近零


def test_visibility_factor_bounded():
    """任意极端输入都必须落在物理合理区间内。"""
    for cc, rh, pr in [(-50, -10, -3), (999, 999, 999), (50, 50, 0.2)]:
        assert 0.3 <= ne.visibility_factor(cc, rh, pr) <= 1.0


# ── 早期核辐射 ────────────────────────────────────────────────────────────────

def test_prompt_radiation_anchors():
    """15kt 500 rem 约 1.2 km；1 Mt 约 2.9 km——随当量增长极慢（空气指数衰减）。"""
    assert 1.05 < ne.prompt_radiation_radius_km(15, 500) < 1.45
    assert 2.6 < ne.prompt_radiation_radius_km(1000, 500) < 3.3


def test_prompt_radiation_lower_dose_reaches_farther():
    assert ne.prompt_radiation_radius_km(100, 100) > ne.prompt_radiation_radius_km(100, 500)


def test_prompt_radiation_scales_far_slower_than_blast():
    """当量放大 100 倍时，核辐射半径增幅远小于冲击波——低当量武器辐射相对更致命。"""
    rad_ratio = ne.prompt_radiation_radius_km(1000, 500) / ne.prompt_radiation_radius_km(10, 500)
    blast_ratio = ne.overpressure_radius_km(1000, 5, "air") / ne.overpressure_radius_km(10, 5, "air")
    # 指数 0.205 vs 立方根 0.333：当量放大 100 倍时两者之比应约为 100^(0.205-1/3)≈0.55
    assert rad_ratio < blast_ratio * 0.7


# ── 弹坑 ──────────────────────────────────────────────────────────────────────

def test_crater_only_for_surface_burst():
    assert ne.crater_radius_km(1000, "air") == 0.0
    assert ne.crater_radius_km(1000, "surface") > 0.2


def test_crater_megaton_scale():
    """1 Mt 地爆弹坑半径约 300~420 m（干燥土壤）。"""
    assert 0.28 < ne.crater_radius_km(1000, "surface") < 0.45


# ── 放射性沉降羽流 ────────────────────────────────────────────────────────────

def test_no_fallout_plume_for_airburst():
    """空爆火球不触地，几乎不产生局地沉降——不能画出羽流。"""
    assert ne.fallout_contours(1000, 0.5, 24, 90, "air") == []


def test_fallout_downwind_extent_megaton_anchor():
    """1 Mt / 50% 裂变 / 24km/h 风：100 rad/h 等值线顺风约 100~140 km。"""
    contours = ne.fallout_contours(1000, 0.5, 24, 90, "surface")
    c100 = next(c for c in contours if c.dose_rate == 100)
    assert 100 < c100.length_km < 140


def test_fallout_stronger_wind_stretches_plume():
    slow = ne.fallout_contours(1000, 0.5, 10, 0, "surface")[0]
    fast = ne.fallout_contours(1000, 0.5, 60, 0, "surface")[0]
    assert fast.length_km > slow.length_km * 1.5


def test_fallout_scales_with_fission_yield_not_total_yield():
    """决定沉降强度的是裂变当量：同样 1 Mt，纯裂变的羽流显著大于 20% 裂变的热核弹。"""
    pure = ne.fallout_contours(1000, 1.0, 24, 0, "surface")[0]
    thermo = ne.fallout_contours(1000, 0.2, 24, 0, "surface")[0]
    assert pure.length_km > thermo.length_km


def test_fallout_contours_nested_outward():
    """剂量率越低的等值线，顺风距离与宽度都必须更大（层层包裹，不能交叉）。"""
    contours = ne.fallout_contours(500, 0.5, 30, 45, "surface")
    lengths = [c.length_km for c in contours]
    widths = [c.width_km for c in contours]
    assert lengths == sorted(lengths)
    assert widths == sorted(widths)


# ── 几何：圆与羽流多边形 ───────────────────────────────────────────────────────

def test_circle_polygon_is_closed_and_correct_radius():
    ring = ne.circle_polygon(39.9, 116.4, 10.0, steps=64)
    assert ring[0] == ring[-1], "多边形必须闭合"
    assert len(ring) == 65
    for lon, lat in ring:
        d = ne.haversine_km(39.9, 116.4, lat, lon)
        assert d == pytest.approx(10.0, rel=0.01)


def test_circle_polygon_handles_antimeridian_without_nan():
    ring = ne.circle_polygon(0.0, 179.9, 50.0, steps=32)
    assert all(math.isfinite(lon) and math.isfinite(lat) for lon, lat in ring)


def test_plume_polygon_extends_downwind_not_upwind():
    """风吹向正东(90°)时，羽流质心必须落在起爆点以东。"""
    ring = ne.plume_polygon(0.0, 0.0, bearing_deg=90, length_km=100, width_km=20, steps=40)
    cx = sum(lon for lon, _ in ring) / len(ring)
    assert cx > 0.2, "羽流未沿下风向延伸"


def test_plume_polygon_closed_and_within_length():
    ring = ne.plume_polygon(30.0, 120.0, bearing_deg=200, length_km=80, width_km=15, steps=40)
    assert ring[0] == ring[-1]
    for lon, lat in ring:
        assert ne.haversine_km(30.0, 120.0, lat, lon) <= 80 * 1.1


# ── 圆-圆相交面积（人口暴露估算的核心）────────────────────────────────────────

def test_circle_intersection_disjoint_is_zero():
    assert ne.circle_intersection_area_km2(d_km=30, r1_km=5, r2_km=10) == 0.0


def test_circle_intersection_contained_is_smaller_circle():
    area = ne.circle_intersection_area_km2(d_km=1, r1_km=2, r2_km=20)
    assert area == pytest.approx(math.pi * 4, rel=1e-9)


def test_circle_intersection_identical_circles():
    area = ne.circle_intersection_area_km2(d_km=0, r1_km=7, r2_km=7)
    assert area == pytest.approx(math.pi * 49, rel=1e-9)


def test_circle_intersection_half_overlap_is_between():
    """部分相交时，面积必须严格介于 0 和较小圆面积之间。"""
    area = ne.circle_intersection_area_km2(d_km=8, r1_km=5, r2_km=6)
    assert 0 < area < math.pi * 25


# ── 人口暴露与伤亡估算 ────────────────────────────────────────────────────────

def _place(pop: int, dist_km: float):
    return {"population": pop, "distance_km": dist_km, "kind": "city"}


def test_exposure_zero_when_places_far_outside():
    result = ne.estimate_casualties([_place(1_000_000, 500)], [(20, 1.0), (5, 3.0), (1, 8.0)])
    assert result["fatalities"] == 0
    assert result["injuries"] == 0
    assert result["exposed_population"] == 0


def test_exposure_city_at_ground_zero_has_high_fatality_rate():
    """百万人口城市正中心遭 5 psi 覆盖，死亡数应是显著比例而非个位数。"""
    result = ne.estimate_casualties([_place(1_000_000, 0)], [(20, 2.0), (5, 5.0), (1, 12.0)])
    assert result["fatalities"] > 50_000
    assert result["fatalities"] <= result["exposed_population"]


def test_casualties_never_exceed_population():
    """任何参数组合下，伤亡合计都不得超过该聚落总人口——模型的硬约束。"""
    result = ne.estimate_casualties(
        [_place(500_000, 0)], [(20, 50.0), (5, 60.0), (1, 80.0)],
    )
    assert result["fatalities"] + result["injuries"] <= 500_000


def test_larger_yield_rings_cause_more_casualties():
    small = ne.estimate_casualties([_place(2_000_000, 3)], [(20, 0.5), (5, 1.5), (1, 4.0)])
    large = ne.estimate_casualties([_place(2_000_000, 3)], [(20, 2.0), (5, 6.0), (1, 16.0)])
    assert large["fatalities"] > small["fatalities"]


def test_exposure_breakdown_sums_to_exposed_total():
    result = ne.estimate_casualties([_place(800_000, 1)], [(20, 1.0), (5, 4.0), (1, 10.0)])
    by_ring = sum(z["population"] for z in result["zones"])
    assert by_ring == pytest.approx(result["exposed_population"], rel=1e-6)


# ── 次生火灾风险指数 ──────────────────────────────────────────────────────────

def test_fire_risk_extreme_in_hot_dry_windy_conditions():
    idx = ne.fire_risk_index(temp_c=38, humidity=12, wind_kmh=45, precipitation_mm=0)
    assert idx["score"] >= 75
    assert idx["level"] in ("高", "极高")


def test_fire_risk_low_in_cold_wet_conditions():
    idx = ne.fire_risk_index(temp_c=3, humidity=95, wind_kmh=4, precipitation_mm=12)
    assert idx["score"] <= 30
    assert idx["level"] in ("低", "较低")


def test_fire_risk_score_bounded():
    for args in [(-40, 0, 0, 0), (55, 100, 200, 500), (20, 50, 10, 1)]:
        assert 0 <= ne.fire_risk_index(*args)["score"] <= 100


# ── 爆云经验尺寸 ──────────────────────────────────────────────────────────────

def test_mushroom_cloud_historic_scale_anchors():
    """公开历史观测量级：广岛云顶约 12~16 km；兆吨级约 18~25 km；
    沙皇炸弹云顶约 55~70 km。范围刻意较宽，因为天气与爆炸环境影响很大。"""
    hiroshima = ne.mushroom_cloud_dimensions(15)
    assert 12_000 < hiroshima["cloud_top_m"] < 16_000
    assert 5_000 < hiroshima["cloud_base_m"] < hiroshima["cloud_top_m"]
    assert 1_500 < hiroshima["cap_radius_m"] < 4_500

    megaton = ne.mushroom_cloud_dimensions(1000)
    assert 18_000 < megaton["cloud_top_m"] < 26_000
    assert 4_000 < megaton["cap_radius_m"] < 10_000

    tsar = ne.mushroom_cloud_dimensions(50_000)
    assert 55_000 < tsar["cloud_top_m"] < 70_000
    assert 15_000 < tsar["cap_radius_m"] < 35_000


def test_mushroom_cloud_dimensions_increase_monotonically():
    dims = [ne.mushroom_cloud_dimensions(w) for w in (0.3, 15, 300, 1000, 50_000)]
    for key in ("cloud_base_m", "cloud_top_m", "cap_radius_m", "stem_radius_m"):
        values = [d[key] for d in dims]
        assert values == sorted(values)
        assert len(set(values)) == len(values)


def test_mushroom_cloud_dimensions_are_well_formed():
    d = ne.mushroom_cloud_dimensions(300)
    assert d["cloud_top_m"] > d["cloud_base_m"] > 0
    assert d["cap_radius_m"] > d["stem_radius_m"] > 0
    assert d["estimated"] is True
    assert d["source"]


@pytest.mark.parametrize("bad_yield", [0, -1, -100])
def test_mushroom_cloud_rejects_nonpositive_yield(bad_yield):
    with pytest.raises(ValueError):
        ne.mushroom_cloud_dimensions(bad_yield)


# ── 武器数据库 ────────────────────────────────────────────────────────────────

def test_weapon_catalog_entries_wellformed():
    assert len(ne.WEAPON_CATALOG) >= 10
    for w in ne.WEAPON_CATALOG:
        assert w["id"] and w["name"] and w["country"]
        assert w["yield_kt"] > 0
        assert 0 < w["fission_fraction"] <= 1.0
        assert w["source"], "每一条都必须标注公开资料出处"


def test_weapon_catalog_ids_unique():
    ids = [w["id"] for w in ne.WEAPON_CATALOG]
    assert len(ids) == len(set(ids))


def test_weapon_catalog_covers_historic_and_modern():
    ids = {w["id"] for w in ne.WEAPON_CATALOG}
    assert "little-boy" in ids and "tsar-bomba" in ids


# ── 地形通视遮蔽 ──────────────────────────────────────────────────────────────

def test_terrain_visible_flat_ground_is_visible():
    """平坦地形（沿途高程与观察点持平）不应遮挡。"""
    profile = [(1.0, 50.0), (2.0, 50.0), (3.0, 50.0)]
    assert ne.terrain_visible(50.0, profile) is True


def test_terrain_visible_blocked_by_closer_ridge():
    """更近处有一道明显高出视线的山脊，会挡住更远目标。"""
    profile = [(1.0, 50.0), (2.0, 800.0), (3.0, 60.0)]
    assert ne.terrain_visible(50.0, profile) is False


def test_terrain_visible_target_on_far_side_of_valley_still_visible():
    """途中先降后升、但升幅不足以超过视线角度时，目标仍可见。"""
    profile = [(1.0, 40.0), (2.0, 20.0), (3.0, 55.0)]
    assert ne.terrain_visible(50.0, profile) is True


def test_terrain_visible_empty_profile_defaults_visible():
    """没有高程数据（信源不可用）时不应把目标错误地判定为被遮挡。"""
    assert ne.terrain_visible(50.0, []) is True


def test_terrain_visible_ignores_nonpositive_distance_samples():
    profile = [(0.0, 9999.0), (2.0, 60.0)]
    assert ne.terrain_visible(50.0, profile) is True


# ── 设施/聚落毁伤等级分类 ────────────────────────────────────────────────────

_RINGS = [(20, 1.5), (10, 2.2), (5, 3.7), (3, 5.6), (1, 9.7)]


def test_classify_damage_innermost_ring_is_total_destruction():
    d = ne.classify_damage(1.0, _RINGS, terrain_shielded=False)
    assert d["severity"] == "全毁"
    assert d["psi_band"] == 20


def test_classify_damage_between_rings_uses_lower_psi():
    d = ne.classify_damage(4.0, _RINGS, terrain_shielded=False)
    assert d["psi_band"] == 3
    assert d["severity"] == "轻度破坏"


def test_classify_damage_outside_all_rings_is_intact():
    d = ne.classify_damage(50.0, _RINGS, terrain_shielded=False)
    assert d["severity"] == "完好"
    assert d["psi_band"] is None


def test_classify_damage_terrain_shielding_downgrades_one_tier():
    exposed = ne.classify_damage(1.0, _RINGS, terrain_shielded=False)
    shielded = ne.classify_damage(1.0, _RINGS, terrain_shielded=True)
    assert exposed["severity"] == "全毁"
    assert shielded["severity"] == "严重破坏"


def test_classify_damage_shielding_never_downgrades_past_intact():
    d = ne.classify_damage(50.0, _RINGS, terrain_shielded=True)
    assert d["severity"] == "完好"


# ── 空爆高度与地形遮挡 ────────────────────────────────────────────────────────

def test_burst_height_below_terrain_is_obstructed():
    """设定的空爆高度低于周边地形最高点（相对爆心地面），火球会直接触及该地形，
    等效变成接触地爆。"""
    assert ne.airburst_terrain_obstructed(burst_height_m=300, peak_relief_m=450) is True


def test_burst_height_above_terrain_is_clear():
    assert ne.airburst_terrain_obstructed(burst_height_m=500, peak_relief_m=450) is False


def test_burst_height_exactly_at_terrain_counts_as_obstructed():
    assert ne.airburst_terrain_obstructed(burst_height_m=450, peak_relief_m=450) is True


def test_burst_height_no_relief_data_defaults_clear():
    """没有周边地形数据（信源不可用）时不武断地判定为受阻。"""
    assert ne.airburst_terrain_obstructed(burst_height_m=300, peak_relief_m=None) is False


# ── 关键基础设施瘫痪面（电力/供水/通信）────────────────────────────────────────

def _fac(category, severity):
    return {"category": category, "damage_severity": severity}


def test_outage_summary_worst_facility_drives_category_status():
    facilities = [_fac("电力", "完好"), _fac("电力", "全毁"), _fac("电力", "轻度破坏")]
    out = ne.infrastructure_outage_summary(facilities)
    assert out["power"]["status"] == "全面瘫痪"
    assert out["power"]["worst_severity"] == "全毁"
    assert out["power"]["destroyed_count"] == 1
    assert out["power"]["total_count"] == 3


def test_outage_summary_no_facilities_reports_no_data():
    out = ne.infrastructure_outage_summary([])
    assert out["water"]["status"] == "范围内无相关设施数据"
    assert out["water"]["total_count"] == 0


def test_outage_summary_intact_facility_reports_no_impact():
    out = ne.infrastructure_outage_summary([_fac("通信", "完好")])
    assert out["telecom"]["status"] == "无影响"
    assert out["telecom"]["destroyed_count"] == 0


def test_outage_summary_counts_severe_and_total_destruction_as_destroyed():
    facilities = [_fac("供水", "严重破坏"), _fac("供水", "严重破坏"), _fac("供水", "中度破坏")]
    out = ne.infrastructure_outage_summary(facilities)
    assert out["water"]["destroyed_count"] == 2
    assert out["water"]["status"] == "大面积中断"


def test_outage_summary_ignores_unrelated_categories():
    facilities = [_fac("医疗", "全毁"), _fac("航空", "全毁")]
    out = ne.infrastructure_outage_summary(facilities)
    assert out["power"]["total_count"] == 0
    assert out["water"]["total_count"] == 0
    assert out["telecom"]["total_count"] == 0


def test_outage_summary_covers_all_three_utility_keys():
    out = ne.infrastructure_outage_summary([])
    assert set(out.keys()) == {"power", "water", "telecom"}
