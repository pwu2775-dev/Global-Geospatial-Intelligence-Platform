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

_cache: dict[tuple, tuple[float, dict]] = {}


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
