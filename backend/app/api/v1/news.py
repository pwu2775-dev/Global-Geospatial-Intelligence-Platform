"""实时新闻接口：聚合流、信源目录与健康状态、按国家聚合的 GeoJSON。

错误口径与全仓库一致：
- 参数不合法 → 400（HTTPException，文案不含上游网址）；
- 聚合内部异常 → `upstream_error` 兜底脱敏后 502，绝不裸 500；
- 单个上游源失败不整单失败，在 sources 数组里如实标 failed/throttled。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import news as news_service

router = APIRouter(prefix="/news", tags=["news"])


@router.get("")
async def news_feed(
    category: str | None = Query(None, description="类目过滤，逗号分隔：politics,economy,conflict,think_tank,official"),
    region: str | None = Query(None, description="大区过滤，逗号分隔：apac,europe,middle_east,africa,americas,south_asia,oceania,china,japan,korea"),
    lang: str | None = Query(None, description="语言过滤，逗号分隔：en,zh,ja,..."),
    tier_max: int | None = Query(None, ge=1, le=4, description="最高可信等级（1 通讯社/官方 … 4 聚合/博客）"),
    country: str | None = Query(None, description="国家过滤，ISO2 代码，逗号分隔"),
    q: str | None = Query(None, description="标题/摘要关键词，≤80 字符"),
    hours: int = Query(24, ge=1, le=72, description="时间窗（小时）"),
    limit: int = Query(100, ge=1, le=200, description="返回条目上限"),
    per_source: int = Query(25, ge=1, le=50, description="每源最多取多少条"),
    groups: str | None = Query(None, description="启用哪些信源组（逗号分隔）；缺省用 enabled_default"),
):
    """实时新闻流：只含标题、链接、发布时间、来源与 ≤280 字摘要，点击跳原文。"""
    try:
        return await news_service.aggregate(
            categories=category, regions=region, langs=lang, tier_max=tier_max,
            country=country, q=q, hours=hours, limit=limit, per_source=per_source,
            groups=groups)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except Exception:  # noqa: BLE001 - 兜底脱敏，不裸 500
        return upstream_error({"error": "news aggregation failed", "items": [], "sources": []})


@router.get("/sources")
async def news_sources():
    """信源目录与健康状态（health 来自最近一次抓取；未抓过为 null）。"""
    sources = []
    for src in news_service.catalog_sources():
        view = news_service.source_public_view(src)
        hit = news_service.last_health(src["id"])
        view["health"] = hit
        sources.append(view)
    meta = news_service.load_catalog().get("_meta") or {}
    return {
        "groups": meta.get("groups") or [],
        "tiers": meta.get("tiers") or {},
        "sources": sources,
        "note_id": "newsSourcesNote",
    }


@router.get("/headlines")
async def news_headlines(
    category: str | None = Query(None, description="类目过滤，逗号分隔"),
    region: str | None = Query(None, description="大区过滤，逗号分隔"),
    lang: str | None = Query(None, description="语言过滤，逗号分隔"),
    tier_max: int | None = Query(None, ge=1, le=4),
    country: str | None = Query(None, description="国家过滤，ISO2 代码，逗号分隔"),
    q: str | None = Query(None, description="标题/摘要关键词，≤80 字符"),
    hours: int = Query(24, ge=1, le=72),
    limit: int = Query(30, ge=1, le=50, description="返回条目上限（MCP 供给面向 AI 智能体，上限收紧到 50）"),
):
    """只含标题、链接、来源、时间、国家与 tier 的新闻流（MCP 专用投影，不含摘要）。

    与 /news 的区别：字段在**接口契约层**裁掉，AI 智能体拿不到摘要文本，条款面
    只暴露最小引用集（标题 + 链接 + 署名）。"""
    try:
        data = await news_service.aggregate(
            categories=category, regions=region, langs=lang, tier_max=tier_max,
            country=country, q=q, hours=hours, limit=limit, per_source=15)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except Exception:  # noqa: BLE001
        return upstream_error({"error": "news headlines failed", "items": [], "sources": []})
    allowed = ("id", "source_id", "source_name", "tier", "state_affiliated", "category",
               "region", "lang", "title", "url", "time", "time_ts", "countries", "cluster_size")
    items = [{k: it.get(k) for k in allowed} for it in data.get("items") or []]
    return {
        "generated_at": data.get("generated_at"),
        "window_hours": data.get("window_hours"),
        "items": items,
        "total": data.get("total"),
        "note_id": "newsHeadlinesNote",
    }


@router.get("/by-country")
async def news_by_country(
    category: str | None = Query(None, description="类目过滤，逗号分隔"),
    region: str | None = Query(None, description="大区过滤，逗号分隔"),
    lang: str | None = Query(None, description="语言过滤，逗号分隔"),
    tier_max: int | None = Query(None, ge=1, le=4),
    q: str | None = Query(None, description="标题/摘要关键词，≤80 字符"),
    hours: int = Query(24, ge=1, le=72),
    groups: str | None = Query(None, description="启用哪些信源组；缺省用 enabled_default"),
):
    """按国家聚合的 GeoJSON：点放在国家代表点，属性带条数与最高可信等级（仅国家一级）。"""
    try:
        data = await news_service.aggregate(
            categories=category, regions=region, langs=lang, tier_max=tier_max,
            q=q, hours=hours, limit=200, per_source=30, groups=groups)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except Exception:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [],
                               "error": "news by-country aggregation failed"})
    return {
        "type": "FeatureCollection",
        "features": news_service.by_country_features(data.get("items") or []),
        "meta": {
            "generated_at": data.get("generated_at"),
            "window_hours": data.get("window_hours"),
            "total": data.get("total"),
            "note_id": "newsByCountryNote",
        },
    }
