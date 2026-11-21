"""全球闪电（Blitzortung 实时推送）：增量点位、窗口统计、机场周边雷击影响。"""

from __future__ import annotations

import math

from fastapi import APIRouter, Query

from app.api.v1._errors import client_error
from app.services.lightning import ATTRIBUTION, lightning_service as svc

router = APIRouter(prefix="/weather/lightning", tags=["weather"])


def _parse_bbox(bbox: str | None):
    if not bbox:
        return None
    try:
        w, s, e, n = (float(x) for x in bbox.split(","))
    except ValueError:
        return False
    if not (-90 <= s <= n <= 90 and -180 <= w <= 180 and -180 <= e <= 180):
        return False
    return w, s, e, n


@router.get("/strikes")
async def strikes(
    minutes: int = Query(10, ge=1, le=180),
    since: int | None = Query(None, ge=0, description="仅返回此毫秒时间戳之后的闪电（增量拉取）"),
    bbox: str | None = Query(None, description="west,south,east,north"),
    limit: int = Query(20000, ge=1, le=50000),
):
    box = _parse_bbox(bbox)
    if box is False:
        return client_error({"error": "bbox 应为 west,south,east,north"})
    svc.touch()
    rows, total = svc.strikes(since, minutes, box or None, limit)
    return {"strikes": rows, "total": total, "truncated": total > len(rows),
            "now": int(__import__("time").time() * 1000), "status": svc.status, "attribution": ATTRIBUTION}


@router.get("/stats")
async def stats(minutes: int = Query(60, ge=5, le=180)):
    svc.touch()
    return svc.stats(minutes)


def _km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p = math.pi / 180
    a = (math.sin((lat2 - lat1) * p / 2) ** 2
         + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2)
    return 12742 * math.asin(min(1, math.sqrt(a)))


@router.get("/near")
async def near(
    points: str = Query(..., description="lat,lon;lat,lon;… 至多 40 个（机场/航班位置）"),
    radius_km: float = Query(50, ge=5, le=300),
    minutes: int = Query(15, ge=1, le=60),
):
    """每个点周边 radius_km、最近 minutes 分钟内的闪电数、最近距离、最近一次距今秒数，用于机场/航路雷击影响。"""
    pts = []
    for part in points.split(";")[:40]:
        try:
            la, lo = (float(x) for x in part.split(","))
        except ValueError:
            return client_error({"error": "points 格式应为 lat,lon;lat,lon"})
        pts.append((la, lo))
    svc.touch()
    rows, _ = svc.strikes(None, minutes, None, 50000)
    import time
    now = time.time() * 1000
    out = []
    for la, lo in pts:
        cnt, nearest, last_t = 0, None, None
        for t, slat, slon, _sta in rows:
            if abs(slat - la) > radius_km / 111 + 0.5:
                continue
            d = _km(la, lo, slat, slon)
            if d <= radius_km:
                cnt += 1
                if nearest is None or d < nearest:
                    nearest = d
                if last_t is None or t > last_t:
                    last_t = t
        out.append({"lat": la, "lon": lo, "count": cnt,
                    "nearest_km": round(nearest, 1) if nearest is not None else None,
                    "last_age_s": round((now - last_t) / 1000) if last_t else None})
    return {"results": out, "radius_km": radius_km, "minutes": minutes,
            "status": svc.status, "attribution": ATTRIBUTION}
