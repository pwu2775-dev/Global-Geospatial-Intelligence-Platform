"""Photon 地理编码服务（免密钥，基于 OpenStreetMap）。

Photon（photon.komoot.io）是 Komoot 维护的、基于 OpenSearch 的 OSM 地名搜索引擎，
免费、全球覆盖、返回 GeoJSON FeatureCollection。作为「多源搜索」里免密钥的一路，
与 Nominatim（OSM 官方）、GeoNames（gazetteer）、OpenCage（聚合）互补。

诚实口径：

- 数据来自 OpenStreetMap 贡献者（ODbL），需按 OSM 署名；
- 结果按 Photon 的评分排序，可能与 Nominatim 不同（各自索引/评分策略不同）；
- 坐标与范围是 OSM 要素数据，不代表官方边界或领土主张。
"""

from __future__ import annotations

from collections import OrderedDict
import time

import httpx

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_BASE = "https://photon.komoot.io/api/"
_TIMEOUT = 12.0
_TTL = 300.0          # Photon 无严格限流公示，保守 5 分钟缓存
_CACHE_MAX = 512
ATTRIBUTION = "Photon · 数据来自 OpenStreetMap 贡献者（ODbL）"
_cache: OrderedDict[tuple, tuple[float, dict]] = OrderedDict()


def reset_cache() -> None:
    _cache.clear()


def _s(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _num(value: object) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f


def parse_feature(feature: object) -> dict | None:
    """Photon GeoJSON Feature → 归一化地点 dict；无坐标返回 None。"""
    if not isinstance(feature, dict):
        return None
    p = feature.get("properties") or {}
    geom = feature.get("geometry") or {}
    if not isinstance(p, dict) or not isinstance(geom, dict):
        return None
    coords = geom.get("coordinates")
    # GeoJSON 坐标顺序为 [lon, lat]
    lon = _num(coords[0]) if isinstance(coords, list) and len(coords) >= 2 else None
    lat = _num(coords[1]) if isinstance(coords, list) and len(coords) >= 2 else None
    if lat is None or lon is None:
        return None
    extent = p.get("extent")
    bbox = None
    if isinstance(extent, list) and len(extent) == 4:
        # Photon extent = [w,s,e,n]（最小经度,最小纬度,最大经度,最大纬度）
        w, s, e, n = (_num(v) for v in extent)
        if all(v is not None for v in (w, s, e, n)):
            bbox = [w, s, e, n]
    # 可读名称：优先 name，其次拼 country（Photon 不给 display_name）
    name = _s(p.get("name")) or _s(p.get("osm_value")) or "未命名地点"
    country = _s(p.get("country"))
    return {
        "name": name,
        "display_name": ", ".join(x for x in (name, country) if x),
        "latitude": lat,
        "longitude": lon,
        "place_type": _s(p.get("type")) or _s(p.get("osm_value")),
        "osm_key": _s(p.get("osm_key")),
        "osm_value": _s(p.get("osm_value")),
        "osm_id": _num(p.get("osm_id")),
        "osm_type": _s(p.get("osm_type")),
        "country_code": _s(p.get("countrycode")),
        "country": country,
        "bbox": bbox,
    }


async def search(query: str, limit: int = 10, language: str = "default") -> list[dict]:
    """Photon 正向搜索 → 归一化地点列表（静默失败返回空，由聚合层标 failed）。"""
    q = (query or "").strip()
    if len(q) < 2:
        return []
    limit = max(1, min(int(limit), 30))
    lang = (language or "default").strip() or "default"
    key = (q, limit, lang)
    now = time.time()
    if (hit := _cache.get(key)) is not None and now - hit[0] < _TTL:
        return list(hit[1]["results"]) if isinstance(hit[1], dict) else []
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT, headers=_UA) as client:
            r = await client.get(_BASE, params={"q": q, "limit": limit, "lang": lang})
        r.raise_for_status()
        data = r.json()
        feats = data.get("features") or [] if isinstance(data, dict) else []
        rows = [p for f in feats if (p := parse_feature(f))]
    except (httpx.HTTPError, ValueError):
        return []
    _cache[key] = (now, {"results": rows})
    if len(_cache) > _CACHE_MAX:
        _cache.popitem(last=False)
    return rows