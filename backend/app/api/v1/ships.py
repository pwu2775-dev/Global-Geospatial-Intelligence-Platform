"""Ship AIS API endpoints — live positions from the AISStream service."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services.aisstream import ais_service

router = APIRouter(prefix="/ships", tags=["ships"])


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
