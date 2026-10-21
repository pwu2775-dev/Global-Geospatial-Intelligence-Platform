"""iNaturalist 公民科学观测端点：社区复核的观测查询（免密钥）。

诚实口径：quality_grade 是社区共识分级（research/needs_id/casual），不是官方权威
鉴定；受威胁物种坐标为公开版（已模糊）；覆盖有强人类活动偏差。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import inaturalist

router = APIRouter(prefix="/inat", tags=["inat"])


@router.get("/observations")
async def observations(
    taxon_name: str | None = Query(None, description="拉丁学名/族群名"),
    q: str | None = Query(None, description="自由文本关键词"),
    quality_grade: str = Query("any", description="any/research/needs_id/casual"),
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
    radius_km: float | None = Query(None, ge=0, description="半径(km)，与 lat 同给"),
    limit: int = Query(50, ge=1, le=100),
):
    """公民科学观测检索（默认不过滤质量分级，quality_grade 随记录原样返回）。"""
    if not taxon_name and not q and lat is None:
        raise HTTPException(422, "需提供 taxon_name、q 或 lat 之一")
    if quality_grade not in inaturalist.ALLOWED_GRADES:
        raise HTTPException(422, f"quality_grade 取值无效（可选：{'/'.join(sorted(inaturalist.ALLOWED_GRADES))}）")
    try:
        return await inaturalist.observations(
            taxon_name=taxon_name, q=q, quality_grade=quality_grade,
            lat=lat, lon=lon, radius_km=radius_km, limit=limit)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"iNaturalist 观测不可用：{exc}"})
