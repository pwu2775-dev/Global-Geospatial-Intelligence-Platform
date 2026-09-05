"""野火蔓延纯计算层（wildfire_effects）单元测试：长宽比、蔓延速率、椭圆几何、
面积公式与情景参考库。断言面向公开锚点区间与单调性/几何守恒关系（椭圆焦点
几何、速率随驱动因子的单调性），不用玄学容差。
"""

from __future__ import annotations

import math

import pytest

from app.services import nuclear_effects as ne
from app.services import wildfire_effects as we


# ── 长宽比 length_to_breadth_ratio ────────────────────────────────────────────

def test_lb_calm_wind_is_circular():
    """无风时火场无方向性，长宽比应约等于 1（圆形）。"""
    assert we.length_to_breadth_ratio(0.0) == pytest.approx(1.0, abs=1e-9)


def test_lb_moderate_wind_in_reference_range():
    """20 km/h 中等风：公开经验关系给出的长宽比量级在 2~4。"""
    assert 2.0 <= we.length_to_breadth_ratio(20.0) <= 4.0


def test_lb_storm_wind_in_reference_range():
    """50 km/h 大风/风暴级：长宽比量级在 6~12（火场明显狭长）。"""
    assert 6.0 <= we.length_to_breadth_ratio(50.0) <= 12.0


def test_lb_monotonically_increases_with_wind():
    winds = [0.0, 2.0, 5.0, 10.0, 15.0, 20.0, 25.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0]
    lbs = [we.length_to_breadth_ratio(v) for v in winds]
    for lo, hi in zip(lbs, lbs[1:]):
        assert hi > lo, "长宽比必须随风速单调递增"


def test_lb_capped_at_reasonable_maximum():
    """极端风况下形状不会无限狭长：上限钳制在 20。"""
    assert we.length_to_breadth_ratio(200.0) <= 20.0
    assert we.length_to_breadth_ratio(200.0) == we.length_to_breadth_ratio(1_000_000.0)


def test_lb_negative_wind_treated_as_calm():
    assert we.length_to_breadth_ratio(-5.0) == pytest.approx(1.0)


# ── 头部蔓延速率 head_spread_rate_mh ─────────────────────────────────────────

def test_head_rate_calm_moderate_moisture_is_walking_pace():
    """无风、中等含水率(10%)：头部速率在步行速度量级 50~200 m/h。"""
    r = we.head_spread_rate_mh(0.0, 10.0)
    assert 50.0 <= r <= 200.0


def test_head_rate_30kmh_wind_significantly_faster():
    """30 km/h 风、含水率 10%：量级提升到 500~2000 m/h。"""
    r = we.head_spread_rate_mh(30.0, 10.0)
    assert 500.0 <= r <= 2000.0


def test_head_rate_monotonically_increases_with_wind():
    rs = [we.head_spread_rate_mh(v, 10.0) for v in (0.0, 5.0, 10.0, 20.0, 30.0, 50.0)]
    assert all(b > a for a, b in zip(rs, rs[1:]))


def test_head_rate_wetter_fuel_spreads_slower():
    """同样风速下，湿燃料（25%）必须比干燃料（10%）蔓延得慢。"""
    dry = we.head_spread_rate_mh(30.0, 10.0)
    wet = we.head_spread_rate_mh(30.0, 25.0)
    assert wet < dry


def test_head_rate_decreases_monotonically_with_moisture():
    rs = [we.head_spread_rate_mh(20.0, m) for m in (5.0, 10.0, 15.0, 20.0, 25.0)]
    assert all(b < a for a, b in zip(rs, rs[1:]))


def test_head_rate_above_extinction_moisture_nearly_stops():
    """含水率 ≥30% 接近不可燃（森林防火常见量级共识），速率应显著趋近很小的值。"""
    dry = we.head_spread_rate_mh(30.0, 10.0)
    damp = we.head_spread_rate_mh(30.0, 30.0)
    soaked = we.head_spread_rate_mh(30.0, 45.0)
    assert damp < 0.05 * dry
    assert soaked < 0.05 * dry
    assert damp >= 0.0 and soaked >= 0.0


# ── 后部（逆风）蔓延速率 backing_spread_rate_mh ──────────────────────────────

def test_backing_never_exceeds_head():
    for lb in (1.0, 1.5, 2.0, 3.0, 5.0, 8.0, 12.0, 20.0):
        assert we.backing_spread_rate_mh(1000.0, lb) <= 1000.0 + 1e-9


def test_backing_equals_head_when_circular():
    """长宽比 ≤1（近似圆形）时无明显方向性，逆风速率应约等于顺风速率。"""
    assert we.backing_spread_rate_mh(800.0, 1.0) == pytest.approx(800.0)
    assert we.backing_spread_rate_mh(800.0, 0.5) == pytest.approx(800.0)


def test_backing_matches_prescribed_ellipse_focus_relation():
    """标准椭圆焦点几何关系：backing = head·(LB - sqrt(LB²-1)) / LB。"""
    lb = 4.0
    expected = 1200.0 * (lb - math.sqrt(lb * lb - 1.0)) / lb
    assert we.backing_spread_rate_mh(1200.0, lb) == pytest.approx(expected)


def test_backing_fraction_shrinks_as_lb_grows():
    """风越大（LB 越大），逆风方向相对顺风方向蔓延得越慢。"""
    fracs = [we.backing_spread_rate_mh(1000.0, lb) / 1000.0
             for lb in (1.5, 2.0, 3.0, 5.0, 8.0, 12.0)]
    assert all(b < a for a, b in zip(fracs, fracs[1:]))


# ── 侧翼蔓延速率 flank_spread_rate_mh ────────────────────────────────────────

def test_flank_is_mean_of_head_and_backing():
    assert we.flank_spread_rate_mh(1000.0, 40.0) == pytest.approx(520.0)
    assert we.flank_spread_rate_mh(600.0, 600.0) == pytest.approx(600.0)


# ── 椭圆几何参数 fire_ellipse_params ─────────────────────────────────────────

def test_fire_ellipse_params_focus_geometry():
    """起火点是焦点：长半轴 = (头+尾)/2，焦点偏移 = (头-尾)/2，短半轴 = 侧翼距离。"""
    p = we.fire_ellipse_params(1000.0, 20.0, 510.0, hours=6.0)
    assert p["head_km"] == pytest.approx(6.0)
    assert p["backing_km"] == pytest.approx(0.12)
    assert p["semi_major_km"] == pytest.approx((6.0 + 0.12) / 2.0)
    assert p["focal_offset_km"] == pytest.approx((6.0 - 0.12) / 2.0)
    assert p["semi_minor_km"] == pytest.approx(3.06)


def test_fire_ellipse_params_rejects_nonpositive_hours():
    with pytest.raises(ValueError):
        we.fire_ellipse_params(1000.0, 20.0, 510.0, hours=0.0)
    with pytest.raises(ValueError):
        we.fire_ellipse_params(1000.0, 20.0, 510.0, hours=-3.0)


# ── 火场椭圆多边形 fire_ellipse_polygon ──────────────────────────────────────

def _dist_from_ignition(lat: float, lon: float, pt: list[float]) -> float:
    return ne.haversine_km(lat, lon, pt[1], pt[0])


def test_fire_ellipse_closed_ring_with_steps_plus_one_vertices():
    ring = we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                   hours=6.0, steps=72)
    assert len(ring) == 73, "steps 个采样点 + 首尾闭合"
    assert ring[0] == ring[-1], "GeoJSON 外环必须闭合"


def test_fire_ellipse_more_steps_more_vertices():
    small = we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                    hours=6.0, steps=36)
    big = we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                  hours=6.0, steps=144)
    assert len(big) > len(small)


def test_ignition_point_sits_inside_ellipse():
    """起火点（焦点）必须在椭圆内部：到椭圆中心的距离 < 长半轴。"""
    lat, lon, bearing = 0.0, 0.0, 90.0
    head, back, flank, hours = 1000.0, 20.0, 510.0, 6.0
    p = we.fire_ellipse_params(head, back, flank, hours)
    clat, clon = ne.destination_point(lat, lon, bearing, p["focal_offset_km"])
    d = ne.haversine_km(lat, lon, clat, clon)
    assert d == pytest.approx(p["focal_offset_km"], rel=0.01)
    assert d < p["semi_major_km"], "起火点到椭圆中心的距离必须小于长半轴"


def test_downwind_edge_farther_from_ignition_than_upwind_edge():
    """火头（下风侧）边界点必须比火尾（逆风侧）边界点离起火点更远：
    环上 t=0 的点是火头顶点（距起火点 head·hours），t=π 的点是火尾顶点
    （距起火点 backing·hours）。"""
    ring = we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                   hours=6.0, steps=72)
    d_head = _dist_from_ignition(0.0, 0.0, ring[0])
    d_tail = _dist_from_ignition(0.0, 0.0, ring[36])
    assert d_head == pytest.approx(6.0, rel=0.05)
    assert d_tail == pytest.approx(0.12, rel=0.05)
    assert d_head > d_tail


def test_head_vertex_points_downwind():
    """下风方位角 90°（向东）：火头顶点应在起火点正东方向，纬度基本持平。"""
    ring = we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                   hours=6.0, steps=72)
    assert ring[0][0] > 0.0, "火头必须落在下风侧（东）"
    assert abs(ring[0][1]) < 0.01


def _ring_area_deg2(ring: list[list[float]]) -> float:
    """鞋带公式求环在经纬度平面上的面积（仅用于同一地点的相对比较）。"""
    area = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        area += x1 * y2 - x2 * y1
    return abs(area) / 2.0


def test_longer_hours_larger_polygon():
    """时间越长，整个椭圆面积越大（速率恒定，火场持续扩张）。"""
    a1 = _ring_area_deg2(we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                                 hours=2.0, steps=72))
    a2 = _ring_area_deg2(we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                                 hours=6.0, steps=72))
    a3 = _ring_area_deg2(we.fire_ellipse_polygon(0.0, 0.0, 90.0, 1000.0, 20.0, 510.0,
                                                 hours=12.0, steps=72))
    assert a1 < a2 < a3


# ── 燃烧面积 ellipse_area_km2 ────────────────────────────────────────────────

def test_ellipse_area_formula():
    """π·a·b，a = (头+尾)/2，b = 侧翼距离。"""
    assert we.ellipse_area_km2(2.0, 1.0, 0.5) == pytest.approx(math.pi * 1.5 * 0.5)


def test_ellipse_area_positive_and_monotonic_in_each_argument():
    base = we.ellipse_area_km2(2.0, 1.0, 0.5)
    assert base > 0.0
    assert we.ellipse_area_km2(3.0, 1.0, 0.5) > base
    assert we.ellipse_area_km2(2.0, 2.0, 0.5) > base
    assert we.ellipse_area_km2(2.0, 1.0, 1.0) > base


# ── 椭圆内点近似判定 point_in_fire_ellipse ───────────────────────────────────

def test_point_in_ellipse_center_is_inside():
    assert we.point_in_fire_ellipse(0.0, 0.0, 0.0, 0.0, 90.0, 5.0, 2.0)


def test_point_in_ellipse_along_major_axis():
    """长轴朝东（bearing=90）：东约 4km 在椭圆内，东约 6km 在椭圆外。"""
    assert we.point_in_fire_ellipse(0.0, 0.036, 0.0, 0.0, 90.0, 5.0, 2.0)
    assert not we.point_in_fire_ellipse(0.0, 0.054, 0.0, 0.0, 90.0, 5.0, 2.0)


def test_point_in_ellipse_along_minor_axis():
    """短轴（南北向）半长 2km：北约 1.5km 在内，约 3km 在外。"""
    assert we.point_in_fire_ellipse(0.0135, 0.0, 0.0, 0.0, 90.0, 5.0, 2.0)
    assert not we.point_in_fire_ellipse(0.027, 0.0, 0.0, 0.0, 90.0, 5.0, 2.0)


def test_point_in_ellipse_degenerate_axes_rejects_everything():
    assert not we.point_in_fire_ellipse(0.0, 0.0, 0.0, 0.0, 90.0, 0.0, 2.0)
    assert not we.point_in_fire_ellipse(0.0, 0.0, 0.0, 0.0, 90.0, 5.0, 0.0)


# ── 情景参考库与免责声明 ──────────────────────────────────────────────────────

def test_scenarios_library_shape():
    assert 6 <= len(we.WILDFIRE_SCENARIOS) <= 8
    ids: set[str] = set()
    for s in we.WILDFIRE_SCENARIOS:
        assert s["id"] and s["id"] not in ids, "情景 id 必须唯一"
        ids.add(s["id"])
        assert s["name"]
        assert 0.0 < s["fuel_moisture_pct"] <= 35.0, "含水率应在可燃物常见量级内"
        assert s["note"] and s["source"]


def test_disclaimer_states_simplified_model_limits():
    assert "Alexander" in we.DISCLAIMER
    assert "不是火险预报或消防调度依据" in we.DISCLAIMER
