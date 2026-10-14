"""Bounded Frankfurter official-provider daily reference FX snapshots."""
from __future__ import annotations

import asyncio
import math
import re
import ssl
import statistics
import time
from collections import OrderedDict
from datetime import date, datetime, timezone

import httpx

SOURCE = "Frankfurter v2 / official institutions"
NOTE = ("按日更新的参考快照，不是盘中成交价。综合来源可能沿用机构最近发布值；"
        "机构参考日期随记录保留，同批币种日期可能不同。固定汇率行可能没有机构列表。")
_SSL_CONTEXT = ssl.create_default_context()
_cache: OrderedDict[str, tuple[float, object]] = OrderedDict()
_pending: dict[str, asyncio.Task] = {}
_LIMIT = 5_000_000


class SourceError(Exception):
    """Upstream unavailable or malformed."""


def clear_cache():
    _cache.clear()
    _pending.clear()


async def _request(path: str, params: dict) -> object:
    async with asyncio.timeout(30):
        async with httpx.AsyncClient(timeout=25, verify=_SSL_CONTEXT, follow_redirects=False) as client:
            async with client.stream("GET", "https://api.frankfurter.dev/v2/" + path, params=params) as response:
                response.raise_for_status()
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > _LIMIT:
                        raise SourceError("Response exceeds size limit")
                import json
                return json.loads(body)


async def _cached(path: str, params: dict, ttl: int):
    key = repr((path, sorted(params.items())))
    cached = _cache.get(key)
    if cached and cached[0] > time.monotonic():
        if isinstance(cached[1], SourceError):
            raise cached[1]
        return cached[1]
    async def load():
        try:
            value = await _request(path, params)
            expiry = ttl
        except (httpx.HTTPError, TimeoutError, ValueError, SourceError):
            value, expiry = SourceError("Official reference source unavailable"), 60
        _cache[key] = (time.monotonic() + expiry, value)
        _cache.move_to_end(key)
        while len(_cache) > 32:
            _cache.popitem(last=False)
        if isinstance(value, SourceError):
            raise value
        return value
    task = _pending.get(key)
    if task is None:
        if len(_pending) >= 16:
            raise SourceError("Reference source busy")
        task = asyncio.create_task(load())
        _pending[key] = task
        def done(completed):
            _pending.pop(key, None)
            if not completed.cancelled():
                completed.exception()
        task.add_done_callback(done)
    return await asyncio.shield(task)


def _day(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Use an ISO date YYYY-MM-DD")
    return date.fromisoformat(value)


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value) or value <= 0:
        raise SourceError("Invalid reference value")
    return value


async def catalog():
    currencies, providers = await asyncio.gather(_cached("currencies", {}, 86400), _cached("providers", {}, 86400))
    if not isinstance(currencies, list) or not isinstance(providers, list) or not currencies or not providers:
        raise SourceError("Invalid source catalog")
    try:
        currency_rows = []
        for row in currencies:
            code = row["iso_code"]
            if not re.fullmatch("[A-Z]{3}", code):
                raise ValueError("Invalid currency")
            _day(row["start_date"])
            _day(row["end_date"])
            currency_rows.append({"code": code, "name": row["name"], "symbol": row.get("symbol"),
                                  "start_date": row["start_date"], "end_date": row["end_date"]})
        provider_rows = []
        for row in providers:
            if not re.fullmatch("[A-Z0-9]{2,16}", row["key"]):
                raise ValueError("Invalid provider")
            provider_rows.append({"id": row["key"], "name": row["name"], "country_code": row.get("country_code"),
                                  "start_date": row.get("start_date"), "end_date": row.get("end_date"),
                                  "publish_cadence": row.get("publish_cadence"), "rate_type": row.get("rate_type"),
                                  "data_url": row.get("data_url"), "terms_url": row.get("terms_url"),
                                  "currencies": row.get("currencies", [])})
    except (KeyError, TypeError, ValueError) as exc:
        raise SourceError("Invalid source catalog") from exc
    return {"status": "ok", "source": SOURCE, "source_url": "https://frankfurter.dev/", "note": NOTE,
            "cadence": "daily", "currencies": currency_rows, "currency_count": len(currency_rows),
            "providers": provider_rows, "provider_count": len(provider_rows), "max_history_days": 366,
            "default_provider": "blended"}


async def _validate(base, quotes, provider):
    meta = await catalog()
    codes = {r["code"] for r in meta["currencies"]}
    if base not in codes or not quotes or len(quotes) > 250 or len(set(quotes)) != len(quotes):
        raise ValueError("Choose valid distinct currency codes")
    if any(q not in codes or q == base for q in quotes):
        raise ValueError("Quote must be a supported currency different from base")
    if provider != "blended" and provider not in {r["id"] for r in meta["providers"]}:
        raise ValueError("Unsupported official provider")


def _rows(payload, base, quotes, start=None, end=None):
    if not isinstance(payload, list):
        raise SourceError("Invalid rate response")
    rows = {}
    try:
        for row in payload:
            dt = _day(row["date"])
            if row["base"] != base or row["quote"] not in quotes or dt > date.today():
                raise SourceError("Unexpected currency/date")
            if start and not start <= dt <= end:
                raise SourceError("Unexpected date")
            rate = _number(row["rate"])
            providers = []
            for p in row.get("providers", []):
                if _day(p["date"]) > dt or not re.fullmatch("[A-Z0-9]{2,16}", p["key"]):
                    raise SourceError("Invalid provenance")
                providers.append({"key": p["key"], "date": p["date"], "rate": _number(p["rate"])})
            item = {"date": row["date"], "base": base, "quote": row["quote"], "rate": rate, "providers": providers}
            key = (row["date"], row["quote"])
            if key in rows and rows[key] != item:
                raise SourceError("Conflicting source records")
            rows[key] = item
    except (KeyError, TypeError, ValueError) as exc:
        raise SourceError("Invalid rate response") from exc
    return sorted(rows.values(), key=lambda r: (r["date"], r["quote"]))


def analysis(rows):
    if not rows:
        return None
    values = [r["rate"] for r in rows]
    changes = [(b / a - 1) * 100 for a, b in zip(values, values[1:], strict=False)]
    return {"first_date": rows[0]["date"], "last_date": rows[-1]["date"], "first": values[0], "last": values[-1],
            "min": min(values), "max": max(values), "mean": statistics.fmean(values),
            "delta": values[-1] - values[0], "percent_change": (values[-1] / values[0] - 1) * 100,
            "change_stddev_pct": statistics.pstdev(changes) if changes else None,
            "change_basis": "successive available reference snapshots; unannualized population standard deviation"}


async def latest(base, quotes, provider="blended"):
    await _validate(base, quotes, provider)
    params = {"base": base, "quotes": ",".join(quotes), "expand": "providers"}
    if provider != "blended":
        params["providers"] = provider
    rows = _rows(await _cached("rates", params, 900), base, quotes)
    return {"status": "ok" if len(rows) == len(quotes) else "partial" if rows else "empty",
            "source": SOURCE, "note": NOTE, "cadence": "daily", "provider": provider, "base": base,
            "rates": rows, "count": len(rows), "missing_quotes": [q for q in quotes if q not in {r['quote'] for r in rows}],
            "served_at": datetime.now(timezone.utc).isoformat()}


async def history(base, quote, start, end, provider="blended"):
    first, last = _day(start), _day(end)
    if first > last or (last - first).days > 365 or last > date.today() or first < date(1948, 1, 1):
        raise ValueError("History must span at most 366 days, between 1948 and today")
    await _validate(base, [quote], provider)
    params = {"base": base, "quotes": quote, "from": start, "to": end, "expand": "providers"}
    if provider != "blended":
        params["providers"] = provider
    rows = _rows(await _cached("rates", params, 86400 if last < date.today() else 900), base, [quote], first, last)
    return {"status": "ok" if rows else "empty", "source": SOURCE, "note": NOTE, "provider": provider,
            "cadence": "daily", "base": base, "quote": quote, "start": start, "end": end,
            "rates": rows, "count": len(rows), "analysis": analysis(rows)}
