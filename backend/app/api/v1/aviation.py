"""航空页的后端能力：全球航班通行量（OpenSky 汇总）、机场检索与浏览（OurAirports）、
AWC 实测航空气象（全球 METAR 快照 / SIGMET / TAF / 统计）。"""

from __future__ import annotations

import json
import re

from fastapi import APIRouter, HTTPException, Query

from app.api.v1 import places
from app.api.v1._errors import upstream_error
from app.services import air_traffic, airport_search, awc
from app.services import lightning as lightning_svc

router = APIRouter(prefix="/aviation", tags=["aviation"])

_parsed: dict = {"ts": None, "features": [], "countries": []}


def _airport_features() -> list[dict]:
    """OurAirports 全量要素（按构建时间戳缓存解析结果）。

    国家 facet 也在这里一并算好：它要遍历约 7 万条要素，不该每个浏览请求都重算一遍。
    """
    ts = places._ap_cache["ts"]
    if _parsed["ts"] != ts:
        _parsed["features"] = json.loads(places._ap_cache["full"])["features"]
        _parsed["countries"] = airport_search.country_facet(_parsed["features"])
        _parsed["ts"] = ts
    return _parsed["features"]


@router.get("/global-traffic")
async def global_traffic():
    """OpenSky 当前能收到的全球 ADS-B 目标汇总（总数/空中/地面、注册国、分区、高度段、24h 趋势）。"""
    try:
        return await air_traffic.snapshot()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"OpenSky 不可用或被限流: {exc}", "attribution": air_traffic.ATTRIBUTION})


@router.get("/airports/search")
async def search_airports(q: str = Query(..., min_length=2, max_length=60), limit: int = Query(20, ge=1, le=50)):
    """按 ICAO / IATA / 机场名 / 城市检索（英文数据，不支持中文）。"""
    try:
        await places._ensure_airports()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"airport data unavailable: {exc}") from exc
    return {"query": q, "results": airport_search.search(_airport_features(), q, limit),
            "attribution": "OurAirports（公有领域）；英文名称"}


@router.get("/lightning-impact")
async def lightning_impact(
    radius_km: float = Query(30, ge=5, le=100),
    minutes: int = Query(15, ge=1, le=60),
    limit: int = Query(40, ge=1, le=200),
):
    """近 minutes 分钟内 radius_km 范围出现闪电的机场（仅有定期航班或大中型机场），按最近距离排序。

    闪电来自 Blitzortung 志愿者网（相对活跃度，覆盖不均），分级是运行提示而非官方停场判据。"""
    import time
    try:
        await places._ensure_airports()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"airport data unavailable: {exc}") from exc
    lightning_svc.lightning_service.touch()
    rows, _ = lightning_svc.lightning_service.strikes(None, minutes, None, 50000)
    aps = [
        {"ident": f["properties"].get("ident"), "iata": f["properties"].get("iata"),
         "name": f["properties"].get("name"), "city": f["properties"].get("city"), "country": f["properties"].get("country"),
         "lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1]}
        for f in _airport_features()
        if f["properties"].get("sched") or f["properties"].get("type") == "large_airport"
    ]
    hits = lightning_svc.airport_impacts(aps, rows, radius_km, int(time.time() * 1000))
    st = lightning_svc.lightning_service.status
    return {"airports": hits[:limit], "total": len(hits), "radius_km": radius_km, "minutes": minutes,
            "checked": len(aps), "strikes_in_window": len(rows), "status": st,
            "note": "闪电来自 Blitzortung 志愿者探测网，相对活跃度、覆盖不均；分级为运行提示，不是官方停场判据。",
            "attribution": lightning_svc.ATTRIBUTION}


@router.get("/airports/browse")
async def browse_airports(
    q: str = Query("", max_length=60),
    type: str = Query(""),
    country: str = Query("", max_length=2),
    sched: bool = Query(False),
    iata_only: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """机场列表：不传条件时按「热门」启发式给出前 N 座，支持关键词与多维筛选 + 分页。

    **"热门"不是客流排名**——OurAirports 不含旅客量/起降量字段，排序口径见
    `popularity_note`，由前端原样展示，不得改写成"最繁忙机场"。
    传了关键词（≥2 字符）时改用相关度排序，与 `/airports/search` 同一套打分。
    """
    if type and type not in airport_search.AIRPORT_TYPES:
        raise HTTPException(status_code=400, detail="未知机场类型")
    try:
        await places._ensure_airports()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"airport data unavailable: {exc}") from exc

    airports, total = airport_search.browse(
        _airport_features(), query=q, type_=type, country=country,
        sched=sched, iata_only=iata_only, limit=limit, offset=offset,
    )
    return {
        "query": q, "type": type, "country": country, "sched": sched, "iata_only": iata_only,
        "limit": limit, "offset": offset,
        "total": total, "returned": len(airports), "airports": airports,
        "countries": _parsed["countries"],
        "sort": "relevance" if len((q or "").strip()) >= 2 else "popularity",
        "popularity_note": airport_search.POPULARITY_NOTE,
        "types": list(airport_search.AIRPORT_TYPES),
        "attribution": "OurAirports（公有领域）；英文名称",
    }


# ── NOAA/NWS AWC 航空气象（METAR / SIGMET / TAF / 统计）────────────────────────

_MAX_IDENTS = 20

_SIGMET_PROP_KEYS = ("hazard", "hazard_zh", "qualifier", "fir", "fir_name", "series",
                     "valid_from", "valid_to", "base_ft", "top_ft", "raw")


def _parse_idents(ids: str) -> list[str]:
    """逗号分隔的 ICAO 站号 → 去重列表（保持传入顺序）。格式非法或超量直接 400。"""
    idents: list[str] = []
    for part in ids.split(","):
        ident = part.strip().upper()
        if not ident:
            continue
        if not re.fullmatch(r"[A-Za-z0-9]{4}", ident):
            raise HTTPException(status_code=400, detail="机场代码必须是 4 位字母或数字")
        if ident not in idents:
            idents.append(ident)
    if len(idents) > _MAX_IDENTS:
        raise HTTPException(status_code=400, detail=f"一次最多查询 {_MAX_IDENTS} 个机场")
    return idents


@router.get("/metar")
async def get_metar(ids: str = Query(...)):
    """指定机场的实测 METAR（读快照索引）。站点按传入顺序返回，查不到的跳过。"""
    idents = _parse_idents(ids)
    try:
        _, meta = await awc.metar_stations()      # 先确保快照存在，再按站取数
        records = await awc.metar_for(idents)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"AWC 不可用: {exc}", "attribution": awc.ATTR})
    stations = [records[ident] for ident in idents if ident in records]
    return {"stations": stations, "meta": meta, "attribution": awc.ATTR}


@router.get("/metar/global")
async def get_metar_global():
    """全球机场飞行类别点图层。无类别的站不入图（该图层只画有类别的站）。

    METAR 快照本身**没有站名**，这里用 AWC 站点参考表（半静态、本地优先）补上
    `name`/`country`；参考表取不到时这两个字段缺失，前端只显示站号即可——
    站名是锦上添花，不该让它把整个图层拖挂。
    """
    try:
        stations, meta = await awc.metar_stations()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [],
                               "error": f"AWC 不可用: {exc}", "attribution": awc.ATTR})
    ref = await awc.station_reference()
    features = []
    for rec in stations.values():
        cat = rec.get("flight_category")
        if cat is None:
            continue
        props = {
            "station": rec["station"],
            "flight_category": cat,
            "observed_at": rec.get("observed_at"),
            "temp_c": rec.get("temp_c"),
            "dewp_c": rec.get("dewp_c"),
            "wind_dir": rec.get("wind_dir"),
            "wind_kt": rec.get("wind_kt"),
            "visibility": rec.get("visibility"),
            "raw": rec.get("raw"),
        }
        extra = ref.get(rec["station"])
        if extra:
            props["name"] = extra.get("name")
            props["country"] = extra.get("country")
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [rec["lon"], rec["lat"]]},
            "properties": props,
        })
    return {"type": "FeatureCollection", "features": features,
            "meta": {**meta, "station_reference": len(ref)},
            "attribution": awc.ATTR}


@router.get("/sigmets")
async def get_sigmets():
    """有效期内的 International SIGMET 危险区（Polygon 图层，环由 service 层闭合）。"""
    try:
        items, meta = await awc.sigmets()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [],
                               "error": f"AWC 不可用: {exc}", "attribution": awc.ATTR})
    features = [{
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [item["ring"]]},
        "properties": {key: item.get(key) for key in _SIGMET_PROP_KEYS},
    } for item in items]
    return {"type": "FeatureCollection", "features": features,
            "meta": meta, "attribution": awc.ATTR}


@router.get("/taf")
async def get_taf(ids: str = Query(...)):
    """指定机场的 TAF 原文（按站独立缓存）。查不到的站跳过。"""
    idents = _parse_idents(ids)
    tafs = []
    try:
        for ident in idents:
            rec = await awc.taf_for(ident)
            if not rec:
                continue
            tafs.append({"station": ident,
                         "raw": rec.get("rawTAF") or rec.get("raw_text"),
                         "raw_taf": rec})
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"AWC 不可用: {exc}", "attribution": awc.ATTR})
    return {"tafs": tafs, "meta": {}, "attribution": awc.ATTR}


def _ceiling_ft(rec: dict) -> int | None:
    """云底（ceiling）的标准定义：云量达到 BKN/OVC 的最低一层云高。

    为什么要给这个字段：飞行类别由**能见度或云底任一**触发，列表只显示能见度时，
    "IFR 且能见度 15 英里"看起来像 bug——实测 241 座 IFR/LIFR 里有 159 座是云底触发
    （如 CYZH 能见度 6 英里、云底 700 ft）。给不出 BKN/OVC 层时返回 None（不猜）。
    """
    bases = [
        c["base_ft"] for c in (rec.get("clouds") or [])
        if (c.get("cover") or "").upper() in ("BKN", "OVC") and c.get("base_ft") is not None
    ]
    return min(bases) if bases else None


@router.get("/summary")
async def get_summary():
    """飞行类别统计 + 危险区类型分布 + 低能见度（IFR/LIFR）机场清单。

    SIGMET 取数失败只降级 `sigmets` 计数并附 `sigmets_error`，
    绝不能让整个端点失败——否则前端会把失败读成「没有危险区」。
    """
    try:
        stations, meta = await awc.metar_stations()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"AWC 不可用: {exc}", "attribution": awc.ATTR})

    by_category = {cat: 0 for cat in awc.FLIGHT_CATEGORIES}
    uncategorized = 0
    low_visibility: list[dict] = []
    for rec in stations.values():
        cat = rec.get("flight_category")
        if cat is None:
            uncategorized += 1
        elif cat in by_category:
            by_category[cat] += 1
        if cat in ("IFR", "LIFR"):
            low_visibility.append({
                "station": rec["station"],
                "flight_category": cat,
                "lat": rec["lat"],
                "lon": rec["lon"],
                "visibility": rec.get("visibility"),
                "ceiling_ft": _ceiling_ft(rec),
                "observed_at": rec.get("observed_at"),
                "raw": rec.get("raw"),
            })
    low_visibility.sort(key=lambda item: item["station"])

    hazards: list[dict] = []
    sigmets_block = {"count": 0, "expired": 0, "dropped": 0}
    sigmets_error: str | None = None
    try:
        items, sigmeta = await awc.sigmets()
        counts: dict[str, dict] = {}
        for item in items:
            hazard = item.get("hazard") or ""
            entry = counts.setdefault(hazard, {"hazard": hazard,
                                               "hazard_zh": item.get("hazard_zh") or hazard,
                                               "count": 0})
            entry["count"] += 1
        hazards = sorted(counts.values(), key=lambda entry: (-entry["count"], entry["hazard"]))
        sigmets_block = {"count": sigmeta.get("count", len(items)),
                         "expired": sigmeta.get("expired", 0),
                         "dropped": sigmeta.get("dropped", 0)}
    except Exception as exc:  # noqa: BLE001
        sigmets_error = f"AWC SIGMET 不可用: {exc}"

    body = {
        "total_stations": len(stations),
        "by_category": by_category,
        "uncategorized": uncategorized,
        "hazards": hazards,
        "low_visibility_airports": low_visibility,
        "sigmets": sigmets_block,
        "meta": {"fetched_at": meta.get("fetched_at"), "stale": meta.get("stale", False)},
        "attribution": awc.ATTR,
    }
    if sigmets_error is not None:
        body["sigmets_error"] = sigmets_error
    return body
