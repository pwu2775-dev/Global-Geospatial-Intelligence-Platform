"""点位历史气象参考图 API。

契约见 docs/point-weather-history-design.md。实现细节（缓存/上游拼接/366 槽位对齐）
全部在 app/services/weather_history.py，这里只做参数校验与转发。
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query

from app.services.weather_history import (
    MAX_EXTRA_YEARS,
    fetch_point_weather_history,
)

router = APIRouter(prefix="/weather", tags=["weather-history"])

# Open-Meteo Archive API 可用数据大致从 1940 年起，早于此的年份请求毫无意义
_MIN_YEAR = 1940


@router.get("/point-history")
async def point_history(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    extra_years: str | None = Query(
        default=None, description="逗号分隔的额外历史年份，最多 4 个，例如 1998,2003",
    ),
):
    years: list[int] = []
    if extra_years:
        parts = [p.strip() for p in extra_years.split(",") if p.strip()]
        try:
            years = [int(p) for p in parts]
        except ValueError:
            raise HTTPException(status_code=422, detail="extra_years 必须是逗号分隔的年份数字") from None

        if len(years) > MAX_EXTRA_YEARS:
            raise HTTPException(
                status_code=422,
                detail=f"extra_years 最多同时指定 {MAX_EXTRA_YEARS} 个年份",
            )

        current_year = datetime.now(timezone.utc).year
        for y in years:
            if y < _MIN_YEAR or y > current_year:
                raise HTTPException(status_code=422, detail=f"年份 {y} 超出可用范围")

    return await fetch_point_weather_history(lat, lon, years)
