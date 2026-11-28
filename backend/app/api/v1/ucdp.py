"""UCDP 武装冲突事件端点（本地数据集，免密钥）。

诚实口径见 services/ucdp.py 的 NOTE：仅收录达死亡阈值的冲突（≥25 死亡/年）、
死亡数系 UCDP 估计可能修订、坐标随 where_prec 递减精度、覆盖 1989–2023。
"""

from __future__ import annotations

import asyncio

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import ucdp

router = APIRouter(prefix="/ucdp", tags=["ucdp"])


@router.get("/search")
async def search(
    country: str | None = Query(None, description="国家英文名子串，如 Syria"),
    year: str | None = Query(None, description="年份，如 2023"),
    type: str | None = Query(None, description="冲突类型：1 国家间/国内 / 2 非国家 / 3 对平民单方面"),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """武装冲突事件检索（按国家/年份/类型，死亡数降序）。"""
    try:
        items, meta = await ucdp.load()
    except (httpx.HTTPError, RuntimeError, OSError, ValueError) as exc:
        return upstream_error({"error": f"UCDP 数据不可用（需先在「本地数据」下载 udcp-ged 数据集）：{exc}",
                               "items": [], "total": 0})
    # 无过滤时对约 35 万行做过滤+排序，是 CPU 密集活——挪线程跑，别占事件循环
    # （解析已在服务层走 to_thread，检索/排序此前没有，审查报告 2.28）
    page, total = await asyncio.to_thread(
        ucdp.search, items, country=country, year=year, type_=type, limit=limit, offset=offset)
    return {"items": page, "total": total, "meta": meta, "attribution": ucdp.ATTRIBUTION}


@router.get("/summary")
async def summary():
    """全库统计：总事件数、best 死亡求和、按冲突类型、年份范围。"""
    try:
        items, meta = await ucdp.load()
    except (httpx.HTTPError, RuntimeError, OSError, ValueError) as exc:
        return upstream_error({"error": f"UCDP 数据不可用：{exc}"})
    return {**ucdp.summary(items), "attribution": ucdp.ATTRIBUTION, "meta": meta}


@router.get("/facets")
async def facets():
    """筛选面：国家列表、冲突类型、年份范围。"""
    try:
        items, meta = await ucdp.load()
    except (httpx.HTTPError, RuntimeError, OSError, ValueError) as exc:
        return upstream_error({"error": f"UCDP 数据不可用：{exc}"})
    return {**ucdp.facets(items), "attribution": ucdp.ATTRIBUTION, "meta": meta}