"""Optional, manually requested Twelve Data FX. Never substitutes reference rates."""
import asyncio
import hashlib
import math
import re
import time
from datetime import datetime, timezone

import httpx

from app.services.key_store import key_store

_lock = asyncio.Lock()
_cache = {}
_requests = []
_blocked_until = 0.0


class SourceError(Exception):
    pass


def status():
    configured = bool(key_store.active_value("twelvedata"))
    return {"source": "Twelve Data", "configured": configured,
            "status": "configured" if configured else "needs_key", "cadence": "minutes",
            "coverage_count": None, "coverage_status": "unknown",
            "note": "套餐覆盖与再分发权限须由账户确认；手动加载，报价缓存120秒，序列缓存300秒。"}


def number(value):
    if isinstance(value, bool):
        raise SourceError("行情数值无效")
    try:
        result = float(value)
    except (ValueError, TypeError):
        raise SourceError("行情数值无效") from None
    if not math.isfinite(result) or result <= 0:
        raise SourceError("行情数值无效")
    return result


def pair(base, quote):
    if not all(re.fullmatch(r"[A-Z]{3}", x) for x in (base, quote)) or base == quote:
        raise ValueError("请选择两个不同的三位大写货币代码")
    return f"{base}/{quote}"


async def _fetch(endpoint, params, key, ttl):
    global _blocked_until
    cache_key = (endpoint, tuple(sorted(params.items())), hashlib.sha256(key.encode()).hexdigest())
    async with _lock:
        now = time.monotonic()
        cached = _cache.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]
        _requests[:] = [t for t in _requests if now - t < 86400]
        if now < _blocked_until or len(_requests) >= 750 or sum(now-t < 60 for t in _requests) >= 8:
            raise SourceError("分钟行情请求额度保护已触发，请稍后手动重试")
        _requests.append(now)
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.get("https://api.twelvedata.com/" + endpoint,
                                            params=params, headers={"Authorization": "apikey " + key})
            if response.status_code == 429:
                try:
                    retry = min(86400, max(60, int(response.headers.get("Retry-After", "60"))))
                except ValueError:
                    retry = 60
                _blocked_until = now + retry
                raise SourceError("上游额度受限，请稍后手动重试")
            if response.status_code != 200:
                raise SourceError("分钟行情不可用，请检查密钥、套餐覆盖或额度")
            payload = response.json()
        except (httpx.HTTPError, ValueError):
            raise SourceError("分钟行情连接失败或响应无效") from None
        if not isinstance(payload, dict) or payload.get("status") == "error":
            raise SourceError("上游拒绝行情请求：请检查密钥、套餐支持与额度")
        if len(_cache) >= 256:
            _cache.clear()
        _cache[cache_key] = (now + ttl, payload)
        return payload


async def quote(base="USD", quote="CNY", *, key=None):
    symbol = pair(base, quote)
    key = key if key is not None else key_store.active_value("twelvedata")
    if not key:
        return {**status(), "base": base, "quote": quote, "rate": None, "as_of": None}
    payload = await _fetch("exchange_rate", {"symbol": symbol}, key, 120)
    if payload.get("symbol") != symbol:
        raise SourceError("行情币对不匹配")
    try:
        timestamp = datetime.fromtimestamp(number(payload.get("timestamp")), timezone.utc).isoformat()
    except (ValueError, OverflowError, OSError):
        raise SourceError("行情时间无效") from None
    return {"status": "ok", "source": "Twelve Data", "base": base, "quote": quote,
            "rate": number(payload.get("rate")), "as_of": timestamp, "cadence": "minutes"}


async def series(base, quote, interval="5min"):
    symbol = pair(base, quote)
    if interval not in {"1min", "5min", "1h"}:
        raise ValueError("不支持的分钟周期")
    key = key_store.active_value("twelvedata")
    if not key:
        return {**status(), "base": base, "quote": quote, "bars": []}
    payload = await _fetch("time_series", {"symbol": symbol, "interval": interval,
                           "outputsize": 100, "timezone": "UTC"}, key, 300)
    meta = payload.get("meta", {})
    # FX responses omit exchange_timezone; timestamps follow our explicit UTC request.
    # If upstream does include a timezone, reject a conflicting value.
    if meta.get("symbol") != symbol or meta.get("exchange_timezone", "UTC") != "UTC":
        raise SourceError("行情币对或UTC时区不匹配")
    values = payload.get("values")
    if not isinstance(values, list) or not values or len(values) > 100:
        raise SourceError("暂无有效分钟行情")
    bars = []
    for row in values:
        try:
            stamp = datetime.strptime(row["datetime"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).isoformat()
            bars.append({"time": stamp, **{k: number(row.get(k)) for k in ("open", "high", "low", "close")}})
        except (KeyError, TypeError, ValueError):
            raise SourceError("分钟行情格式无效") from None
    if len({b["time"] for b in bars}) != len(bars):
        raise SourceError("分钟行情含重复时间")
    return {"status": "ok", "source": "Twelve Data", "base": base, "quote": quote,
            "interval": interval, "timezone": "UTC", "bars": sorted(bars, key=lambda b: b["time"])}


async def probe(key):
    if not key:
        return False, "未配置密钥"
    try:
        await quote("USD", "EUR", key=key)
        return True, "已验证 USD/EUR 报价；其他币对与分钟序列取决于套餐"
    except SourceError as exc:
        return False, str(exc)
