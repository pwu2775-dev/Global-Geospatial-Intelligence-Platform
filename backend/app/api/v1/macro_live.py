"""实时宏观态势端点：跨领域当前计数聚合（供「实时」子页跳动数字与滚动曲线）。

诚实口径见 services/macro_live.py：观测值非全量、计数非强度、失败/未配置不写 0。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services import macro_live

router = APIRouter(prefix="/macro/live", tags=["macro"])


@router.get("")
async def live_snapshot(
    bbox: str | None = Query(
        None, description="min_lon,min_lat,max_lon,max_lat；给定时航班/船舶按范围过滤计数"),
):
    """聚合航班/船舶（可 bbox）+ 分钟级灾害各源的当前计数。"""
    parsed: tuple[float, float, float, float] | None = None
    if bbox is not None:
        try:
            parts = [float(x) for x in bbox.split(",")]
            if len(parts) != 4:
                raise ValueError
            parsed = (parts[0], parts[1], parts[2], parts[3])
        except ValueError:
            raise HTTPException(400, "bbox 须为 min_lon,min_lat,max_lon,max_lat") from None
        if not (-180 <= parsed[0] < parsed[2] <= 180 and -90 <= parsed[1] < parsed[3] <= 90):
            raise HTTPException(400, "bbox 越界或顺序错误")
    return await macro_live.snapshot(parsed)