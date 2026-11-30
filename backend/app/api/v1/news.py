"""实时新闻接口：聚合流、信源目录与健康状态、按国家聚合的 GeoJSON。

错误口径与全仓库一致：
- 参数不合法 → 400（HTTPException，文案不含上游网址）；
- 聚合内部异常 → `upstream_error` 兜底脱敏后 502，绝不裸 500；
- 单个上游源失败不整单失败，在 sources 数组里如实标 failed/throttled。
"""

from __future__ import annotations

import re
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import news as news_service
from app.services import news_article as news_article_service

router = APIRouter(prefix="/news", tags=["news"])

# cluster_id 来自服务层的条目 id（news:<hex>）；只允许安全字符，防止把任意串带进聚类比较
_CLUSTER_ID_RE = re.compile(r"^[A-Za-z0-9:_-]{1,64}$")


def _iso_utc(ts: float | None) -> str | None:
    """Unix 秒 → ISO 8601 UTC 字符串；空值与越界如实返回 None。"""
    if ts is None:
        return None
    try:
        return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def _split_terms(raw: str | None) -> set[str] | None:
    """逗号分隔过滤词 → 集合；空值返回 None 表示不过滤。"""
    if not raw:
        return None
    terms = {p.strip() for p in raw.split(",") if p.strip()}
    return terms or None


def _parse_source_ids(raw: str | None) -> set[str] | None:
    """解析并校验 source 参数：最多 20 个，且每个 id 必须存在于信源目录。"""
    ids = [p.strip() for p in (raw or "").split(",") if p.strip()]
    if not ids:
        return None
    if len(ids) > 20:
        raise HTTPException(400, "source accepts at most 20 ids")
    known = {s.get("id") for s in news_service.catalog_sources()}
    unknown = [i for i in ids if i not in known]
    if unknown:
        raise HTTPException(400, f"unknown source: {','.join(unknown)}")
    return set(ids)


def _dedupe_by_cluster(rows: list[dict]) -> list[dict]:
    """同一 cluster_id 只留一条：tier 数值最小者优先，再取 time_ts 最大者。"""
    picked: dict[tuple[str, object], dict] = {}
    for it in rows:
        cid = it.get("cluster_id")
        key = ("cluster", cid) if cid is not None else ("item", it.get("id"))
        prev = picked.get(key)
        if prev is None:
            picked[key] = it
            continue
        cand = (int(it.get("tier") or 3), -(it.get("time_ts") or 0))
        cur = (int(prev.get("tier") or 3), -(prev.get("time_ts") or 0))
        if cand < cur:
            picked[key] = it
    return list(picked.values())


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
    source: str | None = Query(None, description="信源 id 过滤，逗号分隔，最多 20 个（须存在于信源目录）"),
    groups: str | None = Query(None, description="信源组过滤，逗号分隔；缺省用 enabled_default"),
    sort: str = Query("time", description="排序：time（默认，按时间倒序）或 corroboration（按多源佐证）"),
    dedupe_stories: bool = Query(False, description="为 true 时同一 cluster_id 只保留一条"),
    hours: int = Query(24, ge=1, le=72),
    limit: int = Query(30, ge=1, le=50, description="返回条目上限（MCP 供给面向 AI 智能体，上限收紧到 50）"),
):
    """只含标题、链接、来源、时间、国家与 tier 的新闻流（MCP 专用投影，不含摘要）。

    与 /news 的区别：字段在**接口契约层**裁掉，AI 智能体拿不到摘要文本，条款面
    只暴露最小引用集（标题 + 链接 + 署名）。source 过滤、排序与去重都在本层对
    aggregate 的结果做，故先按 200 条取回，再按请求的 limit 截断。"""
    wanted_sources = _parse_source_ids(source)
    if sort not in ("time", "corroboration"):
        raise HTTPException(400, "sort must be time or corroboration")
    try:
        data = await news_service.aggregate(
            categories=category, regions=region, langs=lang, tier_max=tier_max,
            country=country, q=q, hours=hours, limit=200, per_source=15, groups=groups)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except Exception:  # noqa: BLE001
        return upstream_error({"error": "news headlines failed", "items": [], "sources": []})
    rows = list(data.get("items") or [])
    if wanted_sources is not None:
        rows = [it for it in rows if it.get("source_id") in wanted_sources]
    if dedupe_stories:
        rows = _dedupe_by_cluster(rows)
    if sort == "corroboration":
        rows.sort(key=lambda it: (it.get("cluster_size") or 1, it.get("time_ts") or 0), reverse=True)
    else:
        rows.sort(key=lambda it: it.get("time_ts") or 0, reverse=True)
    allowed = ("id", "source_id", "source_name", "tier", "state_affiliated", "category",
               "region", "lang", "title", "url", "time", "time_ts", "countries",
               "cluster_size", "cluster_id")
    items = [{k: it.get(k) for k in allowed} for it in rows[:limit]]
    return {
        "generated_at": data.get("generated_at"),
        "window_hours": data.get("window_hours"),
        "items": items,
        "total": data.get("total"),
        "note_id": "newsHeadlinesNote",
    }


@router.get("/mcp-sources")
async def news_mcp_sources(
    group: str | None = Query(None, description="信源组过滤，逗号分隔"),
    lang: str | None = Query(None, description="语言过滤，逗号分隔"),
):
    """MCP 专用信源目录投影：只含稳定 id 与结构化状态，不含 RSS 地址、主页与条款说明。

    status 取自最近一次抓取的健康记录（无记录为 unknown）；last_ok_at 是最近一次
    成功抓取的时间，最近一次失败时为 null。"""
    wanted_groups = _split_terms(group)
    wanted_langs = _split_terms(lang)
    sources: list[dict] = []
    for src in news_service.catalog_sources():
        if wanted_groups is not None and src.get("group") not in wanted_groups:
            continue
        if wanted_langs is not None and src.get("lang") not in wanted_langs:
            continue
        sid = src.get("id")
        hit = news_service.last_health(sid)
        status = (hit or {}).get("status") or "unknown"
        last_ok_at = None
        if hit is not None and status != "failed":
            last_ok_at = _iso_utc(hit.get("ts"))
        sources.append({
            "id": sid,
            "name": src.get("name"),
            "group": src.get("group"),
            "tier": src.get("tier"),
            "state_affiliated": bool(src.get("state_affiliated")),
            "lang": src.get("lang"),
            "category": src.get("category"),
            "region": src.get("region"),
            "enabled_default": bool(src.get("enabled_default")),
            "status": status,
            "last_ok_at": last_ok_at,
        })
    return {"sources": sources, "count": len(sources)}


@router.get("/story")
async def news_story(
    cluster_id: str = Query(..., description="聚类 id（≤64 字符，仅字母数字与 :_-）"),
    hours: int = Query(72, ge=1, le=72),
):
    """同一事件的多源报道：按 cluster_id 取回该聚类下的全部条目，按时间升序。

    只返回标题、链接、来源、时间与 tier，不含摘要。找不到时返回空列表并标
    newsStoryNotFound（200，不是 404）。"""
    if not _CLUSTER_ID_RE.fullmatch(cluster_id or ""):
        raise HTTPException(400, "invalid cluster_id")
    try:
        data = await news_service.aggregate(hours=hours, limit=200, per_source=15)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except Exception:  # noqa: BLE001
        return upstream_error({"error": "news story failed", "cluster_id": cluster_id, "items": []})
    rows = [it for it in (data.get("items") or []) if it.get("cluster_id") == cluster_id]
    rows.sort(key=lambda it: it.get("time_ts") or 0)
    allowed = ("id", "source_id", "source_name", "tier", "state_affiliated", "lang",
               "title", "url", "time")
    items = [{k: it.get(k) for k in allowed} for it in rows]
    if not items:
        return {"cluster_id": cluster_id, "items": [], "note_id": "newsStoryNotFound"}
    return {"cluster_id": cluster_id, "items": items}


@router.get("/article")
async def news_article(
    id: str = Query(..., description="新闻条目 id（取自 headlines 的 id，形如 news:<hex>）"),
):
    """抓取单条新闻的原文网页并抽取正文纯文本（≤8000 字符），供应用内 AI 阅读。

    只接受聚合缓存里已有的条目 id，不接受任意网址。付费墙/脚本渲染页抽不到正文时
    text 为空并标 articleBodyUnavailable，此时可参考 rss_summary。"""
    if not _CLUSTER_ID_RE.fullmatch(id or ""):
        raise HTTPException(400, "invalid id")
    try:
        return await news_article_service.get_article(id)
    except news_article_service.ArticleError as exc:
        if exc.code == "not_found":
            return {"id": id, "text": "", "note_id": "articleNotFound"}
        return upstream_error({"error": exc.code, "id": id, "text": ""})
    except Exception:  # noqa: BLE001
        return upstream_error({"error": "news article failed", "id": id, "text": ""})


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
