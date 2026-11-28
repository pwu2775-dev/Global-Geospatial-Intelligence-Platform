"""供水供电异常推演 API：在用户框选的分析范围内，把供给侧（发电站/变电站/水厂/
污水厂/泵站/水塔）、需求侧（医院/学校/工业/机场/充电站/住宅区）与网络廊道
（电力线/管线）综合成一次可落图的断电断水影响推演。

数据来源三条链路，全部按"增强项不是前置条件"的原则处理：
1. Overpass（OSM）：选区内的设施点与管线/电力线廊道——本推演的**核心输入**，
   不可用时整个影响分析降级为仅返回范围框与说明，meta.sources.osm=unavailable；
2. WRI 全球电厂清单（项目能源面板同一数据链路，``app.services.power_plants``）：
   选区内电厂的**真实装机容量与燃料类型**快照，比 OSM 的 plant:output 标签
   覆盖好得多；不可用时容量推算退回 OSM 自报容量，meta.sources.power_plants
   标 unavailable；
3. source_kind 灾害来源（台风/洪水/海啸/野火/地震）：由其他推演面板联动传入，
   把"整体停运"上界假设切换为按灾害类型的损毁比例区间假设——独立推演不传。

bbox 约定与项目其他 Overpass 消费方一致：``南,西,北,东``；跨度限制 0.5°
（约 55 km）——管线与电力线是全量几何查询，范围再大既会超时也没有推演价值。
"""

from __future__ import annotations

import asyncio
import time
from typing import Annotated, Any

import httpx
from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query

from app.services import power_plants
from app.services.nuclear_effects import haversine_km
from app.services.utility_effects import (
    DEMAND_ALLOW_UNNAMED,
    DISCLAIMER,
    HAZARD_DAMAGE,
    assess_demand_impact,
    bbox_area_km2,
    build_demand_notes,
    build_supply_summary,
    classify_demand,
    classify_supply,
    dedupe_by_distance,
    hazard_outage,
    IMPACT_LEVEL_LABEL,
    line_length_km,
    osm_plant_capacity_mw,
    parse_place_population,
    power_fuel_facets,
)

from ._errors import client_error
from .simulation import _OVERPASS_MIRRORS, _post_overpass

router = APIRouter(prefix="/simulation/utility", tags=["simulation"])

_CACHE_TTL = 600.0   #  同一 bbox/参数的重复推演 10 分钟内直接复用，省 Overpass 配额
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

_MAX_BBOX_SPAN_DEG = 0.5
# WRI 与 OSM 对同一座电厂的坐标差异通常在数百米内，距离小于该阈值视为同一座，
# 优先保留 WRI 条目（带装机容量）。
_WRI_DEDUPE_KM = 0.3


def _parse_bbox(raw: str) -> tuple[float, float, float, float] | None:
    """"南,西,北,东" → (s, w, n, e)；格式或范围不合法返回 None。"""
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if len(parts) != 4:
        return None
    try:
        s, w, n, e = (float(p) for p in parts)
    except ValueError:
        return None
    if not (-90 <= s < n <= 90 and -180 <= w < e <= 180):
        return None
    if n - s > _MAX_BBOX_SPAN_DEG or e - w > _MAX_BBOX_SPAN_DEG:
        return None
    return s, w, n, e


# ── Overpass 查询（镜像容错与 simulation.py 同一套思路，镜像记忆独立保存）────

_ok_mirror: str | None = None


async def _fetch_overpass(query: str) -> list[dict]:
    global _ok_mirror
    order = ([_ok_mirror] if _ok_mirror else []) + [
        m for m in _OVERPASS_MIRRORS if m != _ok_mirror
    ]
    last_exc: Exception | None = None
    for url in order:
        try:
            data = await _post_overpass(url, query)
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            continue
        _ok_mirror = url
        elements = data.get("elements")
        return elements if isinstance(elements, list) else []
    assert last_exc is not None
    raise last_exc


def _facility_query(s: float, w: float, n: float, e: float) -> str:
    """设施点查询（out center）：供给侧 + 需求侧（含交通设施）+ 聚落人口，一次查完。"""
    box = f"{s},{w},{n},{e}"
    return f"""[out:json][timeout:50];
(
  node["power"~"^(plant|substation)$"]({box});
  way["power"~"^(plant|substation)$"]({box});
  node["man_made"~"^(water_works|wastewater_plant|wastewater_facility|water_tower|pumping_station)$"]({box});
  way["man_made"~"^(water_works|wastewater_plant|wastewater_facility|water_tower|pumping_station)$"]({box});
  node["amenity"~"^(hospital|clinic|school|university|college|kindergarten|charging_station|ferry_terminal)$"]({box});
  way["amenity"~"^(hospital|clinic|school|university|college|kindergarten|charging_station|ferry_terminal)$"]({box});
  node["aeroway"="aerodrome"]({box});
  way["aeroway"="aerodrome"]({box});
  way["landuse"~"^(industrial|residential|harbour)$"]({box});
  node["railway"~"^(station|halt)$"]({box});
  way["railway"~"^(station|halt)$"]({box});
  node["place"~"^(city|town|village|suburb|neighbourhood|quarter)$"]({box});
);
out center 1500;"""


def _network_query(s: float, w: float, n: float, e: float) -> str:
    """廊道查询（out geom）：电力线/地埋电缆与管线，带完整折线几何。"""
    box = f"{s},{w},{n},{e}"
    return f"""[out:json][timeout:50];
(
  way["power"~"^(line|cable)$"]({box});
  way["man_made"="pipeline"]({box});
);
out geom 2000;"""


def _electrified_rail_query(s: float, w: float, n: float, e: float) -> str:
    """电气化铁路廊道查询（独立一条，避免与电力线/管线共抢 out 打印上限）：
    只取带 electrified 标签的 rail——未标注电气化属性的铁路不冒充。"""
    box = f"{s},{w},{n},{e}"
    return f"""[out:json][timeout:50];
(
  way["railway"="rail"]["electrified"]({box});
);
out geom 2000;"""


def _element_coords(el: dict) -> tuple[float, float] | None:
    if el.get("lat") is not None and el.get("lon") is not None:
        return float(el["lat"]), float(el["lon"])
    center = el.get("center") or {}
    if center.get("lat") is not None and center.get("lon") is not None:
        return float(center["lat"]), float(center["lon"])
    return None


def _element_geometry(el: dict) -> list[tuple[float, float]] | None:
    """way 的完整折线（out geom 输出），无几何返回 None。"""
    geom = el.get("geometry")
    if not isinstance(geom, list) or len(geom) < 2:
        return None
    coords = [(float(p["lat"]), float(p["lon"])) for p in geom
              if p.get("lat") is not None and p.get("lon") is not None]
    return coords if len(coords) >= 2 else None


@router.get("/simulate")
async def simulate(
    bbox: Annotated[str, Query(description='分析范围"南,西,北,东"，跨度不超过 0.5°')],
    kind: Annotated[str, Query(description="故障类型：power / water / both")] = "both",
    duration_hours: Annotated[float, Query(ge=1, le=720, description="假设停运持续时长(小时)")] = 24.0,
    source_kind: Annotated[str | None, Query(description="灾害来源（storm/flood/tsunami/wildfire/earthquake），由其他推演联动传入；留空按整体停运假设")] = None,
) -> Any:
    """供水供电异常推演：选区内供给侧停运假设 + 需求侧依赖分级 + 管网廊道统计。

    source_kind 给定时（来自风暴/洪水/海啸/野火/地震推演的联动），供给侧假设
    从"整体停运"切换为该灾害的损毁比例区间；kind/duration_hours 语义不变。
    """
    if kind not in ("power", "water", "both"):
        return client_error({"error": "kind 仅接受 power / water / both", "features": []})
    parsed = _parse_bbox(bbox)
    if parsed is None:
        return client_error({
            "error": f"bbox 须为\"南,西,北,东\"四数，范围合法且跨度不超过 {_MAX_BBOX_SPAN_DEG}°（约 55 km），请缩小范围后重试",
            "features": [],
        })
    s, w, n, e = parsed
    if source_kind is not None and source_kind not in HAZARD_DAMAGE:
        return client_error({
            "error": f"未知灾害来源 {source_kind}，仅支持 {'/'.join(HAZARD_DAMAGE)}",
            "features": [],
        })

    key = f"util:{bbox}:{kind}:{duration_hours}:{source_kind or 'free'}"
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    sources = {"osm": "ok", "power_plants": "ok"}

    # 三条 Overpass 查询并发打出去；任何一条整体失败只降级对应部分
    facility_future = asyncio.create_task(_fetch_overpass(_facility_query(s, w, n, e)))
    network_future = asyncio.create_task(_fetch_overpass(_network_query(s, w, n, e)))
    rail_future = asyncio.create_task(_fetch_overpass(_electrified_rail_query(s, w, n, e)))
    try:
        elements = await facility_future
    except Exception:  # noqa: BLE001
        sources["osm"] = "unavailable"
        elements = []
    network_elements: list[dict] = []
    rail_elements: list[dict] = []
    if sources["osm"] == "ok":
        try:
            network_elements = await network_future
        except Exception:  # noqa: BLE001
            network_elements = []   # 廊道缺失只影响管网统计，设施分析照常
        try:
            rail_elements = await rail_future
        except Exception:  # noqa: BLE001
            rail_elements = []      # 电气化铁路廊道缺失同理
    else:
        # facility 查询失败时 network/rail 两个任务永不被 await——取消它们，
        # 否则任务异常无人取回（"Task exception was never retrieved"，审查报告 2.33）
        for pending in (network_future, rail_future):
            if not pending.done():
                pending.cancel()
    network_failed = sources["osm"] == "ok" and not network_elements
    rail_failed = sources["osm"] == "ok" and not rail_elements

    # WRI 电厂清单：与能源面板同一条数据链路（本地优先），失败不致命
    wri_plants: list[dict] = []
    wri_meta: dict[str, Any] = {}
    try:
        wri_plants, wri_meta = await power_plants.load()
    except Exception:  # noqa: BLE001
        sources["power_plants"] = "unavailable"
        wri_plants = []
    wri_in_bbox = [
        {**p, "source": "wri"}
        for p in wri_plants
        if p.get("lat") is not None and p.get("lon") is not None
        and s <= p["lat"] <= n and w <= p["lon"] <= e
    ]

    # ── 解析 OSM 要素 ────────────────────────────────────────────────────────
    supply_points: list[dict] = []
    demand_points: list[dict] = []
    places: list[dict] = []
    for el in elements:
        tags = el.get("tags") or {}
        coords = _element_coords(el)
        if coords is None:
            continue
        lat, lon = coords
        supply = classify_supply(tags)
        if supply is not None:
            rec = {"name": tags.get("name"), "lat": lat, "lon": lon, **supply}
            if supply["utility"] == "power":
                rec["osm_capacity_mw"] = osm_plant_capacity_mw(tags)
            supply_points.append(rec)
            continue
        sector = classify_demand(tags)
        if sector is not None:
            name = tags.get("name")
            if not name and sector not in DEMAND_ALLOW_UNNAMED:
                continue
            demand_points.append({
                "name": name or f"（未命名{sector}）",
                "sector": sector, "lat": lat, "lon": lon,
            })
            continue
        place = parse_place_population(tags)
        if place is not None:
            kind_label, pop, estimated = place
            places.append({
                "name": tags.get("name") or "（未命名聚落）", "kind": kind_label,
                "population": pop, "population_estimated": estimated,
                "lat": lat, "lon": lon,
            })

    # ── 供给侧：WRI 优先，OSM 电厂按 300 m 去重后合并 ────────────────────────
    wri_capacity = None
    if wri_in_bbox:
        caps = [p["capacity_mw"] for p in wri_in_bbox if p.get("capacity_mw") is not None]
        wri_capacity = sum(caps) if caps else None
    merged_plants = [{**p, "capacity_mw": p.get("capacity_mw")} for p in wri_in_bbox]
    osm_plants = [f for f in supply_points if f["utility"] == "power" and f.get("name")]
    osm_plants = dedupe_by_distance(osm_plants, ("lat", "lon"), _WRI_DEDUPE_KM)
    merged_plants.extend(osm_plants)
    fuel_mix = power_fuel_facets([p for p in merged_plants if p.get("primary_fuel") or p.get("source") == "wri"])

    hazard = hazard_outage(source_kind, wri_capacity) if source_kind else None

    # ── 需求侧影响分级 ───────────────────────────────────────────────────────
    demand_assessed: list[dict] = []
    for f in demand_points:
        impact = assess_demand_impact(f["sector"], kind, duration_hours)
        if impact["impact_level"] <= 0:
            continue
        demand_assessed.append({**f, **impact})
    demand_assessed.sort(key=lambda f: (-f["impact_level"], f["sector"], f["name"]))

    demand_counts: dict[str, int] = {}
    for f in demand_points:
        demand_counts[f["sector"]] = demand_counts.get(f["sector"], 0) + 1
    affected_population = sum(p["population"] for p in places) if places else None
    population_estimated = any(p["population_estimated"] for p in places)

    # ── 管网廊道 ─────────────────────────────────────────────────────────────
    power_line_km = pipeline_km = 0.0
    power_segments = pipeline_segments = 0
    network_features: list[dict] = []
    for el in network_elements:
        tags = el.get("tags") or {}
        coords = _element_geometry(el)
        if coords is None:
            continue
        if tags.get("power") in ("line", "cable"):
            length = line_length_km(coords)
            power_line_km += length
            power_segments += 1
            network_features.append({
                "type": "Feature",
                "geometry": {"type": "LineString",
                             "coordinates": [[lon, lat] for lat, lon in coords]},
                "properties": {"effect": "utility-network", "utility": "power",
                               "kind": f"power={tags.get('power')}",
                               "length_km": round(length, 2),
                               "name": tags.get("name") or tags.get("operator")},
            })
        elif tags.get("man_made") == "pipeline":
            length = line_length_km(coords)
            pipeline_km += length
            pipeline_segments += 1
            network_features.append({
                "type": "Feature",
                "geometry": {"type": "LineString",
                             "coordinates": [[lon, lat] for lat, lon in coords]},
                "properties": {"effect": "utility-network", "utility": "water",
                               "kind": "man_made=pipeline",
                               "substance": tags.get("substance"),
                               "length_km": round(length, 2),
                               "name": tags.get("name") or tags.get("operator")},
            })

    # 电气化铁路廊道（第三条并发查询）：牵引供电失电即停运，按里程统计
    rail_km = 0.0
    rail_segments = 0
    for el in rail_elements:
        tags = el.get("tags") or {}
        coords = _element_geometry(el)
        if coords is None or tags.get("railway") != "rail":
            continue
        length = line_length_km(coords)
        rail_km += length
        rail_segments += 1
        network_features.append({
            "type": "Feature",
            "geometry": {"type": "LineString",
                         "coordinates": [[lon, lat] for lat, lon in coords]},
            "properties": {"effect": "utility-network", "utility": "rail",
                           "kind": "railway=rail (electrified)",
                           "electrified": tags.get("electrified"),
                           "length_km": round(length, 2),
                           "name": tags.get("name") or tags.get("operator")},
        })

    # ── 组装 features：范围框 → 廊道 → 供给侧 → 需求侧 → 聚落 ────────────────
    ring = [[w, s], [e, s], [e, n], [w, n], [w, s]]
    features: list[dict[str, Any]] = [{
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [ring]},
        "properties": {
            "effect": "utility-area",
            "area_km2": round(bbox_area_km2(s, w, n, e), 1),
            "kind": kind, "duration_hours": duration_hours,
            "source_kind": source_kind,
        },
    }]
    features.extend(network_features)
    for f in supply_points:
        props: dict[str, Any] = {"effect": "utility-supply", "utility": f["utility"],
                                 "category": f["category"], "name": f["name"] or f"（未命名{f['category']}）"}
        if f["utility"] == "power" and f.get("osm_capacity_mw") is not None:
            props["osm_capacity_mw"] = f["osm_capacity_mw"]
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [f["lon"], f["lat"]]},
            "properties": props,
        })
    for f in demand_assessed:
        note = f["power_note"] if f["power_note"] else f["water_note"]
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [f["lon"], f["lat"]]},
            "properties": {"effect": "utility-demand", "sector": f["sector"],
                           "name": f["name"], "impact_level": f["impact_level"],
                           "impact_note": note},
        })
    for p in places:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
            "properties": {"effect": "utility-place", "name": p["name"],
                           "kind": p["kind"], "population": p["population"],
                           "population_estimated": p["population_estimated"]},
        })

    notes = build_demand_notes(kind, duration_hours, affected_population, source_kind)
    transport_sectors = ("地铁", "铁路", "港口")
    if kind in ("power", "both") and any(demand_counts.get(sec) for sec in transport_sectors):
        notes.append(
            "交通设施影响：地铁牵引供电与隧道通风/排水/信号同时失电，恢复送电后还须"
            "确认信号与轨道方可逐步恢复；电气化铁路依赖接触网，调度/CTC 系统降级会"
            "造成跨线大面积晚点；港口岸桥停机、冷藏箱断电。三者均无短期自备电源，"
            "影响持续到供电恢复。"
        )
    supply_summary = build_supply_summary(supply_points, wri_capacity, fuel_mix)

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "area_km2": round(bbox_area_km2(s, w, n, e), 1),
            "kind": kind, "duration_hours": duration_hours,
            "source_kind": source_kind,
            "hazard": hazard,
            "supply": supply_summary,
            "demand": {
                "counts": demand_counts,
                "assessed": [
                    {"name": f["name"], "sector": f["sector"],
                     "impact_level": f["impact_level"],
                     "impact_level_label": IMPACT_LEVEL_LABEL[f["impact_level"]],
                     "impact_note": f["power_note"] or f["water_note"],
                     "power_buffer_exceeded": f["power_buffer_exceeded"],
                     "water_buffer_exceeded": f["water_buffer_exceeded"]}
                    for f in demand_assessed
                ],
                "affected_population": affected_population,
                "population_estimated": population_estimated,
            },
            "network": {
                "power_line_km": round(power_line_km, 1), "power_segments": power_segments,
                "pipeline_km": round(pipeline_km, 1), "pipeline_segments": pipeline_segments,
                "electrified_rail_km": round(rail_km, 1), "rail_segments": rail_segments,
                "network_failed": network_failed, "rail_failed": rail_failed,
            },
            "notes": notes,
        },
        "meta": {
            "bbox": {"south": s, "west": w, "north": n, "east": e},
            "kind": kind, "duration_hours": duration_hours, "source_kind": source_kind,
            "wri_meta": {k: wri_meta.get(k) for k in ("source", "attribution")} if wri_meta else {},
            "counts": {
                "supply": len(supply_points), "demand": len(demand_points),
                "places": len(places), "network": len(network_features),
            },
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
