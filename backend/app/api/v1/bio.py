"""生物板块「概览」聚合统计端点（免密钥）。

诚实口径见 services/bio_stats.py 的 NOTE：记录数反映采样投入，非物种总数；
三库口径不可比；GBIF backbone 分类总数拿不到故不臆造。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter

from app.api.v1._errors import upstream_error
from app.services import bio_stats

router = APIRouter(prefix="/bio", tags=["bio"])


@router.get("/stats")
async def stats():
    """生物全库统计（KPI 数字 + 类群分布），供首页概览直接显示。"""
    try:
        return await bio_stats.stats()
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"生物统计不可用：{exc}"})