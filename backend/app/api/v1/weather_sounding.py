"""模式探空预报 API —— 参数校验与转发，实现细节全在 app/services/weather_sounding.py。"""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.services.weather_sounding import fetch_sounding

router = APIRouter(prefix="/weather", tags=["weather-sounding"])


@router.get("/sounding")
async def sounding(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
):
    return await fetch_sounding(lat, lon)
