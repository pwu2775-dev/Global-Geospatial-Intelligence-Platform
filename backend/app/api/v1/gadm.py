"""GADM 行政区划端点：全球国/省/市/县各级边界（GeoJSON，免密钥）。

诚实口径：边界系第三方整理，不构成官方领土主张，仅作参考图层。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import gadm

router = APIRouter(prefix="/gadm", tags=["gadm"])


@router.get("/countries")
async def countries():
    """可用国家清单（ISO3 + 中文名）。"""
    return {"countries": gadm.country_list(), "attribution": gadm.ATTRIBUTION}


@router.get("/{iso3}")
async def region(
    iso3: str,
    level: int = Query(0, ge=0, le=3, description="0=国界，1=省/州，2=市/县，3=更低"),
):
    """某国某级行政区划边界（GeoJSON 透传）。"""
    try:
        return await gadm.region(iso3, level)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GADM 边界不可用：{exc}", "iso3": iso3, "level": level})