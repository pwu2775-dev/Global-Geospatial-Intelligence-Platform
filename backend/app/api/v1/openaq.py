"""OpenAQ 空气质量端点（需免费 key，全球实测站点/污染物/最新读数）。

诚实口径：覆盖随站点上报而异，查不到站点/污染物≠空气达标；不同污染物数值不可跨污染
物比大小或换算 AQI；移动站点坐标只是采样瞬间位置；缺失值 None（前端显示 —），不写 0。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import openaq

router = APIRouter(prefix="/openaq", tags=["openaq"])


@router.get("/parameters")
async def parameters():
    """污染物参数参考表（id → name/units/displayName）。"""
    try:
        return await openaq.parameters()
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"OpenAQ 参数表不可用：{exc}"})


@router.get("/locations")
async def locations(
    lat: float | None = Query(None, ge=-90, le=90, description="纬度 WGS84；与 lon 成对使用"),
    lon: float | None = Query(None, ge=-180, le=180, description="经度 WGS84；与 lat 成对使用"),
    radius: float | None = Query(None, ge=0, description="半径（米，最大 25000，默认 1000）"),
    iso: str | None = Query(None, description="ISO 3166-1 alpha-2 国家码，如 CN（与坐标二选一）"),
    parameters_id: int | None = Query(None, description="按污染物参数 id 过滤，如 2=PM2.5"),
    limit: int = Query(20, ge=1, le=100, description="返回上限"),
):
    """按坐标+半径 或 ISO 国家码检索监测站点。坐标与 iso 必须给其一。"""
    try:
        return await openaq.locations(
            lat=lat, lon=lon, radius=radius, iso=iso,
            parameters_id=parameters_id, limit=limit,
        )
    except ValueError as exc:
        from fastapi import HTTPException
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"OpenAQ 站点检索不可用：{exc}"})


@router.get("/locations/{location_id}/latest")
async def location_latest(
    location_id: int,
    limit: int = Query(20, ge=1, le=100, description="返回上限"),
):
    """某监测站点的最新实测读数（每行一个污染物，已补污染物名/单位）。"""
    try:
        return await openaq.location_latest(location_id, limit=limit)
    except ValueError as exc:
        from fastapi import HTTPException
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"OpenAQ 站点最新读数不可用：{exc}"})