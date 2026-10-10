"""US Census 人口普查端点（需免费 key，美国州/县权威人口）。

诚实口径：仅美国；2020 十年普查 P1_001N 总人口；未配置 key 时如实返回「未配置密钥」。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter

from app.api.v1._errors import upstream_error
from app.services import census

router = APIRouter(prefix="/census", tags=["census"])


@router.get("/states")
async def states():
    """美国 50 州 + DC 的总人口（2020 普查，按人口降序）。"""
    try:
        return await census.states()
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"US Census 数据不可用：{exc}"})


@router.get("/counties/{state_fips}")
async def counties(state_fips: str):
    """某州各县总人口（2020 普查，按人口降序）。"""
    try:
        return await census.counties(state_fips)
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"US Census 数据不可用：{exc}", "state_fips": state_fips})