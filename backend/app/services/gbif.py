"""GBIF 生物多样性服务——全球物种**出现记录**的开放聚合库。

GBIF（Global Biodiversity Information Facility）把各博物馆、调查项目、公民科学平台的
观测记录汇到一处，免密钥、免注册即可查询（实测 200）：

- ``GET /v1/occurrence/search``：出现记录检索，支持 ``q``(全文)、``taxonKey``(分类)、
  ``country``(ISO2)、``decimalLatitude/decimalLongitude``(精确点)、``geometry``(WKT 多边形)、
  ``hasCoordinate``、``year``、``basisOfRecord``、``limit``(**硬上限 300**)、``offset``(分页)。
- ``GET /v1/species/match``：把学名匹配到 GBIF 分类后端，返回 ``usageKey``/``rank``/``confidence`` 等。

诚实口径（必须原样告知用户）：

- 这是**开放观测记录的聚合库**，覆盖与采样存在强烈的**地理与机构偏差**（数据多集中在欧美、
  近岸与热门研究区）。它**不代表某物种的完整分布**，也**不能**被当作「某地没有该物种」的证据。
- ``count`` 可能为 ``-1``——GBIF 对超大数据集不做精确计数，此时原样返回，**不硬改成 0**。
- ``limit`` 请求超过 300 会被上游截断，本服务主动收敛到 300 并如实返回生效值。
- 缺失字段一律 ``None``（经纬度 0 是合法坐标，照常保留）。

上游失败时**抛异常**，绝不返回空列表冒充「该查询没有记录」。
"""

from __future__ import annotations

import math
import time

from app.core.bounded_cache import BoundedLRUCache
import httpx

_BASE = "https://api.gbif.org/v1"
ATTRIBUTION = "GBIF（全球生物多样性信息设施）· CC BY / CC0 数据条款"
UA = {"User-Agent": "GGIP/1.0"}

LIMIT_MAX = 300          # GBIF occurrence/search 的硬上限
CACHE_TTL = 3600.0       # 观测库变化慢，按全部参数缓存 1 小时

NOTE = (
    "这是**开放观测记录的聚合库**，覆盖与采样存在强烈的**地理与机构偏差**"
    "（数据多集中在欧美、近岸与热门研究区）；它**不代表某物种的完整分布**，"
    "也**不能**被当作「某地没有该物种」的证据。count 为 -1 表示上游未做精确计数。"
)

_cache = BoundedLRUCache(256)   # q/lat/lon/radius 全在键 → 封顶；到期时刻形态，不传 max_age


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def _num(value: object) -> float | None:
    """转 float；缺失 / 非数字 / NaN → ``None``。``None`` 与 0 是两回事，0 照常保留。"""
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    if math.isnan(result) or math.isinf(result):
        return None
    return result


def parse_search(payload: dict) -> dict:
    """``occurrence/search`` 响应 → 清洗后的记录。纯函数，无 IO。

    每条记录只保留固定字段，缺失 → ``None``；无法解析为 dict 的条目直接丢弃。
    ``count``/``endOfRecords``/``offset``/``limit`` 原样带回（``count`` 可能为 -1）。
    """
    raw = payload.get("results") or []
    results: list[dict] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        results.append({
            "key": item.get("key"),
            "scientificName": item.get("scientificName"),
            "rank": item.get("taxonRank"),
            "kingdom": item.get("kingdom"),
            "phylum": item.get("phylum"),
            "class": item.get("class"),
            "order": item.get("order"),
            "family": item.get("family"),
            "genus": item.get("genus"),
            "lat": _num(item.get("decimalLatitude")),
            "lon": _num(item.get("decimalLongitude")),
            "country": item.get("country"),
            "eventDate": item.get("eventDate"),
            "basisOfRecord": item.get("basisOfRecord"),
            "occurrenceStatus": item.get("occurrenceStatus"),
        })
    return {
        "results": results,
        "count": payload.get("count"),
        "endOfRecords": payload.get("endOfRecords"),
        "offset": payload.get("offset"),
        "limit": payload.get("limit"),
    }


def parse_species_match(payload: dict) -> dict:
    """``species/match`` 响应 → 精简分类匹配结果。纯函数，无 IO。

    未命中时 GBIF 只返回 ``{"confidence":..,"matchType":"NONE"}``，其余字段全为 ``None``。
    ``taxonKey`` 取自响应里的 ``usageKey``。
    """
    return {
        "name": payload.get("scientificName") or payload.get("canonicalName"),
        "scientificName": payload.get("scientificName"),
        "rank": payload.get("rank"),
        "status": payload.get("status"),
        "kingdom": payload.get("kingdom"),
        "phylum": payload.get("phylum"),
        "class": payload.get("class"),
        "order": payload.get("order"),
        "family": payload.get("family"),
        "genus": payload.get("genus"),
        "species": payload.get("species"),
        "taxonKey": payload.get("usageKey"),
        "confidence": payload.get("confidence"),
        "matchType": payload.get("matchType"),
    }


def _circle_wkt(lat: float, lon: float, radius_km: float, points: int = 32) -> str:
    """把「以 (lat,lon) 为心、radius_km 为半径的圆」近似成 WKT 多边形。

    GBIF 的 occurrence/search **没有原生半径参数**，只能传 ``geometry``(WKT) 或
    精确点 ``decimalLatitude/decimalLongitude``。这里用等距圆柱近似把球面圆展开成多边形
    （纬度 1°≈111.32 km，经度 1°≈111.32·cos(lat) km），因此是一个**近似 bbox 圆**，
    高纬处经度方向会有可见误差。WKT 坐标顺序是 ``经度 纬度``。
    """
    dlat = radius_km / 111.32
    dlon = radius_km / (111.32 * max(math.cos(math.radians(lat)), 1e-6))
    coords = []
    for i in range(points):
        angle = 2 * math.pi * i / points
        coords.append(f"{lon + dlon * math.cos(angle):.6f} {lat + dlat * math.sin(angle):.6f}")
    coords.append(coords[0])
    return "POLYGON((" + ",".join(coords) + "))"


async def _get_json(url: str, params: dict) -> dict:
    """GET 上游并解析 JSON；任何失败都抛异常，绝不返回空 dict。"""
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(url, params=params, headers=UA)
        response.raise_for_status()
        return response.json()


async def search(*, q: str | None = None, taxon_key: int | None = None, country: str | None = None,
                 lat: float | None = None, lon: float | None = None, radius_km: float | None = None,
                 has_coordinate: bool = True, limit: int = 50, offset: int = 0) -> dict:
    """检索出现记录；按全部参数缓存 1 小时。上游失败抛异常。

    - ``has_coordinate=True`` → 追加 ``hasCoordinate=true``（只要带坐标的记录）。
    - ``radius_km`` 与 ``lat/lon`` 同时给出 → 用 ``geometry`` 圆形 WKT 近似（见 ``_circle_wkt``）；
      只给 ``lat/lon`` → 用精确定点 ``decimalLatitude/decimalLongitude``。
    - ``limit`` 收敛到 1..300（GBIF 硬上限）。
    """
    limit = max(1, min(int(limit), LIMIT_MAX))
    offset = max(0, int(offset))
    params: dict[str, object] = {"limit": limit, "offset": offset}
    if q:
        params["q"] = q
    if taxon_key is not None:
        params["taxonKey"] = taxon_key
    if country:
        params["country"] = country
    if has_coordinate:
        params["hasCoordinate"] = "true"
    if radius_km is not None:
        if lat is None or lon is None:
            raise ValueError("radius_km 需要同时给出 lat 与 lon")
        params["geometry"] = _circle_wkt(float(lat), float(lon), float(radius_km))
    elif lat is not None and lon is not None:
        params["decimalLatitude"] = lat
        params["decimalLongitude"] = lon

    key = ("search", tuple(sorted((k, str(v)) for k, v in params.items())))
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    payload = await _get_json(f"{_BASE}/occurrence/search", params)
    parsed = parse_search(payload)
    out = {**parsed, "limit": limit, "attribution": ATTRIBUTION, "note": NOTE}
    _cache[key] = (time.time() + CACHE_TTL, out)
    return out


async def species_match(name: str) -> dict:
    """学名 → GBIF 分类匹配；按名字缓存 1 小时。上游失败抛异常。"""
    key = ("match", name)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get_json(f"{_BASE}/species/match", {"name": name})
    out = {"query": name, **parse_species_match(payload), "attribution": ATTRIBUTION}
    _cache[key] = (time.time() + CACHE_TTL, out)
    return out


# ── 物种分类（GBIF backbone taxonomy）────────────────────────────────────────────
# 除「出现记录」外，本服务补上分类层面的能力：联想、详情、子树、俗名。均复用
# 同一个免密钥 /species/* 端点，字段已实测。诚实口径同 NOTE（分类也来自 GBIF backbone，
# 不是权威名录）。

_VULGAR_LANGS = ("zh", "zho", "cmn", "en", "eng")


def parse_species_summary(payload: dict) -> dict:
    """``species/suggest`` / ``species/{key}`` 条目 → 精简分类摘要。纯函数。

    统一把不同形状（suggest 的扁平数组 vs detail 的单对象）收敛为同一字段集；
    ``higherClassificationMap`` 若存在则直接透传（供前端展示各级分类）。
    """
    if not isinstance(payload, dict):
        return {}
    return {
        "key": payload.get("key"),
        "scientificName": payload.get("scientificName") or payload.get("canonicalName"),
        "canonicalName": payload.get("canonicalName"),
        "rank": payload.get("rank"),
        "status": payload.get("status") or payload.get("taxonomicStatus"),
        "kingdom": payload.get("kingdom"),
        "phylum": payload.get("phylum"),
        "class": payload.get("class"),
        "order": payload.get("order"),
        "family": payload.get("family"),
        "genus": payload.get("genus"),
        "species": payload.get("species"),
        "parentKey": payload.get("parentKey"),
        "taxonomicStatus": payload.get("taxonomicStatus"),
        "vernacularName": payload.get("vernacularName"),
        "higherClassificationMap": payload.get("higherClassificationMap"),
    }


def parse_vernacular_names(payload: dict) -> list[dict]:
    """``species/{key}/vernacularNames`` 的 ``results`` → 精简俗名列表。纯函数。

    优先保留常见语言（中文/英文），其余只保留前若干条；语言缺失置 None。
    """
    raw = payload.get("results") or []
    out: list[dict] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        lang = item.get("language")
        out.append({
            "name": item.get("vernacularName"),
            "language": lang if isinstance(lang, str) else None,
            "source": item.get("source"),
            "preferred": bool(item.get("preferred")),
        })
    # 中文/英文优先靠前，其余按 latin code 排序稳定
    def _rank(r: dict) -> tuple[int, str]:
        lang = (r.get("language") or "").lower()
        if lang in _VULGAR_LANGS[:3]:
            return (0, lang)
        if lang in _VULGAR_LANGS:
            return (1, lang)
        return (2, lang)
    out.sort(key=_rank)
    return out


async def species_suggest(q: str, rank: str | None = None, limit: int = 10) -> dict:
    """分类联想：按关键词返回候选分类（可取 key 做详情/子树/出现记录）。缓存 1 小时。"""
    if not q or not str(q).strip():
        raise ValueError("q 不能为空")
    limit = max(1, min(int(limit), 20))
    key = ("species-suggest", q.strip(), (rank or ""), limit)
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    params: dict[str, object] = {"q": q.strip(), "limit": limit}
    if rank:
        params["rank"] = rank
    payload = await _get_json(f"{_BASE}/species/suggest", params)
    raw_rows = payload if isinstance(payload, list) else []
    rows = [s for r in raw_rows if (s := parse_species_summary(r))]  # 丢弃无法解析的空条目

    # GBIF /species/suggest 只匹配**学名**——中文俗名（如「猫」）在 suggest 里永远查不到。
    # 学名联想零命中时回退到 /species/search 全文检索（其索引含各方俗名，支持中文），
    # 并用 fallback 字段如实标注；检索仍失败则照常抛异常，不冒充「没有该物种」。
    fallback_used = False
    if not rows:
        fallback_used = True
        payload2 = await _get_json(f"{_BASE}/species/search", {"q": q.strip(), "limit": limit})
        raw2 = (payload2.get("results") or []) if isinstance(payload2, dict) else []
        rows = [s for r in raw2 if (s := parse_species_summary(r))]

    note = NOTE
    if fallback_used:
        note = NOTE + " 学名联想无命中，候选来自 GBIF 全文检索回退（可按俗名匹配，匹配为全文前缀逻辑，顺序不代表常用度）。"
    out = {"query": q.strip(), "suggestions": rows, "count": len(rows),
           "fallback": fallback_used, "attribution": ATTRIBUTION, "note": note}
    _cache[key] = (time.time() + CACHE_TTL, out)
    return out


async def species_detail(taxon_key: int) -> dict:
    """分类详情：完整分类层级 + 俗名列表。缓存 1 小时。"""
    try:
        key_int = int(taxon_key)
    except (TypeError, ValueError):
        raise ValueError("taxon_key 必须是整数") from None
    cache_key = ("species-detail", key_int)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get_json(f"{_BASE}/species/{key_int}", {})
    summary = parse_species_summary(payload)
    # 补齐 detail 独有字段
    summary.update({
        "authorship": payload.get("authorship"),
        "publishedIn": payload.get("publishedIn"),
        "numDescendants": payload.get("numDescendants"),
        "nameType": payload.get("nameType"),
    })
    # 俗名
    vernaculars: list[dict] = []
    try:
        vn = await _get_json(f"{_BASE}/species/{key_int}/vernacularNames", {"limit": 20})
        vernaculars = parse_vernacular_names(vn)
    except (httpx.HTTPError, ValueError):
        vernaculars = []  # 俗名拉取失败不拖垮详情
    out = {"taxon": summary, "vernaculars": vernaculars,
           "attribution": ATTRIBUTION, "note": NOTE}
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out


async def species_children(taxon_key: int, limit: int = 50) -> dict:
    """分类子树：某分类的直接下级分类列表。缓存 1 小时。"""
    try:
        key_int = int(taxon_key)
    except (TypeError, ValueError):
        raise ValueError("taxon_key 必须是整数") from None
    limit = max(1, min(int(limit), 300))
    cache_key = ("species-children", key_int, limit)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get_json(f"{_BASE}/species/{key_int}/children",
                              {"limit": limit, "offset": 0})
    raw = payload.get("results") or []
    rows = [s for r in raw if isinstance(r, dict) and (s := parse_species_summary(r))]
    out = {"taxon_key": key_int, "children": rows, "count": len(rows),
           "attribution": ATTRIBUTION, "note": NOTE}
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out


# ── 深挖一组：IUCN 红色名录等级 / 物种媒体 / 分面统计 ─────────────────────────
# 三者都复用同一个免密钥 GBIF host，零新源。IUCN 官方 API（apiv3.iucnredlist.org）
# 有 Cloudflare 反爬 + 需 token（实测拦截），绝不直连——这里走 GBIF 官方中转端点。

_NOTE_IUCN = NOTE + " 受威胁等级为 IUCN 红色名录分类，经 GBIF 中转；**多数类群未被 IUCN 评估**，无评级≠无危。"
_NOTE_MEDIA = NOTE + " 图片来自 GBIF 聚合的各发布方，版权与许可随条目展示；发布方未标注许可时如实提示，不冒充自由许可。"
_NOTE_FACETS = NOTE + " 分面统计是该查询下**出现记录数**的聚合，反映采样强度而非物种个体数，地理/年份分布受数据覆盖偏差影响。"


def parse_redlist(payload: dict | None) -> dict:
    """``species/{key}/iucnRedListCategory`` 响应 → 精简评级。纯函数。"""
    if not isinstance(payload, dict):
        return {"category": None, "code": None, "scientificName": None}
    return {
        "category": payload.get("category"),
        "code": payload.get("code"),
        "scientificName": payload.get("scientificName"),
        "iucnTaxonID": payload.get("iucnTaxonID"),
    }


async def redlist_category(taxon_key: int) -> dict:
    """IUCN 红色名录受威胁等级（GBIF 中转）。缓存 1 小时。上游失败抛异常。

    - 分类未在红名录收录时上游返回 **204（无内容）**；不存在的 key 也可能 204/404：
      统一按「无评级记录」处理（category/code 为 None），**与数据源故障严格区分**。
    """
    try:
        key_int = int(taxon_key)
    except (TypeError, ValueError):
        raise ValueError("taxon_key 必须是整数") from None
    cache_key = ("species-redlist", key_int)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(f"{_BASE}/species/{key_int}/iucnRedListCategory", headers=UA)
        if response.status_code in (204, 404):
            payload = None  # 上游确认该分类无评级记录（不是「无网络」）
        else:
            response.raise_for_status()
            payload = response.json()
    out = {"taxon_key": key_int, **parse_redlist(payload),
           "attribution": ATTRIBUTION, "note": _NOTE_IUCN}
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out


def parse_media(payload: dict) -> list[dict]:
    """``species/{key}/media`` 响应 → 可展示的 StillImage 列表。纯函数。

    只保留能直接当 ``<img>`` 用的条目（format 为 StillImage 且 ``identifier`` 是 http(s)
    链接）；``license`` 缺失保留 None（前端如实显示「未标注许可」，不冒充自由许可）。
    """
    raw = payload.get("results") or []
    out: list[dict] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        if item.get("type") != "StillImage":
            continue
        identifier = item.get("identifier")
        if not isinstance(identifier, str) or not identifier.startswith(("http://", "https://")):
            continue
        out.append({
            "title": item.get("title"),
            "description": item.get("description"),
            "identifier": identifier,
            "references": item.get("references"),
            "license": item.get("license"),
            "credit": item.get("credit"),
            "creator": item.get("creator"),
            "publisher": item.get("publisher"),
            "created": item.get("created"),
            "source": item.get("source"),
        })
    return out


async def species_media(taxon_key: int, limit: int = 8) -> dict:
    """物种图片（GBIF 聚合的各发布方 StillImage）。缓存 1 小时。上游失败抛异常。

    上游确认没有任何图片时（results 空），返回空列表——这是「没有媒体」，
    不是请求失败；license 由各发布方标注，缺失为 None 照常返回。
    """
    try:
        key_int = int(taxon_key)
    except (TypeError, ValueError):
        raise ValueError("taxon_key 必须是整数") from None
    limit = max(1, min(int(limit), 20))
    cache_key = ("species-media", key_int, limit)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    payload = await _get_json(f"{_BASE}/species/{key_int}/media",
                              {"limit": limit, "offset": 0})
    media = parse_media(payload)
    out = {"taxon_key": key_int, "media": media, "count": len(media),
           "attribution": ATTRIBUTION, "note": _NOTE_MEDIA}
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out


# 分面白名单：GBIF occurrence/search 实测支持的常用维度；year/month/country 前端有用
_ALLOWED_FACETS = {"country": "COUNTRY", "year": "YEAR", "month": "MONTH",
                   "basisOfRecord": "BASIS_OF_RECORD"}


def parse_facets(payload: dict, facet_key: str) -> dict:
    """``occurrence/search`` 分面响应 → [[name, count]] 列表。纯函数。

    分面与 results 并列；``limit=0`` 时 results 恒为空。``sample_count`` 取响应的
    ``count``（分面的分母样本，可能为 -1 表示上游未精确计数）。
    """
    facets = payload.get("facets") or []
    counts: list[dict] = []
    for group in facets:
        if isinstance(group, dict) and group.get("field") == facet_key:
            for c in group.get("counts") or []:
                if isinstance(c, dict):
                    counts.append({"name": c.get("name"), "count": c.get("count")})
            break
    return {"counts": counts, "sample_count": payload.get("count")}


async def occurrence_facets(taxon_key: int, facet: str, limit: int = 10) -> dict:
    """出现记录分面统计（国家/年份/月份/记录类型）。缓存 1 小时。上游失败抛异常。"""
    try:
        key_int = int(taxon_key)
    except (TypeError, ValueError):
        raise ValueError("taxon_key 必须是整数") from None
    field = _ALLOWED_FACETS.get(facet)
    if field is None:
        raise ValueError(f"不支持的分面维度：{facet}（可选：{'/'.join(_ALLOWED_FACETS)}）")
    limit = max(1, min(int(limit), 30))
    cache_key = ("occurrence-facets", key_int, facet, limit)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    params = {"taxonKey": key_int, "facet": facet, "facetLimit": limit, "limit": 0}
    payload = await _get_json(f"{_BASE}/occurrence/search", params)
    parsed = parse_facets(payload, field)
    out = {"taxon_key": key_int, "facet": facet, "facet_limit": limit,
           "counts": parsed["counts"], "sample_count": parsed["sample_count"],
           "attribution": ATTRIBUTION, "note": _NOTE_FACETS}
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out
