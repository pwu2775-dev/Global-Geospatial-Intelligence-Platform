"""实时宏观态势端点：跨领域当前计数聚合 + 实时情报流。

诚实口径见 services/macro_live.py 与 services/macro_live_feed.py：
观测值非全量、计数非强度、新闻为机器筛选未核实、失败/未配置不写 0。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services import alert_priority, macro_live, macro_live_feed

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

_ALERT_LEVELS = {"critical", "high", "medium", "low"}


@router.get("/alerts")
async def live_alerts(
    min_level: str = Query("high", description="最低等级：critical / high / medium / low"),
    limit: int = Query(30, ge=1, le=100),
    hours: int = Query(24, ge=1, le=72),
):
    """顶栏警铃：实时情报流 + NWS 气象预警，按信源权重与严重程度打分后只保留高权重条目。

    权重是排序启发式（见 services/alert_priority.py），不代表事件的真实影响；每条附 reasons 说明打分依据。"""
    if min_level not in _ALERT_LEVELS:
        raise HTTPException(400, "min_level 须为 critical / high / medium / low")
    data = await macro_live_feed.feed(hours=hours, limit=200, per_source=25)
    items = list(data.get("items") or [])
    sources = list(data.get("sources") or [])
    try:
        from app.api.v1.osint import weather_alerts

        nws = await weather_alerts()
        if isinstance(nws, dict) and nws.get("features") is not None:
            rows = alert_priority.nws_items(nws)
            items.extend(rows)
            sources.append({"id": "nws", "name": "NWS", "status": "ok" if rows else "empty", "count": len(rows)})
        else:
            sources.append({"id": "nws", "name": "NWS", "status": "failed", "count": 0})
    except Exception:  # noqa: BLE001 - 气象预警失败不影响其它信源
        sources.append({"id": "nws", "name": "NWS", "status": "failed", "count": 0})
    # 可选信源（需在「密钥」面板配置）：ACLED 冲突事件、ReliefWeb 人道危机。未配置不报错，只在 sources 里标注。
    try:
        from app.api.v1.humanitarian import acled_events, reliefweb_disasters

        ac = await acled_events(days=2, country="", limit=500)
        if ac.get("enabled"):
            rows = alert_priority.acled_items(ac.get("events") or [])
            items.extend(rows)
            sources.append({"id": "acled", "name": "ACLED", "status": "ok" if rows else "empty", "count": len(rows)})
        else:
            sources.append({"id": "acled", "name": "ACLED", "status": "not_configured", "count": 0})
        rw = await reliefweb_disasters(status="alert,ongoing", limit=60)
        if rw.get("enabled"):
            rows = alert_priority.reliefweb_items(rw.get("disasters") or [])
            items.extend(rows)
            sources.append({"id": "reliefweb", "name": "ReliefWeb", "status": "ok" if rows else "empty", "count": len(rows)})
        else:
            sources.append({"id": "reliefweb", "name": "ReliefWeb", "status": "not_configured", "count": 0})
    except Exception:  # noqa: BLE001
        sources.append({"id": "acled", "name": "ACLED", "status": "failed", "count": 0})
    # 实时新闻目录（services/news.py）：标题命中三语紧急关键词且信源 tier ≤ 2 才进入警铃流，
    # 复用 alert_priority 的权重机制（news_t1/news_t2 两档基分）。
    try:
        from app.services import news as news_service

        news_rows = await news_service.alert_items(hours=max(6, hours), limit=50)
        items.extend(news_rows)
        sources.append({"id": "news", "name": "新闻源目录", "status": "ok" if news_rows else "empty",
                        "count": len(news_rows)})
    except Exception:  # noqa: BLE001 - 新闻源失败不影响其它信源
        sources.append({"id": "news", "name": "新闻源目录", "status": "failed", "count": 0})
    ranked = alert_priority.rank_alerts(items, min_level=min_level, limit=limit)
    return {
        "generated_at": data.get("generated_at"),
        "min_level": min_level,
        "items": ranked,
        "sources": sources,
        "tiers": [{"id": k, "tier": t, "base": b, "label": lbl} for k, (t, b, lbl) in alert_priority.SOURCE_TIERS.items()],
        "note": "权重是信源可信度 + 结构化严重程度 + 突发关键词 − 时效衰减的启发式排序，不代表事件的真实影响或风险等级。",
    }
