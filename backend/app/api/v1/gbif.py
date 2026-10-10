"""GBIF 生物多样性端点：全球物种出现记录（开放聚合库）。

诚实口径：这是开放观测记录的聚合库，覆盖与采样有强地理/机构偏差，
不代表某物种的完整分布，也不能当作「某地没有该物种」的证据。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import gbif

router = APIRouter(prefix="/gbif", tags=["gbif"])


@router.get("/search")
async def search(
    q: str | None = Query(None, description="学名/俗名等关键词"),
    taxon_key: int | None = Query(None, description="GBIF 分类单元 key"),
    country: str | None = Query(None, description="ISO2 国家码"),
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
    radius_km: float | None = Query(None, ge=0, description="半径(km)，与 lat/lon 同给"),
    limit: int = Query(50, ge=1, le=300),
    offset: int = Query(0, ge=0),
):
    """物种出现记录检索（按学名/分类/国家/位置）。"""
    try:
        return await gbif.search(q=q, taxon_key=taxon_key, country=country,
                                 lat=lat, lon=lon, radius_km=radius_km, limit=limit, offset=offset)
    except ValueError as exc:
        from fastapi import HTTPException
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 数据不可用：{exc}"})


@router.get("/species/{name}")
async def species_match(name: str):
    """分类名匹配（拿 taxonKey，供 /search 的 taxon_key 使用）。"""
    try:
        return await gbif.species_match(name)
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 分类匹配不可用：{exc}"})