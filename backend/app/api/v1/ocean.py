"""海洋实测数据端点（NOAA NDBC 浮标站，海上现场实测，约 10 分钟更新，免密钥）。"""

from __future__ import annotations

import xml.etree.ElementTree as ET

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import ndbc

router = APIRouter(prefix="/ocean", tags=["ocean"])


@router.get("/buoys")
async def ocean_buoys(
    types: str | None = Query(None, description="逗号分隔的站型，如 buoy,fixed,dart"),
):
    """NOAA NDBC 浮标/固定站：站表 + 最新现场观测（免密钥，非模式数据）。"""
    type_list = None
    if types:
        type_list = [t.strip() for t in types.split(",") if t.strip()]
    try:
        return await ndbc.buoys(type_list)
    except (httpx.HTTPError, ValueError, OSError, RuntimeError, AttributeError, ET.ParseError) as exc:
        # AttributeError：站表/观测解析到异常结构时也兜成 502，而非 500
        # ET.ParseError：上游返回 HTML 维护页/拦截页等非法 XML——它继承 SyntaxError，
        # 不是 ValueError，必须显式列出（审查报告 2.13）
        return upstream_error({"error": f"NDBC 浮标服务不可用：{exc}",
                               "count": 0, "points": [], "observations": {}})
