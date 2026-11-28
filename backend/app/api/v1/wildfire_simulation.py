"""野火蔓延推演 API：把 app.services.wildfire_effects 的椭圆蔓延纯模型，与本平台
已有的实时数据链路（Open-Meteo 气象、Overpass 聚落/设施）组合成一次可落图的推演。

设计原则与核打击推演/地震烈度推演一致——**外部数据是增强项，不是前置条件**：
气象决定风驱动的蔓延速率与方向、Overpass 只用于取火场范围内的聚落/设施做
影响评估，两者任一失败时火场几何仍必须照常返回（meta.sources 逐项标注可用性，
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

from app.services.nuclear_effects import destination_point, haversine_km
from app.services.wildfire_effects import (
    DISCLAIMER,
    WILDFIRE_SCENARIOS,
    backing_spread_rate_mh,
    ellipse_area_km2,
    fire_ellipse_params,
    fire_ellipse_polygon,
    flank_spread_rate_mh,
    head_spread_rate_mh,
    length_to_breadth_ratio,
    point_in_fire_ellipse,
)

from ._errors import client_error
from .simulation import _fetch_osm_context, downwind_bearing, parse_facility, parse_place

router = APIRouter(prefix="/simulation/wildfire", tags=["simulation"])

_CACHE_TTL = 600.0   #  同一起火点/参数的重复推演 10 分钟内直接复用，主要是省 Overpass 配额
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

_DEFAULT_HOURS = "1,3,6,12"
_MAX_CONTEXT_RADIUS_KM = 100.0


async def _fetch_weather(lat: float, lon: float, at: str | None) -> dict[str, Any]:
    """起火点气象。at 为 None 取实时，否则取该 UTC 日期的历史再分析(Open-Meteo Archive)。
    结构与 simulation.py 的同名函数完全一致，本模块独立实现是为了不与核打击推演
    共享一个可变的模块级状态，两边各自的降级/缓存互不影响。"""
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
        if at:
            r = await client.get("https://archive-api.open-meteo.com/v1/archive", params={
                "latitude": lat, "longitude": lon, "start_date": at, "end_date": at,
                "hourly": "temperature_2m,relative_humidity_2m,precipitation,cloud_cover,"
                          "wind_speed_10m,wind_direction_10m",
                "timezone": "UTC",
            })
            r.raise_for_status()
            h = r.json().get("hourly", {})
            times = h.get("time") or []
            if not times:
                raise ValueError("历史气象无数据")
            i = min(12, len(times) - 1)

            def pick(key: str, default: float) -> float:
                arr = h.get(key) or []
                v = arr[i] if i < len(arr) else None
                return float(v) if v is not None else default

            return {
                "temperature_c": pick("temperature_2m", 20.0),
                "humidity": pick("relative_humidity_2m", 50.0),
                "precipitation": pick("precipitation", 0.0),
                "cloud_cover": pick("cloud_cover", 30.0),
                "wind_speed_kmh": pick("wind_speed_10m", 15.0),
                "wind_from_deg": pick("wind_direction_10m", 270.0),
                "observed_at": times[i], "mode": "archive",
            }
        r = await client.get("https://api.open-meteo.com/v1/forecast", params={
            "latitude": lat, "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,precipitation,cloud_cover,"
                       "wind_speed_10m,wind_direction_10m",
            "timezone": "UTC",
        })
        r.raise_for_status()
        c = r.json().get("current") or {}
        return {
            "temperature_c": float(c.get("temperature_2m") or 20.0),
            "humidity": float(c.get("relative_humidity_2m") or 50.0),
            "precipitation": float(c.get("precipitation") or 0.0),
            "cloud_cover": float(c.get("cloud_cover") or 30.0),
            "wind_speed_kmh": float(c.get("wind_speed_10m") or 15.0),
            "wind_from_deg": float(c.get("wind_direction_10m") or 270.0),
            "observed_at": c.get("time"), "mode": "current",
        }


def _parse_hours(raw: str) -> list[float]:
    """解析逗号分隔的时间步列表；空串/无法解析/含非正数一律视为非法。"""
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if not parts:
        raise ValueError("hours 不能为空")
    try:
        values = [float(p) for p in parts]
    except ValueError as exc:
        raise ValueError("hours 必须是逗号分隔的数字") from exc
    if any(v <= 0 for v in values):
        raise ValueError("hours 中每一项都必须为正数")
    return values


@router.get("/scenarios")
def scenarios() -> dict[str, Any]:
    """燃料/含水率情景预设——供前端选取一组含水率数值，不是历史事件目录。"""
    return {"scenarios": WILDFIRE_SCENARIOS, "count": len(WILDFIRE_SCENARIOS),
            "disclaimer": DISCLAIMER}


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90, description="起火点纬度")],
    lon: Annotated[float, Query(ge=-180, le=180, description="起火点经度")],
    fuel_moisture_pct: Annotated[float | None, Query(
        ge=0, le=100, description="可燃物含水率(%)；给了 scenario_id 时可省略")] = None,
    scenario_id: Annotated[str | None, Query(description="燃料/含水率情景预设 id")] = None,
    hours: Annotated[str, Query(description="逗号分隔的多个小时数，如 \"1,3,6,12\"")] = _DEFAULT_HOURS,
    at: Annotated[str | None, Query(description="历史气象日期 YYYY-MM-DD，留空取实时")] = None,
) -> Any:
    """野火蔓延推演：风驱动椭圆火场（多时间步）+ 实时/历史气象 + 沿途聚落/设施影响。

    含水率来源二选一：直接给 fuel_moisture_pct，或给 scenario_id 从情景预设取值
    （两者都给时以显式 fuel_moisture_pct 为准，但 meta.scenario 仍记录所选情景）。
    """
    scenario: dict[str, Any] | None = None
    if scenario_id:
        scenario = next((s for s in WILDFIRE_SCENARIOS if s["id"] == scenario_id), None)
        if scenario is None:
            return client_error({"error": f"未知情景 {scenario_id}", "features": []})
        if fuel_moisture_pct is None:
            fuel_moisture_pct = float(scenario["fuel_moisture_pct"])
    if fuel_moisture_pct is None:
        return client_error({"error": "必须提供 fuel_moisture_pct 或 scenario_id", "features": []})

    try:
        hour_steps = sorted(_parse_hours(hours))
    except ValueError as exc:
        return client_error({"error": str(exc), "features": []})

    key = f"wf:{lat:.4f}:{lon:.4f}:{fuel_moisture_pct}:{hours}:{at or 'now'}"
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    sources = {"weather": "ok", "population": "ok"}
    try:
        weather = await _fetch_weather(lat, lon, at)
    except Exception:  # noqa: BLE001
        sources["weather"] = "unavailable"
        # 温带内陆的典型状况——纯为让物理计算有个可用的输入，meta 里已标注不可用
        weather = {"temperature_c": 20.0, "humidity": 50.0, "precipitation": 0.0,
                   "cloud_cover": 30.0, "wind_speed_kmh": 15.0, "wind_from_deg": 270.0,
                   "observed_at": None, "mode": "fallback"}

    bearing = downwind_bearing(weather["wind_from_deg"])
    lb_ratio = length_to_breadth_ratio(weather["wind_speed_kmh"])
    head_rate = head_spread_rate_mh(weather["wind_speed_kmh"], fuel_moisture_pct)
    backing_rate = backing_spread_rate_mh(head_rate, lb_ratio)
    flank_rate = flank_spread_rate_mh(head_rate, backing_rate)

    # 时间步由大到小生成 features：大椭圆先画，小椭圆叠在上层不被盖住，
    # 与核打击推演/地震烈度推演的要素排布约定一致
    features: list[dict[str, Any]] = []
    steps_summary: list[dict[str, Any]] = []
    for h in hour_steps:
        p = fire_ellipse_params(head_rate, backing_rate, flank_rate, h)
        area = ellipse_area_km2(p["head_km"], p["backing_km"], p["flank_km"])
        steps_summary.append({"hours": h, "area_km2": round(area, 3)})
    for h in reversed(hour_steps):
        p = fire_ellipse_params(head_rate, backing_rate, flank_rate, h)
        area = ellipse_area_km2(p["head_km"], p["backing_km"], p["flank_km"])
        ring = fire_ellipse_polygon(lat, lon, bearing, head_rate, backing_rate, flank_rate, h)
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [ring]},
            "properties": {"effect": "wildfire", "hours": h, "area_km2": round(area, 3)},
        })

    # 受影响范围查询：限定在最大时间步椭圆的长半轴范围内
    max_hours = hour_steps[-1]
    max_params = fire_ellipse_params(head_rate, backing_rate, flank_rate, max_hours)
    radius = max_params["semi_major_km"]
    dlat = radius / 111.0
    dlon = radius / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    bbox = (lat - dlat, lon - dlon, lat + dlat, lon + dlon)

    center_lat, center_lon = destination_point(lat, lon, bearing, max_params["focal_offset_km"])

    affected_places: list[dict[str, Any]] = []
    affected_facilities: list[dict[str, Any]] = []
    try:
        elements = await _fetch_osm_context(bbox)
    except Exception:  # noqa: BLE001
        sources["population"] = "unavailable"
        elements = []
    for el in elements:
        place = parse_place(el)
        if place and point_in_fire_ellipse(
            place["lat"], place["lon"], center_lat, center_lon, bearing,
            max_params["semi_major_km"], max_params["semi_minor_km"],
        ):
            place["distance_km"] = round(haversine_km(lat, lon, place["lat"], place["lon"]), 2)
            affected_places.append(place)
            continue
        fac = parse_facility(el)
        if fac and point_in_fire_ellipse(
            fac["lat"], fac["lon"], center_lat, center_lon, bearing,
            max_params["semi_major_km"], max_params["semi_minor_km"],
        ):
            fac["distance_km"] = round(haversine_km(lat, lon, fac["lat"], fac["lon"]), 2)
            affected_facilities.append(fac)

    affected_places.sort(key=lambda p: p["distance_km"])
    affected_facilities.sort(key=lambda f: f["distance_km"])
    affected_population = sum(p["population"] for p in affected_places)

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "spread_rates": {
                "head_mh": round(head_rate, 1), "backing_mh": round(backing_rate, 1),
                "flank_mh": round(flank_rate, 1), "lb_ratio": round(lb_ratio, 2),
            },
            "steps": steps_summary,
            "affected_places": affected_places,
            "affected_facilities": affected_facilities,
            "affected_population": affected_population,
        },
        "meta": {
            "ignition_point": {"lat": lat, "lon": lon},
            "fuel_moisture_pct": fuel_moisture_pct, "scenario": scenario,
            "weather": weather, "downwind_bearing": round(bearing, 1),
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
