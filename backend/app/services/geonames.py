"""GeoNames public gazetteer services (registered username required).

GeoNames is a place-name gazetteer, separate from Nominatim's OSM address search and
OpenCage's forward/reverse geocoder. It is useful for named-feature discovery and
place metadata; its population figures and coordinates are reference data, not census
observations or authoritative boundaries.
"""

from __future__ import annotations

import math
import time
from collections import OrderedDict

import httpx

from app.services.key_store import key_store

_BASE = "https://secure.geonames.org"
_TIMEOUT = 15.0
_CACHE_TTL = 6 * 60 * 60
_CACHE_MAX = 256
ATTRIBUTION = "GeoNames geographical database · CC BY 4.0 · geonames.org"
_NOTE = (
    "GeoNames 地名与坐标为参考资料，不代表官方边界或领土主张；"
    "人口、海拔及要素分类来自 GeoNames 数据记录，准确性和完整度因地点而异。"
)
_DISABLED_NOTE = (
    "未配置 GeoNames 用户名。请在左侧「密钥」面板登记免费 GeoNames 用户名；"
    "服务按用户名限额，查询结果按 CC BY 4.0 署名 GeoNames。"
)
_cache: OrderedDict[tuple, tuple[float, dict]] = OrderedDict()


def reset_cache() -> None:
    _cache.clear()


def _text(value: object) -> str | None:
    if value is None:
        return None
    result = str(value).strip()
    return result or None


def _number(value: object) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def _integer(value: object) -> int | None:
    number = _number(value)
    return int(number) if number is not None and number.is_integer() else None


def _disabled() -> dict:
    return {"enabled": False, "note": _DISABLED_NOTE, "results": [], "count": 0}


def _credentials() -> str | None:
    if not key_store.is_configured("geonames"):
        return None
    return (key_store.active_value("geonames", "username") or "").strip() or None


def _cache_key(kind: str, params: dict) -> tuple:
    return kind, tuple(sorted(params.items()))


def _cached(key: tuple) -> dict | None:
    hit = _cache.get(key)
    if hit is None:
        return None
    created, value = hit
    if time.monotonic() - created >= _CACHE_TTL:
        _cache.pop(key, None)
        return None
    _cache.move_to_end(key)
    return dict(value)


def _store(key: tuple, value: dict) -> dict:
    _cache[key] = (time.monotonic(), value)
    _cache.move_to_end(key)
    while len(_cache) > _CACHE_MAX:
        _cache.popitem(last=False)
    return dict(value)


def parse_place(row: object) -> dict | None:
    if not isinstance(row, dict):
        return None
    place_id = _integer(row.get("geonameId"))
    if place_id is None:
        return None
    return {
        "geoname_id": place_id,
        "name": _text(row.get("name")),
        "toponym_name": _text(row.get("toponymName")),
        "ascii_name": _text(row.get("asciiName")),
        "country_code": _text(row.get("countryCode")),
        "country_name": _text(row.get("countryName")),
        "admin_code": _text(row.get("adminCode1")),
        "admin_name": _text(row.get("adminName1")),
        "latitude": _number(row.get("lat")),
        "longitude": _number(row.get("lng")),
        "population": _integer(row.get("population")),
        "elevation_m": _number(row.get("elevation")),
        "feature_class": _text(row.get("fcl")),
        "feature_code": _text(row.get("fcode")),
    }


def _wrap(results: list[dict], **extra) -> dict:
    return {
        "enabled": True,
        "results": results,
        "count": len(results),
        "attribution": ATTRIBUTION,
        "note": _NOTE,
        **extra,
    }


async def _request(path: str, params: dict) -> dict:
    """Fetch once for the active username, rotating the key pool on GeoNames auth/quota errors."""
    pool_size = len(key_store.user_keys("geonames")) or 1
    last_error = "GeoNames 请求失败"
    for attempt in range(pool_size):
        username = _credentials()
        if not username:
            raise RuntimeError(_DISABLED_NOTE)
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT, headers={"User-Agent": "GGIP/1.0"}) as client:
                response = await client.get(
                    f"{_BASE}/{path}",
                    params={**params, "username": username, "style": params.get("style", "FULL"), "type": "json"},
                )
        except httpx.HTTPError as exc:
            key_store.report_failure("geonames", "请求失败（网络或上游不可用）")
            raise RuntimeError("GeoNames 请求失败（网络或上游不可用）") from exc

        if response.status_code in (401, 403, 429):
            key_store.report_failure("geonames", f"HTTP {response.status_code}")
            last_error = f"GeoNames 请求受限（HTTP {response.status_code}）"
            continue
        if response.status_code >= 400:
            raise RuntimeError(f"GeoNames 上游返回 HTTP {response.status_code}")
        try:
            payload = response.json()
        except ValueError as exc:
            raise RuntimeError("GeoNames 返回格式无效") from exc
        if not isinstance(payload, dict):
            raise RuntimeError("GeoNames 返回格式无效")
        status = payload.get("status")
        if isinstance(status, dict):
            code = _integer(status.get("value"))
            message = _text(status.get("message")) or "上游查询失败"
            # 10 authorization, 18 daily limit, 19 hourly limit, 20 weekly limit.
            if code in (10, 18, 19, 20):
                key_store.report_failure("geonames", f"GeoNames 错误码 {code}")
                last_error = f"GeoNames 认证失败或额度已用尽（错误码 {code}）"
                continue
            if code == 15:
                # GeoNames uses error 15 for an empty result; preserve it as a genuine no-result.
                return {"geonames": [], "totalResultsCount": 0}
            raise RuntimeError(f"GeoNames 上游查询失败（错误码 {code}: {message[:160]}）")
        return payload
    raise RuntimeError(last_error)


async def search(
    q: str,
    limit: int = 10,
    start_row: int = 0,
    country: str | None = None,
    feature_class: str | None = None,
    language: str = "local",
) -> dict:
    if not _credentials():
        return _disabled()
    query = (q or "").strip()
    if len(query) < 2:
        raise ValueError("搜索词至少需要 2 个字符")
    if len(query) > 120:
        raise ValueError("搜索词最多 120 个字符")
    limit = max(1, min(int(limit), 20))
    start_row = max(0, min(int(start_row), 5000))
    country_code = (country or "").strip().upper()
    if country_code and (len(country_code) != 2 or not country_code.isalpha()):
        raise ValueError("国家代码应为 ISO 3166-1 alpha-2 两位码")
    class_code = (feature_class or "").strip().upper()
    if class_code and class_code not in {"A", "H", "L", "P", "R", "S", "T", "U", "V"}:
        raise ValueError("要素类别仅支持 A/H/L/P/R/S/T/U/V")
    lang = (language or "local").strip()
    if len(lang) > 12:
        raise ValueError("语言代码无效")
    params = {
        "name": query,
        "isNameRequired": "true",
        "maxRows": limit,
        "startRow": start_row,
        "lang": lang,
    }
    if country_code:
        params["country"] = country_code
    if class_code:
        params["featureClass"] = class_code
    key = _cache_key("search", params)
    if (hit := _cached(key)) is not None:
        return hit
    payload = await _request("searchJSON", params)
    rows = [place for item in payload.get("geonames", []) if (place := parse_place(item))]
    return _store(key, _wrap(
        rows,
        total_results=_integer(payload.get("totalResultsCount")),
        start_row=start_row,
        limit=limit,
        next_start_row=start_row + limit if len(rows) == limit and start_row + limit < 5000 else None,
        query={"q": query, "country": country_code or None, "feature_class": class_code or None},
    ))


async def nearby(
    lat: float,
    lon: float,
    radius_km: float = 10,
    limit: int = 10,
    language: str = "local",
) -> dict:
    if not _credentials():
        return _disabled()
    lat_v, lon_v, radius_v = _number(lat), _number(lon), _number(radius_km)
    if lat_v is None or not -90 <= lat_v <= 90:
        raise ValueError("纬度范围应为 -90 至 90")
    if lon_v is None or not -180 <= lon_v <= 180:
        raise ValueError("经度范围应为 -180 至 180")
    if radius_v is None or not 0 < radius_v <= 50:
        raise ValueError("搜索半径应大于 0 且不超过 50 公里")
    limit = max(1, min(int(limit), 20))
    lang = (language or "local").strip()
    params = {
        "lat": lat_v,
        "lng": lon_v,
        "radius": radius_v,
        "maxRows": limit,
        "lang": lang,
        "cities": "cities1000",
    }
    key = _cache_key("nearby", params)
    if (hit := _cached(key)) is not None:
        return hit
    payload = await _request("findNearbyPlaceNameJSON", params)
    rows = [place for item in payload.get("geonames", []) if (place := parse_place(item))]
    return _store(key, _wrap(rows, query={"latitude": lat_v, "longitude": lon_v, "radius_km": radius_v}))


async def feature(geoname_id: int, language: str = "local") -> dict:
    if not _credentials():
        return {**_disabled(), "feature": None}
    if not 1 <= int(geoname_id) <= 2**31 - 1:
        raise ValueError("GeoNames ID 无效")
    lang = (language or "local").strip()
    params = {"geonameId": int(geoname_id), "lang": lang, "style": "FULL"}
    key = _cache_key("feature", params)
    if (hit := _cached(key)) is not None:
        return hit
    payload = await _request("getJSON", params)
    place = parse_place(payload)
    timezone = payload.get("timezone") if isinstance(payload.get("timezone"), dict) else {}
    if place is not None:
        place["timezone"] = _text(timezone.get("timeZoneId"))
        place["timezone_offset"] = _number(timezone.get("gmtOffset"))
    return _store(key, _wrap([], feature=place))
