"""城市热环境分析输入端点：拼装真实输入（土地利用/OSM/气象/海温/DEM），不含温度模型。

设计见 docs/urban-thermal-analysis-design.md §四。土地利用或气象不可用时返回 503，
不提供任何替代数据。
"""

from __future__ import annotations

import math
import re
import time
from datetime import date as date_cls
from datetime import timedelta
from typing import Annotated

from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, HTTPException, Query

from app.services import urban_thermal_inputs as uti

router = APIRouter(prefix="/urban-thermal", tags=["urban-thermal"])

_TTL = 3600.0
_cache = BoundedLRUCache(256, max_age=_TTL)   # 坐标元组键封顶（审查报告 2.20）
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


def _parse_bbox(value: str) -> uti.BBox:
    try:
        parts = [float(v) for v in value.split(",")]
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="bbox 必须为 west,south,east,north 四个数字") from exc
    if len(parts) != 4 or not all(math.isfinite(v) for v in parts):
        raise HTTPException(status_code=422, detail="bbox 必须为 west,south,east,north 四个数字")
    w, s, e, n = parts
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
        raise HTTPException(
            status_code=422, detail="bbox 范围不合法：需满足 -180≤west<east≤180、-90≤south<north≤90")
    width_km, height_km = uti.bbox_size_km((w, s, e, n))
    longest, shortest = max(width_km, height_km), min(width_km, height_km)
    if longest > 50:
        raise HTTPException(status_code=422, detail=f"范围过大：最长边 {longest:.1f} km，上限 50 km")
    if shortest < 1:
        raise HTTPException(status_code=422, detail=f"范围过小：最短边 {shortest:.1f} km，下限 1 km")
    return (w, s, e, n)


@router.get("/inputs")
async def urban_thermal_inputs(
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Query(ge=-180, le=180)] = None,
    radius_km: Annotated[float | None, Query(ge=5, le=25)] = None,
    bbox: Annotated[
        str | None, Query(description="west,south,east,north；与 lat/lon/radius_km 互斥")] = None,
    date: Annotated[str | None, Query(description="YYYY-MM-DD；缺省=今天（预报）")] = None,
):
    target = _parse_date(date)
    circle_given = lat is not None or lon is not None or radius_km is not None
    if bbox is not None and circle_given:
        raise HTTPException(status_code=422, detail="bbox 与 lat/lon/radius_km 互斥，只能给其一")
    if bbox is None:
        if lat is None or lon is None:
            raise HTTPException(status_code=422, detail="需提供 lat 与 lon，或提供 bbox")
        radius = 10.0 if radius_km is None else radius_km
        key: tuple = (round(lat, 2), round(lon, 2), radius, date)
        run = lambda: uti.build_inputs(lat, lon, radius, target)  # noqa: E731
    else:
        box = _parse_bbox(bbox)
        key = (*(round(v, 3) for v in box), date)
        run = lambda: uti.build_inputs_bbox(box, target)  # noqa: E731
    hit = _cached(key)
    if hit is not None:
        return hit
    try:
        result = await run()
    except uti.InputsUnavailable as exc:
        raise HTTPException(status_code=503, detail=f"无法估算：{exc}") from exc
    return _store(key, result)
