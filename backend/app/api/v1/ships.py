"""Ship AIS API endpoints — live positions from the AISStream service."""

from __future__ import annotations

import time

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.services.aisstream import ais_service

router = APIRouter(prefix="/ships", tags=["ships"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_DIGITRAFFIC_HEADERS = {"Digitraffic-User": "GGIP", **_UA}
_FINLAND_URL = "https://meri.digitraffic.fi/api/ais/v1/locations"
_cache: dict[str, tuple[float, object]] = {}

# AIS 航行状态码 → 中文（只映射常见码，其余回落到「其他」）
NAVSTAT_ZH = {0: "动力航行", 1: "锚泊", 3: "操纵受限", 5: "系泊", 7: "捕捞作业", 8: "帆船航行"}


@router.get("/live")
async def get_live_ships(
    bbox: str = Query(default="-180,-90,180,90", description="min_lon,min_lat,max_lon,max_lat"),
    limit: int = Query(default=3000, ge=1, le=8000),
):
    """Live vessel positions within a bounding box (from AISStream)."""
    try:
        parts = [float(x) for x in bbox.split(",")]
        if len(parts) != 4:
            raise ValueError
        min_lon, min_lat, max_lon, max_lat = parts
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid bbox") from None

    ships, matched = ais_service.get_ships_in_bbox(min_lon, min_lat, max_lon, max_lat, limit)
    return {
        "ships": ships,
        "count": len(ships),
        "matched": matched,
        "truncated": matched > len(ships),
        "connected": ais_service.connected,
    }


@router.get("/stats")
async def get_ship_stats():
    """Aggregate vessel statistics (online count, by type, connection state)."""
    return ais_service.stats()


@router.get("/replay/bounds")
async def get_ship_replay_bounds():
    """历史轨迹回放：船舶时间轴可拖拽的范围，取自 AISStream 推流累积的
    时间采样窗口（约 1 小时滚动窗口，后端重启即清空）。"""
    bounds = ais_service.get_time_bounds()
    if bounds is None:
        return {"available": False}
    start_ts, end_ts = bounds
    return {"available": True, "start_ts": start_ts, "end_ts": end_ts}


@router.get("/replay/snapshot")
async def get_ship_replay_snapshot(
    at: float = Query(..., description="Unix 秒级时间戳"),
    tolerance: float = Query(60.0, ge=1, le=300, description="每艘船允许的最大数据陈旧秒数"),
):
    """历史轨迹回放：重建某一历史时刻全部船舶的位置快照。"""
    ships = ais_service.snapshot_at(at, tolerance)
    return {"at": at, "count": len(ships), "ships": ships}


@router.get("/finland")
async def get_finland_ais():
    """芬兰经济区实时船位（Digitraffic/Fintraffic 海事 AIS，实测，约每分钟更新）。

    与 AISStream（全球、无实测时限）互补：这是芬兰水域的官方实测源。
    """
    ck = "ships:finland"
    if (hit := _cache.get(ck)) and time.time() - hit[0] < 60:
        return hit[1]
    try:
        async with httpx.AsyncClient(timeout=30, headers=_DIGITRAFFIC_HEADERS,
                                     follow_redirects=True) as client:
            response = await client.get(_FINLAND_URL)
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        return {"type": "FeatureCollection", "dataUpdatedTime": None, "features": [],
                "meta": {"count": 0, "source": "Digitraffic/Fintraffic 芬兰海事 AIS",
                         "error": f"Digitraffic 芬兰 AIS 暂不可达: {exc}"}, "available": False}

    features = []
    for feature in payload.get("features") or []:
        props = feature.get("properties") or {}
        geometry = feature.get("geometry") or {}
        coords = geometry.get("coordinates") or []
        nav = props.get("navStat")
        features.append({
            "mmsi": feature.get("mmsi") if isinstance(feature.get("mmsi"), int) else props.get("mmsi"),
            "sog": props.get("sog"),
            "cog": props.get("cog"),
            "navStat": nav,
            "navStatName": NAVSTAT_ZH.get(nav, "其他"),
            "heading": props.get("heading"),
            "coordinates": coords,          # [lon, lat]
        })
    out = {
        "type": "FeatureCollection",
        "dataUpdatedTime": payload.get("dataUpdatedTime"),
        "features": features,
        "meta": {"count": len(features), "source": "Digitraffic/Fintraffic 芬兰海事 AIS",
                 "note": "仅芬兰经济区实测船位，约每分钟更新", "available": True},
    }
    _cache[ck] = (time.time(), out)
    return out


@router.get("/{mmsi}/track")
async def get_ship_track(mmsi: int):
    """Recent track (list of [lon, lat]) for a vessel."""
    return {"mmsi": mmsi, "coordinates": ais_service.get_track(mmsi)}


@router.get("/{mmsi}")
async def get_ship_detail(mmsi: int):
    """Full latest record for a vessel (incl. static data: destination, IMO, dims)."""
    ship = ais_service.get_ship(mmsi)
    if ship is None:
        raise HTTPException(status_code=404, detail="Vessel not found")
    return ship
