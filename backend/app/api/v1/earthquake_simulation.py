"""地震烈度推演 API：把 app.services.earthquake_effects 的纯烈度模型，与本平台
已有的实时数据链路（Open-Meteo 高程、Overpass 聚落人口）组合成一次可落图的推演。

设计原则与核打击推演（simulation.py）一致——**外部数据是增强项，不是前置条件**：
高程只用于给一句场地条件说明、Overpass 只用于取震中周边的聚落人口做伤亡估算，
两者任一失败时烈度圈与核心计算仍必须照常返回（meta.sources 逐项标注可用性，
meta.degraded 置位），不因一次上游限流把整个可用的功能打挂。
"""

from __future__ import annotations

import asyncio
import math
import time
from typing import Annotated, Any

import httpx
from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query

from app.services.earthquake_effects import (
    DISCLAIMER,
    EARTHQUAKE_CATALOG,
    INTENSITY_LABEL,
    INTENSITY_LEVELS,
    estimate_earthquake_casualties,
    intensity_at_distance,
    intensity_radius_km,
    site_condition_note,
)
from app.services.nuclear_effects import circle_polygon, haversine_km

from ._errors import client_error
from .simulation import _fetch_osm_context, parse_place

router = APIRouter(prefix="/simulation/earthquake", tags=["simulation"])

_CACHE_TTL = 600.0   #  同一震中/震级/深度的重复推演 10 分钟内直接复用，主要是省 Overpass 配额
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

# 所有烈度档半径均为 0（震中烈度够不到最低档）时的聚落查询半径兜底(km)：
# 不能拿 0 当查询半径——那会退化成点查询，什么聚落都取不到。
_MIN_CONTEXT_RADIUS_KM = 20.0


async def _fetch_elevation(lat: float, lon: float) -> float:
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
        r = await client.get("https://api.open-meteo.com/v1/elevation",
                             params={"latitude": lat, "longitude": lon})
        r.raise_for_status()
        ev = r.json().get("elevation") or []
        return float(ev[0]) if ev else 0.0


@router.get("/catalog")
def catalog() -> dict[str, Any]:
    """历史地震参考库——供前端选取一组震级+深度数值，全部为公开发表的目录数据。"""
    return {"earthquakes": EARTHQUAKE_CATALOG, "count": len(EARTHQUAKE_CATALOG),
            "disclaimer": DISCLAIMER}


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90, description="震中纬度")],
    lon: Annotated[float, Query(ge=-180, le=180, description="震中经度")],
    magnitude: Annotated[float | None, Query(
        gt=0, le=10, description="震级；给了 earthquake_id 时忽略此参数")] = None,
    depth_km: Annotated[float, Query(
        ge=0, le=700, description="震源深度(km)；给了 earthquake_id 时被参考库取值覆盖")] = 10.0,
    earthquake_id: Annotated[str | None, Query(description="历史地震参考库 id")] = None,
) -> Any:
    """地震烈度推演：等震圈 GeoJSON + 场地说明 + 基于震中周边聚落的人口伤亡量级估算。

    震级/深度来源二选一：直接给 magnitude（可选 depth_km），或给 earthquake_id
    从公开参考库取值。烈度圈按 INTENSITY_LEVELS 逐档反解衰减公式得到半径；
    高程与 Overpass 聚落两个外部源失败时只降级各自的产出，不阻断推演。
    """
    earthquake: dict[str, Any] | None = None
    if earthquake_id:
        earthquake = next((e for e in EARTHQUAKE_CATALOG if e["id"] == earthquake_id), None)
        if earthquake is None:
            return client_error({"error": f"未知地震事件 {earthquake_id}", "features": []})
        magnitude = float(earthquake["magnitude"])
        depth_km = float(earthquake["depth_km"])
    if magnitude is None or magnitude <= 0:
        return client_error({"error": "必须提供 magnitude 或 earthquake_id", "features": []})

    key = f"eq:{lat:.4f}:{lon:.4f}:{magnitude}:{depth_km}:{earthquake_id or 'custom'}"
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    i0 = intensity_at_distance(magnitude, depth_km, 0.0)

    # 等震圈：INTENSITY_LEVELS 按阈值升序即半径降序，直接顺序生成 features
    # 就是"由外向内"的绘制顺序，内圈不会被外圈盖住。够不到地表的档位不出图，
    # 但仍逐档计入 summary.intensity_rings（radius_km=0），让前端能如实展示
    # "该烈度未出现"而不是静默省略。
    features: list[dict[str, Any]] = []
    rings: list[dict[str, Any]] = []
    for threshold in INTENSITY_LEVELS:
        radius = intensity_radius_km(magnitude, depth_km, threshold)
        level = int(threshold)
        rings.append({"level": level, "radius_km": round(radius, 2),
                      "label": INTENSITY_LABEL[level]})
        if radius > 0:
            features.append({
                "type": "Feature",
                "geometry": {"type": "Polygon",
                             "coordinates": [circle_polygon(lat, lon, radius)]},
                "properties": {"effect": "intensity", "level": level,
                               "label": INTENSITY_LABEL[level],
                               "radius_km": round(radius, 2)},
            })
    rings.sort(key=lambda r: r["radius_km"])   # 摘要按半径升序（由内向外）便于阅读

    # 聚落查询范围取最大烈度圈半径，全为 0 时用兜底半径；bbox 经纬度换算与核推演一致
    context_radius = max((f["properties"]["radius_km"] for f in features),
                         default=0.0) or _MIN_CONTEXT_RADIUS_KM
    dlat = context_radius / 111.0
    dlon = context_radius / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    bbox = (lat - dlat, lon - dlon, lat + dlat, lon + dlon)

    # 高程与聚落并发拉取；任何一个失败都只降级它自己那一部分
    elev_res, osm_res = await asyncio.gather(
        _fetch_elevation(lat, lon), _fetch_osm_context(bbox), return_exceptions=True)

    sources = {"elevation": "ok", "population": "ok"}
    if isinstance(elev_res, BaseException):
        sources["elevation"] = "unavailable"
        elevation_m: float | None = None
    else:
        elevation_m = float(elev_res)
    if isinstance(osm_res, BaseException):
        sources["population"] = "unavailable"
        elements: list[dict] = []
    else:
        elements = osm_res

    places: list[dict[str, Any]] = []
    for el in elements:
        place = parse_place(el)
        if place:
            place["distance_km"] = haversine_km(lat, lon, place["lat"], place["lon"])
            places.append(place)
    casualties = estimate_earthquake_casualties(places, magnitude, depth_km)

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "intensity_rings": rings,
            # 拿不到高程时按 0 处理：场地说明退化为低洼平原的通用提示，不阻断返回
            "site_note": site_condition_note(elevation_m if elevation_m is not None else 0.0),
            "casualties": casualties,
        },
        "meta": {
            "epicenter": {"lat": lat, "lon": lon},
            "magnitude": magnitude, "depth_km": depth_km,
            "earthquake": earthquake,
            "elevation_m": elevation_m,
            "epicenter_intensity": round(i0, 1),
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
