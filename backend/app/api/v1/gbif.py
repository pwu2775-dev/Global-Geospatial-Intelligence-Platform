"""GBIF 生物多样性端点：全球物种出现记录 + 分类（开放聚合库）。

诚实口径：这是开放观测记录的聚合库，覆盖与采样有强地理/机构偏差，
不代表某物种的完整分布，也不能当作「某地没有该物种」的证据。
分类中分类信息来自 GBIF backbone，不是官方权威名录；俗名取自多方来源。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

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
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 数据不可用：{exc}"})


# 注意：/species/suggest 必须在 /species/{name} 之前声明，否则 suggest 会被吞成 name。
@router.get("/species/suggest")
async def species_suggest(
    q: str = Query(..., description="关键词（学名/俗名片段）"),
    rank: str | None = Query(None, description="限定分类阶元，如 species / genus"),
    limit: int = Query(10, ge=1, le=20),
):
    """分类联想：按关键词返回候选分类（取 key 做详情/子树/出现记录）。"""
    try:
        return await gbif.species_suggest(q=q, rank=rank, limit=limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 分类联想不可用：{exc}"})


@router.get("/species/{name}")
async def species_match(name: str):
    """分类名匹配（拿 taxonKey，供 /search 的 taxon_key 使用）。"""
    try:
        return await gbif.species_match(name)
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 分类匹配不可用：{exc}"})


@router.get("/taxon/{taxon_key}")
async def species_detail(taxon_key: int):
    """分类详情：完整分类层级 + 俗名列表。"""
    try:
        return await gbif.species_detail(taxon_key)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 分类详情不可用：{exc}"})


@router.get("/taxon/{taxon_key}/children")
async def species_children(
    taxon_key: int,
    limit: int = Query(50, ge=1, le=300),
):
    """分类子树：某分类的直接下级分类列表。"""
    try:
        return await gbif.species_children(taxon_key, limit=limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 分类子树不可用：{exc}"})


@router.get("/taxon/{taxon_key}/redlist")
async def taxon_redlist(taxon_key: int):
    """IUCN 红色名录受威胁等级（经 GBIF 中转；多数类群未评估，缺失≠无危）。"""
    try:
        return await gbif.redlist_category(taxon_key)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 红色名录等级不可用：{exc}"})


@router.get("/taxon/{taxon_key}/media")
async def taxon_media(
    taxon_key: int,
    limit: int = Query(8, ge=1, le=20),
):
    """物种图片（GBIF 聚合各发布方 StillImage，许可/署名随条目返回）。"""
    try:
        return await gbif.species_media(taxon_key, limit=limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 物种媒体不可用：{exc}"})


@router.get("/facets")
async def occurrence_facets(
    taxon_key: int = Query(..., description="GBIF 分类单元 key"),
    facet: str = Query("country", description="分面维度：country / year / month / basisOfRecord"),
    limit: int = Query(10, ge=1, le=30, description="分面桶数"),
):
    """出现记录分面统计（该查询下记录数按维度聚合，反映采样强度）。"""
    try:
        return await gbif.occurrence_facets(taxon_key, facet, limit=limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"GBIF 分面统计不可用：{exc}"})