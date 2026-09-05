"""野火蔓延推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**：风驱动椭圆蔓延简化模型——Van Wagner / Alexander 椭圆火场生长理论
的简化版本（公开教材常见）：火场在风的驱动下呈椭圆形向下风向蔓延，起火点位于
椭圆的一个焦点附近（不是几何中心），风越大椭圆越狭长。头部蔓延速率用经验幂律
近似；后部（逆风）与侧翼速率用椭圆焦点几何的标准关系导出。

**这是量级估算，不是火险预报。** 头部速率为简化幂律近似，真实蔓延速率还强烈
依赖植被类型/坡度/含水率，Rothermel 完整模型需要十余个输入参数，此处做极简
近似：均质中等可燃物假设，未接入实时植被覆盖/含水率/坡度数据。对外展示时
必须保留下方的 DISCLAIMER 免责说明。

模块内量纲约定：风速 km/h、速率 m/h、距离 km、角度 degree（方位角 0=正北顺时针）、
含水率 %（干重基准的常用表达量级）。
"""

from __future__ import annotations

import math
from typing import Any

from app.services.nuclear_effects import destination_point, haversine_km

# 纯文本：前端按原样渲染，不要在这里写 Markdown 标记。
DISCLAIMER = (
    "基于风驱动椭圆蔓延简化模型（Alexander 椭圆火场生长理论的简化实现），"
    "均质中等可燃物假设，未接入实时植被覆盖/含水率/坡度数据，量级参考用，"
    "不是火险预报或消防调度依据"
)


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


def _norm_lon(lon: float) -> float:
    return ((lon + 180.0) % 360.0) - 180.0


# ══ 长宽比 ═══════════════════════════════════════════════════════════════════

# 经验分段关系锚点（风速 km/h → 长宽比）：无风近圆形；20 km/h 中等风约 3 倍；
# 50 km/h 大风/风暴级约 9 倍。锚点区间与公开火行为教材（Alexander 椭圆生长
# 相关文献）给出的常见量级一致，段间线性插值。
_LB_ANCHORS: tuple[tuple[float, float], ...] = (
    (0.0, 1.0),
    (20.0, 3.0),
    (50.0, 9.0),
)
# 极端风况下形状不会无限狭长：钳制上限。
_LB_MAX = 20.0


def length_to_breadth_ratio(wind_speed_kmh: float) -> float:
    """火场椭圆长宽比 LB。风越大越狭长；无风 ≈1（圆形）；上限钳制在 _LB_MAX。

    经验分段关系：在 _LB_ANCHORS 上线性插值，超出末段锚点沿末段斜率外推后
    钳制上限。负风速按静风处理。
    """
    v = max(float(wind_speed_kmh), 0.0)
    anchors = _LB_ANCHORS
    if v <= anchors[0][0]:
        return anchors[0][1]
    for (v0, lb0), (v1, lb1) in zip(anchors, anchors[1:]):
        if v <= v1:
            t = (v - v0) / (v1 - v0)
            return min(lb0 + t * (lb1 - lb0), _LB_MAX)
    (v0, lb0), (v1, lb1) = anchors[-2], anchors[-1]
    return min(lb1 + (v - v1) * (lb1 - lb0) / (v1 - v0), _LB_MAX)


# ══ 头部（顺风）蔓延速率 ═════════════════════════════════════════════════════

# 无风基准头部速率（m/h）：步行速度量级，符合"温和条件下野火蔓延缓慢"的常识。
_HEAD_BASE_MH = 100.0
# 风驱动项：k·v²。k=1.0 使 30 km/h 风下头部速率约 1000 m/h（公开经验量级区间
# 500~2000 m/h 的中段）；强风下增长显著，符合"火头速率可达平静条件下数倍到
# 十几倍"的真实野火行为。
_HEAD_WIND_K = 1.0
_HEAD_WIND_EXP = 2.0

# 含水率阻尼：参考含水率 10%（中等可燃物）时因子为 1；30% 为熄灭含水率量级
# （森林防火中"含水率 30% 以上基本停止蔓延"是常见共识），因子随含水率按 1.5
# 次幂衰减，越过熄灭含水率后钳在一个很小的下限（火仍可蠕变，不归零）。
_MOIST_REF_PCT = 10.0
_MOIST_EXTINCTION_PCT = 30.0
_MOIST_EXP = 1.5
_MOIST_MIN_FACTOR = 0.02
_MOIST_MAX_FACTOR = 1.5   # 比参考含水率更干时允许适度放大，但设上限


def head_spread_rate_mh(wind_speed_kmh: float, fuel_moisture_pct: float = 10.0) -> float:
    """头部（顺风）蔓延速率，单位 m/h。

    简化幂律近似，真实蔓延速率还强烈依赖植被类型/坡度/含水率，Rothermel 完整
    模型需要十余个输入参数，此处做极简近似：风速驱动项（基准速率 + k·v²）乘以
    随含水率增大而衰减的阻尼因子。
    """
    v = max(float(wind_speed_kmh), 0.0)
    m = _clamp(float(fuel_moisture_pct), 0.0, 100.0)
    wind_term = _HEAD_BASE_MH + _HEAD_WIND_K * v ** _HEAD_WIND_EXP
    span = _MOIST_EXTINCTION_PCT - _MOIST_REF_PCT
    # max(...)：含水率越过熄灭量级后底数为 0，避免负数的分数次幂产生 NaN。
    base = max(_MOIST_EXTINCTION_PCT - m, 0.0) / span
    moisture_factor = _clamp(base ** _MOIST_EXP, _MOIST_MIN_FACTOR, _MOIST_MAX_FACTOR)
    return wind_term * moisture_factor


# ══ 后部（逆风）与侧翼蔓延速率 ═══════════════════════════════════════════════

def backing_spread_rate_mh(head_rate_mh: float, lb_ratio: float) -> float:
    """后部（逆风）蔓延速率（m/h）。

    标准椭圆焦点几何关系（长宽比与偏心率的关系）：LB>1 时
        backing = head·(LB - sqrt(LB²-1)) / LB
    该因子 ∈(0,1) 且随 LB 增大而减小——风越大，逆风方向相对顺风方向蔓延得越慢。
    LB≤1（近似圆形）时无明显方向性，backing ≈ head。
    """
    lb = float(lb_ratio)
    if lb <= 1.0:
        return float(head_rate_mh)
    return float(head_rate_mh) * (lb - math.sqrt(lb * lb - 1.0)) / lb


def flank_spread_rate_mh(head_rate_mh: float, backing_rate_mh: float) -> float:
    """侧翼蔓延速率（m/h）——椭圆长半轴/短半轴与头尾速率的标准几何关系：
    flank = (head + backing) / 2。"""
    return (float(head_rate_mh) + float(backing_rate_mh)) / 2.0


# ══ 火场椭圆几何 ═════════════════════════════════════════════════════════════

def fire_ellipse_params(head_rate_mh: float, backing_rate_mh: float,
                        flank_rate_mh: float, hours: float) -> dict[str, float]:
    """把"速率 × 时长"换算成椭圆几何参数（km）。

    起火点是焦点而不是几何中心——这是标准椭圆火场模型的关键几何特征：
    - 火头距起火点 head_km = head_rate·hours，火尾距起火点 backing_km（逆风方向）
    - 长轴总长 = head_km + backing_km，长半轴 a = (head+back)/2
    - 焦点偏移 focal_offset = (head-back)/2：椭圆中心在起火点沿下风方向偏移这么远
    - 短半轴 b = flank_km
    """
    if hours <= 0:
        raise ValueError("hours 必须为正数")
    head_km = max(float(head_rate_mh), 0.0) * hours / 1000.0
    back_km = max(float(backing_rate_mh), 0.0) * hours / 1000.0
    flank_km = max(float(flank_rate_mh), 0.0) * hours / 1000.0
    return {
        "head_km": head_km,
        "backing_km": back_km,
        "flank_km": flank_km,
        "semi_major_km": (head_km + back_km) / 2.0,
        "semi_minor_km": flank_km,
        "focal_offset_km": (head_km - back_km) / 2.0,
    }


def fire_ellipse_polygon(lat: float, lon: float, bearing_deg: float,
                         head_rate_mh: float, backing_rate_mh: float,
                         flank_rate_mh: float, hours: float,
                         steps: int = 72) -> list[list[float]]:
    """火场椭圆多边形，返回闭合的 [lon, lat] 环。

    bearing_deg 是**下风方位角**（火顺风蔓延，火头指向"风吹去的方向"；气象风向
    是"风从哪来"，换算关系 downwind = (wind_from + 180) % 360，见
    simulation.downwind_bearing）。

    构造方法：先在以椭圆中心为原点的局部平面上用参数方程
    (x, y) = (a·cos t, b·sin t)（x 沿下风长轴、y 垂直长轴）取 steps 个点，
    再把每个点的偏移量换算成"距中心 r、方位角 bearing + atan2(y, x)"，
    逐点用 destination_point 从椭圆中心球面展开。这是"平面椭圆 + 逐点球面投影"
    的近似，不是数学上严格定义的球面椭圆——在火场尺度（数十至一百公里级）上，
    该近似引入的形变远小于蔓延模型本身的不确定性，可接受。

    椭圆中心从起火点沿下风方向偏移 focal_offset_km（起火点是焦点不是中心）。
    """
    p = fire_ellipse_params(head_rate_mh, backing_rate_mh, flank_rate_mh, hours)
    clat, clon = destination_point(lat, lon, bearing_deg, p["focal_offset_km"])
    a, b = p["semi_major_km"], p["semi_minor_km"]
    ring: list[list[float]] = []
    for i in range(steps):
        t = 2.0 * math.pi * i / steps
        x = a * math.cos(t)
        y = b * math.sin(t)
        r = math.hypot(x, y)
        pt_bearing = bearing_deg + math.degrees(math.atan2(y, x))
        plat, plon = destination_point(clat, clon, pt_bearing, r)
        ring.append([_norm_lon(plon), plat])
    ring.append(ring[0][:])
    return ring


def _initial_bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """(lat1,lon1) → (lat2,lon2) 的球面初始方位角（0=正北，顺时针）。"""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def point_in_fire_ellipse(plat: float, plon: float,
                          center_lat: float, center_lon: float,
                          bearing_deg: float,
                          semi_major_km: float, semi_minor_km: float) -> bool:
    """点是否在椭圆内的**近似**判定：归一化椭圆坐标 (d·cosφ/a)² + (d·sinφ/b)² ≤ 1，
    其中 d 为点到椭圆中心的大圆距离，φ 为"中心指向该点的方位角 − 下风方位角"。

    把球面距离/方位角当作局部平面量使用——在火场尺度（≤百公里级）该近似足够；
    这是刻意的简化，不是严格的球面椭圆判定。任一半轴非正时判定为不在内
    （退化椭圆没有面积）。
    """
    if semi_major_km <= 0.0 or semi_minor_km <= 0.0:
        return False
    d = haversine_km(center_lat, center_lon, plat, plon)
    rel = math.radians(_initial_bearing_deg(center_lat, center_lon, plat, plon)
                       - bearing_deg)
    nx = d * math.cos(rel) / semi_major_km
    ny = d * math.sin(rel) / semi_minor_km
    return nx * nx + ny * ny <= 1.0


# ══ 燃烧面积 ═════════════════════════════════════════════════════════════════

def ellipse_area_km2(head_dist_km: float, backing_dist_km: float,
                     flank_dist_km: float) -> float:
    """标准椭圆面积 π·a·b，a = (head_dist + backing_dist)/2，b = flank_dist。"""
    a = (max(float(head_dist_km), 0.0) + max(float(backing_dist_km), 0.0)) / 2.0
    b = max(float(flank_dist_km), 0.0)
    return math.pi * a * b


# ══ 燃料/天气情景参考库 ═══════════════════════════════════════════════════════

# **注意**：这是"燃料 + 含水率"的典型预设组合（供前端下拉选择），不是历史事件
# 目录。含水率为干重基准的常用表达量级，数值取公开野外火险评估参考值量级。
WILDFIRE_SCENARIOS: list[dict[str, Any]] = [
    {"id": "dry-grass", "name": "干燥草原（低含水率）", "fuel_moisture_pct": 6.0,
     "note": "极易燃，蔓延速率高",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
    {"id": "cured-grassland", "name": "枯黄草地（很低含水率）", "fuel_moisture_pct": 8.0,
     "note": "细小可燃物已完全枯黄，极易被风驱动快速蔓延",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
    {"id": "dry-shrub", "name": "干燥灌木（较低含水率）", "fuel_moisture_pct": 10.0,
     "note": "易燃，中等偏高蔓延速率",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
    {"id": "conifer-forest", "name": "针叶林（中低含水率）", "fuel_moisture_pct": 12.0,
     "note": "含脂可燃物，干旱期可发生树冠火",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
    {"id": "mixed-forest", "name": "混交林（中等含水率）", "fuel_moisture_pct": 15.0,
     "note": "可燃性中等，蔓延速率中等",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
    {"id": "wet-shrub", "name": "湿润灌木（高含水率）", "fuel_moisture_pct": 25.0,
     "note": "难燃，蔓延明显受抑",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
    {"id": "moist-forest", "name": "潮湿林地（接近熄灭含水率）", "fuel_moisture_pct": 28.0,
     "note": "接近不可燃，仅维持缓慢蠕变",
     "source": "典型可燃物含水率量级（公开野外火险评估参考值）"},
]
