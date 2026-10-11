"""OpenCage 地理编码端点（需免费 key，正向 + 反向）。

诚实口径：第三方数据（OSM 等贡献者），不构成官方领土主张；confidence 是置信度非精度米数；
无结果（total_results=0）与上游失败是两回事；未配置 key 返回 enabled=false。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import opencage

router = APIRouter(prefix="/opencage", tags=["opencage"])


@router.get("/forward")
async def forward(
    q: str = Query(..., description="地名或地址，如 'Berlin' 或 '北京市朝阳区'"),
    limit: int = Query(10, ge=1, le=50, description="返回上限"),
    language: str | None = Query(None, description="结果语言，如 zh / en"),
    countrycode: str | None = Query(None, description="ISO2 国家码限制，逗号分隔，如 gb"),
):
    """正向地理编码：地名 → 坐标。"""
    try:
        return await opencage.forward(q, limit=limit, language=language, countrycode=countrycode)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"OpenCage 正向检索不可用：{exc}"})


@router.get("/reverse")
async def reverse(
    lat: float = Query(..., ge=-90, le=90, description="纬度 WGS84"),
    lon: float = Query(..., ge=-180, le=180, description="经度 WGS84"),
    limit: int = Query(5, ge=1, le=50, description="返回上限"),
    language: str | None = Query(None, description="结果语言，如 zh / en"),
):
    """反向地理编码：坐标 → 地名。"""
    try:
        return await opencage.reverse(lat, lon, limit=limit, language=language)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"OpenCage 反向检索不可用：{exc}"})