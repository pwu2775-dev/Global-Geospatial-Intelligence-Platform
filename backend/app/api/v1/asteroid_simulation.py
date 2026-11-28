"""小行星撞击推演 API：把 app.services.asteroid_effects 的撞击效应模型，与本平台
已有的实时数据链路（Open-Meteo 气象、Overpass 聚落/设施）组合成一次可落图的推演。

设计原则与核打击推演一致——**外部数据是增强项，不是前置条件**：气象决定热辐射
的大气透过率，Overpass 给出暴露人口与关键设施做伤亡/毁伤评估；任一失败时，
撞击效应环与进入轨迹仍必须照常返回（meta.sources 逐项标注，meta.degraded 置位）。

与核打击推演共用一套暴露评估链路（parse_place/parse_facility/estimate_casualties/
infrastructure_outage_summary），并新增进入轨迹（三维折线，地面投影在 MapLibre
的二维/三维地球模式下都可作为来向示意显示）。
"""

from __future__ import annotations

import asyncio
import math
import time
from typing import Annotated, Any

import httpx
from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query

from app.services import nuclear_effects as ne
from app.services.aisstream import ais_service
from app.services.asteroid_effects import (
    DISCLAIMER,
    DustContour,
    aircraft_zone_status,
    aviation_zone_status,
    build_notes,
    burst_height_m,
    clamp_ring_km,
    dust_plume_contours,
    ejecta_thickness_rings_km,
    entry_trajectory,
    final_crater,
    is_airburst,
    kinetic_energy,
    seismic_magnitude,
    tsunami_rings_km,
    vessel_zone_status,
)
from app.services.nuclear_effects import visibility_factor

from ._errors import client_error
from .aircraft import _fetch_adsb_region
from .simulation import (
    _OVERPASS_MIRRORS,
    _fetch_osm_context,
    _fetch_weather,
    _post_overpass,
    parse_facility,
    parse_place,
)

router = APIRouter(prefix="/simulation/asteroid", tags=["simulation"])

#: 与核打击推演同款超压档位中文说明（从 simulation.py 的语义复制，避免 import 私有常量）
_OP_LABELS: dict[int, str] = {
    20: "20 psi — 坚固钢筋混凝土建筑摧毁，接近全毁",
    10: "10 psi — 钢筋混凝土建筑严重破坏",
    5: "5 psi — 多数住宅倒塌，重伤与死亡广泛",
    3: "3 psi — 民用住宅严重受损",
    1: "1 psi — 玻璃普遍破碎，飞溅致伤",
}

_CACHE_TTL = 600.0   #  同一撞击点/参数的重复推演 10 分钟内直接复用，省 Overpass 配额
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

_MAX_CONTEXT_RADIUS_KM = 60.0   # OSM 暴露评估的最大查询半径（与核打击推演一致）
_MAX_AVIATION_RADIUS_KM = 250.0  # 尘羽航空影响评估的最大查询半径（机场/实时航空器）

# 各外部请求的硬超时上界（秒）。Overpass 单镜像 75s 超时 × 3 镜像轮询最坏 225s，
# 若与其他请求串行叠加会把响应拖到数分钟（前端 240s 已超时）。并发 + 逐项限时后，
# 整个端点的最坏耗时 ≈ max(各项上界) ≈ 100s。
_WEATHER_BOUND_S = 15.0
_OSM_BOUND_S = 100.0
_AIRPORTS_BOUND_S = 100.0
_AIRCRAFT_BOUND_S = 75.0


async def _bounded(aw: Any, seconds: float) -> Any:
    """给单个外部请求加总时长硬上界；超时抛 TimeoutError，由调用方降级。"""
    return await asyncio.wait_for(aw, timeout=seconds)


def _retrieve_on_done(task: "asyncio.Task") -> None:
    """任务完成时取回异常（若有），避免中途异常路径导致任务无人 await 时
    "Task exception was never retrieved" 告警（审查报告 2.33）。
    正常 await 的任务不受影响（异常已被 await 取回，重复取回无副作用）。"""
    if not task.cancelled():
        task.exception()

# 机场检索用 Overpass（镜像容错与 simulation/utility 同一套思路，记忆独立）
_airport_ok_mirror: str | None = None


async def _fetch_airports(bbox: tuple[float, float, float, float]) -> list[dict]:
    """尘羽影响范围内的机场（aeroway=aerodrome），out center。"""
    global _airport_ok_mirror
    s, w, n, e = bbox
    box = f"{s},{w},{n},{e}"
    query = f"""[out:json][timeout:50];
(
  node["aeroway"="aerodrome"]({box});
  way["aeroway"="aerodrome"]({box});
);
out center 300;"""
    order = ([_airport_ok_mirror] if _airport_ok_mirror else []) + [
        m for m in _OVERPASS_MIRRORS if m != _airport_ok_mirror
    ]
    last_exc: Exception | None = None
    for url in order:
        try:
            data = await _post_overpass(url, query)
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            continue
        _airport_ok_mirror = url
        elements = data.get("elements")
        return elements if isinstance(elements, list) else []
    assert last_exc is not None
    raise last_exc

# 天体成分预设（kg/m³）：彗星/冰质 ≈ 500，石质(球粒陨石) ≈ 3000，铁质 ≈ 7800。
DENSITY_PRESETS: list[dict[str, Any]] = [
    {"id": "icy", "name": "冰质/彗星", "density_kg_m3": 500,
     "note": "强度低，更小的直径即在高空解体"},
    {"id": "stony", "name": "石质（球粒陨石）", "density_kg_m3": 3000,
     "note": "最常见的小行星成分"},
    {"id": "iron", "name": "铁质", "density_kg_m3": 7800,
     "note": "强度高，通常能到达地面成坑（巴林杰型）"},
]

# 公开记载的撞击/空爆事件参考库——给推演一组真实的物理参数起点，
# 位置由用户自行指定（历史撞击点只在图上示意，不作为默认落点）。
ASTEROID_CATALOG: list[dict[str, Any]] = [
    {"id": "chelyabinsk", "name": "车里雅宾斯克（2013）", "diameter_m": 20,
     "velocity_km_s": 19.0, "density_kg_m3": 3300, "angle_deg": 18.0,
     "note": "空爆致约 1500 人受伤（玻璃破碎），无陨石坑", "source": "NASA/公开观测"},
    {"id": "tunguska", "name": "通古斯（1908）", "diameter_m": 60,
     "velocity_km_s": 15.0, "density_kg_m3": 3000, "angle_deg": 30.0,
     "note": "空爆压倒约 2000 km² 森林，无坑", "source": "公开调查估计"},
    {"id": "barringer", "name": "巴林杰陨石坑（约 5 万年前）", "diameter_m": 50,
     "velocity_km_s": 12.8, "density_kg_m3": 7800, "angle_deg": 45.0,
     "note": "铁质到达地面，形成约 1.2 km 直径的坑", "source": "公开地质调查"},
    {"id": "chicxulub", "name": "希克苏鲁伯（6600 万年前）", "diameter_m": 10000,
     "velocity_km_s": 20.0, "density_kg_m3": 3000, "angle_deg": 60.0,
     "note": "恐龙灭绝事件；本推演只能给出局部效应量级，撞击冬天等全球效应不在模型内",
     "source": "公开文献估计（直径/速度不确定性极大）"},
]


def _parse_catalog(id_: str) -> dict[str, Any] | None:
    return next((c for c in ASTEROID_CATALOG if c["id"] == id_), None)


@router.get("/catalog")
def catalog() -> dict[str, Any]:
    """历史撞击/空爆参考库与成分预设——供前端选一组真实量级的物理参数。"""
    return {"catalog": ASTEROID_CATALOG, "density_presets": DENSITY_PRESETS,
            "count": len(ASTEROID_CATALOG), "disclaimer": DISCLAIMER}


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90, description="撞击点纬度")],
    lon: Annotated[float, Query(ge=-180, le=180, description="撞击点经度")],
    diameter_m: Annotated[float, Query(ge=1, le=50000, description="直径(米)")] = 60.0,
    velocity_km_s: Annotated[float, Query(ge=11, le=72, description="进入速度(km/s)，11=太阳系天体下限")] = 19.0,
    density_kg_m3: Annotated[float, Query(ge=200, le=8000, description="密度(kg/m³)，200~8000")] = 3000.0,
    angle_deg: Annotated[float, Query(ge=15, le=90, description="进入角(度)，15~90，90=垂直")] = 45.0,
    approach_azimuth_deg: Annotated[float, Query(ge=0, le=360, description="来向方位角，0=从正北方向飞来")] = 0.0,
    ocean_impact: Annotated[bool, Query(description="海洋撞击（计算撞击海啸环）；是否海洋由调用方判断")] = False,
    asteroid_id: Annotated[str | None, Query(description="参考库 id，给定后覆盖直径/速度/密度/角度")] = None,
) -> Any:
    """小行星撞击推演：动能当量 + 空爆判定 + 冲击波/热辐射/火球/成坑/喷出物/
    撞击海啸 + 地震震级 + 进入轨迹 + 暴露人口与设施毁伤（与核打击推演同链路）。"""
    if asteroid_id:
        entry = _parse_catalog(asteroid_id)
        if entry is None:
            return client_error({"error": f"未知参考条目 {asteroid_id}", "features": []})
        diameter_m = float(entry["diameter_m"])
        velocity_km_s = float(entry["velocity_km_s"])
        density_kg_m3 = float(entry["density_kg_m3"])
        angle_deg = float(entry["angle_deg"])

    key = (f"ast:{lat:.4f}:{lon:.4f}:{diameter_m}:{velocity_km_s}:{density_kg_m3}:"
           f"{angle_deg}:{approach_azimuth_deg}:{ocean_impact}")
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    sources = {"weather": "ok", "population": "ok"}
    fallback_weather: dict[str, Any] = {
        "temperature_c": 20.0, "humidity": 50.0, "precipitation": 0.0,
        "cloud_cover": 30.0, "wind_speed_kmh": 15.0, "wind_from_deg": 270.0,
        "observed_at": None, "mode": "fallback",
    }

    mass, energy_j, yield_kt = kinetic_energy(diameter_m, velocity_km_s, density_kg_m3)
    airburst = is_airburst(diameter_m, density_kg_m3)
    burst: str = "air" if airburst else "surface"
    burst_h = burst_height_m(diameter_m) if airburst else 0.0

    # 暴露评估 bbox 只依赖效应半径；热辐射半径取 visibility=1 的上界先算一个
    # 略大的 bbox，让 Overpass 查询与气象请求**并发**出发（结果集略大，
    # 下方仍按真实 max_r 过滤）。串行等待 Overpass 是此前响应拖到数分钟的主因。
    prov_max_r = min(max(
        [min(ne.overpressure_radius_km(yield_kt, psi, burst), _MAX_CONTEXT_RADIUS_KM)
         for psi in ne.OVERPRESSURE_LEVELS]
        + [min(ne.thermal_radius_km(yield_kt, d, 1.0), _MAX_CONTEXT_RADIUS_KM)
           for d in (3, 2, 1)]
        + [min(ne.fireball_radius_km(yield_kt, burst), _MAX_CONTEXT_RADIUS_KM)],
        default=1.0), _MAX_CONTEXT_RADIUS_KM)
    pdlat = prov_max_r / 111.0
    pdlon = prov_max_r / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    prov_bbox = (max(lat - pdlat, -90.0), lon - pdlon, min(lat + pdlat, 90.0), lon + pdlon)

    weather_task = asyncio.create_task(_bounded(_fetch_weather(lat, lon, None), _WEATHER_BOUND_S))
    osm_task = asyncio.create_task(_bounded(_fetch_osm_context(prov_bbox), _OSM_BOUND_S))
    # 函数中段（效应计算等）可能抛异常跳过后续 await——注册回调消费任务异常（审查 2.33）
    weather_task.add_done_callback(_retrieve_on_done)
    osm_task.add_done_callback(_retrieve_on_done)
    weather: dict[str, Any]
    try:
        weather = await weather_task
    except Exception:  # noqa: BLE001
        sources["weather"] = "unavailable"
        weather = fallback_weather
    visibility = visibility_factor(weather["cloud_cover"], weather["humidity"], weather["precipitation"])

    # ── 撞击尘羽（航空影响）：下风向羽流，借火山灰三级浓度阈值 ─────────────
    dust_contours: list[DustContour] = dust_plume_contours(
        yield_kt, float(weather["wind_speed_kmh"]), float(weather["wind_from_deg"]))
    dust_rings: list[tuple[float, list[list[float]]]] = []   # 浓度降序，供状态判定
    dust_summary: list[dict[str, Any]] = []

    # ── 效应半径（核标度律 + 撞击专属项）────────────────────────────────────
    clamped = False
    features: list[dict[str, Any]] = []

    # 进入轨迹（三维折线；地面投影在 MapLibre 二维/三维地球下都显示来向）
    features.append({
        "type": "Feature",
        "geometry": {"type": "LineString",
                     "coordinates": entry_trajectory(lat, lon, approach_azimuth_deg, burst, burst_h)},
        "properties": {"effect": "trajectory", "approach_azimuth_deg": approach_azimuth_deg,
                       "velocity_km_s": velocity_km_s, "burst": burst},
    })

    # 尘羽浓度等值线（下风向羽流）：浓度越高越不透明，由外向内画
    for contour in sorted(dust_contours, key=lambda c: -c.length_km):
        ring = ne.plume_polygon(lat, lon, contour.bearing_deg, contour.length_km, contour.width_km)
        dust_rings.append((contour.concentration, ring))
        dust_summary.append({
            "concentration_mg_m3": contour.concentration,
            "length_km": round(contour.length_km, 1),
            "width_km": round(contour.width_km, 1),
            "label": contour.label,
        })
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [ring]},
            "properties": {"effect": "dust",
                           "concentration_mg_m3": contour.concentration,
                           "length_km": round(contour.length_km, 1),
                           "label": f"尘羽 {contour.concentration:g} mg/m³ · {contour.label}"},
        })

    tsunami_rings: list[tuple[float, float]] = []   # (波幅 m, 半径 km)，供船舶毁伤判定
    if ocean_impact:
        if airburst:
            d_tc_m = max(diameter_m, 50.0)   # 空爆不成坑，用直径作为保守空腔量级
        else:
            d_tc_m = final_crater(diameter_m, velocity_km_s, density_kg_m3, angle_deg)["diameter_m"] / 1.25
        for ring in reversed(tsunami_rings_km(d_tc_m)):
            r = clamp_ring_km(ring["radius_km"])
            tsunami_rings.append((ring["amplitude_m"], r))
            features.append({
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [ne.circle_polygon(lat, lon, r)]},
                "properties": {"effect": "tsunami", "amplitude_m": ring["amplitude_m"],
                               "radius_km": round(r, 2),
                               "label": f"波幅 ≥{ring['amplitude_m']:g} m"},
            })

    thermal_summary: list[dict[str, Any]] = []
    for degree in (3, 2, 1):
        raw = ne.thermal_radius_km(yield_kt, degree, visibility)
        clamped = clamped or raw > clamp_ring_km(raw)
        r = clamp_ring_km(raw)
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [ne.circle_polygon(lat, lon, r)]},
            "properties": {"effect": "thermal", "degree": degree, "radius_km": round(r, 3),
                           "label": {3: "三度烧伤", 2: "二度烧伤", 1: "一度烧伤"}[degree]},
        })
        thermal_summary.append({"degree": degree, "radius_km": round(r, 3)})

    op_rings: list[tuple[int, float]] = []
    op_summary: list[dict[str, Any]] = []
    for psi in ne.OVERPRESSURE_LEVELS:   # 1,3,5,10,20 由外向内
        raw = ne.overpressure_radius_km(yield_kt, psi, burst)
        clamped = clamped or raw > clamp_ring_km(raw)
        r = clamp_ring_km(raw)
        op_rings.append((psi, r))
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [ne.circle_polygon(lat, lon, r)]},
            "properties": {"effect": "overpressure", "psi": psi, "radius_km": round(r, 3),
                           "label": _OP_LABELS[psi]},
        })
        op_summary.append({"psi": psi, "radius_km": round(r, 3), "label": _OP_LABELS[psi]})
    op_summary.sort(key=lambda o: o["radius_km"])

    crater_info: dict[str, Any] | None = None
    ejecta_rings: list[dict[str, float]] = []
    if not airburst:
        crater_info = final_crater(diameter_m, velocity_km_s, density_kg_m3, angle_deg)
        d_tc_m = crater_info["diameter_m"] / 1.25
        crater_r_km = clamp_ring_km(crater_info["diameter_m"] / 2000.0)
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon",
                         "coordinates": [ne.circle_polygon(lat, lon, max(crater_r_km, 0.001), steps=64)]},
            "properties": {"effect": "crater", "radius_km": round(crater_r_km, 4),
                           "depth_m": round(crater_info["depth_m"], 1)},
        })
        ejecta_rings = ejecta_thickness_rings_km(d_tc_m)
        for ring in reversed(ejecta_rings):   # 薄的外圈先画
            r = clamp_ring_km(ring["radius_km"])
            features.append({
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [ne.circle_polygon(lat, lon, r)]},
                "properties": {"effect": "ejecta", "thickness_m": ring["thickness_m"],
                               "radius_km": round(r, 2),
                               "label": f"喷出物 ≥{ring['thickness_m']:g} m"},
            })

    fireball_r = clamp_ring_km(ne.fireball_radius_km(yield_kt, burst))
    features.append({
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [ne.circle_polygon(lat, lon, max(fireball_r, 0.001))]},
        "properties": {"effect": "fireball", "radius_km": round(fireball_r, 4)},
    })
    features.append({
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {"effect": "ground-zero", "label": "撞击点"},
    })

    # ── 暴露评估（与核打击推演同链路）────────────────────────────────────────
    ring_radii = [r for _, r in op_rings] + [t["radius_km"] for t in thermal_summary] + [fireball_r]
    ring_radii += [e["radius_km"] for e in ejecta_rings]
    max_r = min(max(max(ring_radii, default=1.0), 1.0), _MAX_CONTEXT_RADIUS_KM)

    affected_places: list[dict[str, Any]] = []
    affected_facilities: list[dict[str, Any]] = []

    # ── 航空/海事影响评估范围 ────────────────────────────────────────────────
    # 尘羽只在触地撞击且当量足够时出现；评估范围取尘羽顺风长与效应环的较大者，
    # 钳制在 250 km（ADS-B 瓦片是 5° 网格，再大既慢也没有判定意义）
    aviation_radius = min(max(
        [c.length_km for c in dust_contours] + [max_r],
        default=max_r,
    ), _MAX_AVIATION_RADIUS_KM)
    alat = aviation_radius / 111.0
    alon = aviation_radius / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    av_bbox = (max(lat - alat, -90.0), lon - alon, min(lat + alat, 90.0), lon + alon)

    # 机场检索与 ADS-B 航空器也并发出发——此前串行排在 OSM 暴露评估之后，
    # 上游一慢整体就堆到数分钟（前端 240s 超时直接挂死）
    airports_future = asyncio.create_task(_bounded(_fetch_airports(av_bbox), _AIRPORTS_BOUND_S))
    aircraft_future = asyncio.create_task(
        _bounded(_fetch_adsb_region(av_bbox[1], av_bbox[0], av_bbox[3], av_bbox[2]),
                 _AIRCRAFT_BOUND_S))
    airports_future.add_done_callback(_retrieve_on_done)
    aircraft_future.add_done_callback(_retrieve_on_done)

    try:
        elements = await osm_task   # 函数开头已与气象并发出发
    except Exception:  # noqa: BLE001
        sources["population"] = "unavailable"
        elements = []
    for el in elements:
        place = parse_place(el)
        if place:
            dist = ne.haversine_km(lat, lon, place["lat"], place["lon"])
            if dist <= max_r:
                affected_places.append({**place, "distance_km": round(dist, 2)})
            continue
        fac = parse_facility(el)
        if fac:
            dist = ne.haversine_km(lat, lon, fac["lat"], fac["lon"])
            if dist <= max_r:
                damage = ne.classify_damage(dist, op_rings, terrain_shielded=False)
                # infrastructure_outage_summary 读 damage_severity 键（核推演同一约定）
                affected_facilities.append(
                    {**fac, **damage, "damage_severity": damage["severity"],
                     "distance_km": round(dist, 2)})

    affected_places.sort(key=lambda p: p["distance_km"])
    affected_facilities.sort(key=lambda f: f["distance_km"])
    casualties = ne.estimate_casualties(affected_places, op_rings)
    outage = ne.infrastructure_outage_summary(affected_facilities)

    # ── 航空影响评估：尘羽范围内机场运行状态 + 实时在空航空器 ────────────────
    # 尘羽只在触地撞击且当量足够时出现；评估范围取尘羽顺风长与效应环的较大者，
    # 钳制在 250 km（ADS-B 瓦片是 5° 网格，再大既慢也没有判定意义）
    airports: list[dict[str, Any]] = []
    try:
        airport_elements = await airports_future
    except Exception:  # noqa: BLE001
        sources["airports"] = "unavailable"
        airport_elements = []
    else:
        sources["airports"] = "ok"
    for el in airport_elements:
        tags = el.get("tags") or {}
        coords = None
        if el.get("lat") is not None and el.get("lon") is not None:
            coords = (float(el["lat"]), float(el["lon"]))
        elif (el.get("center") or {}).get("lat") is not None:
            c = el["center"]
            coords = (float(c["lat"]), float(c["lon"]))
        if coords is None:
            continue
        alat_, alon_ = coords
        dist = ne.haversine_km(lat, lon, alat_, alon_)
        if dist > aviation_radius:
            continue
        airports.append({
            "name": tags.get("name") or "（未命名机场）",
            "iata": tags.get("iata") or tags.get("iata_code"),
            "lat": alat_, "lon": alon_, "distance_km": round(dist, 2),
            "status": aviation_zone_status(dist, alon_, alat_, op_rings, dust_rings),
        })
    airports.sort(key=lambda a: a["distance_km"])

    aircraft_list: list[dict[str, Any]] = []
    try:
        live_aircraft = await aircraft_future
        sources["aircraft"] = "ok"
    except Exception:  # noqa: BLE001
        sources["aircraft"] = "unavailable"
        live_aircraft = []
    for ac in live_aircraft:
        aclat, aclon = ac.latitude, ac.longitude
        dist = ne.haversine_km(lat, lon, aclat, aclon)
        if dist > aviation_radius:
            continue
        status = aircraft_zone_status(dist, aclon, aclat, op_rings, dust_rings)
        aircraft_list.append({
            "icao24": ac.icao24,
            "callsign": (ac.callsign or "").strip() or None,
            "lat": aclat, "lon": aclon,
            "altitude_m": ac.altitude, "on_ground": ac.on_ground,
            "heading": ac.heading, "velocity": ac.velocity,
            "distance_km": round(dist, 2), "status": status,
        })
    aircraft_list.sort(key=lambda a: a["distance_km"])
    aircraft_status_counts: dict[str, int] = {}
    for a in aircraft_list:
        aircraft_status_counts[a["status"]] = aircraft_status_counts.get(a["status"], 0) + 1

    # ── 船舶毁伤评估：项目内 AIS 内存快照（同步零延迟）───────────────────────
    # 海上评估范围比航空更大：撞击海啸的威胁半径可达数百公里，取
    # max(航空评估半径, 最大海啸环) 并钳制 600 km。
    marine_radius = min(max([r for _, r in tsunami_rings] + [aviation_radius],
                            default=aviation_radius), 600.0)
    mlat = marine_radius / 111.0
    mlon = marine_radius / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    ships: list[dict[str, Any]] = []
    ship_matched = 0
    try:
        live_ships, ship_matched = ais_service.get_ships_in_bbox(
            lon - mlon, max(lat - mlat, -90.0), lon + mlon, min(lat + mlat, 90.0), 5000)
        sources["ships"] = "ok" if (live_ships or ais_service.connected) else "unavailable"
    except Exception:  # noqa: BLE001
        sources["ships"] = "unavailable"
        live_ships = []
    for sp in live_ships:
        splat, splon = sp.get("latitude"), sp.get("longitude")
        if splat is None or splon is None:
            continue
        dist = ne.haversine_km(lat, lon, splat, splon)
        if dist > marine_radius:
            continue
        ships.append({
            "mmsi": sp.get("mmsi"), "name": sp.get("name") or None,
            "type_name": sp.get("type_name"), "sog": sp.get("sog"),
            "lat": splat, "lon": splon,
            "heading": sp.get("heading") if sp.get("heading") is not None else sp.get("cog"),
            "distance_km": round(dist, 2),
            "status": vessel_zone_status(dist, splon, splat, op_rings, tsunami_rings, dust_rings),
        })
    ships.sort(key=lambda s: s["distance_km"])
    ship_status_counts: dict[str, int] = {}
    for s in ships:
        ship_status_counts[s["status"]] = ship_status_counts.get(s["status"], 0) + 1

    # 在空航空器与船舶逐架/逐船落图（青点=航空器，橙点=船舶）
    for a in aircraft_list[:200]:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [a["lon"], a["lat"]]},
            "properties": {"effect": "aircraft", "icao24": a["icao24"],
                           "callsign": a["callsign"], "status": a["status"],
                           "altitude_m": a["altitude_m"], "heading": a["heading"],
                           "distance_km": a["distance_km"]},
        })
    for s in ships[:300]:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [s["lon"], s["lat"]]},
            "properties": {"effect": "ship", "mmsi": s["mmsi"], "name": s["name"],
                           "type_name": s["type_name"], "sog": s["sog"], "heading": s["heading"],
                           "status": s["status"], "distance_km": s["distance_km"]},
        })

    notes = build_notes(yield_kt, burst, ocean_impact, clamped, airburst)
    if dust_contours:
        notes.append(
            "尘羽浓度分级借用公开的火山灰航空阈值（4/2/0.2 mg/m³），羽流几何是按当量"
            "与风速缩放的量级示意，不是 VAAC 灰云预报；实际尘羽散布受大气分层与"
            "颗粒粒径谱影响，可偏离数倍。"
        )
    notes.append(
        f"航空影响评估范围约 {aviation_radius:.0f} km：机场来自 OSM 检索、在空航空器"
        "来自社区 ADS-B 站网（观测值非全量，覆盖不均），状态判定为瞬间快照。"
    )
    notes.append(
        f"船舶毁伤评估范围约 {marine_radius:.0f} km（覆盖海啸威胁环）：船舶来自"
        " AISStream 实时流（观测值非全量，近岸覆盖远好于远洋），状态判定为瞬间快照，"
        "海啸波幅阈值按公开海啸安全实践的量级取 0.5 m 起。"
    )

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "diameter_m": diameter_m, "velocity_km_s": velocity_km_s,
            "density_kg_m3": density_kg_m3, "angle_deg": angle_deg,
            "approach_azimuth_deg": approach_azimuth_deg, "ocean_impact": ocean_impact,
            "mass_kg": round(mass, 1), "energy_j": energy_j,
            "yield_kt": round(yield_kt, 2), "yield_mt": round(yield_kt / 1000.0, 3),
            "burst": burst, "burst_height_m": round(burst_h, 1) if airburst else None,
            "crater": ({"diameter_km": round(crater_info["diameter_m"] / 1000.0, 3),
                        "depth_m": round(crater_info["depth_m"], 1)} if crater_info else None),
            # 尘柱/云几何：借用核爆蘑菇云经验表按当量换算（量级示意，撞击尘柱略宽）
            "cloud": {**ne.mushroom_cloud_dimensions(yield_kt), "estimated": True},
            "ejecta_rings": ejecta_rings,
            "seismic_mw": round(seismic_magnitude(energy_j), 2),
            "thermal_rings": thermal_summary,
            "overpressure_rings": op_summary,
            "casualties": casualties,
            "affected_places": affected_places[:50],
            "affected_facilities": affected_facilities[:50],
            "infrastructure_outage": outage,
            "dust_plume": {
                "enabled": bool(dust_contours),
                "downwind_bearing_deg": round((float(weather["wind_from_deg"]) + 180.0) % 360.0, 1) if dust_contours else None,
                "wind_speed_kmh": weather["wind_speed_kmh"] if dust_contours else None,
                "contours": dust_summary,
                "aviation_radius_km": round(aviation_radius, 1),
            },
            "aviation": {
                "airports": airports[:30],
                "airports_total": len(airports),
                "aircraft": aircraft_list[:40],
                "aircraft_total": len(aircraft_list),
                "aircraft_status_counts": aircraft_status_counts,
            },
            "marine": {
                "radius_km": round(marine_radius, 1),
                "ships": ships[:60],
                "ships_total": len(ships),
                "ships_matched": ship_matched,
                "ship_status_counts": ship_status_counts,
            },
            "notes": notes,
        },
        "meta": {
            "impact_point": {"lat": lat, "lon": lon},
            "asteroid_id": asteroid_id,
            "weather": {"visibility_factor": round(visibility, 2), "mode": weather.get("mode")},
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
