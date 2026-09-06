"""人员疏散推演 API：遭遇紧急情况时，区域内人员疏散到广场/开阔地、人防设施、
火车站/高铁站、机场，或经对外高速/快速路撤出所需的时间与相关细节。

设计原则与本平台其余推演一致——**外部数据是增强项，不是前置条件**：天气决定
步行/驾车速度、Overpass 给出候选目的地与域内人口、OSRM 给出真实路网路由，
任一失败时仍必须给出一个可用（更粗略）的估计，不能让整个推演因一次上游限流
整体不可用。OSRM 逐候选独立请求：单个候选路由失败只影响它自己（降级为直线
距离估计，routed=False），不影响其余候选正常出结果。
"""

from __future__ import annotations

import asyncio
import json
import math
import time
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Query

from app.services import evacuation_effects as ee
from app.services import nuclear_effects as ne

from .simulation import (
    _fetch_evacuation_targets,
    _fetch_osm_context,
    _fetch_weather,
    parse_evacuation_target,
    parse_place,
)

router = APIRouter(prefix="/simulation/evacuation", tags=["simulation"])

_cache: dict[str, tuple[float, Any]] = {}
_CACHE_TTL = 600.0   # 同一起点/半径的重复推演 10 分钟内直接复用，主要是省 Overpass/OSRM 配额

DEFAULT_RADIUS_KM = 3.0
MIN_RADIUS_KM = 0.1
MAX_RADIUS_KM = 15.0
DEFAULT_SEARCH_RADIUS_KM = 15.0
MAX_SEARCH_RADIUS_KM = 30.0

# 每个目的地类别最多进入路由计算的候选数——OSRM 是逐个候选发请求，
# 类别数(5) × 每类候选数太大会让一次推演打出几十个外部请求。
CANDIDATES_PER_CATEGORY = 3
AIRPORT_LIMIT = 2
AIRPORT_MAX_KM = 150.0

CATEGORY_ZH: dict[str, str] = {
    "shelter": "人防/掩蔽设施", "plaza": "广场/开阔地", "station": "火车站/铁路站",
    "airport": "机场", "highway": "对外高速/快速路",
}


@router.get("/catalog")
def catalog() -> dict[str, Any]:
    """疏散目的地类别与默认参数——供前端渲染图例与表单初值。"""
    return {
        "categories": [{"id": k, "name": v} for k, v in CATEGORY_ZH.items()],
        "defaults": {"radius_km": DEFAULT_RADIUS_KM, "search_radius_km": DEFAULT_SEARCH_RADIUS_KM},
        "limits": {
            "radius_km": [MIN_RADIUS_KM, MAX_RADIUS_KM],
            "search_radius_km": [DEFAULT_RADIUS_KM, MAX_SEARCH_RADIUS_KM],
        },
        "disclaimer": ee.DISCLAIMER,
    }


# ══ 外部数据源（全部可失败，调用方负责降级）═══════════════════════════════════

async def _osrm_route(lon1: float, lat1: float, lon2: float, lat2: float,
                      profile: str) -> dict[str, Any] | None:
    """单个候选的真实路网路由；失败返回 None（由调用方降级为直线估计）。"""
    url = f"https://router.project-osrm.org/route/v1/{profile}/{lon1},{lat1};{lon2},{lat2}"
    try:
        async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "GGIP/1.0"}) as client:
            r = await client.get(url, params={"overview": "full", "geometries": "geojson"})
            r.raise_for_status()
            data = r.json()
    except (httpx.HTTPError, ValueError):
        return None
    if data.get("code") != "Ok" or not data.get("routes"):
        return None
    rt = data["routes"][0]
    return {"geometry": rt["geometry"], "distance_m": float(rt["distance"]), "duration_s": float(rt["duration"])}


async def _nearest_airports(lat: float, lon: float, limit: int = AIRPORT_LIMIT,
                            max_km: float = AIRPORT_MAX_KM) -> list[dict[str, Any]]:
    """最近的若干机场——复用 /places/airports 已经维护的缓存（OurAirports，
    含跑道级数据），不用 Overpass aeroway=aerodrome 重新查一遍更弱的数据。
    失败原样抛出，由调用方 asyncio.gather(return_exceptions=True) 统一降级。"""
    from .places import _ap_cache, _ensure_airports
    await _ensure_airports()
    body = _ap_cache.get("major")
    if not body:
        return []
    data = json.loads(body)
    scored: list[tuple[float, str, float, float]] = []
    for f in data.get("features", []):
        coords = (f.get("geometry") or {}).get("coordinates")
        if not coords:
            continue
        lon2, lat2 = coords[0], coords[1]
        d = ne.haversine_km(lat, lon, lat2, lon2)
        if d <= max_km:
            props = f.get("properties") or {}
            scored.append((d, props.get("name") or props.get("ident") or "机场", lat2, lon2))
    scored.sort(key=lambda x: x[0])
    return [{"category": "airport", "name": name, "lat": la, "lon": lo, "distance_km": round(d, 2)}
            for d, name, la, lo in scored[:limit]]


def _bbox_for_radius(lat: float, lon: float, radius_km: float) -> tuple[float, float, float, float]:
    dlat = radius_km / 111.0
    dlon = radius_km / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    return (lat - dlat, lon - dlon, lat + dlat, lon + dlon)


async def _build_candidate(origin_lat: float, origin_lon: float, target: dict[str, Any],
                           weather: dict[str, Any]) -> dict[str, Any]:
    """单个候选目的地：直线距离判定 profile → 尝试真实路由 → 天气修正时长；
    路由失败则退回直线距离估计（routed=False，清楚标注不是真实路网结果）。"""
    dist_km = ne.haversine_km(origin_lat, origin_lon, target["lat"], target["lon"])
    profile = ee.classify_profile(dist_km)
    try:
        route = await _osrm_route(origin_lon, origin_lat, target["lon"], target["lat"], profile)
    except Exception:  # noqa: BLE001
        route = None

    if route:
        duration_s, weather_note = ee.adjust_duration_for_weather(route["duration_s"], profile, weather)
        return {
            **target, "profile": profile, "routed": True,
            "distance_km": round(route["distance_m"] / 1000.0, 2),
            "duration_s": round(duration_s), "weather_note": weather_note,
            "geometry": route["geometry"],
        }
    duration_s = ee.fallback_eta_seconds(dist_km, profile, weather)
    return {
        **target, "profile": profile, "routed": False,
        "distance_km": round(dist_km, 2), "duration_s": round(duration_s),
        "weather_note": "路网数据暂不可达，按直线距离粗略估计",
        "geometry": None,
    }


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90, description="疏散起点纬度")],
    lon: Annotated[float, Query(ge=-180, le=180, description="疏散起点经度")],
    radius_km: Annotated[float, Query(
        ge=MIN_RADIUS_KM, le=MAX_RADIUS_KM, description="待疏散区域半径(km)")] = DEFAULT_RADIUS_KM,
    search_radius_km: Annotated[float, Query(
        ge=MIN_RADIUS_KM, le=MAX_SEARCH_RADIUS_KM, description="疏散目的地搜索半径(km)")] = DEFAULT_SEARCH_RADIUS_KM,
    at: Annotated[str | None, Query(description="历史气象日期(UTC, YYYY-MM-DD)；留空取实时")] = None,
) -> Any:
    """人员疏散推演：域内人口估算 + 五类目的地候选（人防/广场/车站/机场/对外
    高速）的真实路网路由耗时（按当前/历史气象修正）+ 综合最优选择。"""
    key = f"evac:{lat:.4f}:{lon:.4f}:{radius_km}:{search_radius_km}:{at or 'now'}"
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    pop_bbox = _bbox_for_radius(lat, lon, radius_km)
    search_bbox = _bbox_for_radius(lat, lon, search_radius_km)

    wx_res, osm_res, targets_res, airports_res = await asyncio.gather(
        _fetch_weather(lat, lon, at),
        _fetch_osm_context(pop_bbox),
        _fetch_evacuation_targets(search_bbox),
        _nearest_airports(lat, lon),
        return_exceptions=True,
    )

    sources = {"weather": "ok", "population": "ok", "targets": "ok", "airports": "ok", "routing": "ok"}

    if isinstance(wx_res, BaseException):
        sources["weather"] = "unavailable"
        weather: dict[str, Any] = {
            "temperature_c": 15.0, "humidity": 60.0, "precipitation": 0.0,
            "cloud_cover": 30.0, "wind_speed_kmh": 10.0, "wind_from_deg": 270.0,
            "observed_at": None, "mode": "default",
        }
    else:
        weather = wx_res  # type: ignore[assignment]

    osm_elements: list[dict] = [] if isinstance(osm_res, BaseException) else osm_res
    if isinstance(osm_res, BaseException):
        sources["population"] = "unavailable"

    target_elements: list[dict] = [] if isinstance(targets_res, BaseException) else targets_res
    if isinstance(targets_res, BaseException):
        sources["targets"] = "unavailable"

    airports: list[dict[str, Any]] = [] if isinstance(airports_res, BaseException) else airports_res
    if isinstance(airports_res, BaseException):
        sources["airports"] = "unavailable"

    places: list[dict[str, Any]] = []
    population_estimated = False
    for el in osm_elements:
        place = parse_place(el)
        if place:
            place["distance_km"] = ne.haversine_km(lat, lon, place["lat"], place["lon"])
            places.append(place)
            if place.get("population_estimated"):
                population_estimated = True
    population = ee.population_within_radius(places, radius_km)

    by_category: dict[str, list[dict[str, Any]]] = {k: [] for k in CATEGORY_ZH}
    grouped: dict[str, list[dict[str, Any]]] = {}
    for el in target_elements:
        t = parse_evacuation_target(el)
        if not t:
            continue
        t["distance_km"] = ne.haversine_km(lat, lon, t["lat"], t["lon"])
        grouped.setdefault(t["category"], []).append(t)

    shortlist: list[dict[str, Any]] = list(airports)
    for items in grouped.values():
        items.sort(key=lambda x: x["distance_km"])
        shortlist.extend(items[:CANDIDATES_PER_CATEGORY])

    built = await asyncio.gather(
        *[_build_candidate(lat, lon, t, weather) for t in shortlist], return_exceptions=True)

    routing_degraded = False
    for c in built:
        if isinstance(c, BaseException):
            continue
        by_category[c["category"]].append(c)
        if not c["routed"]:
            routing_degraded = True
    if routing_degraded:
        sources["routing"] = "degraded"

    for cat in by_category:
        by_category[cat].sort(key=lambda c: c["duration_s"])

    best_overall: dict[str, Any] | None = None
    for items in by_category.values():
        for c in items:
            if best_overall is None or c["duration_s"] < best_overall["duration_s"]:
                best_overall = c

    def _strip_geometry(c: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in c.items() if k != "geometry"}

    features: list[dict[str, Any]] = [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
         "properties": {"effect": "origin", "label": "疏散起点"}},
        {"type": "Feature",
         "geometry": {"type": "Polygon", "coordinates": [ne.circle_polygon(lat, lon, radius_km)]},
         "properties": {"effect": "affected-area", "radius_km": round(radius_km, 2), "label": "待疏散区域"}},
    ]
    for items in by_category.values():
        for c in items:
            features.append({
                "type": "Feature", "geometry": {"type": "Point", "coordinates": [c["lon"], c["lat"]]},
                "properties": {"effect": "destination", "category": c["category"], "name": c["name"],
                               "duration_s": c["duration_s"], "distance_km": c["distance_km"],
                               "routed": c["routed"]},
            })
            if c.get("geometry"):
                features.append({
                    "type": "Feature", "geometry": c["geometry"],
                    # duration_s 冗余存一份到路线要素本身——前端疏散进度条按
                    # "已过时间 / 该候选自己的耗时" 算走过比例，需要在不查
                    # destination 要素的情况下就能拿到这个值
                    "properties": {"effect": "route", "category": c["category"], "name": c["name"],
                                   "duration_s": c["duration_s"]},
                })

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "population_estimate": round(population),
            "population_estimated": population_estimated,
            "weather": weather,
            "by_category": {k: [_strip_geometry(c) for c in items] for k, items in by_category.items()},
            "best_overall": _strip_geometry(best_overall) if best_overall else None,
        },
        "meta": {
            "origin": {"lat": lat, "lon": lon},
            "radius_km": radius_km, "search_radius_km": search_radius_km,
            "category_names": CATEGORY_ZH,
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": ee.DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
