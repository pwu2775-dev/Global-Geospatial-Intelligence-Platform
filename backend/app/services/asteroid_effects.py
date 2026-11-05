"""小行星撞击推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**（全部为公开发表的效应标度律与简化模型）：
- 动能/当量换算：1 kt TNT = 4.184e12 J。
- 空爆判定与爆高：Collins/Melosh/Marcus *Earth Impact Effects Program* 的
  公开结论量级——石质/冰质小天体直径小于约 150 m 时在大气中解体空爆
  （通古斯 ~60 m、车里雅宾斯克 ~20 m 均为空爆），铁质因强度高可以到达地面
  （巴林杰陨石坑 50 m 铁质成坑）。爆高用经验式 h ≈ 1e6/(d+10) 米
  （车里雅宾斯克 20 m → 33 km、通古斯 60 m → 14 km，与观测同量级）。
- 成坑：Collins et al. (2005) 撞击坑 pi 标度律的瞬态坑公式
  D_tc = 1.161·(ρi/ρt)^(1/3)·L^0.78·v^0.44·g^-0.22·sinθ^(1/3)，
  终坑按简单坑 1.25×瞬态坑近似（复杂坑坍塌增益未建模，大型撞击会低估）。
- 冲击波/热辐射/火球：**复用核爆标度律**（Glasstone & Dolan，见
  nuclear_effects.py）——把撞击动能换算成 TNT 当量后按立方根/0.4 次幂律
  缩放。这是撞击效应文献（如 Earth Impact Effects Program 本身）也在用的
  近似，但 G&D 公开数据止于兆吨级，超大规模撞击（如希克苏鲁伯，约 7e13 kt）
  是**远超适用范围的极端外推**，只能看量级，结果会钳制在 1000 km 并标注。
- 喷出物厚度：连续喷出物毯近似 t(r) ≈ 0.4·D_tc·(r/D_tc)^-3（r > 2·D_tc 有效）。
- 撞击海啸：初始波幅 ≈ 0.13·D_tc，深水振幅衰减 A(r) ∝ r^-0.75 的量级近似，
  **未建模海沟/大陆架地形与爬高**，只给两个阈值（5 m / 1 m）的影响半径。
- 地震震级：Mw = 0.67·log10(E_J) − 5.87（撞击地震学常用震级-能量关系）。
- 暴露人口/伤亡：复用 nuclear_effects 的面积交叠分摊模型与 OTA 伤亡率表。

**这是量级估算，不是精确预测。** 真实后果强烈依赖撞击角度、目标岩性、
海洋深度、大气剥离与全球气候效应（撞击冬天不在本模型范围内）。
模块内量纲：直径 m、速度 km/s、密度 kg/m³、角度 degree、能量 J、当量 kt、
距离 km、震级 Mw。
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from app.services.nuclear_effects import (
    circle_polygon,
    destination_point,
    estimate_casualties,
    fireball_radius_km,
    overpressure_radius_km,
    thermal_radius_km,
    classify_damage,
    infrastructure_outage_summary,
)

DISCLAIMER = (
    "本推演把撞击动能换算为 TNT 当量后套用公开核爆效应标度律，并按 Collins 等 "
    "(2005) 撞击坑标度律估算成坑；兆吨级以上属远超核标度律适用范围的外推，"
    "仅作量级示意（半径已钳制）。撞击冬天等全球气候效应、海洋深度与爬高、"
    "目标岩性差异均未建模。结果是量级参考，不是精确预测。"
)

KT_TO_J = 4.184e12
_EARTH_G = 9.81
_TARGET_DENSITY = 2500.0          # 地壳岩石平均密度 kg/m³（简化，未按落点区分）
_AIRBURST_MAX_DIAMETER_M = 150.0  # 石/冰质小天体在此直径以下空爆（铁质除外）
_IRON_DENSITY = 7000.0            # 高于此密度视为铁质，可到达地面
_MAX_RING_KM = 1000.0             # 核标度律外推钳制半径


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


# ══ 动能与当量 ═══════════════════════════════════════════════════════════════

def kinetic_energy(diameter_m: float, velocity_km_s: float,
                   density_kg_m3: float) -> tuple[float, float, float]:
    """返回 (质量 kg, 动能 J, TNT 当量 kt)。"""
    if diameter_m <= 0 or velocity_km_s <= 0 or density_kg_m3 <= 0:
        raise ValueError("直径/速度/密度都必须为正数")
    radius = diameter_m / 2.0
    mass = 4.0 / 3.0 * math.pi * radius ** 3 * density_kg_m3
    energy_j = 0.5 * mass * (velocity_km_s * 1000.0) ** 2
    return mass, energy_j, energy_j / KT_TO_J


# ══ 空爆判定与爆高 ═══════════════════════════════════════════════════════════

def is_airburst(diameter_m: float, density_kg_m3: float) -> bool:
    """石/冰质且直径小于约 150 m 时在大气中解体空爆；铁质强度高，可到达地面。"""
    if density_kg_m3 >= _IRON_DENSITY:
        return False
    return diameter_m < _AIRBURST_MAX_DIAMETER_M


def burst_height_m(diameter_m: float) -> float:
    """经验爆高：h ≈ 1e6/(d+10) 米。小天体在更高处解体（能量低、动压积累慢），
    大天体钻得更深。与车里雅宾斯克(20m→33km)/通古斯(60m→14km) 观测同量级。"""
    return _clamp(1_000_000.0 / (diameter_m + 10.0), 2_000.0, 45_000.0)


# ══ 成坑（Collins et al. 2005 pi 标度律）═════════════════════════════════════

def transient_crater_diameter_m(diameter_m: float, velocity_km_s: float,
                                density_kg_m3: float, angle_deg: float) -> float:
    """瞬态坑直径（米）。垂直入射等价角度取 sinθ^(1/3)。"""
    if angle_deg <= 0:
        raise ValueError("撞击角必须大于 0")
    ratio = (density_kg_m3 / _TARGET_DENSITY) ** (1.0 / 3.0)
    v = velocity_km_s * 1000.0
    d = (1.161 * ratio
         * diameter_m ** 0.78
         * v ** 0.44
         * _EARTH_G ** -0.22
         * math.sin(math.radians(angle_deg)) ** (1.0 / 3.0))
    return d


def final_crater(diameter_m: float, velocity_km_s: float,
                 density_kg_m3: float, angle_deg: float) -> dict[str, float]:
    """终坑直径/深度。简单坑 ≈ 1.25×瞬态坑、深径比 ≈ 0.2（复杂坑坍塌使深径比
    从 1/3 降到约 1/5，这里取 0.2 作为折中近似）；空爆不成坑。"""
    d_tc = transient_crater_diameter_m(diameter_m, velocity_km_s, density_kg_m3, angle_deg)
    final_d = 1.25 * d_tc
    return {"diameter_m": final_d, "depth_m": 0.2 * final_d}


# ══ 喷出物与撞击海啸 ═════════════════════════════════════════════════════════

def ejecta_thickness_rings_km(d_tc_m: float,
                              thresholds_m: tuple[float, ...] = (10.0, 1.0, 0.1)) -> list[dict[str, float]]:
    """连续喷出物毯等厚线半径：t(r) ≈ 0.4·D_tc·(r/D_tc)^-3 → r = D_tc·(0.4·D_tc/t)^(1/3)。
    有效范围 r > 2·D_tc，更近处直接钳制在 2·D_tc（近坑喷出物混合了坑内物质，
    简化式本就不适用）。返回按 t 降序（r 升序）的 [{"thickness_m", "radius_km"}]。"""
    out = []
    for t in thresholds_m:
        r_m = d_tc_m * (0.4 * d_tc_m / t) ** (1.0 / 3.0)
        r_m = max(r_m, 2.0 * d_tc_m)
        out.append({"thickness_m": t, "radius_km": r_m / 1000.0})
    return out


def tsunami_rings_km(d_tc_m: float,
                     thresholds_m: tuple[float, ...] = (5.0, 1.0)) -> list[dict[str, float]]:
    """撞击海啸波幅阈值半径：A(r) = 0.13·D_tc·(r/D_tc)^-0.75 → r = D_tc·(0.13·D_tc/t)^{4/3}。
    钳制在 [2·D_tc, 3000 km]。返回按 t 降序（r 升序）。"""
    out = []
    for t in thresholds_m:
        r_m = d_tc_m * (0.13 * d_tc_m / t) ** (4.0 / 3.0)
        r_m = _clamp(r_m, 2.0 * d_tc_m, 3_000_000.0)
        out.append({"amplitude_m": t, "radius_km": r_m / 1000.0})
    return out


# ══ 撞击地震 ═════════════════════════════════════════════════════════════════

def seismic_magnitude(energy_j: float) -> float:
    """撞击激发地震的矩震级 Mw = 0.67·log10(E_J) − 5.87（撞击地震学常用关系，
    希克苏鲁伯 E≈4e23 J → Mw≈9.9、车里雅宾斯克 E≈2e15 J → Mw≈4.3，与观测同量级）。"""
    if energy_j <= 0:
        raise ValueError("能量必须为正数")
    return 0.67 * math.log10(energy_j) - 5.87


# ══ 进入轨迹（三维可视化用）══════════════════════════════════════════════════

#: 进入轨迹取样点：从进界(约 100 km 高)沿来向反推的地面距离(km)与高度比例。
_TRAJECTORY_SAMPLES: tuple[tuple[float, float], ...] = (
    (600.0, 1.00), (400.0, 0.86), (250.0, 0.70), (150.0, 0.52),
    (80.0, 0.34), (40.0, 0.18), (15.0, 0.07), (5.0, 0.02), (0.0, 0.0),
)
_TRAJECTORY_START_ALT_M = 100_000.0   # 进界高度（大气上界近似）


def entry_trajectory(lat: float, lon: float, approach_azimuth_deg: float,
                     burst: str, burst_h_m: float) -> list[list[float]]:
    """进入轨迹的三维折线（[lon, lat, 高度m]），从进界到撞击点/空爆点。

    **直线进入近似**：真实进入轨迹受重力与气动减速影响是弯曲的，且小天体
    空爆后残骸散布，不沿单一路径——这里给的是可视化用的来向示意，不是弹道
    学解。azimuth 是天体飞来的地面方位角（0=从正北方向飞来），轨迹从
    该方位的上游高处指向撞击点。
    """
    points: list[list[float]] = []
    for range_km, frac in _TRAJECTORY_SAMPLES:
        # 上游方向 = 来向方位角本身（azimuth 指向天体飞来的方向）
        plat, plon = destination_point(lat, lon, approach_azimuth_deg % 360.0, range_km)
        height = _TRAJECTORY_START_ALT_M * frac
        if range_km == 0.0:
            height = burst_h_m if burst == "air" else 0.0
        points.append([plon, plat, round(height, 1)])
    return points


# ══ 撞击尘羽（航空影响）══════════════════════════════════════════════════════

# 撞击抛起的细颗粒物随平流层/对流层风扩散，对航空的威胁与火山灰同类
# （火山灰在涡轮发动机内熔化沉积，FAA/CAA/EASA 的浓度分级是公开标准：
#  可见浓度约 4 mg/m³、中等约 2 mg/m³、低污染约 0.2 mg/m³）。
# 尘羽几何借用 G&D 沉降羽流的"顺风长 × 最大宽度"形态，按当量与风速缩放
# ——锚点是量级参考：皮纳图博(1991)级别的大喷发使数百公里内机场关闭数日，
# 大型撞击的喷出物量远大于此，这里只做保守量级示意，不是 VAAC 火山灰预报。
_DUST_ANCHORS: tuple[tuple[float, float, float, str], ...] = (
    # (浓度 mg/m³, 顺风长 km, 最大宽 km, 航空影响说明)——参考 1 Mt 触地、24 km/h 风
    (4.0, 120.0, 22.0, "高浓度尘羽——发动机吸入熔损风险，禁飞"),
    (2.0, 260.0, 42.0, "中等浓度——空域关闭，机场停运"),
    (0.2, 560.0, 76.0, "低浓度——能见度下降与发动机磨损，进近/离场受限"),
)
_DUST_ANCHOR_YIELD_KT = 1000.0
_DUST_MIN_YIELD_KT = 100.0    # 低于此当量不形成显著的区域性航空尘羽
_MIN_DUST_WIND_KMH = 5.0


@dataclass(frozen=True)
class DustContour:
    """一条尘羽浓度等值线的下风向羽流参数。"""
    concentration: float   # mg/m³
    length_km: float       # 顺风长度
    width_km: float        # 最大宽度
    bearing_deg: float     # 下风方位角（羽流指向）
    label: str


def dust_plume_contours(yield_kt: float, wind_speed_kmh: float,
                        wind_from_deg: float) -> list[DustContour]:
    """撞击尘羽的浓度等值线（下风向羽流）。仅触地撞击且当量 ≥100 kt 才显著；
    空爆的尘/烟主要来自地面火暴，范围小一个量级以上，本模型不单独给出。
    """
    if yield_kt < _DUST_MIN_YIELD_KT:
        return []
    y_scale = (yield_kt / _DUST_ANCHOR_YIELD_KT) ** 0.45
    v = max(wind_speed_kmh, _MIN_DUST_WIND_KMH)
    v_scale = (v / 24.0) ** 0.6
    downwind = (wind_from_deg + 180.0) % 360.0
    return [
        DustContour(
            concentration=c, length_km=length * y_scale * v_scale,
            width_km=width * y_scale, bearing_deg=downwind, label=label,
        )
        for c, length, width, label in _DUST_ANCHORS
    ]


def point_in_ring(lon: float, lat: float, ring: list[list[float]]) -> bool:
    """射线法判定点是否在闭合环内（ring 为 [lon, lat] 序列，首尾可闭合）。"""
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat):
            x_cross = (xj - xi) * (lat - yi) / (yj - yi) + xi
            if lon < x_cross:
                inside = not inside
        j = i
    return inside


#: 机场/航空器运行状态分级（按冲击波毁伤优先、尘羽浓度次之）
AVIATION_STATUS_BY_PSI: dict[int, str] = {
    20: "摧毁——机场不可用",
    10: "严重受损——长期关闭",
    5: "中度受损——跑道/导航设施需全面检查",
    3: "轻度受损——跑道检查后可有限恢复",
    1: "建筑玻璃破损——基本可运行",
}

#: 在空航空器的冲击波档位措辞（与机场不同：航空器还能机动，但结构性损毁致命）
AIRCRAFT_STATUS_BY_PSI: dict[int, str] = {
    20: "冲击波 20 psi 区——结构解体，几乎无生还",
    10: "冲击波 10 psi 区——结构严重受损，大概率失事",
    5: "冲击波 5 psi 区——难以保持可控飞行",
    3: "冲击波 3 psi 区——剧烈颠簸与结构应力，紧急脱离",
    1: "冲击波 1 psi 区——玻璃破损风险，建议立即脱离",
}


def aviation_zone_status(distance_km: float, lon: float, lat: float,
                         op_rings: list[tuple[int, float]],
                         dust_rings: list[tuple[float, list[list[float]]]]) -> str:
    """机场/航空器运行状态：冲击波毁伤优先，其次尘羽浓度区，再否则正常。"""
    for psi, radius_km in sorted(op_rings, key=lambda r: -r[0]):
        if distance_km <= radius_km:
            return AVIATION_STATUS_BY_PSI.get(psi, "受影响")
    for concentration, ring in dust_rings:
        if point_in_ring(lon, lat, ring):
            label = next((c for c, _, _, _ in _DUST_ANCHORS if c == concentration), None)
            if concentration >= 4.0:
                return "尘羽高浓度区——立即偏离/禁飞"
            if concentration >= 2.0:
                return "尘羽中浓度区——绕避，机场停运"
            return "尘羽低浓度区——能见度/发动机吸入影响，限制运行"
    return "正常"


def aircraft_zone_status(distance_km: float, lon: float, lat: float,
                         op_rings: list[tuple[int, float]],
                         dust_rings: list[tuple[float, list[list[float]]]]) -> str:
    """在空航空器的状态（措辞与机场不同：航空器还能机动规避）。"""
    for psi, radius_km in sorted(op_rings, key=lambda r: -r[0]):
        if distance_km <= radius_km:
            return AIRCRAFT_STATUS_BY_PSI.get(psi, "冲击波影响区")
    for concentration, ring in dust_rings:
        if point_in_ring(lon, lat, ring):
            if concentration >= 4.0:
                return "处于高浓度尘羽——立即偏离并上升至尘羽上界"
            if concentration >= 2.0:
                return "处于尘羽内——向浓度衰减方向偏离"
            return "处于低浓度尘羽——建议绕避"
    return "正常"


# ══ 汇总（复用核爆的暴露/伤亡/设施毁伤模型）═════════════════════════════════

#: 船舶毁伤状态（按冲击波毁伤优先、撞击海啸波幅次之、尘羽最末）
VESSEL_STATUS_BY_PSI: dict[int, str] = {
    20: "摧毁——船体结构解体",
    10: "严重毁损——大概率沉没或失能",
    5: "中度受损——船体破损/机械受损，失去自航能力",
    3: "轻度受损——上层建筑与舾装受损，可拖带",
    1: "舷窗玻璃破碎风险，建议远离",
}


def vessel_zone_status(distance_km: float, lon: float, lat: float,
                       op_rings: list[tuple[int, float]],
                       tsunami_rings: list[tuple[float, float]],
                       dust_rings: list[tuple[float, list[list[float]]]]) -> str:
    """在航/在港船舶的毁伤状态。

    tsunami_rings 为 [(波幅 m, 半径 km), ...]——船舶无法像航空器那样快速规避，
    浅水与港内还会把开阔海的波幅放大 2~3 倍，0.5 m 起即构成威胁。
    """
    for psi, radius_km in sorted(op_rings, key=lambda r: -r[0]):
        if distance_km <= radius_km:
            return VESSEL_STATUS_BY_PSI.get(psi, "冲击波影响区")
    for amplitude_m, radius_km in sorted(tsunami_rings, key=lambda r: -r[0]):
        if distance_km <= radius_km and amplitude_m >= 0.5:
            return (f"海啸波威胁——波幅 ≥{amplitude_m:g} m，浅水/港内会进一步放大，"
                    "建议驶向外海深水规避")
    for concentration, ring in dust_rings:
        if point_in_ring(lon, lat, ring):
            if concentration >= 4.0:
                return "高浓度尘羽下风区——能见度骤降，发动机/进气滤受损风险"
            if concentration >= 2.0:
                return "尘羽影响区——能见度下降，建议调整航向绕避"
            return "低浓度尘羽区——注意能见度与设备清洁"
    return "正常"


def clamp_ring_km(radius_km: float) -> float:
    """核标度律外推钳制：超过 1000 km 的环统一钳到 1000 km 并如实标注。"""
    return min(radius_km, _MAX_RING_KM)


def build_notes(yield_kt: float, burst: str, ocean_impact: bool,
                clamped: bool, airburst: bool) -> list[str]:
    notes: list[str] = []
    if clamped:
        notes.append(
            f"当量约 {yield_kt:.3g} kt，冲击波/热辐射半径已超出核标度律适用范围，"
            f"超过 {_MAX_RING_KM} km 的环已钳制——实际撞击效应由大气剥离与全球性"
            "效应主导（撞击冬天不在本模型范围内），图上半径仅示意。"
        )
    if airburst:
        notes.append(
            "石/冰质小天体在高空解体：无成坑与喷出物，冲击波在空中形成后以柱状"
            "下扫到地面（通古斯即压倒了约 2000 km² 的森林），窗户破碎面积极大。"
        )
    if ocean_impact:
        notes.append(
            "海洋撞击的海啸半径按简化深水衰减估算，未建模水深/大陆架与爬高；"
            "现实里浅海撞击的海啸更强、深海撞击的坑状扰动更弱，差异可达数倍。"
        )
    return notes


__all__ = [
    "DISCLAIMER", "KT_TO_J", "kinetic_energy", "is_airburst", "burst_height_m",
    "transient_crater_diameter_m", "final_crater", "ejecta_thickness_rings_km",
    "tsunami_rings_km", "seismic_magnitude", "entry_trajectory", "clamp_ring_km",
    "build_notes", "circle_polygon", "destination_point", "estimate_casualties",
    "fireball_radius_km", "overpressure_radius_km", "thermal_radius_km",
    "classify_damage", "infrastructure_outage_summary",
    "DustContour", "dust_plume_contours", "point_in_ring",
    "AVIATION_STATUS_BY_PSI", "aviation_zone_status", "aircraft_zone_status",
]
