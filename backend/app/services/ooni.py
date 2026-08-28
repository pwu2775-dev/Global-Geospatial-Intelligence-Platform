"""OONI public-data aggregation client and normalization helpers."""

from __future__ import annotations

import asyncio
import time
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

OONI_API = "https://api.ooni.io/api/v1"
MIN_VALID_SAMPLE = 100
WINDOW_DAYS = {"24h": 1, "7d": 7, "30d": 30}
CATEGORY_TESTS = {
    "web": ("web_connectivity",),
    "im": ("whatsapp", "facebook_messenger", "telegram"),
    "circumvention": ("tor", "psiphon", "riseupvpn"),
}
ALLOWED_AXES = {
    "probe_cc", "probe_asn", "test_name", "measurement_start_day", "domain"
}
COUNT_FIELDS = (
    "ok_count", "anomaly_count", "confirmed_count", "failure_count", "measurement_count"
)

_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_locks: dict[str, asyncio.Lock] = {}


def _int(value: Any) -> int:
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


def normalize_bucket(bucket: dict[str, Any]) -> dict[str, Any]:
    """Normalize counts and derive rates without treating failures as anomalies."""
    out = dict(bucket)
    for field in COUNT_FIELDS:
        out[field] = _int(bucket.get(field))
    valid = out["ok_count"] + out["anomaly_count"] + out["confirmed_count"]
    measured = out["measurement_count"]
    # Some older aggregation responses omit measurement_count; status counts are authoritative.
    if measured == 0:
        measured = valid + out["failure_count"]
        out["measurement_count"] = measured
    out.update({
        "valid_count": valid,
        "anomaly_rate": ((out["anomaly_count"] + out["confirmed_count"]) / valid)
        if valid else None,
        "confirmed_rate": out["confirmed_count"] / valid if valid else None,
        "failure_rate": out["failure_count"] / measured if measured else None,
        "sample_sufficient": valid >= MIN_VALID_SAMPLE,
    })
    return out


def merge_buckets(rows: Iterable[dict[str, Any]], dimensions: tuple[str, ...]) -> list[dict[str, Any]]:
    """Merge aggregation rows from multiple test names by selected dimensions."""
    merged: dict[tuple[Any, ...], dict[str, Any]] = {}
    for row in rows:
        key = tuple(row.get(d) for d in dimensions)
        current = merged.setdefault(key, {d: row.get(d) for d in dimensions})
        for field in COUNT_FIELDS:
            current[field] = _int(current.get(field)) + _int(row.get(field))
    return [normalize_bucket(row) for row in merged.values()]


def collapse_daily(rows: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse OONI hourly measurement_start_day buckets into UTC calendar days."""
    dated = []
    for row in rows:
        value = row.get("measurement_start_day")
        if not isinstance(value, str) or len(value) < 10:
            continue
        dated.append({**row, "measurement_start_day": value[:10]})
    out = merge_buckets(dated, ("measurement_start_day",))
    out.sort(key=lambda row: row["measurement_start_day"])
    return out


def window_bounds(window: str, now: datetime | None = None) -> tuple[str, str]:
    days = WINDOW_DAYS.get(window)
    if days is None:
        raise ValueError(f"unsupported window: {window}")
    end = (now or datetime.now(UTC)).astimezone(UTC)
    start = end - timedelta(days=days)
    return start.date().isoformat(), end.date().isoformat()


def build_aggregation_params(
    window: str,
    category: str,
    *,
    axis_x: str,
    axis_y: str | None = None,
    probe_cc: str | None = None,
    now: datetime | None = None,
) -> list[dict[str, str]]:
    tests = CATEGORY_TESTS.get(category)
    if tests is None:
        raise ValueError(f"unsupported category: {category}")
    if axis_x not in ALLOWED_AXES or (axis_y and axis_y not in ALLOWED_AXES):
        raise ValueError("unsupported aggregation axis")
    since, until = window_bounds(window, now)
    base = {"since": since, "until": until, "axis_x": axis_x}
    if axis_y:
        base["axis_y"] = axis_y
    if probe_cc:
        base["probe_cc"] = probe_cc
    return [{**base, "test_name": test_name} for test_name in tests]


async def _aggregation(client: httpx.AsyncClient, params: dict[str, str]) -> list[dict[str, Any]]:
    response = await client.get(f"{OONI_API}/aggregation", params=params)
    response.raise_for_status()
    payload = response.json()
    result = payload.get("result")
    if not isinstance(result, list):
        raise ValueError("OONI aggregation response is missing result")
    return [row for row in result if isinstance(row, dict)]


async def _cached(key: str, ttl: int, loader) -> dict[str, Any]:
    now = time.time()
    cached = _cache.get(key)
    if cached and now - cached[0] < ttl:
        return cached[1]
    lock = _locks.setdefault(key, asyncio.Lock())
    async with lock:
        now = time.time()
        cached = _cache.get(key)
        if cached and now - cached[0] < ttl:
            return cached[1]
        try:
            value = await loader()
        except Exception:
            if cached:
                stale = dict(cached[1])
                stale["meta"] = {**stale.get("meta", {}), "stale": True}
                return stale
            raise
        _cache[key] = (now, value)
        return value


def _sum(rows: Iterable[dict[str, Any]]) -> dict[str, Any]:
    counts = {field: 0 for field in COUNT_FIELDS}
    for row in rows:
        for field in COUNT_FIELDS:
            counts[field] += _int(row.get(field))
    return normalize_bucket(counts)


def _meta(source: str, license_name: str, since: str, until: str) -> dict[str, Any]:
    return {
        "source": source,
        "license": license_name,
        "since": since,
        "until": until,
        "fetched_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "stale": False,
    }


async def fetch_countries(window: str, category: str) -> dict[str, Any]:
    key = f"countries:{window}:{category}"

    async def load() -> dict[str, Any]:
        queries = build_aggregation_params(window, category, axis_x="probe_cc")
        async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
            batches = await asyncio.gather(*(_aggregation(client, q) for q in queries))
        countries = merge_buckets((row for batch in batches for row in batch), ("probe_cc",))
        countries = [row for row in countries if isinstance(row.get("probe_cc"), str)]
        countries.sort(key=lambda row: row["probe_cc"])
        totals = _sum(countries)
        totals["country_count"] = len(countries)
        totals["low_sample_country_count"] = sum(not row["sample_sufficient"] for row in countries)
        return {
            "countries": countries,
            "totals": totals,
            "meta": _meta("OONI", "CC BY-NC-SA 4.0", queries[0]["since"], queries[0]["until"]),
        }

    return await _cached(key, 900, load)


async def fetch_country_detail(cc: str, window: str, category: str) -> dict[str, Any]:
    cc = cc.upper()
    key = f"country:{cc}:{window}:{category}"

    async def load() -> dict[str, Any]:
        daily_queries = build_aggregation_params(
            window, category, axis_x="measurement_start_day", probe_cc=cc
        )
        breakdown_queries = build_aggregation_params(
            window, category, axis_x="probe_asn", axis_y="test_name", probe_cc=cc
        )
        async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
            results = await asyncio.gather(
                *(_aggregation(client, q) for q in daily_queries + breakdown_queries)
            )
        daily_batches = results[:len(daily_queries)]
        breakdown_batches = results[len(daily_queries):]
        daily = collapse_daily(row for batch in daily_batches for row in batch)
        breakdown = merge_buckets(
            (row for batch in breakdown_batches for row in batch), ("probe_asn", "test_name")
        )
        daily.sort(key=lambda row: str(row.get("measurement_start_day", "")))
        asns = merge_buckets(breakdown, ("probe_asn",))
        tests = merge_buckets(breakdown, ("test_name",))
        rank = lambda row: (row.get("anomaly_rate") or -1, row["valid_count"])
        asns.sort(key=rank, reverse=True)
        tests.sort(key=rank, reverse=True)
        totals = _sum(daily)
        return {
            "country_code": cc,
            "totals": totals,
            "daily": daily,
            "asns": asns[:50],
            "tests": tests[:50],
            # OONI's domain aggregation is unbounded and may exceed 100 MB. Do not call it here.
            "domains": {
                "available": False,
                "items": [],
                "reason": "OONI 域名聚合响应没有可靠分页，首版为避免无界下载暂不展示",
            },
            "meta": _meta(
                "OONI", "CC BY-NC-SA 4.0",
                daily_queries[0]["since"], daily_queries[0]["until"],
            ),
        }

    return await _cached(key, 600, load)
