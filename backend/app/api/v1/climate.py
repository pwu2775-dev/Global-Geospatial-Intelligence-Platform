"""全球气候接口：概览、单指标序列、排放排名、城市空气质量。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services import climate

router = APIRouter(prefix="/climate", tags=["climate"])


@router.get("/overview")
async def overview():
    """指标概览；单个指标失败只标 available:false，整体仍 200。"""
    return await climate.get_overview()


@router.get("/series/{indicator_id}")
async def series(indicator_id: str):
    if indicator_id not in climate.META:
        raise HTTPException(status_code=404, detail=f"未知指标: {indicator_id}")
    try:
        return await climate.get_series(indicator_id)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"数据不可用: {exc}") from exc


@router.get("/emissions/top")
async def emissions_top(year: int | None = Query(None, ge=1750, le=2100),
                        limit: int = Query(15, ge=1, le=50)):
    try:
        res = await climate.get_top_emitters(year, limit)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"数据不可用: {exc}") from exc
    return res


@router.get("/air-quality")
async def air_quality():
    try:
        return await climate.get_air_quality()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"空气质量数据不可用: {exc}") from exc
