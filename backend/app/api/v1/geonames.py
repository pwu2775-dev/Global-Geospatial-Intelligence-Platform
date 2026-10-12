"""GeoNames gazetteer search and feature detail endpoints."""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import geonames

router = APIRouter(prefix="/geonames", tags=["geonames"])


@router.get("/search")
async def search(
    q: str = Query(..., min_length=2, max_length=120, description="地名，如 Shenzhen"),
    limit: int = Query(10, ge=1, le=20),
    start_row: int = Query(0, alias="startRow", ge=0, le=5000),
    country: str | None = Query(None, min_length=2, max_length=2, description="ISO 3166-1 alpha-2 国家码"),
    feature_class: str | None = Query(None, alias="featureClass", description="GeoNames 要素类别 A/H/L/P/R/S/T/U/V"),
    language: str = Query("local", min_length=2, max_length=12),
):
    try:
        return await geonames.search(q, limit, start_row, country, feature_class, language)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GeoNames 地名搜索不可用：{exc}"})


@router.get("/nearby")
async def nearby(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(10, gt=0, le=50),
    limit: int = Query(10, ge=1, le=20),
    language: str = Query("local", min_length=2, max_length=12),
):
    try:
        return await geonames.nearby(lat, lon, radius_km, limit, language)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GeoNames 附近地点检索不可用：{exc}"})


@router.get("/features/{geoname_id}")
async def feature(
    geoname_id: int,
    language: str = Query("local", min_length=2, max_length=12),
):
    if geoname_id <= 0:
        raise HTTPException(400, "GeoNames ID 必须为正整数")
    try:
        return await geonames.feature(geoname_id, language)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GeoNames 地名详情不可用：{exc}"})
