"""人员疏散推演的纯计算模型：域内人口估算、气象对步行/驾车速度的影响、
OSRM 不可达时的兜底耗时估计。无 I/O，供 evacuation_simulation.py 组合调用。

设计与本项目其余推演（核打击/地震）一致——外部数据（天气/路网）失败时
仍要给出一个可用的量级估计，只是精度更粗，不能让整个推演失败。
"""

from __future__ import annotations

import math
from typing import Any

from app.services import nuclear_effects as ne

DISCLAIMER = (
    "本推演基于道路网络路由（OSRM）与公开天气/人口数据的粗略估算，用于应急疏散预案"
    "研究与后果评估参考——不考虑人群拥堵、交通管制、道路实际通行能力与建筑物内部"
    "疏散时间，不可作为官方应急响应的精确依据。"
)

# 步行基准速度（km/h），与 OSRM foot профиль的默认假设一致——两者一致是为了让
# "气象修正"可以直接表达成对 OSRM 返回时长的一个比例系数，而不需要重新算路。
WALKING_BASE_KMH = 5.0
WALKING_OSRM_DEFAULT_KMH = 5.0

# 短距离走路、长距离驾车/依赖路网的分界——人在真正的疏散场景里，2.5km 以内
# 步行通常比等车/开车更快也更可靠（不受路况/停车影响）。
WALKING_MAX_KM = 2.5

# 直线距离换算实际路网距离的粗略系数，仅用于 OSRM 不可达时的兜底估计
# （真实路网走向必然比直线绕，1.35 是城市道路常见的迂回系数经验值）。
_ROAD_DIRECTNESS = 1.35
_FALLBACK_DRIVING_KMH = 30.0   # 无拥堵参考车速，纯兜底，非路况估计


def walking_speed_kmh(weather: dict[str, Any]) -> tuple[float, str]:
    """按最不利的单一气象条件给出步行速度（不做多重惩罚叠乘，避免层层相乘
    出现不合理的极端值——现实中"又下大雨又极寒"的复合场景本模型不区分）。"""
    precip = float(weather.get("precipitation") or 0.0)
    temp = float(weather.get("temperature_c", 20.0))
    wind = float(weather.get("wind_speed_kmh") or 0.0)

    if precip >= 10.0:
        return WALKING_BASE_KMH * 0.55, "强降水/降雪，步行速度显著下降"
    if temp >= 35.0:
        return WALKING_BASE_KMH * 0.75, "高温天气，步行速度下降"
    if temp <= -10.0:
        return WALKING_BASE_KMH * 0.70, "严寒天气，步行速度下降"
    if wind >= 50.0:
        return WALKING_BASE_KMH * 0.75, "大风天气，步行速度下降"
    if precip >= 2.0:
        return WALKING_BASE_KMH * 0.85, "小到中雨/雪，步行速度略降"
    return WALKING_BASE_KMH, "气象条件正常，步行速度不受影响"


def driving_speed_factor(weather: dict[str, Any]) -> tuple[float, str]:
    """驾车受天气影响远小于步行（车辆本身遮风挡雨），只在强降水/降雪时打折。"""
    precip = float(weather.get("precipitation") or 0.0)
    if precip >= 10.0:
        return 0.7, "强降水/降雪，道路通行能力下降"
    if precip >= 2.0:
        return 0.9, "小到中雨/雪，道路通行能力略降"
    return 1.0, "气象条件正常，道路通行不受影响"


def classify_profile(distance_km: float) -> str:
    """直线距离在步行阈值内 → walking，否则 → driving（决定按哪个 OSRM
    profile 请求路线，以及兜底估计用哪个速度模型）。"""
    return "walking" if distance_km <= WALKING_MAX_KM else "driving"


def population_within_radius(places: list[dict[str, Any]], radius_km: float) -> float:
    """搜索半径内的待疏散人口估算——每个聚落按 place_radius_km 还原成均匀
    密度圆盘，与搜索圆求交按面积比例分摊人口（与核打击推演的人口暴露估算
    同一套几何，只是这里只有一个"圈"而不是多档毁伤环）。

    places: [{"population", "distance_km", "kind"}, ...]，distance_km 为
    聚落中心到疏散起点的距离。
    """
    total = 0.0
    for place in places:
        pop = float(place.get("population") or 0)
        if pop <= 0:
            continue
        dist = float(place.get("distance_km") or 0)
        pr = ne.place_radius_km(pop, str(place.get("kind") or ""))
        if pr <= 0:
            continue
        disc_area = math.pi * pr * pr
        density = pop / disc_area
        overlap = ne.circle_intersection_area_km2(dist, pr, radius_km)
        total += min(overlap * density, pop)
    return total


def fallback_eta_seconds(distance_km: float, profile: str, weather: dict[str, Any]) -> float:
    """OSRM 不可达时的兜底耗时估计：直线距离 × 迂回系数 ÷ 天气修正后的速度。"""
    if profile == "walking":
        speed_kmh, _ = walking_speed_kmh(weather)
    else:
        factor, _ = driving_speed_factor(weather)
        speed_kmh = _FALLBACK_DRIVING_KMH * factor
    speed_kmh = max(speed_kmh, 0.5)
    road_distance_km = distance_km * _ROAD_DIRECTNESS
    return road_distance_km / speed_kmh * 3600.0


def adjust_duration_for_weather(base_duration_s: float, profile: str,
                                weather: dict[str, Any]) -> tuple[float, str]:
    """把 OSRM 返回的（假设正常路况的）时长，按当前气象对速度的影响等比例
    拉伸——OSRM 的 profile 本身不感知天气，这一步是本模型唯一的气象耦合点。"""
    if profile == "walking":
        speed_kmh, note = walking_speed_kmh(weather)
        factor = WALKING_OSRM_DEFAULT_KMH / max(speed_kmh, 0.5)
    else:
        driving_factor, note = driving_speed_factor(weather)
        factor = 1.0 / max(driving_factor, 0.1)
    return base_duration_s * factor, note
