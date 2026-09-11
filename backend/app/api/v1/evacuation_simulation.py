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
import hashlib
import json
import math
import time
from dataclasses import replace
from collections.abc import Sequence
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.services import evacuation_effects as ee
from app.services import hazard_field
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

# GeoJSON 会进入本地几何判定和前端地图；1 MB 防止单个请求耗尽服务端与浏览器内存。
MAX_HAZARD_FEATURES_BYTES = 1 * 1024 * 1024

# 每个目的地类别最多进入路由计算的候选数——OSRM 是逐个候选发请求，
# 类别数(5) × 每类候选数太大会让一次推演打出几十个外部请求。
CANDIDATES_PER_CATEGORY = 3
AIRPORT_LIMIT = 2
AIRPORT_MAX_KM = 150.0

CATEGORY_ZH: dict[str, str] = {
    "shelter": "人防/掩蔽设施", "plaza": "广场/开阔地", "station": "火车站/铁路站",
    "airport": "机场", "highway": "对外高速/快速路",
}


class HazardBody(BaseModel):
    """只接受已出图的危险要素，保证疏散判定与用户当前看到的推演一致。"""

    model_config = ConfigDict(extra="forbid")

    kind: str
    label: str
    features: list[dict[str, Any]]

    @field_validator("kind")
    @classmethod
    def validate_kind(cls, value: str) -> str:
        if value not in hazard_field.HAZARD_KINDS:
            raise ValueError(f"hazard.kind 非法；合法值：{', '.join(hazard_field.HAZARD_KINDS)}")
        return value

    @field_validator("features")
    @classmethod
    def validate_features_size(cls, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        try:
            size = len(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode())
        except (TypeError, ValueError) as exc:
            raise ValueError("hazard.features 必须可序列化为标准 JSON") from exc
        if size > MAX_HAZARD_FEATURES_BYTES:
            raise ValueError("hazard.features 序列化后不能超过 1 MB")
        return value


class EvacuationHazardRequest(BaseModel):
    """POST 与 GET 共用同一组范围常量，避免两个入口对可推演区域产生分歧。"""

    model_config = ConfigDict(extra="forbid")

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    radius_km: float = Field(default=DEFAULT_RADIUS_KM, ge=MIN_RADIUS_KM, le=MAX_RADIUS_KM)
    search_radius_km: float = Field(
        default=DEFAULT_SEARCH_RADIUS_KM, ge=MIN_RADIUS_KM, le=MAX_SEARCH_RADIUS_KM
    )
    at: str | None = None
    hazard: HazardBody | None = None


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


def _validation_detail(error: ValidationError) -> str:
    """POST 明确把输入问题归为 400，避免调用方把格式错误当成可重试的上游故障。"""
    messages = []
    for item in error.errors():
        location = ".".join(str(part) for part in item["loc"]) or "请求体"
        messages.append(f"{location}: {item['msg']}")
    return "请求参数无效：" + "；".join(messages)


async def _parse_hazard_request(request: Request) -> EvacuationHazardRequest:
    try:
        payload = await request.json()
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="请求体必须是合法 JSON") from exc
    try:
        return EvacuationHazardRequest.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(status_code=400, detail=_validation_detail(exc)) from exc


def _cache_key(lat: float, lon: float, radius_km: float, search_radius_km: float,
               at: str | None, hazard: HazardBody | None) -> str:
    key = f"evac:{lat:.4f}:{lon:.4f}:{radius_km}:{search_radius_km}:{at or 'now'}"
    if hazard is None:
        return key
    serialized = json.dumps(hazard.features, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    digest = hashlib.sha256(serialized.encode()).hexdigest()
    return f"{key}:hazard:{hazard.kind}:{hazard.label}:{digest}"


def _positive_number(value: Any) -> float | None:
    """风速或距离不完整时保留未知，不能把错误输入收敛为看似精确的时间窗。"""
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) and number > 0 else None


def _fallout_length_km(zone: hazard_field.HazardZone, features: list[dict[str, Any]]) -> float | None:
    """使用原始要素的顺风长度；几何外形不能可靠反推爆心到羽流末端的距离。"""
    for feature in features:
        properties = feature.get("properties")
        if (isinstance(properties, dict) and properties.get("effect") == "fallout"
                and feature.get("geometry") == zone.geometry):
            return _positive_number(properties.get("length_km"))
    return None


def _estimate_fallout_arrivals(zones: list[hazard_field.HazardZone],
                               features: list[dict[str, Any]], weather: dict[str, Any]) -> tuple[
                                   list[hazard_field.HazardZone], bool]:
    """沉降要素未携带风速时才借用本次气象估算，绝不覆盖上游已有的推演抵达时间。"""
    wind_kmh = _positive_number(weather.get("wind_speed_kmh"))
    if wind_kmh is None:
        return zones, False
    estimated = False
    completed: list[hazard_field.HazardZone] = []
    for zone in zones:
        if zone.source_effect != "fallout" or zone.arrival_s is not None:
            completed.append(zone)
            continue
        length_km = _fallout_length_km(zone, features)
        if length_km is None:
            completed.append(zone)
            continue
        completed.append(replace(zone, arrival_s=length_km / wind_kmh * 3600.0))
        estimated = True
    return completed, estimated


def _deadline_note(already_present: bool, deadline_s: float | None) -> str | None:
    """说明时间窗这个数字到底是什么，避免被当成精确的撤离截止时刻。

    时间步类推演（野火 1/3/6/12 小时火场、海啸到达时间圈）给出的多边形语义是
    「**不晚于** 该时刻被波及」，所以由它反推的窗口是一个**上界**——真实危险可能
    更早抵达。截止时间往乐观方向偏是危险方向，必须讲清楚，不能让用户把"富余
    3328 秒"当成真的还有这么多时间。
    """
    if already_present:
        return "危险已作用于疏散起点（瞬时效应），不存在「赶在危险到达前撤离」的时间窗。"
    if deadline_s is None:
        return None
    return "时间窗取自推演的时间步多边形，语义是「不晚于此刻被波及」，属于上界；实际抵达可能更早，请留足余量。"


def _summarize_crossings(crossed: Sequence[hazard_field.HazardZone]) -> list[dict[str, Any]]:
    """把路线穿越到的危险区压成"每个严重等级只保留最具代表性的一条"。

    多数灾害推演产出的是**以作用点为中心的同心环**（超压/热辐射/辐射剂量各若干档），
    而疏散起点往往就在中心——于是每一条路线都"穿越"了全部十几个环，字面上没错，
    却把真正要紧的信息（最严重的是什么）埋进了一长串噪声里，前端还要为每个候选
    渲染十几行。真实核推演实测就是这个样子。

    这里按严重等级去重（`line_crossings` 已按严重程度降序），完整条数另由
    `route_crosses_count` 如实给出，不隐瞒总量。
    """
    seen: set[str] = set()
    summary: list[dict[str, Any]] = []
    for zone in crossed:
        if zone.severity in seen:
            continue
        seen.add(zone.severity)
        summary.append({"label": zone.label, "severity": zone.severity})
    return summary


def _hazard_rank(candidate: dict[str, Any]) -> int:
    """把未取得路线几何视为未知而非安全，避免降级数据抢占已验证安全路线。"""
    safety = candidate["safety"]
    if safety == "safe":
        if candidate["route_crosses"] == [] and candidate["in_time"] is not False:
            return 1
        return 2
    return 3 if safety == "marginal" else 4


async def _simulate(lat: float, lon: float, radius_km: float, search_radius_km: float,
                    at: str | None, hazard: HazardBody | None = None) -> Any:
    """集中保留既有取数和降级流程，让两个 HTTP 入口只在输入校验方式上不同。"""
    key = _cache_key(lat, lon, radius_km, search_radius_km, at, hazard)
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

    zones: list[hazard_field.HazardZone] = []
    fallout_arrival_estimated = False
    if hazard is not None:
        zones = hazard_field.zones_from_features(hazard.kind, hazard.features)
        if hazard.kind == "nuclear":
            zones, fallout_arrival_estimated = _estimate_fallout_arrivals(zones, hazard.features, weather)
        sources["hazard"] = "ok" if zones else "unavailable"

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

    deadline_s: float | None = None
    origin_in_hazard: str | None = None
    hazard_already_present = False
    if hazard is not None:
        origin_in_hazard, _ = hazard_field.point_severity(zones, lon, lat)
        deadline_s = hazard_field.earliest_arrival(zones, lon, lat)
        # arrival_s == 0 表示危险**已经作用在起点上**（冲击波/烈度这类瞬时效应）。
        # 此时"能否赶在危险到达前撤离"这个问题根本不成立：再快也没用，危险已经发生。
        # 若照常算成 in_time=False，等于告诉用户"你来不及了"——那暗示"再快点就能赶上"，
        # 是彻头彻尾的误导。真实核推演实测正是这样把所有候选都标成了"来不及"。
        # 改为：保留 deadline_s=0 供前端识别，但时间窗判定一律置 null（不适用）。
        if deadline_s is not None and deadline_s <= 0:
            hazard_already_present = True
            deadline_s_effective: float | None = None
        else:
            deadline_s_effective = deadline_s
        for items in by_category.values():
            for candidate in items:
                severity, zone = hazard_field.point_severity(zones, candidate["lon"], candidate["lat"])
                candidate["hazard_at_destination"] = severity
                candidate["safety"] = (
                    "unsafe" if severity in {"lethal", "severe"}
                    else "marginal" if severity == "moderate" else "safe"
                )
                candidate["safety_reason"] = zone.label if zone is not None else None
                geometry = candidate.get("geometry")
                coordinates = geometry.get("coordinates") if isinstance(geometry, dict) else None
                if candidate["routed"] and isinstance(coordinates, list):
                    crossed_zones = hazard_field.line_crossings(zones, coordinates)
                    candidate["route_crosses"] = _summarize_crossings(crossed_zones)
                    candidate["route_crosses_count"] = len(crossed_zones)
                    candidate["route_worst_severity"] = (
                        crossed_zones[0].severity if crossed_zones else None
                    )
                else:
                    # routed=False 时没有真实路线几何，**"未知"不能用空数组冒充"未穿越"**。
                    candidate["route_crosses"] = None
                    candidate["route_crosses_count"] = None
                    candidate["route_worst_severity"] = None
                if deadline_s_effective is None:
                    candidate["in_time"] = None
                    candidate["time_margin_s"] = None
                else:
                    margin = deadline_s_effective - candidate["duration_s"]
                    candidate["in_time"] = candidate["duration_s"] <= deadline_s_effective
                    candidate["time_margin_s"] = margin

    for cat in by_category:
        if hazard is None:
            by_category[cat].sort(key=lambda c: c["duration_s"])
        else:
            by_category[cat].sort(key=lambda c: (_hazard_rank(c), c["duration_s"]))

    all_candidates = [candidate for items in by_category.values() for candidate in items]
    if hazard is None:
        best_overall = min(all_candidates, key=lambda c: c["duration_s"], default=None)
    else:
        best_overall = min(all_candidates, key=lambda c: (_hazard_rank(c), c["duration_s"]), default=None)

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
            destination_properties = {
                "effect": "destination", "category": c["category"], "name": c["name"],
                "duration_s": c["duration_s"], "distance_km": c["distance_km"],
                "routed": c["routed"],
            }
            if hazard is not None:
                destination_properties["safety"] = c["safety"]
            features.append({
                "type": "Feature", "geometry": {"type": "Point", "coordinates": [c["lon"], c["lat"]]},
                "properties": destination_properties,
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

    summary: dict[str, Any] = {
        "population_estimate": round(population),
        "population_estimated": population_estimated,
        "weather": weather,
        "by_category": {k: [_strip_geometry(c) for c in items] for k, items in by_category.items()},
        "best_overall": _strip_geometry(best_overall) if best_overall else None,
    }
    if hazard is not None:
        summary["hazard"] = {
            "kind": hazard.kind,
            "label": hazard.label,
            "zone_count": len(zones),
            "origin_in_hazard": origin_in_hazard,
            "deadline_s": deadline_s,
            # 危险是否已经作用在起点上（瞬时效应）。此时时间窗判定不适用，
            # 各候选的 in_time/time_margin_s 一律为 null——绝不能报成"来不及"。
            "hazard_already_present": hazard_already_present,
            "deadline_note": _deadline_note(hazard_already_present, deadline_s_effective),
            "advisory": hazard_field.advisory(hazard.kind),
            "safe_candidate_count": sum(c["safety"] == "safe" for c in all_candidates),
            "unsafe_candidate_count": sum(c["safety"] == "unsafe" for c in all_candidates),
        }
        if hazard.kind == "nuclear" and any(zone.source_effect == "fallout" for zone in zones):
            # 该布尔值让前端能够把本端气象补算与上游推演的原始输出明确区分。
            summary["hazard"]["fallout_arrival_estimated"] = fallout_arrival_estimated

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": summary,
        "meta": {
            "origin": {"lat": lat, "lon": lon},
            "radius_km": radius_km, "search_radius_km": search_radius_km,
            "category_names": CATEGORY_ZH,
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": (
                f"{ee.DISCLAIMER} {hazard_field.DISCLAIMER_SUFFIX}" if hazard is not None else ee.DISCLAIMER
            ),
        },
    }
    _cache[key] = (now, result)
    return result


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
    return await _simulate(lat, lon, radius_km, search_radius_km, at)


@router.post("/simulate")
async def simulate_with_hazard(request: Request) -> Any:
    """按当前屏幕中的灾害几何评估目的地、路线与时间窗，不重跑任何灾害模型。"""
    body = await _parse_hazard_request(request)
    return await _simulate(body.lat, body.lon, body.radius_km, body.search_radius_km, body.at, body.hazard)
