"""Bounded, cached World Bank WDI annual data for the macro dashboard."""

from __future__ import annotations

import asyncio
import math
import re
import ssl
import time
from datetime import datetime, timezone

import httpx

from app.services import macro_country_metadata

SOURCE = "World Bank WDI"
COUNTRIES = [
    {"code": code, "name": name, "flag": flag, "lon": lon, "lat": lat}
    for code, name, flag, lon, lat in [
        ("WLD", "全球", None, 0, 20),
        ("CHN", "中国", "cn", 104, 35),
        ("USA", "美国", "us", -98, 39),
        ("DEU", "德国", "de", 10, 51),
        ("JPN", "日本", "jp", 138, 36),
        ("SGP", "新加坡", "sg", 103.82, 1.35),
        ("NLD", "荷兰", "nl", 5, 52),
        ("GBR", "英国", "gb", -2, 54),
        ("FRA", "法国", "fr", 2, 47),
        ("IND", "印度", "in", 79, 22),
        ("BRA", "巴西", "br", -52, -14),
        ("AUS", "澳大利亚", "au", 134, -25),
        ("ZAF", "南非", "za", 25, -30),
    ]
]
COUNTRY_MAP = {row["code"]: row for row in COUNTRIES}
INDICATORS = {
    "gdp": {"label": "GDP", "unit": "USD", "wdi": "NY.GDP.MKTP.CD",
            "description": "国内生产总值，现价美元；未作通胀调整。"},
    "gdp_per_capita": {"label": "人均 GDP", "unit": "USD/人", "wdi": "NY.GDP.PCAP.CD",
                       "description": "世界银行直接发布的人均 GDP，现价美元；不是工资或居民可支配收入。"},
    "growth": {"label": "GDP 增长率", "unit": "%", "wdi": "NY.GDP.MKTP.KD.ZG",
               "description": "按不变价计算的年度 GDP 增长率。"},
    "population": {"label": "人口", "unit": "人", "wdi": "SP.POP.TOTL",
                   "description": "年中总人口估计。"},
    "birth_rate": {"label": "粗出生率", "unit": "‰", "wdi": "SP.DYN.CBRT.IN",
                   "description": "每年每千名人口的活产数；不是总和生育率。"},
    "death_rate": {"label": "粗死亡率", "unit": "‰", "wdi": "SP.DYN.CDRT.IN",
                   "description": "每年每千名人口的死亡数；不是年龄标准化死亡率。"},
    "births": {"label": "年度出生人数（估算）", "unit": "人", "derived": "birth_rate",
               "description": "估算：同年粗出生率 × 年中人口 ÷ 1000；不是直接登记人数。"},
    "deaths": {"label": "年度死亡人数（估算）", "unit": "人", "derived": "death_rate",
               "description": "估算：同年粗死亡率 × 年中人口 ÷ 1000；不是直接登记人数。"},
    "air_passengers": {"label": "航空旅客", "unit": "人次", "wdi": "IS.AIR.PSGR",
                       "description": "注册于该经济体的航空公司承运旅客人次，并非机场客流。"},
    "air_departures": {"label": "航空起飞次数", "unit": "架次", "wdi": "IS.AIR.DPRT",
                       "description": "注册于该经济体的承运人起飞次数，不是境内机场航班数。"},
    "air_freight": {"label": "航空货运周转量", "unit": "百万吨公里", "wdi": "IS.AIR.GOOD.MT.K1",
                    "description": "货物重量乘运输距离，不是货物吨数。"},
    "rail_freight": {"label": "铁路货运周转量", "unit": "百万吨公里", "wdi": "IS.RRS.GOOD.MT.K6",
                     "country_only": True, "description": "铁路货物重量乘运输距离；国家年度统计有滞后。全球聚合不是可靠总量，需选择国家。"},
    "rail_passengers": {"label": "铁路客运周转量", "unit": "百万人公里", "wdi": "IS.RRS.PASG.KM",
                        "country_only": True, "description": "铁路旅客人数乘运输距离，不是客运人次；全球总量暂不提供，需选择国家。"},
    "rail_length": {"label": "铁路线路长度", "unit": "公里", "wdi": "IS.RRS.TOTL.KM",
                    "country_only": True, "description": "运营铁路线路长度，不是多线轨道长度之和；全球总量暂不提供，需选择国家。"},
    "container_teu": {"label": "港口集装箱吞吐量", "unit": "TEU", "wdi": "IS.SHP.GOOD.TU",
                      "description": "港口集装箱吞吐量，标准二十英尺箱单位。"},
    "renewables": {"label": "可再生电力占比", "unit": "%", "wdi": "EG.ELC.RNEW.ZS",
                   "description": "可再生能源发电量占总发电量的比例。"},
    "poverty_3usd": {"label": "贫困发生率（日均 $3.00，2021 PPP）", "unit": "%", "wdi": "SI.POV.DDAY",
                     "description": "世界银行贫困线口径为 2021 PPP、每天 3.00 美元；基于住户调查，覆盖年份不连续，缺失不代表零。"},
    "gini": {"label": "基尼系数", "unit": "指数(0–100)", "wdi": "SI.POV.GINI",
             "description": "基于住户调查；异年最新值不可当同年排名。指数 0–100，数值越大越不平等，覆盖年份不连续。"},
    "life_expectancy": {"label": "出生时预期寿命", "unit": "岁", "wdi": "SP.DYN.LE00.IN",
                        "description": "出生时预期寿命，官方直接序列。"},
    "water_basic": {"label": "至少基本饮用水服务人口占比", "unit": "%", "wdi": "SH.H2O.BASW.ZS",
                    "description": "至少享有基本饮用水服务的人口占比，官方直接序列。"},
    "sanitation_basic": {"label": "至少基本环境卫生服务人口占比", "unit": "%", "wdi": "SH.STA.BASS.ZS",
                         "description": "至少享有基本环境卫生服务的人口占比，官方直接序列。"},
    "primary_completion": {"label": "初等教育完成率", "unit": "%", "wdi": "SE.PRM.CMPT.ZS",
                           "description": "初等教育完成率，官方直接序列；不是在校率或升学率。"},
}
_cache: dict[tuple[str, str], tuple[float, dict[int, float | None], str]] = {}
_locks: dict[tuple[str, str], asyncio.Lock] = {}
_semaphore = asyncio.Semaphore(6)
_SUCCESS_TTL = 6 * 3600
_FAILURE_TTL = 60
_DEADLINE = 20.0
# Windows trust-store loading is synchronous and expensive. Reuse the verified
# context so simultaneous requests cannot delay each other's asyncio deadlines.
_SSL_CONTEXT = ssl.create_default_context()
_country_cache: tuple[float, dict] | None = None
_country_lock = asyncio.Lock()
_COUNTRY_URL = "https://api.worldbank.org/v2/country"
_COUNTRY_DEADLINE = 20.0


def clear_cache() -> None:
    """Clear source cache (also used by isolated fixture tests)."""
    global _semaphore, _country_cache, _country_lock
    _cache.clear()
    _locks.clear()
    _semaphore = asyncio.Semaphore(6)
    _country_cache = None
    _country_lock = asyncio.Lock()
    macro_country_metadata.clear_cache()
    COUNTRY_MAP.clear()
    COUNTRY_MAP.update({row["code"]: row for row in COUNTRIES})


def catalog() -> dict:
    return {"countries": COUNTRIES,
            "indicators": [{"id": key, **{k: v for k, v in meta.items() if k not in ("wdi", "derived", "country_only")}}
                           for key, meta in INDICATORS.items()]}


async def _fetch_country_page(page: int) -> object:
    """Fetch only the fixed official endpoint, with two bounded attempts."""
    async with httpx.AsyncClient(timeout=8, follow_redirects=True, verify=_SSL_CONTEXT,
                                 headers={"User-Agent": "GGIP/1.0"}) as client:
        for attempt in range(2):
            try:
                response = await client.get(_COUNTRY_URL,
                    params={"format": "json", "per_page": 400, "page": page})
                response.raise_for_status()
                return response.json()
            except (httpx.HTTPError, ValueError):
                if attempt == 1:
                    raise
                await asyncio.sleep(0.35)


def _coordinate(value: object, limit: float) -> float | None:
    try:
        number = float(value) if not isinstance(value, bool) else math.nan
        return number if math.isfinite(number) and abs(number) <= limit else None
    except (TypeError, ValueError):
        return None


async def _load_country_directory() -> list[dict]:
    records: list[dict] = []
    pages, total, page = 1, None, 1
    while page <= pages:
        payload = await _fetch_country_page(page)
        if (not isinstance(payload, list) or len(payload) != 2
                or not isinstance(payload[0], dict) or not isinstance(payload[1], list)):
            raise ValueError("invalid country directory")
        header = payload[0]
        count, expected_total = int(header["pages"]), int(header["total"])
        if (not 1 <= count <= 4 or not 1 <= expected_total <= 1600
                or int(header["page"]) != page
                or (total is not None and (count != pages or expected_total != total))):
            raise ValueError("invalid country pagination")
        pages, total = count, expected_total
        records.extend(payload[1])
        page += 1
    if len(records) != total:
        raise ValueError("incomplete country directory")
    countries = {"WLD": dict(COUNTRIES[0])}
    seen = set()
    for row in records:
        if not isinstance(row, dict):
            raise ValueError("invalid country")
        code, region = row.get("id"), row.get("region")
        if (not isinstance(code, str) or not re.fullmatch(r"[A-Z0-9]{3}", code)
                or code in seen or not isinstance(region, dict) or not region.get("id")):
            raise ValueError("invalid country identity")
        seen.add(code)
        if code == "WLD" or region["id"] == "NA":
            continue
        name, iso2 = row.get("name"), row.get("iso2Code")
        if not isinstance(name, str) or not name.strip():
            raise ValueError("invalid country name")
        preserved = next((item for item in COUNTRIES if item["code"] == code), None)
        countries[code] = {
            "code": code, "name": preserved["name"] if preserved else name,
            "official_name": name,
            "iso2": iso2,
            "flag": iso2.lower() if isinstance(iso2, str) and re.fullmatch(r"[A-Z]{2}", iso2) and iso2 != "JG" else None,
            "lon": _coordinate(row.get("longitude"), 180),
            "lat": _coordinate(row.get("latitude"), 90),
            "region": region.get("value"), "capital": row.get("capitalCity"),
            "income_level": row.get("incomeLevel"), "lending_type": row.get("lendingType"),
        }
    if len(countries) == 1:
        raise ValueError("empty economy directory")
    return [countries["WLD"], *sorted((row for code, row in countries.items() if code != "WLD"),
                                     key=lambda row: row["code"])]


async def expanded_catalog() -> dict:
    """Cache the official economy allowlist; failures expose the small offline fallback."""
    global _country_cache
    async with _country_lock:
        if _country_cache and time.monotonic() < _country_cache[0]:
            return {**catalog(), **_country_cache[1], "countries": await macro_country_metadata.enrich_countries(_country_cache[1]["countries"])}
        try:
            countries = await asyncio.wait_for(_load_country_directory(), _COUNTRY_DEADLINE)
            status = "ok"
            note = "世界银行官方经济体目录；排除地区与收入分组，仅保留全球 WLD 汇总。坐标为来源首都坐标。"
            COUNTRY_MAP.update({row["code"]: row for row in countries})
        except (httpx.HTTPError, ValueError, TypeError, KeyError, TimeoutError):
            countries, status = COUNTRIES, "fallback"
            note = "世界银行经济体目录请求失败或响应不完整，暂使用 13 项离线目录；稍后自动重试。"
        data = {"countries": countries, "country_catalog": {
            "source": "World Bank Country API", "url": _COUNTRY_URL,
            "status": status, "scope": "economies_and_world", "note": note,
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }}
        _country_cache = (time.monotonic() + (_SUCCESS_TTL if status == "ok" else _FAILURE_TTL), data)
        return {**catalog(), **data, "countries": await macro_country_metadata.enrich_countries(countries)}


async def supports_country(code: str) -> bool:
    if not re.fullmatch(r"[A-Z0-9]{3}", code):
        return False
    if code in COUNTRY_MAP:
        return True
    await expanded_catalog()
    return code in COUNTRY_MAP


async def _fetch_json(country: str, indicator: str) -> object:
    """Two bounded attempts; all available annual observations fit one page."""
    async with _semaphore:
        async with httpx.AsyncClient(timeout=8, follow_redirects=True, verify=_SSL_CONTEXT,
                                     headers={"User-Agent": "GGIP/1.0"}) as client:
            for attempt in range(2):
                try:
                    response = await client.get(
                        f"https://api.worldbank.org/v2/country/{country}/indicator/{INDICATORS[indicator]['wdi']}",
                        params={"format": "json", "per_page": 1000, "source": 2,
                                "date": f"1960:{datetime.now(timezone.utc).year}"},
                    )
                    response.raise_for_status()
                    return response.json()
                except (httpx.HTTPError, ValueError):
                    if attempt == 1:
                        raise
                    await asyncio.sleep(0.35)


async def _observations(country: str, indicator: str) -> tuple[dict[int, float | None], str]:
    """Share one upstream request across snapshot, series and comparison callers."""
    key = (country, indicator)
    if country == "WLD" and INDICATORS[indicator].get("country_only"):
        return {}, "ok"
    if "derived" in INDICATORS[indicator]:
        rate_data, population_data = await asyncio.gather(
            _observations(country, INDICATORS[indicator]["derived"]),
            _observations(country, "population"),
        )
        rates, rate_status = rate_data
        populations, population_status = population_data
        if "failed" in (rate_status, population_status):
            return {}, "failed"
        return {year: (rates[year] * populations[year] / 1000
                       if rates.get(year) is not None and populations.get(year) is not None
                       else None) for year in rates.keys() | populations.keys()}, "ok"
    lock = _locks.setdefault(key, asyncio.Lock())
    try:
        async with asyncio.timeout(_DEADLINE):
            async with lock:
                return await _load_observations(country, indicator)
    except TimeoutError:
        # A waiting caller must not overwrite a result being produced by the owner.
        return {}, "failed"


async def _load_observations(country: str, indicator: str) -> tuple[dict[int, float | None], str]:
    key = (country, indicator)
    cached = _cache.get(key)
    if cached and time.monotonic() < cached[0]:
        return cached[1], cached[2]
    try:
        payload = await asyncio.wait_for(_fetch_json(country, indicator), timeout=_DEADLINE)
        if not isinstance(payload, list) or len(payload) != 2 or not isinstance(payload[0], dict):
            raise ValueError("invalid WDI response")
        if int(payload[0].get("pages", 1)) > 1:
            raise ValueError("incomplete WDI response")
        records = payload[1]
        if records is None:
            records = []
        if not isinstance(records, list):
            raise ValueError("invalid WDI observations")
        values: dict[int, float | None] = {}
        for row in records:
            if not isinstance(row, dict):
                raise ValueError("invalid WDI observation")
            # Prevent accidental mixing of entities or indicators in a source response.
            row_indicator = row.get("indicator")
            if (row.get("countryiso3code") != country or not isinstance(row_indicator, dict)
                    or row_indicator.get("id") != INDICATORS[indicator]["wdi"]):
                raise ValueError("unexpected WDI entity or indicator")
            year = int(row["date"])
            if year in values:
                raise ValueError("duplicate WDI annual observation")
            value = row.get("value")
            if value is not None:
                if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                    raise ValueError("invalid WDI numeric value")
                value = float(value)
            values[year] = value
        status = "ok"
    except (httpx.HTTPError, ValueError, TypeError, KeyError, TimeoutError):
        values, status = {}, "failed"
    ttl = _FAILURE_TTL if status == "failed" else _SUCCESS_TTL
    _cache[key] = (time.monotonic() + ttl, values, status)
    return values, status


def _select(values: dict[int, float | None], status: str, year: str) -> tuple[float | None, str | None, str]:
    if status == "failed":
        return None, None if year == "latest" else year, "failed"
    if year == "latest":
        available = [period for period, value in values.items() if value is not None]
        if not available:
            return None, None, "missing"
        period = max(available)
    else:
        period = int(year)
    value = values.get(period)
    return value, str(period), "ok" if value is not None else "missing"


def _note(status: str) -> str:
    return {"ok": "年度数据；各指标发布时间可能不同。",
            "missing": "世界银行暂无该期间数据；缺失不代表零。",
            "failed": "世界银行请求失败或超时，请稍后重试。"}[status]


async def snapshot(country: str, year: str) -> dict:
    observations = await asyncio.gather(*[_observations(country, key) for key in INDICATORS])
    metrics = {}
    for (key, meta), (values, status) in zip(INDICATORS.items(), observations, strict=True):
        value, period, status = _select(values, status, year)
        metrics[key] = {"value": value, "period": period, "unit": meta["unit"],
                        "label": meta["label"], "source": SOURCE, "status": status,
                        "note": f"{_note(status)} {meta['description']}"}
    return {"country": country, "label": COUNTRY_MAP[country]["name"], "metrics": metrics,
            "checked_at": datetime.now(timezone.utc).isoformat()}


async def compare(countries: list[str], indicator: str, year: str) -> dict:
    observations = await asyncio.gather(*[_observations(code, indicator) for code in countries])
    resolved: str | None = year
    note = "仅比较指定年份，不用其他年份填补缺失；全球为来源汇总值。"
    if year == "latest":
        available = [{period for period, value in values.items() if value is not None}
                     for values, status in observations]
        if any(status == "failed" for _, status in observations) or not all(available):
            resolved = None
            note = "部分经济体请求失败或暂无有效数据，无法确定共同报告期；不展示跨年份排名。"
        else:
            common = set.intersection(*available)
            resolved = str(max(common)) if common else None
            note = ("使用所有所选经济体都有有效数据的最新共同年份；全球为来源汇总值。"
                    if resolved else "所选经济体没有共同的有效报告年份；不展示跨年份排名。")
    rows = []
    for code, (values, status) in zip(countries, observations, strict=True):
        if resolved is None:
            value, period = None, None
            status = "failed" if status == "failed" else "missing"
        else:
            value, period, status = _select(values, status, resolved)
        meta = COUNTRY_MAP[code]
        rows.append({"code": code, "name": meta["name"], "flag": meta["flag"],
                     "value": value, "period": period, "status": status})
    return {"indicator": indicator, "label": INDICATORS[indicator]["label"],
            "unit": INDICATORS[indicator]["unit"], "period": resolved,
            "requested_period": year, "rows": rows, "source": SOURCE,
            "note": f"{note} {INDICATORS[indicator]['description']}"}


async def series(country: str, indicator: str, start: int, end: int) -> dict:
    values, status = await _observations(country, indicator)
    return {"indicator": indicator, "label": INDICATORS[indicator]["label"],
            "country": country, "unit": INDICATORS[indicator]["unit"],
            "time": [str(year) for year in range(start, end + 1)],
            "values": [values.get(year) for year in range(start, end + 1)],
            "source": SOURCE, "status": status,
            "note": f"{_note(status)} {INDICATORS[indicator]['description']}"}
