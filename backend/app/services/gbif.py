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
