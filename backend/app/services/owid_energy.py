"""Our World in Data 全球能源数据集服务。

数据源：Our World in Data（整理自 Energy Institute 统计评论、Ember 等），**年度口径**、
免密钥。CSV 约 9.2 MB / 23,379 行 / 130 列，本地优先（见 local_data 的 `owid-energy` 条目）。

三个必须处理、且必须写明的真实陷阱：

1. **聚合实体混在国家里**。`country` 既有 "China" 也有 "World"、"Europe"、
   "High-income countries" 这类聚合行；判据是 `iso_code` 为空或不是 3 位字母的
   一律视为非国家（`is_country=False`），**不能列进国家下拉**。
2. **各国最新年份不一致**。不同国家的最后一年不同，**不存在一个"全球最新年"**，
   也**不为缺失年份补 0**。
3. **缺失就是缺失**。空串或 `"null"` → `None`，**绝不写 0**（0 是"确实是 0"的合法值）。
"""

from __future__ import annotations

import asyncio
import csv
import io
from pathlib import Path

import httpx

from app.services import local_data

DATASET_ID = "owid-energy"

# 与 local_data 注册条目的 source_url / mirrors 保持一致；本地缺失时按此顺序回退
_UPSTREAM_URLS = (
    "https://nyc3.digitaloceanspaces.com/owid-public/data/energy/owid-energy-data.csv",
    "https://files.ourworldindata.org/data/energy/owid-energy-data.csv",
    "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv",
)

FUELS = ("coal", "oil", "gas", "nuclear", "hydro", "wind", "solar", "biofuel", "other_renewables")
FUEL_ZH = {
    "coal": "煤炭", "oil": "石油", "gas": "天然气", "nuclear": "核能", "hydro": "水电",
    "wind": "风电", "solar": "太阳能", "biofuel": "生物质", "other_renewables": "其他可再生",
}
ATTRIBUTION = "Our World in Data（整理自 Energy Institute 统计评论、Ember 等）· CC BY 4.0"

# 每个燃料取这四个后缀；fossil / renewables / low_carbon 三族聚合前缀不放进 mix
_MIX_SUFFIXES = ("consumption", "electricity", "share_energy", "share_elec", "per_capita")

# 这些字段名与 parse_csv 输出一一对应，compare() 的 metric 只接受其中之一（或 "mix_share"）
_NUMERIC_FIELDS = (
    "population", "gdp", "primary_energy", "electricity_generation", "electricity_demand",
    "energy_per_capita", "energy_per_gdp", "carbon_intensity_elec",
)

_cache: dict = {"key": None, "items": None, "meta": None}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache["key"] = None
    _cache["items"] = None
    _cache["meta"] = None


def is_country(iso_code: str | None) -> bool:
    """ISO 三字码且全为字母才算国家；空、`OWID_KOS`、`EU27` 等一律不是。"""
    if not iso_code:
        return False
    code = str(iso_code).strip().upper()
    return len(code) == 3 and code.isalpha()


def _num(value: object) -> float | None:
    """空串 / "null" → None；**不写 0**。"""
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.lower() in ("null", "nan", "none", "-"):
        return None
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def _int(value: object) -> int | None:
    number = _num(value)
    if number is None:
        return None
    try:
        return int(number)
    except (OverflowError, ValueError):
        return None


def parse_csv(text: str) -> list[dict]:
    """OWID 能源 CSV → 每行一条「国家-年份」记录。纯函数，无 IO。"""
    reader = csv.DictReader(io.StringIO(text))
    out: list[dict] = []
    for row in reader:
        year = _int(row.get("year"))
        if year is None:
            continue                      # 年份解析不出来的行直接跳过
        iso = (row.get("iso_code") or "").strip().upper()
        mix: dict[str, dict] = {}
        for fuel in FUELS:
            mix[fuel] = {
                suffix: _num(row.get(f"{fuel}_{suffix}")) for suffix in _MIX_SUFFIXES
            }
        out.append({
            "country": (row.get("country") or "").strip(),
            "iso": iso,
            "year": year,
            "is_country": is_country(iso),
            "population": _num(row.get("population")),
            "gdp": _num(row.get("gdp")),
            "primary_energy": _num(row.get("primary_energy_consumption")),
            "electricity_generation": _num(row.get("electricity_generation")),
            "electricity_demand": _num(row.get("electricity_demand")),
            "energy_per_capita": _num(row.get("energy_per_capita")),
            "energy_per_gdp": _num(row.get("energy_per_gdp")),
            "carbon_intensity_elec": _num(row.get("carbon_intensity_elec")),
            "mix": mix,
        })
    return out


def countries(items: list[dict]) -> list[dict]:
    """国家清单（排除聚合实体），按最新一个有值年份的一次能源消费降序。

    没有 `primary_energy` 的国家排在最后（按 ISO 升序）。
    """
    latest: dict[str, dict] = {}
    for row in items:
        if not row.get("is_country"):
            continue
        iso = row["iso"]
        current = latest.get(iso)
        if current is None:
            latest[iso] = {"iso": iso, "country": row["country"], "latest_year": row["year"],
                           "primary_energy": row["primary_energy"], "population": row["population"]}
            continue
        # 优先保留「有 primary_energy 的更晚年份」
        better = (row["primary_energy"] is not None and current["primary_energy"] is None) or (
            (row["primary_energy"] is not None) == (current["primary_energy"] is not None)
            and row["year"] > current["latest_year"]
        )
        if better:
            latest[iso] = {"iso": iso, "country": row["country"],
                           "latest_year": row["year"], "primary_energy": row["primary_energy"],
                           "population": row["population"]}
    rows = list(latest.values())
    rows.sort(key=lambda r: (
        0 if r["primary_energy"] is not None else 1,
        -(r["primary_energy"] or 0.0),
        r["iso"],
    ))
    return rows


def country_series(items: list[dict], iso: str, start: int | None = None,
                   end: int | None = None) -> dict | None:
    """某国逐年序列（`start`/`end` 为**闭区间**）。无数据返回 None。"""
    target = (iso or "").strip().upper()
    if not target:
        return None
    rows = [
        r for r in items
        if r["iso"] == target
        and (start is None or r["year"] >= start)
        and (end is None or r["year"] <= end)
    ]
    if not rows:
        return None
    rows.sort(key=lambda r: r["year"])
    return {
        "iso": target,
        "country": rows[0]["country"],
        "years": rows,
        "range": {"start": rows[0]["year"], "end": rows[-1]["year"]},
        "attribution": ATTRIBUTION,
    }


def _metric_value(row: dict, metric: str) -> float | None:
    if metric == "mix_share":
        parts = [row["mix"][f]["share_energy"] for f in FUELS]
        present = [p for p in parts if p is not None]
        return sum(present) if present else None
    return row.get(metric)


def compare(items: list[dict], isos: list[str], year: int, metric: str = "primary_energy") -> list[dict]:
    """取这些 ISO 在**指定年份**的值。

    该年没有值就是 `None`，**不回退到相邻年份**——那样会让读者以为是同一年的对比。
    """
    if metric != "mix_share" and metric not in _NUMERIC_FIELDS:
        raise ValueError(f"未知 metric: {metric}")
    index = {(r["iso"], r["year"]): r for r in items if r["is_country"]}
    out: list[dict] = []
    for iso in isos:
        code = (iso or "").strip().upper()
        row = index.get((code, year))
        out.append({
            "iso": code,
            "country": row["country"] if row else None,
            "year": year,
            "metric": metric,
            "value": _metric_value(row, metric) if row else None,
            "mix": row["mix"] if row else None,
        })
    return out


def by_year(items: list[dict], year: int, limit: int = 30, metric: str = "primary_energy") -> list[dict]:
    """某年按 metric 降序取前 limit 个国家（只含真国家，且该年有值）。"""
    if metric != "mix_share" and metric not in _NUMERIC_FIELDS:
        raise ValueError(f"未知 metric: {metric}")
    rows = []
    for row in items:
        if not row.get("is_country") or row["year"] != year:
            continue
        value = _metric_value(row, metric)
        if value is None:
            continue
        rows.append({"iso": row["iso"], "country": row["country"], "year": year,
                     "metric": metric, "value": value, "mix": row["mix"]})
    rows.sort(key=lambda r: (-r["value"], r["iso"]))
    return rows[:limit]


async def _fetch_upstream() -> str:
    last: Exception | None = None
    async with httpx.AsyncClient(timeout=180, follow_redirects=True) as client:
        for url in _UPSTREAM_URLS:
            try:
                response = await client.get(url, headers={"User-Agent": "GGIP/1.0"})
                response.raise_for_status()
                return response.text
            except (httpx.HTTPError, ValueError) as exc:  # noqa: PERF203
                last = exc
                continue
    raise RuntimeError(f"OWID 能源数据集全部地址均失败: {last}")


def _local_fingerprint(path: Path) -> tuple:
    stat = path.stat()
    return ("local", str(path), stat.st_mtime_ns, stat.st_size)


async def load() -> tuple[list[dict], dict]:
    """取条目与 meta。**本地优先**，9.2 MB CSV 的解析走线程且只做一次。"""
    path = local_data.local_file_or_none(DATASET_ID)
    if path is not None:
        try:
            key: tuple = _local_fingerprint(path)
        except OSError:
            path, key = None, ("upstream",)
    else:
        key = ("upstream",)

    if _cache["key"] == key and _cache["items"] is not None:
        return _cache["items"], dict(_cache["meta"])

    if path is not None:
        text = await asyncio.to_thread(path.read_text, "utf-8")
        source = "local"
    else:
        text = await _fetch_upstream()
        source = "upstream"

    items = await asyncio.to_thread(parse_csv, text)
    years = [r["year"] for r in items]
    meta = {
        "rows": len(items),
        "countries": sum(1 for r in items if r["is_country"]),
        "aggregates": sum(1 for r in items if not r["is_country"]),
        "year_range": {"start": min(years), "end": max(years)} if years else None,
        "source": source,
        "attribution": ATTRIBUTION,
    }
    # meta.countries 与 aggregates 是按「行」计的，这里再给一个去重后的国家数更直观
    meta["countries_distinct"] = len({r["iso"] for r in items if r["is_country"]})
    _cache.update({"key": key, "items": items, "meta": meta})
    return items, dict(meta)
