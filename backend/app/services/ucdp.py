"""UCDP GED（乌普萨拉冲突数据计划 地理事件数据集）本地服务。

数据源：UCDP/UPPDP Georeferenced Event Dataset v24.1，
``https://ucdp.uu.se/downloads/ged/ged241-csv.zip``（约 29.9 MB zip，**免密钥**），
已登记为 ``local_data`` 的 ``ucdp-ged`` 数据集。zip 内为单个 CSV
``GEDEvent_v24_1.csv``（解压后约 255 MB / 349,733 行 / 48 列）。

**本地优先**：先用 ``local_data.local_file_or_none`` 找已下载的本地 zip，缺失时用
``local_data.ensure_dataset`` 下载到本地（复用其既有下载/重试/写 meta 逻辑，不自行实现），
下载失败且无本地文件时**抛异常**，绝不以空列表冒充「没有冲突数据」。
255 MB 的解析较慢，故经 ``asyncio.to_thread`` 且按文件的 (路径, mtime, size) 内存缓存。

必须如实告知用户的诚实口径，见 ``NOTE``。
"""

from __future__ import annotations

import asyncio
import csv
import io
import zipfile
from collections.abc import Iterable
from pathlib import Path

from app.services import local_data

DATASET_ID = "ucdp-ged"

ATTRIBUTION = "UCDP GED v24.1（乌普萨拉冲突数据计划）· 免费开放，引用 UCDP/UPPDP"

# type_of_violence 的三种 UCDP 口径
TYPE_ZH: dict[str, str] = {
    "1": "国家间/国内武装冲突",
    "2": "非国家武装冲突",
    "3": "针对平民的单方面暴力",
}

NOTE = (
    "UCDP GED v24.1 只收录**达到死亡阈值**的暴力事件：国家间/国内武装冲突（state-based）、"
    "非国家武装冲突（non-state）与针对平民的单方面暴力（one-sided）三类，"
    "UCDP 的定义均为**每年至少 25 例死亡**，低于阈值的事件不收录——故本库「事件数」"
    "不等于全部暴力事件数。死亡数为 **UCDP 估计**（best 为最佳估计，low/high 为区间下限/上限），"
    "**可能随数据集版本修订而变化**，不是官方登记的确切死亡人数。每条事件的坐标为发生地的"
    "**近似**位置，where_prec 数字越大精度越低（1 最精确，6 约为国家级别），并非精确到点。"
    "覆盖 **1989–2023** 年（v24.1）。summary 的 total_best_deaths 是同一 best 口径的求和，"
    "多数事件带有区间不确定性，不应被当作确切死亡总数。"
)

# 死亡字段统一按 int|None 清洗（空串/非数字 → None，不写 0；best=0 是合法值）
_DEATH_FIELDS = (
    "deaths_a", "deaths_b", "deaths_civilians", "deaths_unknown", "best", "high", "low",
)

_cache: dict = {"key": None, "items": None, "meta": None}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.update({"key": None, "items": None, "meta": None})


def _text(value: object) -> str:
    """字符串字段：去空白；字面 ``null`` 视为空串。缺失宁可留空，不造词。"""
    if value is None:
        return ""
    text = str(value).strip()
    return "" if text.lower() == "null" else text


def _num(value: object) -> float | None:
    """空串 / ``null`` / ``nan`` / 非数字 → ``None``；**不写 0**。"""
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
    """UCDP GED CSV 文本 → 每行一条事件记录。纯函数，无 IO。

    - ``year`` 无法解析的行跳过（``year`` 以**字符串**保留，如 ``"2017"``）；
    - ``type`` 为原 ``type_of_violence`` 字符串，``type_label`` 走 ``TYPE_ZH``（未知 → 其他）；
    - 死亡字段（含 best/high/low）为 ``int|None``：空串/非数字 → ``None``，**不写 0**；
    - ``lat``/``lon`` 空串 → ``None``（实测全有，仍兼容缺失）。
    """
    reader = csv.DictReader(io.StringIO(text))
    out: list[dict] = []
    for row in reader:
        year = _text(row.get("year"))
        if not year.isdigit():
            continue                       # 年份解析不出来的行直接跳过
        type_code = _text(row.get("type_of_violence"))
        record = {
            "id": _text(row.get("id")),
            "year": year,
            "type": type_code,
            "type_label": TYPE_ZH.get(type_code, "其他"),
            "conflict_name": _text(row.get("conflict_name")),
            "dyad_name": _text(row.get("dyad_name")),
            "side_a": _text(row.get("side_a")),
            "side_b": _text(row.get("side_b")),
            "country": _text(row.get("country")),
            "country_id": _text(row.get("country_id")),
            "region": _text(row.get("region")),
            "lat": _num(row.get("latitude")),
            "lon": _num(row.get("longitude")),
            "where_prec": _int(row.get("where_prec")),
            "date_start": _text(row.get("date_start")),
            "date_end": _text(row.get("date_end")),
            "event_clarity": _int(row.get("event_clarity")),
        }
        for field in _DEATH_FIELDS:
            record[field] = _int(row.get(field))
        out.append(record)
    return out


def read_zip_csv(data: bytes) -> str:
    """从 UCDP zip 字节中取出**第一个** ``.csv`` 成员的文本。

    zip 内实测只有 ``GEDEvent_v24_1.csv`` 一个 CSV；这里不写死文件名，
    取第一个 ``.csv`` 后缀成员，便于随版本升级（如 ged251）。
    """
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = [n for n in archive.namelist() if n.lower().endswith(".csv")]
        if not names:
            raise RuntimeError("UCDP zip 内未找到 CSV 成员")
        with archive.open(names[0]) as handle:
            wrapper = io.TextIOWrapper(handle, encoding="utf-8-sig", errors="replace", newline="")
            return wrapper.read()


def _parse_zip_bytes(data: bytes) -> list[dict]:
    return parse_csv(read_zip_csv(data))


def _sort_key(record: dict) -> tuple:
    """best 死亡降序（None 排最后）→ year 降序 → id。"""
    best = record.get("best")
    year = record.get("year") or ""
    return (
        0 if best is not None else 1,
        -(best if best is not None else 0),
        -(int(year) if year.isdigit() else 0),
        record.get("id") or "",
    )


def search(
    items: list[dict],
    *,
    country: str | None = None,
    year: str | int | None = None,
    type_: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict], int]:
    """过滤 + 排序 + 分页，返回 ``(当前页, 过滤后总数)``。

    - ``country``：对 ``country`` 做大小写不敏感的**子串**匹配（英文名，如 ``Syria``）；
    - ``year``：与 ``year`` **精确**匹配（归一成字符串比较）；
    - ``type_``：与 ``type`` 精确匹配（``"1"`` / ``"2"`` / ``"3"``）；
    - 排序：``best`` 降序（``None`` 排最后）→ ``year`` 降序 → ``id``。
    """
    needle = (country or "").strip().lower()
    year_key = "" if year is None else str(year).strip()
    type_key = (type_ or "").strip()

    rows = []
    for record in items:
        if needle and needle not in (record.get("country") or "").lower():
            continue
        if year_key and record.get("year") != year_key:
            continue
        if type_key and record.get("type") != type_key:
            continue
        rows.append(record)
    rows.sort(key=_sort_key)
    total = len(rows)
    page = rows[offset:offset + limit] if limit is not None else rows[offset:]
    return page, total


def _sum_or_none(values: Iterable[int]) -> int | None:
    collected = list(values)
    return sum(collected) if collected else None


def _by_type(items: list[dict]) -> list[dict]:
    """按 ``type`` 汇总事件数与 best 死亡之和（只对非 None 求和），事件数降序。"""
    buckets: dict[str, dict] = {}
    for record in items:
        code = record.get("type") or ""
        bucket = buckets.get(code)
        if bucket is None:
            bucket = {"type": code, "label": record.get("type_label") or "其他",
                      "events": 0, "deaths": None}
            buckets[code] = bucket
        bucket["events"] += 1
        best = record.get("best")
        if best is not None:
            bucket["deaths"] = (bucket["deaths"] or 0) + best
    return sorted(buckets.values(), key=lambda b: (-b["events"], b["type"]))


def _year_range(items: list[dict]) -> dict | None:
    years = [int(r["year"]) for r in items if (r.get("year") or "").isdigit()]
    return {"start": min(years), "end": max(years)} if years else None


def summary(items: list[dict]) -> dict:
    """全库聚合。

    ``total_best_deaths`` 只对**有 best 的事件**求和（None 跳过）；全库无 best 时为 ``None``。
    口径说明见 ``NOTE``——这是最佳估计之和，不是确切死亡总数。
    """
    deaths = _sum_or_none(r["best"] for r in items if r.get("best") is not None)
    countries = {r["country"] for r in items if r.get("country")}
    return {
        "total_events": len(items),
        "total_best_deaths": deaths,
        "year_range": _year_range(items),
        "countries": len(countries),
        "by_type": _by_type(items),
        "note": NOTE,
    }


def facets(items: list[dict]) -> dict:
    """分面：国家（按事件数降序）、类型（按事件数降序）、年份区间。

    ``country`` 用英文名；``country_id`` 取该国家任一事件的 id（UCDP 国家码）。
    """
    countries: dict[str, dict] = {}
    for record in items:
        name = record.get("country") or ""
        bucket = countries.get(name)
        if bucket is None:
            bucket = {"country": name, "country_id": record.get("country_id") or "",
                      "events": 0}
            countries[name] = bucket
        elif not bucket["country_id"]:
            bucket["country_id"] = record.get("country_id") or ""
        bucket["events"] += 1
    country_list = sorted(countries.values(), key=lambda c: (-c["events"], c["country"]))
    return {
        "countries": country_list,
        "types": _by_type(items),
        "year_range": _year_range(items),
    }


def _local_zip_path() -> Path | None:
    try:
        return local_data.local_file_or_none(DATASET_ID)
    except (KeyError, ValueError, OSError):
        return None


async def load() -> tuple[list[dict], dict]:
    """取事件列表与 meta。**本地优先**，解析走线程且按文件标识缓存。

    本地缺失时用 ``local_data.ensure_dataset`` 下载到本地（复用其既有下载逻辑）；
    下载失败且无本地文件时抛异常，不以空列表伪装成「没有冲突数据」。
    """
    path = _local_zip_path()
    source = "local"
    if path is not None:
        try:
            stat = path.stat()
        except OSError:
            path = None
    if path is None:
        path = await local_data.ensure_dataset(DATASET_ID)   # 失败会抛异常
        source = "upstream"
        stat = path.stat()

    key = ("local", str(path), stat.st_mtime_ns, stat.st_size)
    if _cache["key"] == key and _cache["items"] is not None:
        return _cache["items"], dict(_cache["meta"])

    data = await asyncio.to_thread(path.read_bytes)
    items = await asyncio.to_thread(_parse_zip_bytes, data)
    countries = {r["country"] for r in items if r.get("country")}
    meta = {
        "rows": len(items),
        "countries": len(countries),
        "year_range": _year_range(items),
        "source": source,
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache.update({"key": key, "items": items, "meta": meta})
    return items, dict(meta)
