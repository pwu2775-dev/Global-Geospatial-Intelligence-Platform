"""WorldPop 人口栅格目录端点（免密钥）。

诚实口径：只提供数据集目录（DOI / 许可 / 下载链接），不提供按经纬度取人口值；
数据是随机森林 dasymetric 模型估算，不是普查登记数。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import worldpop

router = APIRouter(prefix="/worldpop", tags=["worldpop"])


@router.get("/subtypes")
async def subtypes():
    """人口数据子类清单（population counts / age-sex / 受限 / 全球马赛克等）。"""
    try:
        return {"subtypes": await worldpop.subtypes(), "attribution": worldpop.ATTRIBUTION}
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"WorldPop 目录不可用：{exc}"})


@router.get("/catalog")
async def catalog(
    iso3: str = Query(..., description="ISO3 国家码，如 CHN"),
    subtype: str = Query("wpgp", description="人口子类 alias，如 wpgp（人口数）"),
):
    """某国各年份人口栅格数据集目录。"""
    try:
        return await worldpop.catalog(iso3, subtype)
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"WorldPop 目录不可用：{exc}", "iso3": iso3})