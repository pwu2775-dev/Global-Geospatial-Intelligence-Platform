"""Argo 海洋剖面浮标端点：全球海洋水下温度/盐度剖面（实测，非模式）。

诚实口径：浮标在上浮阶段才回传剖面（约每 10 天一次），数据有延迟；
坐标为剖面（上浮）位置的近似，不是实时船位。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import argo

router = APIRouter(prefix="/argo", tags=["argo"])


@router.get("/floats")
async def floats(
    lat: float | None = Query(None, ge=-90, le=90, description="中心纬度"),
    lon: float | None = Query(None, ge=-180, le=180, description="中心经度"),
    radius_km: float | None = Query(None, ge=0, description="半径(km)，需与 lat/lon 同给"),
    ocean: str | None = Query(None, description="海盆：Atlantic/Indian/Pacific/Arctic/Southern"),
):
    """全球活跃 Argo 浮标的最新位置（按 WMO 取最新一条剖面位置）。"""
    if (radius_km is not None) and (lat is None or lon is None):
        return upstream_error({"error": "radius_km 需要同时给出 lat 与 lon"})
    try:
        return await argo.floats(lat=lat, lon=lon, radius_km=radius_km, ocean=ocean)
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"Argo 数据不可用：{exc}"})


@router.get("/floats/{wmo}")
async def float_profiles(wmo: str):
    """单个 Argo 浮标的剖面序列（pres/temp/psal 随深度）。"""
    try:
        return await argo.float_profiles(wmo)
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"Argo 浮标 {wmo} 数据不可用：{exc}"})