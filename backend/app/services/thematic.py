"""Single-period global WDI thematic data; never substitutes other years."""
import asyncio
import math
import time

import httpx
from app.services import macro, production

_cache = {}
_lock = asyncio.Lock()


def metadata(domain, indicator):
    # economy/health/tech 都取自 WDI（macro.INDICATORS）。带 domain 标记的条目
    # 只能被对应 domain 引用（旧条目无标记视为 economy）；production 是 UNIDO/WDI 混合表。
    table = production.INDICATORS if domain == "production" else macro.INDICATORS
    item = table.get(indicator)
    if not item or not (item.get("wdi") or item.get("source_code")):
        raise ValueError("Unsupported thematic indicator")
    if domain != "production" and item.get("domain", "economy") != domain:
        raise ValueError("Unsupported thematic indicator")
    return item


def parse_rows(payload, countries, year):
    if not isinstance(payload, list) or len(payload) != 2 or not isinstance(payload[1], list):
        raise ValueError("Invalid WDI response")
    if int(payload[0].get("pages", 1)) != 1:
        raise ValueError("Incomplete WDI response")
    values = {}
    for record in payload[1]:
        code = record.get("countryiso3code") or record.get("country", {}).get("id")
        if code not in countries or str(record.get("date")) != year:
            continue
        value = record.get("value")
        if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)):
            raise ValueError("Invalid WDI observation")
        if code in values:
            raise ValueError("Duplicate WDI country")
        values[code] = value
    return [{**country, "value": values.get(code), "period": year,
             "status": "ok" if values.get(code) is not None else "missing"}
            for code, country in countries.items()]


async def distribution(domain, indicator, year):
    item = metadata(domain, indicator)
    key = (domain, indicator, year)
    async with _lock:
        cached = _cache.get(key)
        if cached and time.monotonic() - cached[0] < 3600:
            return cached[1]
        catalog = await macro.expanded_catalog()
        if catalog.get("country_catalog", {}).get("status") != "ok":
            raise ValueError("Full country catalog unavailable")
        countries = {c["code"]: c for c in catalog["countries"] if c["code"] != "WLD"}
        code = item.get("wdi") or item["source_code"]
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.get(f"https://api.worldbank.org/v2/country/all/indicator/{code}",
                                        params={"format": "json", "source": item.get("worldbank_source", 2), "date": year, "per_page": 20000})
            response.raise_for_status()
        payload = response.json()
        rows = parse_rows(payload, countries, year)
        result = {"domain": domain, "indicator": indicator, "label": item["label"], "unit": item["unit"],
                  "year": year, "source": "World Bank Africa Development Indicators (2013)" if item.get("worldbank_source") == 11 else "World Bank WDI", "source_updated": payload[0].get("lastupdated"),
                  "rows": rows, "note": "同一报告年；缺失不补值，非实时。地图坐标为首都/参考点。"}
        if len(_cache) >= 64:
            _cache.clear()
        _cache[key] = (time.monotonic(), result)
        return result
