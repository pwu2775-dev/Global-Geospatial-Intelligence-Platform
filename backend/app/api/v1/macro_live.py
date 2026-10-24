"""实时宏观态势端点：跨领域当前计数聚合 + 实时情报流。

诚实口径见 services/macro_live.py 与 services/macro_live_feed.py：
观测值非全量、计数非强度、新闻为机器筛选未核实、失败/未配置不写 0。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services import macro_live, macro_live_feed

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


# 允许的类目（与 services/macro_live_feed.CATEGORY_LABELS 一致）
_FEED_CATEGORIES = {"news", "tech", "disaster", "health", "nature", "quake", "network", "cyber"}


@router.get("/feed")
async def live_feed(
    hours: int = Query(12, ge=1, le=72, description="时间窗（小时），默认 12"),
    categories: str | None = Query(
        None, description="类目过滤，逗号分隔：news,disaster,health,nature,quake,network,cyber"),
    limit: int = Query(60, ge=1, le=200, description="返回条目上限"),
    per_source: int = Query(25, ge=1, le=50, description="每源最多取多少条"),
):
    """实时情报流：新闻 / 灾害 / 健康 / 自然事件 / 地震 / 断网 / 漏洞，按时间倒序合并。"""
    parsed: list[str] | None = None
    if categories:
        parsed = [c.strip().lower() for c in categories.split(",") if c.strip()]
        unknown = [c for c in parsed if c not in _FEED_CATEGORIES]
        if unknown:
            raise HTTPException(400, f"未知类目：{','.join(unknown)}")
    return await macro_live_feed.feed(hours=hours, categories=parsed,
                                      limit=limit, per_source=per_source)