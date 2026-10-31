"""多源地理编码聚合：并发查询多个地名搜索源，归一化、去重、排序后统一返回。

源（全部为开放数据，无商业地图 ToS 的「须在自家地图展示」约束）：

- ``nominatim`` — OpenStreetMap 官方（免密钥，匿名 1 req/s 限流）
- ``photon``     — Komoot 维护的 OSM 搜索引擎（免密钥）
- ``geonames``   — GeoNames gazetteer（需免费用户名）
- ``opencage``   — OpenCage 聚合（需免费 key，数据来自 OSM 等贡献者）

统一形状（每条结果带 ``source`` 标记）：

    {"source","display_name","lat","lon","category","place_type",
     "importance","bbox","country_code"}

诚实口径：

- 各源索引/评分策略不同，同一地名可能给出不同的排序与坐标；
- 未配置密钥的源标 ``disabled``、上游失败标 ``failed``，绝不把失败写成「0 结果」；
- 坐标与边界来自 OSM 等贡献者，不代表官方领土主张。
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import time

from app.services import photon as photon_service
from app.services.key_store import key_store
from app.services.nominatim import nominatim_client

# 结果缓存：同 query 重复输入不重复打上游（也保护 Nominatim 匿名限流）
_TTL = 60.0
_CACHE_MAX = 256
_cache: OrderedDict[tuple, tuple[float, dict]] = OrderedDict()

_ALL_SOURCES = ("nominatim", "photon", "geonames", "opencage")
_SOURCE_ZH = {
    "nominatim": "OSM (Nominatim)",
    "photon": "Photon (OSM)",
    "geonames": "GeoNames",
    "opencage": "OpenCage",
}


def reset_cache() -> None:
    _cache.clear()
    photon_service.reset_cache()


def _num(v: object) -> float | None:
    if v is None or isinstance(v, bool):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f


def _s(v: object) -> str | None:
    if v is None:
        return None
    t = str(v).strip()
    return t or None


# ── 各源取数（各自独立降级，返回 (rows, status)）──────────────────────────────

async def _nominatim(q: str, limit: int, language: str, box, bounded: bool):
    try:
        rows = await nominatim_client.search(q, limit, language, box, bounded)
        return [
            {
                "display_name": r.display_name,
                "latitude": r.lat,
                "longitude": r.lon,
                "category": f"{r.category}/{r.type}" if r.category and r.type else None,
                "place_type": r.type,
                "importance": r.importance,
                "bbox": r.bbox,
                "country_code": None,
                "hazard_tags": r.hazard_tags,
            }
            for r in rows
        ], "ok"
    except Exception:  # noqa: BLE001
        return [], "failed"


async def _photon(q: str, limit: int, language: str, box, bounded: bool):
    # Photon 用 bbox 过滤（偏置）；无 bounded 概念，忽略
    rows = await photon_service.search(q, limit, language)
    if not rows:
        return [], "empty"
    return [
        {
            "display_name": r.get("display_name") or r.get("name") or "未命名地点",
            "latitude": r.get("latitude"),
            "longitude": r.get("longitude"),
            "category": r.get("osm_key"),
            "place_type": r.get("place_type"),
            "importance": None,
            "bbox": r.get("bbox"),
            "country_code": r.get("country_code"),
        }
        for r in rows
    ], "ok"


async def _geonames(q: str, limit: int, language: str, box, bounded: bool):
    if not key_store.is_configured("geonames"):
        return [], "disabled"
    try:
        from app.services import geonames
        # GeoNames 是名称子串 gazetteer，对 CJK query 易误配噪声；每源取数收窄些
        data = await geonames.search(q, max(1, min(limit, 5)), 0, None, None, language)
        if not data.get("enabled"):
            return [], "disabled"
        rows = data.get("results") or []
        return [
            {
                "display_name": ", ".join(x for x in (
                    r.get("name"), r.get("admin_name"), r.get("country_name")) if x),
                "latitude": r.get("latitude"),
                "longitude": r.get("longitude"),
                "category": r.get("feature_class"),
                "place_type": r.get("feature_code"),
                "importance": None,          # GeoNames 无 importance，用人口归一化后交给合并排序
                "population": r.get("population"),
                "bbox": None,
                "country_code": r.get("country_code"),
            }
            for r in rows
            if r.get("latitude") is not None and r.get("longitude") is not None
            if r.get("name")
        ], "ok"
    except Exception:  # noqa: BLE001
        return [], "failed"


async def _opencage(q: str, limit: int, language: str, box, bounded: bool):
    if not key_store.is_configured("opencage"):
        return [], "disabled"
    try:
        from app.services import opencage
        data = await opencage.forward(q, min(limit, 20), language)
        if not data.get("enabled"):
            return [], "disabled"
        rows = data.get("results") or []
        return [
            {
                "display_name": r.get("formatted"),
                "latitude": r.get("latitude"),
                "longitude": r.get("longitude"),
                "category": None,
                "place_type": r.get("place_type"),
                "importance": _num(r.get("confidence")) / 10.0 if _num(r.get("confidence")) is not None else None,
                "bbox": None,
                "country_code": _s((r.get("components") or {}).get("country_code")
                                   if isinstance(r.get("components"), dict) else None),
            }
            for r in rows
            if r.get("latitude") is not None and r.get("longitude") is not None
        ], "ok"
    except Exception:  # noqa: BLE001
        return [], "failed"


_FETCHERS = {
    "nominatim": _nominatim,
    "photon": _photon,
    "geonames": _geonames,
    "opencage": _opencage,
}


def _dedupe_key(row: dict) -> tuple:
    lat = round(float(row["latitude"]), 3) if row.get("latitude") is not None else 0
    lon = round(float(row["longitude"]), 3) if row.get("longitude") is not None else 0
    name = " ".join(str(row.get("display_name") or "").lower().split())[:40]
    return (lat, lon, name)


def _score(row: dict) -> float:
    """排序分：有精确 importance 的源（Nominatim/OpenCage）优先，缺失的用人口收紧降权。

    Nominatim/OpenCage 给了 0~1 的相关性分，最可靠，直接作为主分；GeoNames/Photon
    无此字段，只能用人口做对数归一化——但必须**封顶 0.3**，否则低相关的 gazetteer
    条目（如中文子串误配）会顶掉最相关的结果。
    """
    imp = row.get("importance")
    if isinstance(imp, (int, float)) and imp is not None:
        return float(imp)
    pop = row.get("population")
    if isinstance(pop, (int, float)) and float(pop) > 0:
        import math
        return min(0.3, math.log10(float(pop) + 1) / 8.0)
    return 0.1


async def search_all(
    query: str,
    limit: int = 10,
    language: str = "zh",
    viewbox: tuple[float, float, float, float] | None = None,
    bounded: bool = False,
    sources: tuple[str, ...] | None = None,
) -> dict:
    q = (query or "").strip()
    if len(q) < 2:
        return {"results": [], "sources": [], "note": "搜索词至少 2 个字符"}
    limit = max(1, min(int(limit), 30))
    wanted = [s for s in (sources or _ALL_SOURCES) if s in _ALL_SOURCES]
    if not wanted:
        wanted = list(_ALL_SOURCES)

    key = (q, limit, language, viewbox, bounded, tuple(sorted(wanted)))
    now = time.time()
    if (hit := _cache.get(key)) is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    results = await asyncio.gather(
        *[_FETCHERS[s](q, limit, language, viewbox, bounded) for s in wanted],
        return_exceptions=True,
    )

    merged: list[dict] = []
    src_status: list[dict] = []
    seen: set[tuple] = set()
    for src, res in zip(wanted, results, strict=True):
        if isinstance(res, BaseException):
            src_status.append({"id": src, "name": _SOURCE_ZH[src], "status": "failed", "count": 0})
            continue
        rows, status = res
        src_status.append({"id": src, "name": _SOURCE_ZH[src], "status": status, "count": len(rows)})
        for row in rows:
            row["source"] = src
            k = _dedupe_key(row)
            if k in seen:
                continue
            seen.add(k)
            merged.append(row)

    merged.sort(key=lambda r: (-_score(r), r.get("display_name") or ""))
    merged = merged[:limit]

    out = {
        "results": merged,
        "sources": src_status,
        "note": ("多源聚合（Nominatim / Photon / GeoNames / OpenCage）：各源索引与评分不同，"
                 "同一地名排序/坐标可能有差异；坐标与边界来自 OSM 等贡献者，非官方领土主张。"),
    }
    _cache[key] = (now, out)
    if len(_cache) > _CACHE_MAX:
        _cache.popitem(last=False)
    return dict(out)