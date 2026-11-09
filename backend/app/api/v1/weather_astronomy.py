"""MET Norway Sunrise 3.0 官方日月事件端点。

`GET /weather/astronomy?lat=&lon=&date=&offset=` 返回月出月落、方位角、中天高度、
官方月相角与太阳中天/子夜等本地历算无法提供的数据。免密钥、始终 200。
"""

from __future__ import annotations

import re

from fastapi import APIRouter, Query

from app.services import astro_sources

router = APIRouter(prefix="/weather", tags=["weather"])

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_OFFSET_RE = re.compile(r"^[+-]\d{2}:\d{2}$")


@router.get("/astronomy")
async def get_astronomy(
    lat: float = Query(ge=-90, le=90, description="纬度"),
    lon: float = Query(ge=-180, le=180, description="经度"),
    date: str | None = Query(default=None, description="本地日期 YYYY-MM-DD，默认 UTC 今天"),
    offset: str | None = Query(default=None, description="UTC 偏移 +HH:MM，默认 +00:00"),
):
    """官方日月事件（MET Norway Sunrise 3.0，CC BY 4.0 / NLOD，免密钥）。"""
    day = date if date and _DATE_RE.match(date) else None
    off = offset if offset and _OFFSET_RE.match(offset) else None
    return await astro_sources.fetch_astronomy(lat, lon, date=day, offset=off)
