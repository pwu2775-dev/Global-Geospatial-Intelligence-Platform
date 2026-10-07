"""航空页的两个后端能力：全球航班通行量（OpenSky 汇总）与机场检索（OurAirports）。"""

from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException, Query

from app.api.v1 import places
from app.api.v1._errors import upstream_error
from app.services import air_traffic, airport_search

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
