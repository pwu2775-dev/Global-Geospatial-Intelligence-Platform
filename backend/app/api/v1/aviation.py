"""航空页的两个后端能力：全球航班通行量（OpenSky 汇总）与机场检索（OurAirports）。"""

from __future__ import annotations

import json
import re

from fastapi import APIRouter, HTTPException, Query

from app.api.v1 import places
from app.api.v1._errors import upstream_error
from app.services import air_traffic, airport_search, awc

router = APIRouter(prefix="/aviation", tags=["aviation"])

_parsed: dict = {"ts": None, "features": []}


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
    ts = places._ap_cache["ts"]
    if _parsed["ts"] != ts:
        _parsed["features"] = json.loads(places._ap_cache["full"])["features"]
        _parsed["ts"] = ts
    return {"query": q, "results": airport_search.search(_parsed["features"], q, limit),
            "attribution": "OurAirports（公有领域）；英文名称"}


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
    """全球机场飞行类别点图层。无类别的站不入图（该图层只画有类别的站）。"""
    try:
        stations, meta = await awc.metar_stations()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [],
                               "error": f"AWC 不可用: {exc}", "attribution": awc.ATTR})
    features = []
    for rec in stations.values():
        cat = rec.get("flight_category")
        if cat is None:
            continue
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [rec["lon"], rec["lat"]]},
            "properties": {
                "station": rec["station"],
                "flight_category": cat,
                "observed_at": rec.get("observed_at"),
                "temp_c": rec.get("temp_c"),
                "dewp_c": rec.get("dewp_c"),
                "wind_dir": rec.get("wind_dir"),
                "wind_kt": rec.get("wind_kt"),
                "visibility": rec.get("visibility"),
                "raw": rec.get("raw"),
            },
        })
    return {"type": "FeatureCollection", "features": features,
            "meta": meta, "attribution": awc.ATTR}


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
