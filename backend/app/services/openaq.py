"""OpenAQ 全球空气质量服务（需密钥）。

OpenAQ v3 API（https://api.openaq.org/v3/，2024 年起 v1/v2 已退役返回 410）：

- **认证**：``X-API-Key`` 请求头（无 key / 无效 key 稳定返回 401，``{"detail":"Invalid credentials"}``
  或 ``{"message":"Unauthorized..."}``）。key 免费，注册即给：https://explore.openaq.org/
- **端点**（均为 GET，响应形如 ``{"meta": {...}, "results": [...]}``）：
  - ``/v3/parameters`` → 污染物参考表 ``Parameter{id, name, units, displayName, description}``
    （如 id=2 name=pm25 units=µg/m³）。
  - ``/v3/countries`` → ``Country{id, code(ISO 3166-1 alpha-2), name, datetimeFirst, datetimeLast, parameters[]}``。
  - ``/v3/locations`` → 监测站点 ``Location{id, name, locality, timezone, country, owner, provider, isMobile,
    isMonitor, coordinates{latitude,longitude}, sensors[], datetimeFirst/datetimeLast, ...}``。
    常用过滤 query：``coordinates=lat,lon`` + ``radius``(米，默认 1000，上限 25000)、``bbox=minLon,minLat,maxLon,maxLat``、
    ``iso``(ISO2)、``countries_id``、``parameters_id``、``limit``、``page``、``order_by``、``sort_order``。
  - ``/v3/locations/{id}/latest`` → 该站点**最新实测值** ``Latest{datetime{utc,local}, value, coordinates,
    sensorsId, locationsId}``；参数 ``datetime_min``、``limit``。
  - ``/v3/locations/{id}/sensors`` → 该站点下挂的传感器（每个传感器绑一个污染物参数）。

诚实口径（必须原样告知用户）：

- **全球**，但覆盖依赖各站点是否上报（provider 各异），某个区域查不到站点/某污染物查不到值
  **不等于该处空气一定达标或清洁**——只是上游没有该时空的测量。
- ``value`` 是**实测读数**，单位随污染物不同（µg/m³、ppb、ppm 等），**绝不跨污染物混算/比大小**；
  不同污染物的数值不可相互换算成"空气质量指数"（AQI 换算需上游自己的分段算法，本项目不做）。
- 缺失值 null 一律 ``None`` → 前端显示 ``—``，绝不写 0（0 是合法值）；``coordinates`` 缺省 →
  ``None``，前端显示「无坐标」，绝不回落 (0,0)。
- **移动站点**（``isMobile`` 为 true 的传感器，如装车/背包监测）的坐标只是采样瞬间位置，
  不构成固定站位置。

上游失败时**抛异常**，绝不返回空列表冒充"没有站点/没有数据"。
"""

from __future__ import annotations

import math
import time

import httpx

from app.services.key_store import key_store

_BASE = "https://api.openaq.org/v3"
ATTRIBUTION = "OpenAQ v3 · 全球实测空气质量聚合平台（openaq.org）"
OPENAQ_NOTE = ("未配置 OPENAQ_API_KEY。免费申请：https://explore.openaq.org/ ，"
               "在「密钥」面板填写后启用（API 走 X-API-Key 请求头）。")
_POLLUTANTS_NOTE = ("污染物参数参考表；同一污染物名称可能对应多个 id（不同聚合口径），请以 displayName/单位为准。")
_LOCATIONS_NOTE = (
    "全球实测站点聚合；**覆盖随上报而异**，某区域查不到站点不等于该处空气达标；"
    "移动站点(isMobile)的坐标只是采样瞬间位置，非固定站。"
)
_LATEST_NOTE = (
    "该站点最新实测读数；value 单位随污染物不同（µg/m³、ppb、ppm 等），"
    "**不同污染物数值不可跨污染物比大小或换算成 AQI**。"
)

# OpenAQ 用 -9999 表示「无数据」的填充值（实测：上海普陀站点 pm25 最新值即 -9999.0，
# 而该站其它污染物都是 0~500 的正常浓度）。绝不能把它当真实读数展示。
_NO_DATA_SENTINEL = -9999.0

_POLLUTANTS_TTL = 24 * 3600.0   # 参数参考表基本不变
_LOCATIONS_TTL = 300.0          # 站点目录接近静态，但定位查询取 5 分钟即可
_LATEST_TTL = 300.0             # 实测值约几分钟~1 小时更新，缓存 5 分钟

MAX_LIMIT = 100                 # 单次返回上限，避免超大响应

_cache: dict[tuple, tuple[float, dict]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


def _num(value: object) -> float | None:
    """转 float；缺失 / 空串 / 非数字 / NaN / Inf → None。0 是合法实测值，照常保留。"""
    if value is None or isinstance(value, bool):
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        number = float(text)
    except (TypeError, ValueError):
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return number


def _measurement_value(value: object) -> float | None:
    """实测读数转 float，并把 OpenAQ 的「无数据」填充值 ``-9999`` → None。

    注意**不做**「负数一律 None」的泛化——温度等参数（摄氏/华氏）的负值是合法的；只有
    明确等于 ``-9999`` 的哨兵值才判定为缺失。
    """
    number = _num(value)
    if number is not None and abs(number - _NO_DATA_SENTINEL) < 1e-6:
        return None
    return number


def _s(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _disabled() -> dict:
    return {"enabled": False, "note": OPENAQ_NOTE}


async def _get(path: str, params: dict, key: str) -> dict:
    """带 X-API-Key 头请求 OpenAQ v3；401/403/429 判定为疑似密钥失效/额度耗尽并上报轮换。"""
    url = f"{_BASE}{path}"
    headers = {"User-Agent": "GGIP/1.0", "X-API-Key": key}
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            response = await client.get(url, params=params, headers=headers)
    except httpx.HTTPError as exc:
        key_store.report_failure("openaq", f"请求失败: {exc}")
        raise RuntimeError(f"OpenAQ 请求失败: {exc}") from exc
    if response.status_code in (401, 403, 429):
        key_store.report_failure("openaq", f"HTTP {response.status_code}（疑似密钥失效/额度耗尽）")
        raise RuntimeError(f"OpenAQ 认证失败或额度耗尽（HTTP {response.status_code}）")
    if response.status_code >= 400:
        raise RuntimeError(f"OpenAQ 上游返回 HTTP {response.status_code}")
    try:
        return response.json()
    except ValueError as exc:
        key_store.report_failure("openaq", "返回非 JSON（疑似密钥无效）")
        raise RuntimeError(f"OpenAQ 返回非 JSON: {exc}") from exc


def _require_key() -> str | None:
    """无 key 时返回 None（调用方短路）；否则返回当前激活的 key。"""
    if not key_store.is_configured("openaq"):
        return None
    key = key_store.active_value("openaq")
    return key or None


def parse_parameters(payload: dict) -> list[dict]:
    """``/v3/parameters`` 响应 ``{meta, results}`` → 污染物参考表，纯函数。"""
    if not isinstance(payload, dict):
        return []
    rows = payload.get("results") or []
    out: list[dict] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        out.append({
            "id": row.get("id"),
            "name": _s(row.get("name")),
            "units": _s(row.get("units")),
            "display_name": _s(row.get("displayName")),
            "description": _s(row.get("description")),
        })
    return out


def parse_locations(payload: dict) -> list[dict]:
    """``/v3/locations`` 响应 → 站点列表，纯函数。坐标缺失 → None（不落 (0,0)）。"""
    if not isinstance(payload, dict):
        return []
    rows = payload.get("results") or []
    out: list[dict] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        coords = row.get("coordinates") or {}
        country = row.get("country") or {}
        provider = row.get("provider") or {}
        sensors = row.get("sensors") or []
        out.append({
            "id": row.get("id"),
            "name": _s(row.get("name")),
            "locality": _s(row.get("locality")),
            "timezone": _s(row.get("timezone")),
            "country_code": _s(country.get("code")) if isinstance(country, dict) else None,
            "country_name": _s(country.get("name")) if isinstance(country, dict) else None,
            "provider": _s(provider.get("name")) if isinstance(provider, dict) else None,
            "is_mobile": bool(row.get("isMobile")),
            "is_monitor": bool(row.get("isMonitor")),
            "latitude": _num(coords.get("latitude")) if isinstance(coords, dict) else None,
            "longitude": _num(coords.get("longitude")) if isinstance(coords, dict) else None,
            "sensor_count": len(sensors) if isinstance(sensors, list) else 0,
        })
    return out


def parse_latest(payload: dict) -> list[dict]:
    """``/v3/locations/{id}/latest`` 响应 → 最新实测值列表，纯函数。value 缺失 → None。

    注意：``latest`` 每行对应**一个传感器**（一个污染物），只有 ``sensorsId`` 没有污染物
    名/单位；须与 ``/locations/{id}/sensors``（见 parse_sensors）按 ``sensors_id`` 关联。
    """
    if not isinstance(payload, dict):
        return []
    rows = payload.get("results") or []
    out: list[dict] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        coords = row.get("coordinates") or {}
        dt = row.get("datetime") or {}
        out.append({
            "sensors_id": row.get("sensorsId"),
            "locations_id": row.get("locationsId"),
            "value": _measurement_value(row.get("value")),
            "datetime_utc": _s((dt or {}).get("utc")) if isinstance(dt, dict) else None,
            "latitude": _num(coords.get("latitude")) if isinstance(coords, dict) else None,
            "longitude": _num(coords.get("longitude")) if isinstance(coords, dict) else None,
        })
    return out


def parse_sensors(payload: dict) -> dict[int, dict]:
    """``/v3/locations/{id}/sensors`` 响应 → ``{sensors_id: {parameter_id,name,units,display_name}}``。

    纯函数，用于给 latest 的每条读数补上污染物名与单位。
    """
    if not isinstance(payload, dict):
        return {}
    rows = payload.get("results") or []
    out: dict[int, dict] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        sid = row.get("id")
        if sid is None:
            continue
        param = row.get("parameter") or {}
        out[int(sid)] = {
            "name": _s(param.get("name")) if isinstance(param, dict) else None,
            "units": _s(param.get("units")) if isinstance(param, dict) else None,
            "display_name": _s(param.get("displayName")) if isinstance(param, dict) else None,
            "parameter_id": param.get("id") if isinstance(param, dict) else None,
        }
    return out


async def parameters() -> dict:
    """污染物参数参考表；无 key 时短路返回 enabled=False。缓存 24 小时。"""
    key = _require_key()
    if not key:
        return _disabled()
    cache_key = ("parameters",)
    now = time.time()
    hit = _cache.get(cache_key)
    if hit is not None and now - hit[0] < _POLLUTANTS_TTL:
        return dict(hit[1])

    payload = await _get("/parameters", {"limit": 200}, key)
    rows = parse_parameters(payload)
    result = {
        "enabled": True,
        "parameters": rows,
        "count": len(rows),
        "attribution": ATTRIBUTION,
        "note": _POLLUTANTS_NOTE,
    }
    _cache[cache_key] = (now, result)
    return dict(result)


def _clamp_limit(limit: int) -> int:
    try:
        n = int(limit)
    except (TypeError, ValueError):
        n = MAX_LIMIT
    return max(1, min(n, MAX_LIMIT))


async def locations(
    lat: float | None = None,
    lon: float | None = None,
    radius: float | None = None,
    iso: str | None = None,
    parameters_id: int | None = None,
    limit: int = 20,
) -> dict:
    """按坐标+半径 或 ISO 国家码检索监测站点；无 key 短路返回 enabled=False。

    诚实口径：坐标/半径 与 iso 二选一即可（都给了以坐标为准）。
    """
    key = _require_key()
    if not key:
        return _disabled()
    lat_v = _num(lat)
    lon_v = _num(lon)
    params: dict = {"limit": _clamp_limit(limit)}
    if lat_v is not None and lon_v is not None:
        if not (-90 <= lat_v <= 90) or not (-180 <= lon_v <= 180):
            raise ValueError(f"坐标越界：lat={lat_v}, lon={lon_v}（lat ∈ [-90,90]，lon ∈ [-180,180]）")
        params["coordinates"] = f"{lat_v},{lon_v}"
        r = _num(radius)
        if r is not None:
            r = min(r, 25000.0)  # 上游上限 25km
            params["radius"] = int(r)
    elif iso:
        params["iso"] = iso.strip().upper()
    else:
        raise ValueError("locations 需要坐标(lat+lon)或 iso 国家码之一")
    if parameters_id is not None:
        params["parameters_id"] = int(parameters_id)

    cache_key = ("locations", lat_v, lon_v, radius, iso.upper() if iso else None,
                 parameters_id, params["limit"])
    now = time.time()
    hit = _cache.get(cache_key)
    if hit is not None and now - hit[0] < _LOCATIONS_TTL:
        return dict(hit[1])

    payload = await _get("/locations", params, key)
    rows = parse_locations(payload)
    result = {
        "enabled": True,
        "locations": rows,
        "count": len(rows),
        "query": {"lat": lat_v, "lon": lon_v, "radius": radius, "iso": iso,
                  "parameters_id": parameters_id},
        "attribution": ATTRIBUTION,
        "note": _LOCATIONS_NOTE,
    }
    _cache[cache_key] = (now, result)
    return dict(result)


async def location_latest(location_id: int, limit: int = 20) -> dict:
    """某监测站点的最新实测值；无 key 短路返回 enabled=False。缓存 5 分钟。"""
    key = _require_key()
    if not key:
        return _disabled()
    try:
        loc_id = int(location_id)
    except (TypeError, ValueError):
        raise ValueError("location_id 必须是整数") from None

    cache_key = ("latest", loc_id, _clamp_limit(limit))
    now = time.time()
    hit = _cache.get(cache_key)
    if hit is not None and now - hit[0] < _LATEST_TTL:
        return dict(hit[1])

    payload = await _get(f"/locations/{loc_id}/latest", {"limit": _clamp_limit(limit)}, key)
    rows = parse_latest(payload)
    # latest 只有 sensorsId，须拉同一站点的传感器清单补上污染物名/单位；二者都按 loc_id 缓存。
    sensors_payload = await _get(f"/locations/{loc_id}/sensors", {"limit": 200}, key)
    sensor_map = parse_sensors(sensors_payload)
    measurements = []
    for row in rows:
        sid = row.get("sensors_id")
        meta = sensor_map.get(sid, {}) if isinstance(sid, int) else {}
        measurements.append({
            "sensors_id": sid,
            "parameter": meta.get("name"),
            "units": meta.get("units"),
            "display_name": meta.get("display_name"),
            "parameter_id": meta.get("parameter_id"),
            "value": row.get("value"),
            "datetime_utc": row.get("datetime_utc"),
            "latitude": row.get("latitude"),
            "longitude": row.get("longitude"),
        })
    result = {
        "enabled": True,
        "location_id": loc_id,
        "measurements": measurements,
        "count": len(measurements),
        "attribution": ATTRIBUTION,
        "note": _LATEST_NOTE,
    }
    _cache[cache_key] = (now, result)
    return dict(result)