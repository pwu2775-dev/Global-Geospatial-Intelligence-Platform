"""小行星撞击推演测试：纯计算层全量单测 + API 层参数校验与参考库。

API 层正常路径需要气象/Overpass 网络（与核打击推演同链路，已有手动验收），
这里锚定历史事件的物理量级——模型输出必须与公开观测同量级，跑偏即回归。
"""

from __future__ import annotations

import math

import pytest

from app.api.v1 import asteroid_simulation as asim
from app.services import asteroid_effects as ae
from app.services import nuclear_effects as ne


# ══ 动能与当量 ═══════════════════════════════════════════════════════════════

def test_kinetic_energy_tunguska_scale():
    # 通古斯 60 m 石质 15 km/s ≈ 3~30 Mt（公开估计区间取中段）
    _, _, yield_kt = ae.kinetic_energy(60, 15, 3000)
    assert 1.0 < yield_kt / 1000.0 < 30.0   # 1~30 Mt（yield_kt→Mt）
    # 车里雅宾斯克 20 m ≈ 440 kt（公开观测）
    _, _, y2 = ae.kinetic_energy(20, 19, 3300)
    assert 100 < y2 < 2000


def test_kinetic_energy_rejects_nonpositive():
    with pytest.raises(ValueError):
        ae.kinetic_energy(0, 15, 3000)


# ══ 空爆判定 ═════════════════════════════════════════════════════════════════

def test_airburst_matches_history():
    # 通古斯(60m 石质)空爆、车里雅宾斯克(20m)空爆、巴林杰(50m 铁质)成坑
    assert ae.is_airburst(60, 3000) is True
    assert ae.is_airburst(20, 3300) is True
    assert ae.is_airburst(50, 7800) is False    # 铁质不受 150 m 限制
    assert ae.is_airburst(500, 3000) is False   # 大石质到达地面


def test_burst_height_order_of_magnitude():
    # 车里雅宾斯克实测 ~30 km、通古斯估计 ~5-10 km——须在同一量级
    assert 20_000 < ae.burst_height_m(20) < 45_000
    assert 5_000 < ae.burst_height_m(60) < 25_000
    assert ae.burst_height_m(60) < ae.burst_height_m(20)   # 越大钻得越深


# ══ 成坑（Collins 标度律锚定历史事件）═══════════════════════════════════════

def test_barringer_crater_scale():
    # 巴林杰：50 m 铁质 12.8 km/s → 实测终坑直径 1.19 km，模型须同量级（0.5~3 km）
    c = ae.final_crater(50, 12.8, 7800, 45)
    assert 500 < c["diameter_m"] < 3000
    assert c["depth_m"] == pytest.approx(c["diameter_m"] * 0.2)
    assert c["depth_m"] < c["diameter_m"]


def test_crater_scales_with_diameter_and_angle():
    d1 = ae.transient_crater_diameter_m(100, 19, 3000, 45)
    d2 = ae.transient_crater_diameter_m(200, 19, 3000, 45)
    assert d2 > d1
    # 斜射入射成坑更小（sinθ^(1/3)）
    assert ae.transient_crater_diameter_m(100, 19, 3000, 30) < d1


def test_ejecta_rings_monotonic():
    rings = ae.ejecta_thickness_rings_km(1000)
    assert [r["thickness_m"] for r in rings] == [10.0, 1.0, 0.1]
    radii = [r["radius_km"] for r in rings]
    assert radii == sorted(radii)                      # 越薄越远
    assert all(r >= 2.0 for r in radii)                # 有效范围 r > 2·D_tc


def test_tsunami_rings_clamped():
    rings = ae.tsunami_rings_km(50000)                 # 希克苏鲁伯级
    for r in rings:
        assert r["radius_km"] <= 3000.0                # 钳制 3000 km


# ══ 地震震级 ═════════════════════════════════════════════════════════════════

def test_seismic_magnitude_anchored():
    # 希克苏鲁伯 E≈4e23 J → Mw≈9.9；车里雅宾斯克 E≈2e15 J → Mw≈4.3
    _, e_big, _ = ae.kinetic_energy(10000, 20, 3000)
    assert 9.0 < ae.seismic_magnitude(e_big) < 10.5
    _, e_small, _ = ae.kinetic_energy(20, 19, 3300)
    assert 3.5 < ae.seismic_magnitude(e_small) < 5.5


# ══ 进入轨迹 ═════════════════════════════════════════════════════════════════

def test_entry_trajectory_geometry():
    pts = ae.entry_trajectory(35.0, 139.0, 0.0, "surface", 0.0)
    assert len(pts) == len(ae._TRAJECTORY_SAMPLES)
    assert pts[-1][2] == 0.0                            # 落点贴地
    assert pts[0][2] == ae._TRAJECTORY_START_ALT_M      # 进界高度
    # 来向方位角 0 = 从正北飞来：上游点应在撞击点以北（lat 更大）
    assert pts[0][1] > 35.0
    # 空爆轨迹终点高度 = 爆高
    pts_air = ae.entry_trajectory(35.0, 139.0, 90.0, "air", 30000.0)
    assert pts_air[-1][2] == 30000.0
    # 高度单调递减
    heights = [p[2] for p in pts]
    assert heights == sorted(heights, reverse=True)


# ══ 钳制与说明 ═══════════════════════════════════════════════════════════════

def test_clamp_ring_and_notes():
    assert ae.clamp_ring_km(500.0) == 500.0
    assert ae.clamp_ring_km(50000.0) == ae._MAX_RING_KM
    notes = ae.build_notes(7.5e10, "surface", True, True, False)
    assert any("钳制" in n for n in notes)
    assert any("海洋" in n for n in notes)


# ══ 复用核爆模型的一致性 ═════════════════════════════════════════════════════

def test_nuclear_scaling_compatible():
    # 同当量同爆型下，小行星模块的冲击波半径必须与核爆模块一致（复用而非重写）
    yield_kt = ae.kinetic_energy(60, 15, 3000)[2]
    assert ae.overpressure_radius_km(yield_kt, 5, "air") == \
        ne.overpressure_radius_km(yield_kt, 5, "air")


# ══ 撞击尘羽（航空影响）══════════════════════════════════════════════════════

def test_dust_plume_contours():
    contours = ae.dust_plume_contours(9122.9, 24, 270)   # 通古斯量级
    assert [c.concentration for c in contours] == [4.0, 2.0, 0.2]
    lengths = [c.length_km for c in contours]
    assert lengths == sorted(lengths)                    # 浓度越高羽流越短（近）
    assert all(c.bearing_deg == 90.0 for c in contours)  # 西风(270)→羽流指向东(90)
    # 小当量空爆不形成显著尘羽
    assert ae.dust_plume_contours(20, 24, 270) == []
    assert ae.dust_plume_contours(99, 24, 270) == []
    assert ae.dust_plume_contours(100, 24, 270)          # 阈值含边界


def test_point_in_ring_and_aviation_status():
    ring = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0], [0.0, 0.0]]
    assert ae.point_in_ring(0.5, 0.5, ring) is True
    assert ae.point_in_ring(1.5, 0.5, ring) is False
    dust = [(4.0, ring)]
    # 冲击波毁伤优先于尘羽
    assert "摧毁" in ae.aviation_zone_status(0.5, 0.5, 0.5, [(20, 1.0)], dust)
    # 尘羽高/低浓度区分级
    assert "高浓度" in ae.aviation_zone_status(50, 0.5, 0.5, [(1, 0.1)], dust)
    assert "高浓度" in ae.aircraft_zone_status(50, 0.5, 0.5, [(1, 0.1)], dust)
    # 区外正常
    assert ae.aviation_zone_status(50, 5.0, 5.0, [(1, 0.1)], dust) == "正常"
    assert ae.aircraft_zone_status(50, 5.0, 5.0, [(1, 0.1)], dust) == "正常"


# ══ API 层 ═══════════════════════════════════════════════════════════════════

@pytest.fixture(autouse=True)
def clear_cache():
    asim._cache.clear()
    yield
    asim._cache.clear()


async def test_simulate_rejects_unknown_catalog_id():
    result = await asim.simulate(lat=0.0, lon=0.0, asteroid_id="nope")
    assert result.status_code == 400


async def test_catalog_contains_anchored_events():
    payload = asim.catalog()
    ids = {c["id"] for c in payload["catalog"]}
    assert {"chelyabinsk", "tunguska", "barringer", "chicxulub"} <= ids
    assert len(payload["density_presets"]) == 3


# ══ 船舶毁伤（AIS 联动）═════════════════════════════════════════════════════

def test_vessel_zone_status_overpressure_first():
    # 冲击波优先于海啸/尘羽
    assert "严重毁损" in ae.vessel_zone_status(20, 113.0, 21.9,
        [(10, 30)], [(1.0, 200)], [(4.0, [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]])])
    assert "摧毁" in ae.vessel_zone_status(5, 113.0, 21.9, [(20, 30)], [], [])


def test_vessel_zone_status_tsunami_and_dust():
    # 海啸波幅 ≥0.5 m 即威胁；<0.5 m 不构成
    s = ae.vessel_zone_status(300, 113.0, 21.9, [], [(0.8, 500)], [])
    assert "海啸波威胁" in s
    assert ae.vessel_zone_status(300, 113.0, 21.9, [], [(0.3, 500)], []) == "正常"
    # 尘羽只在没有冲击波与海啸时生效
    dust = [(2.0, [[113.0, 21.9], [113.1, 21.9], [113.1, 22.0], [113.0, 22.0], [113.0, 21.9]])]
    assert "尘羽影响区" in ae.vessel_zone_status(400, 113.05, 21.95, [], [], dust)


def test_vessel_zone_status_normal():
    assert ae.vessel_zone_status(900, 113.0, 21.9, [], [(0.8, 500)], []) == "正常"
