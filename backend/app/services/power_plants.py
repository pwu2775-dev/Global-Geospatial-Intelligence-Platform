"""WRI 全球电厂清单服务——能源面板的**真实设施**数据。

数据源：World Resources Institute *Global Power Plant Database*（CC BY 4.0，免密钥）。
``global_power_plant_database.csv`` 约 11.4 MB / 约 3.5 万行，本地优先（见 local_data 的
``wri-power-plants`` 条目）。

必须原样告知用户的诚实口径：

1. **这是快照库，不是实时。** 每座电厂有 ``year_of_capacity_data``（约 2013–2021 不等，
   少数更早或缺失）——装机数据截至该字段所示年份，不代表当前。
2. **缺失就是缺失。** 上游空串 / ``"null"`` / 非数字 → ``None``，**绝不写 0**（0 是合法值）。
   注意上游 ``country`` 列是 ISO 3166-1 **alpha-3** 三字母码（如 ``CHN``）。
3. **无坐标不许落图。** ``lat``/``lon`` 缺失的行照常返回，但界面须标「无坐标」，绝不回落 (0,0)。
"""

from __future__ import annotations

import asyncio
import csv
import io
from pathlib import Path

import httpx

from app.services import local_data

DATASET_ID = "wri-power-plants"
SOURCE_URL = (
    "https://raw.githubusercontent.com/wri/global-power-plant-database/master/"
    "output_database/global_power_plant_database.csv"
)
ATTRIBUTION = "World Resources Institute Global Power Plant Database · CC BY 4.0"

FUELS = ("Coal", "Gas", "Oil", "Hydro", "Nuclear", "Wind", "Solar", "Biomass", "Waste",
         "Geothermal", "Cogeneration", "Other")
FUEL_ZH = {"Coal": "煤炭", "Gas": "天然气", "Oil": "石油", "Hydro": "水电", "Nuclear": "核能",
           "Wind": "风电", "Solar": "太阳能", "Biomass": "生物质", "Waste": "垃圾发电",
           "Geothermal": "地热", "Cogeneration": "热电联产", "Other": "其他"}

_OTHER_FUEL_FIELDS = ("other_fuel1", "other_fuel2", "other_fuel3")
# estimated_generation_gwh 从 2017 起回调到 2013
_EST_FIELDS = ("estimated_generation_gwh_2017", "estimated_generation_gwh_2016",
               "estimated_generation_gwh_2015", "estimated_generation_gwh_2014",
               "estimated_generation_gwh_2013")

_cache: dict = {"key": None, "items": None, "meta": None}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.update({"key": None, "items": None, "meta": None})


def _num(value: object) -> float | None:
    """空串 / ``"null"`` / 非数字 → ``None``；**绝不写 0**。"""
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


def _text(value: object) -> str:
    """字符串字段：去空白；字面 ``null`` 视为空串。缺失宁可留空，不造词。"""
    if value is None:
        return ""
    text = str(value).strip()
    return "" if text.lower() == "null" else text


def parse_csv(text: str) -> list[dict]:
    """WRI 电厂 CSV → 每行一条电厂记录。纯函数，无 IO。"""
    reader = csv.DictReader(io.StringIO(text))
    out: list[dict] = []
    for row in reader:
        estimated = None
        for field in _EST_FIELDS:
            estimated = _num(row.get(field))
            if estimated is not None:
                break
        other_fuels = []
        for field in _OTHER_FUEL_FIELDS:
            value = _text(row.get(field))
            if value:
                other_fuels.append(value)
        out.append({
            "country": _text(row.get("country")).upper(),
            "country_long": _text(row.get("country_long")),
            "name": _text(row.get("name")),
            "capacity_mw": _num(row.get("capacity_mw")),
            "lat": _num(row.get("latitude")),
            "lon": _num(row.get("longitude")),
            "primary_fuel": _text(row.get("primary_fuel")),
            "other_fuels": other_fuels,
            "commissioning_year": _int(row.get("commissioning_year")),
            "owner": _text(row.get("owner")),
            "year_of_capacity_data": _int(row.get("year_of_capacity_data")),
            "estimated_generation_gwh": estimated,
        })
    return out


def _sum_or_none(values: list[float]) -> float | None:
    return sum(values) if values else None


def fuel_facets(items: list[dict]) -> list[dict]:
    """按 ``primary_fuel`` 聚合（空燃料归 ``Other``），按电厂数降序。"""
    capacities: dict[str, list[float]] = {}
    plants: dict[str, int] = {}
    for row in items:
        fuel = row.get("primary_fuel") or "Other"
        plants[fuel] = plants.get(fuel, 0) + 1
        if row.get("capacity_mw") is not None:
            capacities.setdefault(fuel, []).append(row["capacity_mw"])
    out = [{"fuel": fuel, "label": FUEL_ZH.get(fuel, fuel), "plants": count,
            "capacity_mw": _sum_or_none(capacities.get(fuel, []))}
           for fuel, count in plants.items()]
    out.sort(key=lambda facet: facet["plants"], reverse=True)
    return out


def countries(items: list[dict]) -> list[dict]:
    """按 ``country`` 码聚合（空国归 ``??``/未知），按装机容量降序（无容量排最后）。"""
    buckets: dict[str, dict] = {}
    for row in items:
        code = row.get("country") or "??"
        bucket = buckets.get(code)
        if bucket is None:
            name = row.get("country_long") or ("未知" if code == "??" else code)
            bucket = {"code": code, "country": name, "plants": 0, "capacities": []}
            buckets[code] = bucket
        elif not bucket["country"] and row.get("country_long"):
            bucket["country"] = row["country_long"]
        bucket["plants"] += 1
        if row.get("capacity_mw") is not None:
            bucket["capacities"].append(row["capacity_mw"])
    out = [{"code": b["code"], "country": b["country"], "plants": b["plants"],
            "capacity_mw": _sum_or_none(b["capacities"])} for b in buckets.values()]
    out.sort(key=lambda item: item["capacity_mw"] if item["capacity_mw"] is not None else -1.0,
             reverse=True)
    return out


def browse(items: list[dict], *, country: str | None = None, fuel: str | None = None,
           min_capacity: float | None = None, q: str | None = None,
           limit: int = 50, offset: int = 0) -> tuple[list[dict], int]:
    """过滤 + 排序 + 分页。

    - ``country``：匹配码或国名（大小写不敏感的**前缀/子串**）；
    - ``fuel``：严格等于 ``primary_fuel``；
    - ``min_capacity``：``capacity_mw >= x``（``None`` 自然被排除）；
    - ``q``：``name`` 子串，大小写不敏感。

    排序 ``capacity_mw`` 降序（``None`` 排最后），再 ``name`` 升序。返回 ``(page, total)``。
    """
    selected = items
    if country:
        needle = country.strip().lower()
        selected = [r for r in selected
                    if needle in (r.get("country") or "").lower()
                    or needle in (r.get("country_long") or "").lower()]
    if fuel:
        selected = [r for r in selected if r.get("primary_fuel") == fuel]
    if min_capacity is not None:
        selected = [r for r in selected
                    if r.get("capacity_mw") is not None and r["capacity_mw"] >= min_capacity]
    if q:
        needle = q.strip().lower()
        selected = [r for r in selected if needle in (r.get("name") or "").lower()]
    selected = sorted(selected, key=lambda r: (
        0 if r.get("capacity_mw") is not None else 1,
        -(r["capacity_mw"] if r.get("capacity_mw") is not None else 0.0),
        (r.get("name") or "").lower(),
    ))
    total = len(selected)
    page = selected[offset:offset + limit] if limit is not None else selected[offset:]
    return page, total


def stats(items: list[dict]) -> dict:
    """概览统计。缺失即 ``None``（如全库无容量/无年份），不写 0。"""
    capacities = [r["capacity_mw"] for r in items if r.get("capacity_mw") is not None]
    years = [r["year_of_capacity_data"] for r in items
             if r.get("year_of_capacity_data") is not None]
    with_coords = sum(1 for r in items
                      if r.get("lat") is not None and r.get("lon") is not None)
    codes = {r["country"] for r in items if r.get("country")}
    return {
        "rows": len(items),
        "countries": len(codes),
        "total_capacity_mw": _sum_or_none(capacities),
        "with_coords": with_coords,
        "year_range": {"min": min(years), "max": max(years)} if years else None,
    }


async def _fetch_upstream() -> str:
    """GET 上游 CSV 原文；失败抛异常。"""
    async with httpx.AsyncClient(timeout=180, follow_redirects=True) as client:
        response = await client.get(SOURCE_URL, headers={"User-Agent": "GGIP/1.0"})
        response.raise_for_status()
        return response.text


def _local_fingerprint(path: Path) -> tuple:
    stat = path.stat()
    return ("local", str(path), stat.st_mtime_ns, stat.st_size)


async def load() -> tuple[list[dict], dict]:
    """取电厂记录与 meta。**本地优先**，11.4 MB CSV 的解析走线程且只做一次。"""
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
    meta = {"rows": len(items), "source": source, "attribution": ATTRIBUTION}
    _cache.update({"key": key, "items": items, "meta": meta})
    return items, dict(meta)
