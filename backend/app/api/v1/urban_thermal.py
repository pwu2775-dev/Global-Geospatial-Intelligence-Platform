"""城市热环境分析输入端点：拼装真实输入（土地利用/OSM/气象/海温/DEM），不含温度模型。

设计见 docs/urban-thermal-analysis-design.md §四。土地利用或气象不可用时返回 503，
不提供任何替代数据。
"""

from __future__ import annotations

import re
import time
from datetime import date as date_cls
from datetime import timedelta

from fastapi import APIRouter, HTTPException, Query

from app.services import urban_thermal_inputs as uti

router = APIRouter(prefix="/urban-thermal", tags=["urban-thermal"])

_TTL = 3600.0
_cache: dict[tuple, tuple[float, dict]] = {}
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _cached(key: tuple):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _TTL:
        return hit[1]
    return None


def _store(key: tuple, val: dict) -> dict:
    _cache[key] = (time.time(), val)
    return val


def _parse_date(value: str | None) -> date_cls | None:
    if value is None:
        return None
    if not _DATE_RE.match(value):
        raise HTTPException(status_code=422, detail="date 必须为 YYYY-MM-DD")
    try:
        d = date_cls.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="date 不是有效日期") from exc
    today = date_cls.today()
    if d < date_cls(1940, 1, 1) or d > today + timedelta(days=15):
        raise HTTPException(status_code=422, detail="date 超出可用范围（1940-01-01 至未来 15 天）")
    return d


@router.get("/inputs")
async def urban_thermal_inputs(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(10, ge=5, le=25),
    date: str | None = Query(None, description="YYYY-MM-DD；缺省=今天（预报）"),
):
    target = _parse_date(date)
    key = (round(lat, 2), round(lon, 2), radius_km, date)
    hit = _cached(key)
    if hit is not None:
        return hit
    try:
        result = await uti.build_inputs(lat, lon, radius_km, target)
    except uti.InputsUnavailable as exc:
        raise HTTPException(status_code=503, detail=f"无法估算：{exc}") from exc
    return _store(key, result)
