"""风暴影响推演 API：把 app.services.storm_effects 的纯计算风廓线/风暴潮/降水模型
组合成一次可落图的推演。

与地震/洪水/海啸/野火等推演不同，本接口**不需要任何外部网络请求**——所有输入
都是用户手动指定的台风参数（中心位置/最大风速/最大风速半径/移动方向与速度），
不依赖 Open-Meteo 或 Overpass。因此 meta.sources 恒为空、meta.degraded 恒为
false，没有降级逻辑；600 秒内存缓存照旧保留，与其它推演接口的行为保持一致。
"""

from __future__ import annotations

import time
from typing import Annotated, Any

from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query

from app.services.nuclear_effects import circle_polygon
from app.services.storm_effects import (
    DISCLAIMER,
    WIND_THRESHOLDS_KMH,
    category_label,
    precipitation_estimate_mm,
    saffir_simpson_category,
    storm_surge_m,
    wind_radius_km,
)

from ._errors import client_error

router = APIRouter(prefix="/simulation/storm", tags=["simulation"])

_CACHE_TTL = 600.0   #  同一参数组合的重复推演 10 分钟内直接复用
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90, description="台风中心纬度")],
    lon: Annotated[float, Query(ge=-180, le=180, description="台风中心经度")],
    max_wind_kmh: Annotated[float, Query(gt=0, description="中心最大持续风速(km/h)")],
    radius_of_max_wind_km: Annotated[float, Query(gt=0, description="最大风速半径(km)")] = 40.0,
    storm_bearing_deg: Annotated[float, Query(description="移动方向方位角，0=正北")] = 0.0,
    forward_speed_kmh: Annotated[float, Query(ge=0, description="移动速度(km/h)")] = 20.0,
) -> Any:
    """风暴影响推演：风圈(34/50/64kt) + Saffir-Simpson 等级 + 风暴潮/降水估算。

    纯计算，无外部数据源；风圈按对称圆近似绘制，移动叠加导致的不对称性
    通过 asymmetric_wind_factor 反映在文字说明里，不强行画不对称几何。
    """
    if max_wind_kmh <= 0 or radius_of_max_wind_km <= 0:
        return client_error({"error": "max_wind_kmh 与 radius_of_max_wind_km 都必须大于 0",
                             "features": []})

    key = (f"storm:{lat:.4f}:{lon:.4f}:{max_wind_kmh}:{radius_of_max_wind_km}:"
           f"{storm_bearing_deg}:{forward_speed_kmh}")
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    category = saffir_simpson_category(max_wind_kmh)

    features: list[dict[str, Any]] = []
    wind_radii: list[dict[str, Any]] = []
    asymmetry_note = (
        "实际风场因移动叠加在移动方向右前方象限更强，本图为对称近似"
        if forward_speed_kmh > 0 else None
    )
    # 按半径从大到小生成 features：34kt 圈最大先画，64kt 圈最小叠在上层
    for label in ("34kt", "50kt", "64kt"):
        threshold = WIND_THRESHOLDS_KMH[label]
        radius = wind_radius_km(max_wind_kmh, radius_of_max_wind_km, threshold)
        wind_radii.append({"threshold": label, "radius_km": round(radius, 2)})
    for label in ("34kt", "50kt", "64kt"):
        threshold = WIND_THRESHOLDS_KMH[label]
        radius = wind_radius_km(max_wind_kmh, radius_of_max_wind_km, threshold)
        props: dict[str, Any] = {
            "effect": "wind-radius", "threshold": label,
            "radius_km": round(radius, 2), "wind_kmh": threshold,
        }
        if asymmetry_note:
            props["asymmetry_note"] = asymmetry_note
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [circle_polygon(lat, lon, radius)]},
            "properties": props,
        })

    surge_low, surge_high = storm_surge_m(category)
    precip_mm = precipitation_estimate_mm(category, forward_speed_kmh)

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "category": category,
            "category_label": category_label(category),
            "wind_radii": wind_radii,
            "storm_surge_m": {"low": surge_low, "high": surge_high},
            "precipitation_estimate_mm": round(precip_mm, 1),
        },
        "meta": {
            "center": {"lat": lat, "lon": lon},
            "max_wind_kmh": max_wind_kmh, "radius_of_max_wind_km": radius_of_max_wind_km,
            "storm_bearing_deg": storm_bearing_deg, "forward_speed_kmh": forward_speed_kmh,
            "sources": {},
            "degraded": False,
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
