"""OpenCage 地理编码服务（需密钥）。

OpenCage Geocoding API（https://api.opencagedata.com/geocode/v1/json）：

- **认证**：query 参数 ``key=``。无 key / 无效 key 返回 **HTTP 401**，body 里
  ``status.code=401``、``message`` 为 ``missing API key`` / ``unknown API key``。
  免费层 **2500 次/天**（响应 ``rate.limit/remaining`` 可查）。
- **响应**：``{rate, results, total_results, status:{code,message}, licenses, ...}``。
  ``results[]`` 每条含 ``formatted``（可读地址）、``geometry:{lat,lng}``、
  ``confidence``（0~10，越高越精确）、``components``（结构化字段：国家/省/市/邮编/道路等，
  以及 ``_type`` 地点类型）、``bounds``、``annotations``（时区/DMS/OSM 等）。
- **正向**（地名→坐标）：``q=<地名/地址>``。**反向**（坐标→地名）：``q=<lat>,<lng>``
  或 ``q=<lat>+<lng>``。二者共用同一端点。
- ``limit`` 控制返回条数；``language`` / ``countrycode``（ISO2，逗号分隔）/ ``bounds``
  可进一步约束。

诚实口径（必须原样告知用户）：

- **第三方数据**：地址与边界来自 OpenStreetMap 等贡献者，OpenCage 要求署名 OSM 贡献者；
  不在本项目立场上认定任何边界/领土归属。
- `confidence` 是**置信度（0~10）**，不是精度米数；低置信度只说明匹配不确定，不代表坐标错误。
- 无结果（HTTP 200 + `total_results=0`）是「确实没查到」，与上游失败（异常/非 200）是两回事——
  上游失败**抛异常**，绝不返回空列表冒充「没有该地点」。
- 未配置 key 时短路返回 ``enabled:false``，不请求上游。

数据需按 OpenCage attribution guide 署名（https://opencagedata.com/credits）。
"""

from __future__ import annotations

import time

import httpx

from app.core.bounded_cache import BoundedLRUCache
from app.core.redact import upstream_error_text
from app.services.key_store import key_store

_BASE = "https://api.opencagedata.com/geocode/v1/json"
ATTRIBUTION = "OpenCage Geocoding · 数据来自 OpenStreetMap 等贡献者（opencage data © OpenStreetMap contributors, ODbL）"
OPENCAGE_NOTE = ("未配置 OPENCAGE_API_KEY。免费申请：https://opencagedata.com/ ，"
                 "在「密钥」面板填写后启用（免费层 2500 次/天，key 走 query 参数）。")
_NOTE = (
    "第三方地理编码，地址与边界来自 OpenStreetMap 等贡献者，不构成官方领土主张；"
    "confidence 为置信度(0~10)非精度米数；无结果与上游失败是两回事。"
)

_TIMEOUT = 20.0

_MAX_LIMIT = 50


def _s(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _num(value: object) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def _disabled() -> dict:
    return {"enabled": False, "note": OPENCAGE_NOTE}


def parse_results(payload: dict) -> tuple[list[dict], dict]:
    """OpenCage 响应 → ``(results, rate)``。纯函数。坐标/字段缺失 → None（绝不写 0）。"""
    if not isinstance(payload, dict):
        return [], {}
    rate = payload.get("rate") or {}
    rows = payload.get("results") or []
    out: list[dict] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        geom = row.get("geometry") or {}
        comp = row.get("components") or {}
        annotations = row.get("annotations") or {}
        out.append({
            "formatted": _s(row.get("formatted")),
            "latitude": _num(geom.get("lat")) if isinstance(geom, dict) else None,
            "longitude": _num(geom.get("lng")) if isinstance(geom, dict) else None,
            "confidence": _num(row.get("confidence")),
            "place_type": _s(comp.get("_type")) if isinstance(comp, dict) else None,
            "components": comp if isinstance(comp, dict) else {},
            "timezone": _s(annotations.get("timezone", {}).get("name"))
            if isinstance(annotations, dict) and isinstance(annotations.get("timezone"), dict) else None,
        })
    return out, {
        "limit": rate.get("limit"),
        "remaining": rate.get("remaining"),
        "reset": rate.get("reset"),
    }


async def _geocode(params: dict, key: str) -> dict:
    url = _BASE
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT, follow_redirects=True) as client:
            response = await client.get(url, params={**params, "key": key},
                                        headers={"User-Agent": "GGIP/1.0"})
    except httpx.HTTPError as exc:
        # key 在请求网址参数里，str(exc) 会带完整网址——健康记录与异常文案都不含网址
        key_store.report_failure("opencage", f"请求失败: {upstream_error_text(exc)}")
        raise RuntimeError(f"OpenCage 请求失败: {upstream_error_text(exc)}") from exc
    if response.status_code in (401, 402, 403, 429):
        key_store.report_failure("opencage", f"HTTP {response.status_code}（疑似密钥失效/额度耗尽）")
        raise RuntimeError(f"OpenCage 认证失败或额度耗尽（HTTP {response.status_code}）")
    if response.status_code >= 400:
        raise RuntimeError(f"OpenCage 上游返回 HTTP {response.status_code}")
    try:
        return response.json()
    except ValueError as exc:
        key_store.report_failure("opencage", "返回非 JSON（疑似密钥无效）")
        raise RuntimeError(f"OpenCage 返回非 JSON: {exc}") from exc


def _require_key() -> str | None:
    if not key_store.is_configured("opencage"):
        return None
    key = key_store.active_value("opencage")
    return key or None


def _clamp_limit(limit: int) -> int:
    try:
        n = int(limit)
    except (TypeError, ValueError):
        n = 10
    return max(1, min(n, _MAX_LIMIT))


async def forward(
    query: str,
    limit: int = 10,
    language: str | None = None,
    countrycode: str | None = None,
) -> dict:
    """正向地理编码：地名/地址 → 坐标。无 key 短路返回 enabled=False。"""
    key = _require_key()
    if not key:
        return _disabled()
    q = (query or "").strip()
    if not q:
        raise ValueError("query 不能为空")

    params: dict = {"q": q, "limit": _clamp_limit(limit)}
    if language:
        params["language"] = language.strip()
    if countrycode:
        params["countrycode"] = countrycode.strip()

    # 按 (query, limit, language, countrycode) 缓存 24h（地址表静态性较强）
    cache_key = ("forward", q, _clamp_limit(limit), (language or "").strip(),
                 (countrycode or "").strip())
    now = time.time()
    hit = _cache.get(cache_key)
    if hit is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    payload = await _geocode(params, key)
    results, rate = parse_results(payload)
    out = {
        "enabled": True,
        "results": results,
        "count": len(results),
        "total_results": payload.get("total_results") if isinstance(payload, dict) else None,
        "rate": rate,
        "attribution": ATTRIBUTION,
        "note": _NOTE,
    }
    _cache[cache_key] = (now, out)
    return dict(out)


async def reverse(
    lat: float,
    lon: float,
    limit: int = 5,
    language: str | None = None,
) -> dict:
    """反向地理编码：坐标 → 地名。无 key 短路返回 enabled=False。"""
    key = _require_key()
    if not key:
        return _disabled()
    lat_v = _num(lat)
    lon_v = _num(lon)
    if lat_v is None or lon_v is None:
        raise ValueError("lat/lon 必须是数字")
    if not (-90 <= lat_v <= 90) or not (-180 <= lon_v <= 180):
        raise ValueError(f"坐标越界：lat={lat_v}, lon={lon_v}")

    params: dict = {"q": f"{lat_v},{lon_v}", "limit": _clamp_limit(limit)}
    if language:
        params["language"] = language.strip()

    cache_key = ("reverse", lat_v, lon_v, _clamp_limit(limit), (language or "").strip())
    now = time.time()
    hit = _cache.get(cache_key)
    if hit is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    payload = await _geocode(params, key)
    results, rate = parse_results(payload)
    out = {
        "enabled": True,
        "results": results,
        "count": len(results),
        "total_results": payload.get("total_results") if isinstance(payload, dict) else None,
        "rate": rate,
        "attribution": ATTRIBUTION,
        "note": _NOTE,
    }
    _cache[cache_key] = (now, out)
    return dict(out)


_TTL = 24 * 3600.0
_cache = BoundedLRUCache(256, max_age=_TTL)   # 查询词/坐标键封顶（审查报告 2.36）


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()