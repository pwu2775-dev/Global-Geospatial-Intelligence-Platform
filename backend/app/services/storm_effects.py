"""风暴影响推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**：
- Saffir-Simpson 热带气旋等级：美国国家飓风中心(NHC)公开使用的五级分类标准。
- 简化风廓线：非完整 Holland (1980) B 参数化模型的精确拟合——真实 Holland
  模型需要中心气压、环境气压等更多输入并求解超越方程，这里用分段近似
  （眼墙内线性增长、外围幂律衰减）代替，指数取公开文献里热带气旋外围风场
  衰减指数的常见量级范围(0.5~0.6)。
- 风暴潮典型量级：NHC 公开发布的历史统计范围，按 Saffir-Simpson 等级归档。
- 移动不对称：北半球台风顺时针旋转叠加移动矢量，前进方向右侧象限风速更强，
  是广泛引用的真实热带气旋行为特征，此处用简化的方位角修正因子近似。

**这是量级估算，不是官方气象预警产品。** 未纳入海底地形/海岸线形状对风暴潮
增水的影响，风廓线是简化近似不是精确拟合。对外展示时必须保留 DISCLAIMER。

模块内量纲约定：风速 km/h、半径/距离 km、方位角 degree（0=正北顺时针）、
增水 m、降水 mm。
"""

from __future__ import annotations

import math
from typing import Any

DISCLAIMER = (
    "本推演基于简化风廓线衰减模型（非完整 Holland 1980 参数化模型的精确拟合），"
    "风暴潮按 Saffir-Simpson 等级典型量级估算，未纳入海底地形/海岸线形状对增水"
    "的影响，量级参考用，不是官方气象预警产品。"
)


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else hi if v > hi else v


# ══ Saffir-Simpson 等级 ══════════════════════════════════════════════════════

# NHC 公开分级边界，节(kt)换算 km/h（1kt≈1.852km/h）：34kt≈63、64kt≈119、
# 83kt≈154、96kt≈178、113kt≈209，均为 NHC 官方发布的整节边界换算取整。
_CATEGORY_THRESHOLDS_KMH: tuple[float, ...] = (63.0, 119.0, 154.0, 178.0, 209.0)


def saffir_simpson_category(max_wind_kmh: float) -> int:
    """按中心最大持续风速给出 Saffir-Simpson 等级 0~5（0=热带风暴级以下）。"""
    category = 0
    for threshold in _CATEGORY_THRESHOLDS_KMH:
        if max_wind_kmh >= threshold:
            category += 1
    return category


_CATEGORY_LABEL_ZH: dict[int, str] = {
    0: "热带风暴级以下", 1: "1级飓风/台风", 2: "2级飓风/台风",
    3: "3级飓风/台风", 4: "4级飓风/台风", 5: "5级飓风/台风",
}


def category_label(category: int) -> str:
    if category not in _CATEGORY_LABEL_ZH:
        raise ValueError(f"未知等级 {category}")
    return _CATEGORY_LABEL_ZH[category]


# ══ 简化风廓线 ═══════════════════════════════════════════════════════════════

# 外围衰减指数：公开文献里热带气旋外围风场衰减指数的常见量级范围(0.5~0.6)，
# 取中值。非完整 Holland B 参数拟合，简化近似。
_OUTER_DECAY_EXP = 0.55


def wind_speed_at_radius(max_wind_kmh: float, radius_of_max_wind_km: float, r_km: float) -> float:
    """给定中心最大风速与最大风速半径，估算距中心 r_km 处的风速(km/h)。

    分段模型：眼墙内(r<=Rmw)风速从中心到 Rmw 线性增长（中心接近静风"风眼"）；
    外围(r>Rmw)按幂律衰减。r_km=0 时返回 0，物理上对应台风眼中心接近无风。
    """
    if max_wind_kmh <= 0:
        raise ValueError("max_wind_kmh 必须为正数")
    if radius_of_max_wind_km <= 0:
        raise ValueError("radius_of_max_wind_km 必须为正数")
    r = max(float(r_km), 0.0)
    if r <= radius_of_max_wind_km:
        return max_wind_kmh * (r / radius_of_max_wind_km)
    return max_wind_kmh * (radius_of_max_wind_km / r) ** _OUTER_DECAY_EXP


def wind_radius_km(max_wind_kmh: float, radius_of_max_wind_km: float, threshold_kmh: float) -> float:
    """反解给定风速阈值对应的半径(km)——对外围衰减公式的代数反解。

    阈值达到或超过中心最大风速时没有意义，钳制在最大风速半径。
    """
    if threshold_kmh <= 0:
        raise ValueError("threshold_kmh 必须为正数")
    if max_wind_kmh <= 0:
        raise ValueError("max_wind_kmh 必须为正数")
    if radius_of_max_wind_km <= 0:
        raise ValueError("radius_of_max_wind_km 必须为正数")
    if threshold_kmh >= max_wind_kmh:
        return radius_of_max_wind_km
    return radius_of_max_wind_km * (max_wind_kmh / threshold_kmh) ** (1.0 / _OUTER_DECAY_EXP)


#: NHC 公开使用的标准风圈阈值（节换算 km/h）。
WIND_THRESHOLDS_KMH: dict[str, float] = {
    "34kt": 63.0,   # 热带风暴级风圈
    "50kt": 93.0,   # 强风圈
    "64kt": 119.0,  # 飓风/台风级风圈
}


# ══ 风暴潮 ════════════════════════════════════════════════════════════════════

# Saffir-Simpson 各等级典型增水范围(m)——NHC 公开发布的历史统计量级，广泛引用。
_SURGE_RANGES: dict[int, tuple[float, float]] = {
    0: (0.0, 0.5), 1: (1.0, 1.7), 2: (1.8, 2.6),
    3: (2.7, 3.8), 4: (4.0, 5.5), 5: (5.5, 9.0),
}


def storm_surge_m(category: int) -> tuple[float, float]:
    """给定 Saffir-Simpson 等级，返回典型风暴潮增水范围 (低估计, 高估计)（米）。"""
    if category not in _SURGE_RANGES:
        raise ValueError(f"未知等级 {category}，仅支持 0~5")
    return _SURGE_RANGES[category]


# ══ 移动不对称修正 ════════════════════════════════════════════════════════════

# 因子钳制范围：避免出现负风速或离谱倍数的不合理结果。
_ASYM_MIN_FACTOR = 0.7
_ASYM_MAX_FACTOR = 1.4
# 每 10km/h 移动速度对应的因子调制幅度（自行校准，量级近似）。
_ASYM_SCALE_PER_10KMH = 0.05


def asymmetric_wind_factor(quadrant_bearing_deg: float, storm_bearing_deg: float,
                           forward_speed_kmh: float) -> float:
    """台风移动叠加效应：前进方向右前方象限风速增强，正后方减弱。

    quadrant_bearing_deg 是从台风中心看向查询点的方位角，storm_bearing_deg 是
    台风移动方向的方位角。返回风速修正乘数（不是加法）。forward_speed_kmh=0
    时任何方向因子恒为 1.0（静止台风没有移动叠加效应）。
    """
    if forward_speed_kmh <= 0:
        return 1.0
    # 相对移动方向的夹角差，归一化到 (-180, 180]
    delta = ((quadrant_bearing_deg - storm_bearing_deg + 180.0) % 360.0) - 180.0
    # cos(delta)：正前方(delta=0)最大增强，正后方(delta=180)最大减弱，
    # 两侧(delta=±90)接近中性——用余弦分量实现"前方增强、后方减弱"的连续过渡，
    # 满足"右前方 90° 以内增强、正后方 <=1.0"的要求。
    modulation = math.cos(math.radians(delta))
    scale = (forward_speed_kmh / 10.0) * _ASYM_SCALE_PER_10KMH
    factor = 1.0 + modulation * scale
    return _clamp(factor, _ASYM_MIN_FACTOR, _ASYM_MAX_FACTOR)


# ══ 降水估算 ══════════════════════════════════════════════════════════════════

# 各等级基础降水量(mm)——量级参考值，非任何官方精确统计。
_BASE_PRECIP_MM: dict[int, float] = {
    0: 50.0, 1: 100.0, 2: 150.0, 3: 200.0, 4: 260.0, 5: 320.0,
}


def precipitation_estimate_mm(category: int, forward_speed_kmh: float) -> float:
    """降水估算：基础降水量按等级查表，除以跟移动速度相关的因子——移动越慢，
    同一地点累积降水越多（真实现象，如 2017 年哈维飓风因移动缓慢在休斯顿
    造成极端降水，此处不要求精确复刻该事件的具体数字，仅取量级关系）。
    """
    if category not in _BASE_PRECIP_MM:
        raise ValueError(f"未知等级 {category}，仅支持 0~5")
    base = _BASE_PRECIP_MM[category]
    factor = max(1.0, 20.0 / max(forward_speed_kmh, 1.0))
    return base * factor


# ══ 真实活跃气旋接入 ══════════════════════════════════════════════════════════

# osint.py 的 cyclones_list 路由函数与 GDACS 数据获取逻辑强耦合（直接在路由体内
# 完成请求+解析，未拆出独立可复用的底层函数），本模块不 import 路由函数本身，
# 因此不接入实时气旋数据——本接口只支持手动指定台风参数（中心位置/最大风速/
# 半径/移动速度）。这是可接受的降级方案：手动参数覆盖了教学/推演场景的核心需求。
