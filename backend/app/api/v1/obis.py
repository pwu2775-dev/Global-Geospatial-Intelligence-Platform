"""OBIS 海洋物种出现记录端点：海洋出现记录查询（开放聚合库）。

诚实口径：海洋采样偏差强（考察航线/近岸/贡献大国水域），记录多≠物种多，
不代表完整分布；total 为精确总数；环境上下文字段（sst 等负值哨兵）不透传。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import obis

router = APIRouter(prefix="/obis", tags=["obis"])


@router.get("/occurrence")
async def occurrence_search(
    scientificname: str | None = Query(None, description="WoRMS 学名（like 模糊匹配）"),
    aphia_id: int | None = Query(None, ge=1, description="WoRMS AphiaID"),
    limit: int = Query(50, ge=1, le=300),
    offset: int = Query(0, ge=0),
):
    """海洋物种出现记录检索（按 WoRMS 学名或 AphiaID）。"""
    if not scientificname and not aphia_id:
        raise HTTPException(422, "需提供 scientificname 或 aphia_id 之一")
    try:
        return await obis.occurrence_search(
            scientificname=scientificname, aphia_id=aphia_id, limit=limit, offset=offset)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"OBIS 出现记录不可用：{exc}"})
