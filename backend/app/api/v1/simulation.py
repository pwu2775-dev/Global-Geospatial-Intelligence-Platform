"""推演模拟 API：把 app.services.nuclear_effects 的纯效应模型，与本平台已有的
实时数据链路（Open-Meteo 气象/高程、Overpass OSM 人口与设施）组合成一次可落图的推演。

设计原则——**外部数据是增强项，不是前置条件**：气象决定热辐射衰减与沉降羽流朝向、
高程给出爆心地形、Overpass 给出人口与关键设施暴露，但这三者任意一个失败时，
核心效应环仍必须照常算出并返回（meta.sources 逐项标注可用性，meta.degraded 置位）。
把这类"锦上添花的数据源"做成硬依赖，会让一个本来完全可用的推演因为一次限流而整体不可用。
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

from ._errors import client_error
from .osint import _fetch_elevation_batch

router = APIRouter(prefix="/simulation", tags=["simulation"])

_CACHE_TTL = 600.0   #  同一爆心/当量的重复推演 10 分钟内直接复用，主要是省 Overpass 配额
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

# 纯文本：前端按原样渲染，不要在这里写 Markdown 标记
DISCLAIMER = (
    "本推演基于公开出版的核武器效应标度律（Glasstone & Dolan《The Effects of "
    "Nuclear Weapons》1977、OTA《The Effects of Nuclear War》1979），用于后果评估与"
    "防灾研究的量级估算，不含任何武器设计信息。结果受起爆高度、地形遮蔽、建筑形式、"
    "气象垂直廓线等本模型未建模或仅粗略近似的因素影响，不可作为精确预测使用。"
)

# OSM 上大量聚落缺 population 标签，按聚落等级给出的缺省量级（人）。
# 结果里会标 population_estimated=True，前端必须把它与实测人口区分展示。
DEFAULT_POPULATION: dict[str, int] = {
    "city": 150_000,
    "town": 15_000,
    "village": 1_500,
    "suburb": 20_000,
}

_FACILITY_RULES: tuple[tuple[str, str, str], ...] = (
    # (tag key, tag value 前缀匹配, 中文分类)——"电力"/"供水"/"通信" 三类会额外汇总进
    # infrastructure_outage_summary，改动这三类的判定标准要同步检查那边的分类名对应关系。
    ("amenity", "hospital", "医疗"),
    ("amenity", "clinic", "医疗"),
    ("power", "plant", "电力"),
    ("power", "substation", "电力"),
    ("aeroway", "aerodrome", "航空"),
    ("man_made", "water_works", "供水"),
    ("emergency", "fire_station", "应急"),
    ("amenity", "fire_station", "应急"),
    # 通信基站：OSM 里手机/无线基站最常见的标法是 man_made=mast（含铁塔本身，未必
    # 全是通信塔，但缺乏更精确的公开分类标签，这是可用信息里最接近的近似）；
    # 云服务商机房用 telecom=data_center（数据中心专用标签，命中率不如基站高但准确）。
    ("man_made", "mast", "通信"),
    ("telecom", "data_center", "通信"),
    # 治安/行政/军事——关心的是"这类关键指挥/保障单位有没有在毁伤范围内"，
    # 不参与 infrastructure_outage_summary（那是电力/供水/通信管网中断的专项汇总，
    # 政府/警察/军事的"瘫痪"语义不一样，硬塞进同一套断供状态描述会文不对题）。
    ("amenity", "police", "警察"),
    ("amenity", "townhall", "政府"),
    ("office", "government", "政府"),
    ("landuse", "military", "军事"),
    ("military", "base", "军事"),
    ("military", "bunker", "军事"),
    ("military", "airfield", "军事"),
)

# Overpass 查询的最大 bbox 半径：沉降羽流可延伸数百公里，但对那么大的范围做
# OSM 全要素查询既会超时也没有意义（暴露人口评估的主体是冲击波/热辐射范围）。
_MAX_CONTEXT_RADIUS_KM = 60.0


# ══ 纯逻辑（可独立单测）═══════════════════════════════════════════════════════

def downwind_bearing(wind_from_deg: float) -> float:
    """气象风向(风从哪个方位吹来) → 下风方位角(羽流指向)。差 180°。"""
    return (wind_from_deg + 180.0) % 360.0


def _element_coords(el: dict) -> tuple[float, float] | None:
    if el.get("lat") is not None and el.get("lon") is not None:
        return float(el["lat"]), float(el["lon"])
    center = el.get("center") or {}
    if center.get("lat") is not None and center.get("lon") is not None:
        return float(center["lat"]), float(center["lon"])
    return None


def parse_place(el: dict) -> dict[str, Any] | None:
    """把一个 OSM place 要素解析成人口点；非聚落或无坐标返回 None。"""
    tags = el.get("tags") or {}
    kind = tags.get("place")
    if kind not in DEFAULT_POPULATION:
        return None
    coords = _element_coords(el)
    if coords is None:
        return None
    raw = tags.get("population")
    try:
        pop = int(float(str(raw).replace(",", "").strip()))
        estimated = False
        if pop <= 0:
            raise ValueError
    except (TypeError, ValueError):
        pop = DEFAULT_POPULATION[kind]
        estimated = True
    return {
        "name": tags.get("name") or "（未命名聚落）",
        "kind": kind, "population": pop, "population_estimated": estimated,
        "lat": coords[0], "lon": coords[1],
    }


def parse_facility(el: dict) -> dict[str, Any] | None:
    """把一个 OSM 要素解析成关键设施；未分类或无名称返回 None
    （无名要素在清单里只会淹没真正有情报价值的条目）。"""
    tags = el.get("tags") or {}
    name = tags.get("name")
    if not name:
        return None
    coords = _element_coords(el)
    if coords is None:
        return None
    for key, value, category in _FACILITY_RULES:
        if tags.get(key) == value:
            return {"name": name, "category": category, "kind": f"{key}={value}",
                    "lat": coords[0], "lon": coords[1]}
    return None


def _poly(ring: list[list[float]], props: dict[str, Any]) -> dict[str, Any]:
    return {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]},
            "properties": props}


_OP_LABELS: dict[int, str] = {
    20: "20 psi — 坚固钢筋混凝土建筑摧毁，接近全毁",
    10: "10 psi — 钢筋混凝土建筑严重破坏",
    5: "5 psi — 多数住宅倒塌，重伤与死亡广泛",
    3: "3 psi — 民用住宅严重受损",
    1: "1 psi — 玻璃普遍破碎，飞溅致伤",
}
_THERMAL_LABELS: dict[int, str] = {
    3: "三度烧伤 — 全层皮肤烧毁，需外科处置",
    2: "二度烧伤 — 水疱、剧痛",
    1: "一度烧伤 — 红斑，类似重度晒伤",
}
_RAD_LABELS: dict[int, str] = {
    500: "500 rem — 早期核辐射，基本致死",
    100: "100 rem — 早期核辐射，急性放射病",
}


def compute_effects(lat: float, lon: float, yield_kt: float, burst: str,
                    fission_fraction: float, visibility: float,
                    wind_kmh: float, wind_from_deg: float) -> dict[str, Any]:
    """把各效应半径转成可落图的 GeoJSON 要素 + 结构化摘要。纯几何/纯计算，无 I/O。

    要素按"由外向内"的顺序放进 features，让前端直接顺序渲染时外圈不会盖住内圈；
    summary 里则一律按由内向外（半径升序）排列，便于人阅读。
    """
    features: list[dict[str, Any]] = []
    bearing = downwind_bearing(wind_from_deg)

    # 放射性沉降（仅地爆）——最外层，先画
    fallout = ne.fallout_contours(yield_kt, fission_fraction, wind_kmh, wind_from_deg, burst)  # type: ignore[arg-type]
    fallout_summary: list[dict[str, Any]] = []
    for c in sorted(fallout, key=lambda x: x.length_km, reverse=True):
        ring = ne.plume_polygon(lat, lon, bearing, c.length_km, c.width_km)
        features.append(_poly(ring, {
            "effect": "fallout", "dose_rate": c.dose_rate,
            "length_km": round(c.length_km, 2), "width_km": round(c.width_km, 2),
            "bearing_deg": round(bearing, 1),
            "label": f"{c.dose_rate} rad/h（H+1）— {c.label}",
        }))
    for c in sorted(fallout, key=lambda x: x.length_km):
        fallout_summary.append({"dose_rate": c.dose_rate, "length_km": round(c.length_km, 2),
                                "width_km": round(c.width_km, 2), "note": c.label})

    # 热辐射烧伤（一度最外）
    thermal_summary: list[dict[str, Any]] = []
    for degree in (1, 2, 3):
        r = ne.thermal_radius_km(yield_kt, degree, visibility)
        features.append(_poly(ne.circle_polygon(lat, lon, r), {
            "effect": "thermal", "degree": degree, "radius_km": round(r, 3),
            "label": _THERMAL_LABELS[degree],
        }))
        thermal_summary.append({"degree": degree, "radius_km": round(r, 3),
                                "label": _THERMAL_LABELS[degree]})
    thermal_summary.sort(key=lambda t: t["radius_km"])

    # 冲击波超压（由外向内画）
    op_summary: list[dict[str, Any]] = []
    op_rings: list[tuple[int, float]] = []
    for psi in ne.OVERPRESSURE_LEVELS:               # (1,3,5,10,20)：半径由大到小
        r = ne.overpressure_radius_km(yield_kt, psi, burst)  # type: ignore[arg-type]
        op_rings.append((psi, r))
        features.append(_poly(ne.circle_polygon(lat, lon, r), {
            "effect": "overpressure", "psi": psi, "radius_km": round(r, 3),
            "label": _OP_LABELS[psi],
        }))
        op_summary.append({"psi": psi, "radius_km": round(r, 3), "label": _OP_LABELS[psi]})
    op_summary.sort(key=lambda o: o["radius_km"])

    # 早期核辐射
    rad_summary: list[dict[str, Any]] = []
    for rem in (100, 500):
        r = ne.prompt_radiation_radius_km(yield_kt, rem)
        features.append(_poly(ne.circle_polygon(lat, lon, r), {
            "effect": "radiation", "rem": rem, "radius_km": round(r, 3),
            "label": _RAD_LABELS[rem],
        }))
        rad_summary.append({"rem": rem, "radius_km": round(r, 3), "label": _RAD_LABELS[rem]})
    rad_summary.sort(key=lambda x: x["radius_km"])

    # 火球
    fb = ne.fireball_radius_km(yield_kt, burst)  # type: ignore[arg-type]
    features.append(_poly(ne.circle_polygon(lat, lon, fb), {
        "effect": "fireball", "radius_km": round(fb, 4),
        "label": "火球 — 范围内一切物质汽化",
    }))

    # 弹坑（仅地爆，最内层）
    crater_r = ne.crater_radius_km(yield_kt, burst)  # type: ignore[arg-type]
    crater = {"radius_km": round(crater_r, 4),
              "depth_m": round(ne.crater_depth_m(yield_kt, burst), 1)}  # type: ignore[arg-type]
    if crater_r > 0:
        features.append(_poly(ne.circle_polygon(lat, lon, crater_r, steps=64), {
            "effect": "crater", "radius_km": crater["radius_km"],
            "label": f"弹坑 — 表观深度约 {crater['depth_m']} m",
        }))

    features.append({
        "type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {"effect": "ground-zero", "label": "爆心投影点"},
    })

    max_radius = max([r for _, r in op_rings] + [t["radius_km"] for t in thermal_summary])
    return {
        "type": "FeatureCollection", "features": features,
        "max_radius_km": round(max_radius, 3),
        "_op_rings": op_rings,
        "summary": {
            "cloud": ne.mushroom_cloud_dimensions(yield_kt),
            "fireball": {"radius_km": round(fb, 4)},
            "crater": crater,
            "overpressure": op_summary,
            "thermal": thermal_summary,
            "radiation": rad_summary,
            "fallout": fallout_summary,
        },
    }


# ══ 外部数据源（全部可失败，调用方负责降级）═══════════════════════════════════

async def _fetch_weather(lat: float, lon: float, at: str | None) -> dict[str, Any]:
    """爆心气象。at 为 None 取实时，否则取该 UTC 日期的历史再分析(Open-Meteo Archive)。"""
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
            i = min(12, len(times) - 1)      # 取当日正午，代表该日典型状况

            def pick(key: str, default: float) -> float:
                arr = h.get(key) or []
                v = arr[i] if i < len(arr) else None
                return float(v) if v is not None else default

            return {
                "temperature_c": pick("temperature_2m", 15.0),
                "humidity": pick("relative_humidity_2m", 60.0),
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
            "temperature_c": float(c.get("temperature_2m") or 15.0),
            "humidity": float(c.get("relative_humidity_2m") or 60.0),
            "precipitation": float(c.get("precipitation") or 0.0),
            "cloud_cover": float(c.get("cloud_cover") or 30.0),
            "wind_speed_kmh": float(c.get("wind_speed_10m") or 15.0),
            "wind_from_deg": float(c.get("wind_direction_10m") or 270.0),
            "observed_at": c.get("time"), "mode": "current",
        }


async def _fetch_elevation(lat: float, lon: float) -> float:
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "GGIP/1.0"}) as client:
        r = await client.get("https://api.open-meteo.com/v1/elevation",
                             params={"latitude": lat, "longitude": lon})
        r.raise_for_status()
        ev = r.json().get("elevation") or []
        return float(ev[0]) if ev else 0.0


_RELIEF_BEARINGS = 12          # 空爆高度地形遮挡检查：爆心周边取样方位数
_RELIEF_SAMPLE_KM = 2.0        # 取样半径——低空爆高度只关心紧邻爆心的地形，不是几十公里外的山
_PROFILE_STEPS = 3             # 每个人口点/设施到爆心的通视剖面取样段数（不含爆心本身）


def _dest_point(lat: float, lon: float, bearing_deg: float, distance_km: float) -> tuple[float, float]:
    """球面大圆目的点，与 nuclear_effects.destination_point 等价，避免额外依赖。"""
    return ne.destination_point(lat, lon, bearing_deg, distance_km)


def _relief_sample_points(lat: float, lon: float) -> list[tuple[float, float]]:
    """空爆高度地形遮挡检查用的取样点（爆心周边环）。"""
    return [_dest_point(lat, lon, 360.0 * i / _RELIEF_BEARINGS, _RELIEF_SAMPLE_KM)
            for i in range(_RELIEF_BEARINGS)]


def _line_profile_points(lat: float, lon: float, target_lat: float, target_lon: float,
                         steps: int = _PROFILE_STEPS) -> list[tuple[float, float]]:
    """爆心到某目标点之间的通视剖面取样点（不含爆心，含目标点本身），线性插值经纬度——
    人口/设施暴露判定只关心几十公里内的短距离，线性插值与大圆路径的偏差可忽略。"""
    return [(lat + (target_lat - lat) * i / steps, lon + (target_lon - lon) * i / steps)
            for i in range(1, steps + 1)]


# 多镜像容错（项目既定模式，与 humanitarian.py 的灾情图层同一套思路）：主站
# overpass-api.de 在本项目目标用户的常见网络环境下经常不可达，kumi/mail.ru
# 镜像次之更稳但慢。记住最近一次成功的镜像，后续请求优先走它。
_OVERPASS_MIRRORS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
_overpass_ok_mirror: str | None = None
# mail.ru 镜像实测慢，读超时要覆盖 QL 里的服务端 timeout(50s) 加传输时间。
_OVERPASS_TIMEOUT = httpx.Timeout(75.0, connect=10.0)


async def _post_overpass(url: str, query: str) -> dict:
    async with httpx.AsyncClient(timeout=_OVERPASS_TIMEOUT, headers={"User-Agent": "GGIP/1.0"}) as client:
        r = await client.post(url, data={"data": query})
        r.raise_for_status()
        return r.json()


async def _fetch_osm_context(bbox: tuple[float, float, float, float]) -> list[dict]:
    """一次 Overpass 查询同时取回聚落人口点与关键设施——两者的 bbox 相同，
    分两次查纯属浪费上游配额。按镜像顺序尝试，成功后记住可用镜像；全部失败
    则抛出最后一个异常，由调用方捕获并把 sources.population 标为 unavailable。
    """
    global _overpass_ok_mirror
    s, w, n, e = bbox
    box = f"{s},{w},{n},{e}"
    query = f"""[out:json][timeout:50];
(
  node["place"~"^(city|town|village|suburb)$"]({box});
  node["amenity"~"^(hospital|clinic|fire_station|police|townhall)$"]({box});
  way["amenity"~"^(hospital|clinic|fire_station|police|townhall)$"]({box});
  node["power"~"^(plant|substation)$"]({box});
  way["power"~"^(plant|substation)$"]({box});
  node["aeroway"="aerodrome"]({box});
  way["aeroway"="aerodrome"]({box});
  node["man_made"="water_works"]({box});
  node["man_made"="mast"]({box});
  node["telecom"="data_center"]({box});
  way["telecom"="data_center"]({box});
  node["office"="government"]({box});
  way["office"="government"]({box});
  way["landuse"="military"]({box});
  node["military"~"^(base|bunker|airfield)$"]({box});
  way["military"~"^(base|bunker|airfield)$"]({box});
);
out center 800;"""
    order = ([_overpass_ok_mirror] if _overpass_ok_mirror else []) + [
        m for m in _OVERPASS_MIRRORS if m != _overpass_ok_mirror
    ]
    last_exc: Exception | None = None
    for url in order:
        try:
            data = await _post_overpass(url, query)
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            continue
        _overpass_ok_mirror = url
        elements = data.get("elements")
        return elements if isinstance(elements, list) else []
    assert last_exc is not None
    raise last_exc


# ── 人员疏散推演专用：疏散目的地候选（人防设施/广场开阔地/铁路车站）───────────
# 机场另走 /places/airports（更完整的跑道级数据），公路对外通道另走 highway
# 抽样，均不进这次查询——与 _fetch_osm_context 的"人口+关键设施"是不同目的，
# 分开一次查询而非合并，避免两类调用方互相拖累对方的响应体积。

async def _fetch_evacuation_targets(bbox: tuple[float, float, float, float]) -> list[dict]:
    """一次 Overpass 查询取回人防/掩体、广场开阔地、铁路车站、对外高速/快速路
    四类候选（同一 bbox 一次查询，不因四个类别拆四次请求浪费上游配额）。
    镜像容错与 _fetch_osm_context 共用同一套顺序/记忆机制。"""
    global _overpass_ok_mirror
    s, w, n, e = bbox
    box = f"{s},{w},{n},{e}"
    query = f"""[out:json][timeout:50];
(
  node["emergency"="shelter"]({box});
  way["emergency"="shelter"]({box});
  node["amenity"="shelter"]({box});
  way["amenity"="shelter"]({box});
  node["building"="bunker"]({box});
  way["building"="bunker"]({box});
  node["military"="bunker"]({box});
  way["military"="bunker"]({box});
  node["emergency"="assembly_point"]({box});
  way["leisure"="park"]({box});
  way["landuse"="recreation_ground"]({box});
  way["highway"="pedestrian"]({box});
  node["railway"~"^(station|halt)$"]({box});
  way["highway"~"^(motorway|trunk)$"]({box});
);
out center 300;"""
    order = ([_overpass_ok_mirror] if _overpass_ok_mirror else []) + [
        m for m in _OVERPASS_MIRRORS if m != _overpass_ok_mirror
    ]
    last_exc: Exception | None = None
    for url in order:
        try:
            data = await _post_overpass(url, query)
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            continue
        _overpass_ok_mirror = url
        elements = data.get("elements")
        return elements if isinstance(elements, list) else []
    assert last_exc is not None
    raise last_exc


_SHELTER_TAGS = (("emergency", "shelter"), ("amenity", "shelter"),
                  ("building", "bunker"), ("military", "bunker"))
_PLAZA_TAGS = (("emergency", "assembly_point"), ("leisure", "park"),
               ("landuse", "recreation_ground"), ("highway", "pedestrian"))
_STATION_VALUES = ("station", "halt")
_HIGHWAY_EGRESS_VALUES = ("motorway", "trunk")

_EVAC_GENERIC_NAME = {
    "shelter": "人防/掩蔽设施", "plaza": "开阔广场/公园", "station": "铁路车站",
    "highway": "对外高速/快速路",
}


def parse_evacuation_target(el: dict) -> dict[str, Any] | None:
    """把一个 OSM 要素解析成疏散目的地候选；无坐标或不属于任一已知类别时
    返回 None。无 name 标签时落到按类别的通用称呼，而不是丢弃——人防工程/
    应急集合点/高速路段在 OSM 上很少有名字，丢弃会让这些类别几乎总是空的。

    高速/快速路的坐标取该路段 way 的几何中心（Overpass `out center`），
    只是"附近有一条对外主干道"的近似取样，不是精确匝道口位置。"""
    tags = el.get("tags") or {}
    coords = _element_coords(el)
    if coords is None:
        return None
    name = (tags.get("name") or "").strip() or None

    category: str | None = None
    if any(tags.get(k) == v for k, v in _SHELTER_TAGS):
        category = "shelter"
    elif any(tags.get(k) == v for k, v in _PLAZA_TAGS):
        category = "plaza"
    elif tags.get("railway") in _STATION_VALUES:
        category = "station"
    elif tags.get("highway") in _HIGHWAY_EGRESS_VALUES:
        category = "highway"
    if category is None:
        return None

    return {
        "category": category, "name": name or _EVAC_GENERIC_NAME[category],
        "lat": coords[0], "lon": coords[1],
    }


# ══ 路由 ═════════════════════════════════════════════════════════════════════

@router.get("/weapons")
def weapons() -> dict[str, Any]:
    """公开当量参考库——供前端选取一个当量数值，不含任何设计信息。"""
    return {"weapons": ne.WEAPON_CATALOG, "count": len(ne.WEAPON_CATALOG),
            "disclaimer": DISCLAIMER}


@router.get("/nuclear")
async def nuclear(
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    yield_kt: Annotated[float, Query(ge=0, le=100_000)] = 0,
    weapon_id: Annotated[str | None, Query()] = None,
    burst: Annotated[str, Query(pattern="^(air|surface)$")] = "air",
    burst_height_m: Annotated[float | None, Query(
        ge=0, le=20_000, description="自定义空爆高度(m)，仅对 burst=air 生效；留空用对 5psi 最优的起爆高度")] = None,
    fission_fraction: Annotated[float | None, Query(gt=0, le=1.0)] = None,
    at: Annotated[str | None, Query(description="历史气象日期 YYYY-MM-DD，留空取实时")] = None,
) -> Any:
    """核打击效应推演：效应环 + 沉降羽流 + 实时气象/地形/人口/设施综合评估。

    当量来源二选一：直接给 yield_kt，或给 weapon_id 从公开参考库取当量与裂变份额。
    空爆(burst=air)可用 burst_height_m 自定义起爆高度；若周边地形最高点达到或超过
    该高度，火球会直接触及地表，本接口据此把整场推演降级为等效接触地爆
    （meta.terrain_obstructs_burst 会标出这一判定，不会静默地只改变效应半径却不说明原因）。
    """
    weapon: dict[str, Any] | None = None
    if weapon_id:
        weapon = next((w for w in ne.WEAPON_CATALOG if w["id"] == weapon_id), None)
        if weapon is None:
            return client_error({"error": f"未知型号 {weapon_id}", "features": []})
        yield_kt = float(weapon["yield_kt"])
        if fission_fraction is None:
            fission_fraction = float(weapon["fission_fraction"])
    if yield_kt <= 0:
        return client_error({"error": "当量必须大于 0，或指定 weapon_id", "features": []})
    if fission_fraction is None:
        fission_fraction = 0.5

    key = (f"nuke:{lat:.4f}:{lon:.4f}:{yield_kt}:{burst}:{burst_height_m}:"
           f"{fission_fraction}:{at or 'now'}")
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    requested_burst_height = (burst_height_m if burst_height_m is not None
                              else ne.optimum_burst_height_m(yield_kt, 5))

    # 气象/高程/(仅空爆)爆心周边地形起伏并发拉取；任何一个失败都只降级它自己那一部分
    wx_task = asyncio.create_task(_fetch_weather(lat, lon, at))
    elev_task = asyncio.create_task(_fetch_elevation(lat, lon))
    relief_points = _relief_sample_points(lat, lon) if burst == "air" else []
    relief_task = asyncio.create_task(
        _fetch_elevation_batch([p[0] for p in relief_points], [p[1] for p in relief_points])
    ) if relief_points else None
    gather_targets = [wx_task, elev_task] + ([relief_task] if relief_task else [])
    gathered = await asyncio.gather(*gather_targets, return_exceptions=True)
    wx_res, elev_res = gathered[0], gathered[1]
    relief_res = gathered[2] if relief_task else None

    sources = {"weather": "ok", "elevation": "ok", "population": "ok"}
    if isinstance(wx_res, BaseException):
        sources["weather"] = "unavailable"
        # 温带内陆的典型状况——纯为让物理计算有个可用的输入，meta 里已标注不可用
        weather: dict[str, Any] = {"temperature_c": 15.0, "humidity": 60.0, "precipitation": 0.0,
                                   "cloud_cover": 30.0, "wind_speed_kmh": 15.0,
                                   "wind_from_deg": 270.0, "observed_at": None, "mode": "fallback"}
    else:
        weather = wx_res  # type: ignore[assignment]
    elevation_m = None if isinstance(elev_res, BaseException) else float(elev_res)
    if elevation_m is None:
        sources["elevation"] = "unavailable"

    # 空爆高度 vs 地形：relief_res 是绝对高程列表，减去爆心地面高程得到相对起伏
    peak_relief_m: float | None = None
    if relief_task is not None and not isinstance(relief_res, BaseException) and relief_res:
        valid = [v for v in relief_res if v is not None]
        if valid and elevation_m is not None:
            peak_relief_m = max(valid) - elevation_m
    obstructed = burst == "air" and ne.airburst_terrain_obstructed(requested_burst_height, peak_relief_m)
    effective_burst = "surface" if obstructed else burst

    visibility = ne.visibility_factor(weather["cloud_cover"], weather["humidity"],
                                      weather["precipitation"])
    effects = compute_effects(lat, lon, yield_kt, effective_burst, fission_fraction, visibility,
                              weather["wind_speed_kmh"], weather["wind_from_deg"])
    op_rings: list[tuple[int, float]] = effects["_op_rings"]

    # 人口/设施暴露：查询范围限制在冲击波+热辐射的最大半径内
    radius = min(effects["max_radius_km"], _MAX_CONTEXT_RADIUS_KM)
    dlat = radius / 111.0
    dlon = radius / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    places: list[dict[str, Any]] = []
    facilities: list[dict[str, Any]] = []
    try:
        elements = await _fetch_osm_context((lat - dlat, lon - dlon, lat + dlat, lon + dlon))
    except Exception:  # noqa: BLE001
        sources["population"] = "unavailable"
        elements = []
    for el in elements:
        place = parse_place(el)
        if place:
            place["distance_km"] = ne.haversine_km(lat, lon, place["lat"], place["lon"])
            places.append(place)
            continue
        fac = parse_facility(el)
        if fac:
            fac["distance_km"] = round(ne.haversine_km(lat, lon, fac["lat"], fac["lon"]), 2)
            facilities.append(fac)

    # 地形通视遮蔽：只在拿得到爆心高程时才判定（没有基准高程就没法判断"更高/更低"）
    sources["terrain_shielding"] = "skipped"
    if elevation_m is not None and (places or facilities):
        profile_points: list[tuple[float, float]] = []
        spans: list[tuple[int, int]] = []   # 每个目标在 profile_points 里的 [start, end)
        for target in places + facilities:
            pts = _line_profile_points(lat, lon, target["lat"], target["lon"])
            spans.append((len(profile_points), len(profile_points) + len(pts)))
            profile_points.extend(pts)
        try:
            elevs = await _fetch_elevation_batch([p[0] for p in profile_points],
                                                  [p[1] for p in profile_points])
        except Exception:  # noqa: BLE001
            elevs = None
        if elevs is None:
            sources["terrain_shielding"] = "unavailable"
        else:
            sources["terrain_shielding"] = "ok"
            targets = places + facilities
            for target, (start, end) in zip(targets, spans, strict=True):
                seg = profile_points[start:end]
                seg_elevs = elevs[start:end]
                dist_km = target["distance_km"]
                profile = [
                    (dist_km * (i + 1) / len(seg), e if e is not None else elevation_m)
                    for i, e in enumerate(seg_elevs)
                ]
                target["terrain_shielded"] = not ne.terrain_visible(elevation_m, profile)
    for target in places + facilities:
        target.setdefault("terrain_shielded", False)

    for place in places:
        place["population_exposed"] = round(
            place["population"] * (0.4 if place["terrain_shielded"] else 1.0)
        )
    for fac in facilities:
        dmg = ne.classify_damage(fac["distance_km"], op_rings, fac["terrain_shielded"])
        fac["damage_severity"] = dmg["severity"]
        fac["damage_psi_band"] = dmg["psi_band"]

    casualty_places = [
        {**p, "population": p["population_exposed"]} for p in places
    ]
    casualties = ne.estimate_casualties(casualty_places, op_rings)
    casualties["exposed_population"] = round(casualties["exposed_population"])
    for zone in casualties["zones"]:
        zone["population"] = round(zone["population"])
    facilities.sort(key=lambda f: f["distance_km"])
    effects.pop("_op_rings")
    infrastructure_outage = ne.infrastructure_outage_summary(facilities)

    result = {
        "type": "FeatureCollection",
        "features": effects["features"],
        "max_radius_km": effects["max_radius_km"],
        "summary": {
            **effects["summary"],
            "casualties": casualties,
            "facilities": facilities[:120],
            "facility_count": len(facilities),
            "places": sorted(places, key=lambda p: p["distance_km"])[:60],
            "fire_risk": ne.fire_risk_index(weather["temperature_c"], weather["humidity"],
                                            weather["wind_speed_kmh"], weather["precipitation"]),
            "infrastructure_outage": infrastructure_outage,
        },
        "meta": {
            "ground_zero": {"lat": lat, "lon": lon},
            "yield_kt": yield_kt, "burst": burst, "effective_burst": effective_burst,
            "fission_fraction": fission_fraction,
            "weapon": weapon, "elevation_m": elevation_m,
            "weather": weather, "visibility_factor": round(visibility, 3),
            "downwind_bearing": round(downwind_bearing(weather["wind_from_deg"]), 1),
            "optimum_burst_height_m": round(ne.optimum_burst_height_m(yield_kt, 5), 1),
            "burst_height_m": round(requested_burst_height, 1),
            "peak_terrain_relief_m": round(peak_relief_m, 1) if peak_relief_m is not None else None,
            "terrain_obstructs_burst": obstructed,
            "sources": sources,
            "degraded": any(v not in ("ok", "skipped") for v in sources.values()),
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
