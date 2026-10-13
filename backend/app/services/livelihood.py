"""Official livelihood and governance research indicators, never a human-rights score."""
from __future__ import annotations

import asyncio
import math
import re
import time
from datetime import datetime, timezone

import httpx

from app.services import macro

WGI_METHOD = "https://www.worldbank.org/en/publication/worldwide-governance-indicators/documentation"
INDICATORS = {}
for key, direction in [("gini", "lower"), ("poverty_3usd", "lower"), ("life_expectancy", "higher"),
                       ("water_basic", "higher"), ("sanitation_basic", "higher")]:
    original = macro.INDICATORS[key]
    INDICATORS[key] = {"label": original["label"], "unit": original["unit"],
        "description": original["description"], "source_code": original["wdi"],
        "family": "wdi", "source_id": 2, "source": "World Bank WDI", "direction": direction,
        "method_url": f"https://databank.worldbank.org/metadataglossary/world-development-indicators/series/{original['wdi']}",
        "scale": "0–100 index" if key == "gini" else original["unit"]}
INDICATORS["unemployment"] = {
    "label": "失业率（ILO 模型估计）", "unit": "%", "family": "wdi", "source_id": 2,
    "source": "World Bank WDI / ILO", "source_code": "SL.UEM.TOTL.ZS", "direction": "lower",
    "description": "占劳动力总数的比例；ILO 模型估计，非各国登记失业率。",
    "method_url": "https://databank.worldbank.org/metadataglossary/world-development-indicators/series/SL.UEM.TOTL.ZS",
    "scale": "% of total labor force"}
for key, prefix, label in [("voice_accountability", "VA", "表达与问责"), ("rule_of_law", "RL", "法治"),
                          ("government_effectiveness", "GE", "政府效能"), ("control_corruption", "CC", "腐败控制")]:
    INDICATORS[key] = {
        "label": label, "unit": "标准化估计", "family": "wgi", "source_id": 3,
        "source": "World Bank WGI", "source_code": f"GOV_WGI_{prefix}.EST",
        "se_code": f"GOV_WGI_{prefix}.SE", "legacy_code": f"{prefix}.EST",
        "direction": "higher", "method_url": WGI_METHOD,
        "scale": "standardized model estimate, typically approximately -2.5 to +2.5; not hard bounds",
        "description": "权利与治理研究指标，基于调查与专家感知；不是完整人权指数。标准化模型估计通常约 −2.5 至 +2.5，不是百分位或 0–100 绝对分。90% 区间由同年估计 ± 1.645 × 同年标准误计算；区间重叠不支持有意义的差异判断。",
    }
_cache = {}
_locks = {}
_provenance = {}
_semaphore = asyncio.Semaphore(6)


def clear_cache():
    global _semaphore
    _cache.clear()
    _locks.clear()
    _provenance.clear()
    _semaphore = asyncio.Semaphore(6)


async def catalog():
    directory = await macro.expanded_catalog()
    return {"countries": directory["countries"], "country_catalog": directory["country_catalog"],
            "indicators": [{"id": key, **meta} for key, meta in INDICATORS.items()],
            "note": "全球仅使用来源已发布汇总；缺失不代表零，不计算国家平均或人权总分。"}


async def _fetch_json(country, code, source_id):
    async with _semaphore:
        async with httpx.AsyncClient(timeout=8, follow_redirects=True, verify=macro._SSL_CONTEXT,
                                     headers={"User-Agent": "GGIP/1.0"}) as client:
            for attempt in range(2):
                try:
                    response = await client.get(
                        f"https://api.worldbank.org/v2/country/{country}/indicator/{code}",
                        params={"format": "json", "source": source_id, "per_page": 1000,
                                "date": f"1960:{datetime.now(timezone.utc).year}"})
                    response.raise_for_status()
                    return response.json()
                except (httpx.HTTPError, ValueError):
                    if attempt:
                        raise
                    await asyncio.sleep(0.35)


def _parse(payload, country, code, source_id):
    if not isinstance(payload, list) or len(payload) != 2 or not isinstance(payload[0], dict):
        raise ValueError("invalid response")
    header, rows = payload
    if any(isinstance(header.get(field), bool) or not isinstance(header.get(field), int)
           for field in ("page", "pages", "total")):
        raise ValueError("invalid pagination numbers")
    # The official API uses this exact empty envelope for unsupported aggregates
    # (e.g. WLD in WGI). It is absence of published data, not an HTTP failure.
    if (rows is None and header.get("page") == 0 and header.get("pages") == 0
            and header.get("total") == 0 and header.get("sourceid") is None):
        return {}
    if (str(header.get("sourceid")) != str(source_id) or header.get("page") != 1
            or header.get("pages") != 1 or not isinstance(rows, list)
            or header.get("total") != len(rows) or len(rows) > 1000):
        raise ValueError("incomplete or unexpected source")
    values = {}
    for row in rows:
        if (not isinstance(row, dict) or row.get("countryiso3code") != country
                or not isinstance(row.get("indicator"), dict)
                or row["indicator"].get("id") != code or not isinstance(row.get("date"), str)
                or not re.fullmatch(r"[0-9]{4}", row["date"])):
            raise ValueError("unexpected entity, indicator or annual period")
        year = int(row["date"])
        if year in values or not 1960 <= year <= datetime.now(timezone.utc).year:
            raise ValueError("invalid or duplicate annual period")
        value = row.get("value")
        if value is not None:
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError("invalid numeric value")
            if code.endswith(".SE") and value < 0:
                raise ValueError("negative standard error")
            value = float(value)
        values[year] = value
    return values


async def _source(country, code, source_id):
    key = (country, code, source_id)
    if len(_locks) >= 2048:
        for old_key, old_lock in list(_locks.items()):
            if old_key != key and not old_lock.locked() and old_key not in _cache:
                _locks.pop(old_key, None)
    try:
        async with asyncio.timeout(30):
            async with _locks.setdefault(key, asyncio.Lock()):
                if key in _cache and time.monotonic() < _cache[key][0]:
                    return _cache[key][1:]
                try:
                    reused = next((key for key, meta in INDICATORS.items()
                                   if meta["source_code"] == code and key in macro.INDICATORS), None)
                    request = (macro._fetch_json(country, reused) if reused is not None
                               else _fetch_json(country, code, source_id))
                    payload = await asyncio.wait_for(request, 20)
                    values = _parse(payload, country, code, source_id)
                    _provenance[key] = {"source_last_updated": payload[0].get("lastupdated"),
                                        "source_checked_at": datetime.now(timezone.utc).isoformat()}
                    status = "ok"
                except (httpx.HTTPError, ValueError, TypeError, KeyError, TimeoutError):
                    values, status = {}, "failed"
                    _provenance.pop(key, None)
                if len(_cache) >= 2048:
                    oldest = min(_cache, key=lambda item: _cache[item][0])
                    _cache.pop(oldest)
                    _provenance.pop(oldest, None)
                _cache[key] = (time.monotonic() + (60 if status == "failed" else 21600), values, status)
                return values, status
    except TimeoutError:
        return {}, "failed"


async def _observations(country, indicator):
    meta = INDICATORS[indicator]
    if meta["family"] == "wdi":
        values, status = await _source(country, meta["source_code"], 2)
        return values, status, {}, "not_applicable"
    estimate, error = await asyncio.gather(_source(country, meta["source_code"], 3),
                                          _source(country, meta["se_code"], 3))
    return estimate[0], estimate[1], error[0], error[1]


def _metric(indicator, observations, year, country=None):
    values, source_status, errors, error_status = observations
    value, period, status = macro._select(values, source_status, year)
    se = errors.get(int(period)) if period is not None and error_status == "ok" else None
    if value is None:
        se = None
    lower = value - 1.645 * se if se is not None else None
    upper = value + 1.645 * se if se is not None else None
    meta = INDICATORS[indicator]
    uncertainty = ("not_applicable" if meta["family"] == "wdi" else
                   "ok" if se is not None else "failed" if error_status == "failed" else "missing")
    provenance = _provenance.get((country, meta["source_code"], meta["source_id"]), {})
    return {**meta, **provenance, "value": value, "period": period, "status": status,
            "lower": lower, "upper": upper, "standard_error": se,
            "confidence_level": 0.9 if meta["family"] == "wgi" else None,
            "uncertainty_status": uncertainty,
            "note": f"{macro._note(status)} {meta['description']} 全球仅展示来源发布汇总。"}


async def snapshot(country, year, family="all"):
    keys = [key for key, meta in INDICATORS.items() if family == "all" or meta["family"] == family]
    observations = await asyncio.gather(*[_observations(country, key) for key in keys])
    return {"country": country, "label": macro.COUNTRY_MAP[country]["name"], "family": family,
            "metrics": {key: _metric(key, data, year, country) for key, data in zip(keys, observations, strict=True)},
            "checked_at": datetime.now(timezone.utc).isoformat()}


async def series(country, indicator, start, end):
    observations = await _observations(country, indicator)
    metrics = [_metric(indicator, observations, str(year), country) for year in range(start, end + 1)]
    meta = INDICATORS[indicator]
    provenance = _provenance.get((country, meta["source_code"], meta["source_id"]), {})
    return {**meta, **provenance, "indicator": indicator, "country": country,
            "time": [str(year) for year in range(start, end + 1)],
            "values": [item["value"] for item in metrics],
            "lower": [item["lower"] for item in metrics], "upper": [item["upper"] for item in metrics],
            "standard_errors": [item["standard_error"] for item in metrics],
            "uncertainty_status": [item["uncertainty_status"] for item in metrics],
            "status": observations[1] if observations[1] == "failed" or any(item["value"] is not None for item in metrics) else "missing",
            "note": INDICATORS[indicator]["description"]}


async def compare(countries, indicator, year):
    observations = await asyncio.gather(*[_observations(code, indicator) for code in countries])
    resolved = year
    if year == "latest":
        years = [{period for period, value in item[0].items() if value is not None} for item in observations]
        common = set.intersection(*years) if all(item[1] == "ok" for item in observations) else set()
        resolved = str(max(common)) if common else None
    rows = []
    for code, data in zip(countries, observations, strict=True):
        metric = _metric(indicator, data, resolved or "latest", code)
        if resolved is None:
            metric.update(value=None, period=None, lower=None, upper=None, standard_error=None,
                          status="failed" if data[1] == "failed" else "missing")
            if INDICATORS[indicator]["family"] == "wgi":
                metric["uncertainty_status"] = "failed" if data[3] == "failed" else "missing"
        country = macro.COUNTRY_MAP[code]
        rows.append({**metric, "code": code, "name": country["name"], "flag": country["flag"]})
    return {**INDICATORS[indicator], "indicator": indicator, "period": resolved,
            "requested_period": year, "rows": rows,
            "note": "只比较共同年份；没有共同有效期时不展示跨年排名。全球仅用来源汇总。 " + INDICATORS[indicator]["description"]}
