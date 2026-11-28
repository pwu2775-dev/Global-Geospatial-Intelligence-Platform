"""UNDP HDR local time series; HDI measures development, not civil liberties."""
from __future__ import annotations

import asyncio
import csv
import io
import math
import re

from app.services import local_data

DATASET_ID = "undp-hdi"
SOURCE_URL = "https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv"
OLD_SOURCE_URL = "https://hdr.undp.org/sites/default/files/2023-24_HDR/HDR23-24_Composite_indices_complete_time_series.csv"
ATTRIBUTION = "UNDP Human Development Reports · 引用 UN Development Programme"
NOTE = (
    "HDI 是健康、教育、生活水平三项的综合指数，不是民权/自由/治理评分；"
    "不把 HDI 或人均 GNI 解释为自由程度。IHDI 从 2010 年起有值；缺失年份不代表 0。"
    "HDI/IHDI 为 0–1，分量各有单位；不生成总人权分或项目自创总发展分。"
    "历史数据可能随报告修订，应在同一报告版本内比较。全球值仅采用 UNDP 官方汇总。"
)
INDICATORS = {
    "hdi": ("hdi", "人类发展指数 HDI", "指数(0–1)"),
    "ihdi": ("ihdi", "不平等调整后 HDI（IHDI）", "指数(0–1)"),
    "gnipc": ("gnipc", "人均 GNI", "2021 PPP 美元"),
    "le": ("le", "出生时预期寿命", "岁"),
    "eys": ("eys", "预期受教育年限", "年"),
    "mys": ("mys", "平均受教育年限", "年"),
}
YEAR_MIN = 1990
YEAR_MAX = 2023
_cache: dict = {"key": None, "rows": None, "task": None}


class DatasetError(RuntimeError):
    """Invalid upstream content, distinct from invalid user input."""


class ParsedRows(dict):
    metadata: dict


def reset_cache() -> None:
    _cache.update(key=None, rows=None, task=None)


def _num(value: object) -> float | None:
    if value is None or str(value).strip().lower() in ("", "null", "none", "-", "..", "na", "n/a"):
        return None
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        raise DatasetError(f"非数字数据：{value!r}") from None
    if not math.isfinite(number):
        raise DatasetError("非有限数值")
    return number


def parse_csv(text: str) -> dict[str, dict]:
    """UNDP CSV → 国家记录。坏行抛出的 csv.Error（继承 Exception，不是 ValueError）
    统一转成 DatasetError，让 API 层按「数据集不可用」降级而非 500（审查报告 2.25）。"""
    try:
        return _parse_csv(text)
    except csv.Error as exc:
        raise DatasetError(f"UNDP CSV 解析失败：{exc}") from exc


def _parse_csv(text: str) -> dict[str, dict]:
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    fields = reader.fieldnames or []
    if len(fields) != len(set(fields)) or not {"iso3", "country"}.issubset(fields):
        raise DatasetError("UNDP CSV 缺少必要表头或含重复列")
    columns = {i: {int(f.rsplit("_", 1)[1]): f for f in fields
                   if re.fullmatch(rf"{i}_\d{{4}}", f)} for i in INDICATORS}
    years = sorted({y for cols in columns.values() for y in cols})
    if not columns["hdi"] or not years or years[0] < YEAR_MIN or years[-1] > 2100:
        raise DatasetError("UNDP CSV 缺少有效 HDI 年份")
    ranks = {int(f.rsplit("_", 1)[1]): f for f in fields if re.fullmatch(r"hdi_rank_\d{4}", f)}
    rank_year = max(ranks) if ranks else None
    out = ParsedRows()
    for row in reader:
        if None in row or any(v is None for v in row.values()):
            raise DatasetError("UNDP CSV 行列数不匹配")
        code = row["iso3"].strip().upper()
        country = row["country"].strip()
        if not code and not country:
            continue
        if not code or not country:
            raise DatasetError("UNDP CSV 国家码或国家名为空")
        # Official aggregate identifiers are not ISO countries.
        aggregate = "." in code
        if code in ("ZZK.WORLD", "WLD") and country.casefold() == "world":
            code = "WLD"
            aggregate = True
        if code in out:
            raise DatasetError(f"UNDP CSV 重复国家：{code}")
        if not aggregate and not re.fullmatch(r"[A-Z]{3}", code):
            raise DatasetError(f"无效国家码：{code}")
        series = {}
        for indicator, cols in columns.items():
            values = dict.fromkeys(range(years[0], years[-1] + 1))
            for year, field in cols.items():
                value = _num(row[field])
                if value is not None and (value < 0 or (indicator in ("hdi", "ihdi") and value > 1)):
                    raise DatasetError(f"{code} {field} 超出有效范围")
                values[year] = value
            series[indicator] = values
        rank = _num(row.get(ranks.get(rank_year, "")))
        if rank is not None and (rank < 1 or int(rank) != rank):
            raise DatasetError("无效 HDI 排名")
        out[code] = {"country": country, "hdicode": row.get("hdicode", "").strip(),
                     "region": row.get("region", "").strip(), "rank": int(rank) if rank is not None else None,
                     "rankYear": rank_year, "hdi_rank_2022": _num(row.get("hdi_rank_2022")),
                     "aggregate": aggregate, "series": series}
    if not out or not any(not r["aggregate"] for r in out.values()):
        raise DatasetError("UNDP CSV 没有国家记录")
    latest = max(columns["hdi"])
    version = "2025 HDR" if latest == 2023 else "2023-24 HDR" if latest == 2022 else f"HDR 数据截至 {latest}"
    out.metadata = {"id": DATASET_ID, "version": version, "minYear": years[0], "maxYear": years[-1],
                    "countryCount": sum(not r["aggregate"] for r in out.values()), "hasWorld": "WLD" in out,
                    "columns": {i: sorted(cols) for i, cols in columns.items()},
                    "source_url": SOURCE_URL if latest == 2023 else OLD_SOURCE_URL if latest == 2022 else None,
                    "pppYear": 2021 if latest == 2023 else 2017 if latest == 2022 else None}
    return out


def decode_csv(data: bytes) -> str:
    try:
        return data.decode('utf-8-sig')
    except UnicodeDecodeError:
        try:
            return data.decode('cp1252')
        except UnicodeDecodeError:
            raise DatasetError('UNDP CSV 编码无效') from None


async def _load() -> dict[str, dict]:
    async def read():
        path = local_data.local_file_or_none(DATASET_ID)
        if path is None:
            path = await local_data.ensure_dataset(DATASET_ID)
        st = path.stat()
        key = (str(path), st.st_mtime_ns, st.st_size)
        if _cache["rows"] is not None and _cache["key"] == key:
            return _cache["rows"]
        rows = await asyncio.to_thread(lambda: parse_csv(decode_csv(path.read_bytes())))
        rows.metadata["local_path"] = str(path)
        meta = local_data.read_meta(DATASET_ID) or {}
        # Do not claim a registry's newer URL for a still-old local file.
        if meta.get("source_url") == rows.metadata["source_url"]:
            rows.metadata["fetched_at"] = meta.get("fetched_at")
            rows.metadata["sha256"] = meta.get("sha256")
        _cache.update(key=key, rows=rows)
        return rows

    task = _cache.get("task")
    if task is None or task.done():
        task = asyncio.create_task(read())
        _cache["task"] = task
    return await asyncio.wait_for(asyncio.shield(task), timeout=30)


def _metadata(rows):
    return rows.metadata


def _provenance(rows):
    meta = _metadata(rows)
    return {"source": "UNDP Human Development Reports", "source_url": meta["source_url"],
            "dataset_version": meta["version"], "dataset": {k: v for k, v in meta.items() if k != "columns"},
            "attribution": ATTRIBUTION, "note": NOTE}


def _indicator(indicator, rows):
    if indicator not in INDICATORS:
        raise ValueError(f"未知指数 {indicator!r}；可用：{', '.join(INDICATORS)}")
    _, label, unit = INDICATORS[indicator]
    if indicator == "gnipc":
        ppp = _metadata(rows)["pppYear"]
        unit = f"{ppp} PPP 美元" if ppp else "PPP 美元（基准年未确认）"
    return {"indicator": indicator, "label": label, "unit": unit}


def _country(iso3, rows):
    code = (iso3 or "").strip().upper()
    if not re.fullmatch(r"[A-Z]{3}", code):
        raise ValueError("iso3 必须是三位字母国家码（全球为 WLD）")
    if code not in rows or (rows[code]["aggregate"] and code != "WLD"):
        raise KeyError(f"该数据集没有国家或全球汇总 {code}")
    return code, rows[code]


def _year(year, rows):
    if str(year) == "latest":
        return None
    if not re.fullmatch(r"\d{4}", str(year)):
        raise ValueError("year 必须是四位年份或 'latest'")
    period = int(year)
    meta = _metadata(rows)
    if not meta["minYear"] <= period <= meta["maxYear"]:
        raise ValueError(f"年份超出数据集范围：{meta['minYear']}–{meta['maxYear']}")
    return period


async def countries() -> dict:
    rows = await _load()
    records = [{"iso3": code, **{k: v for k, v in rec.items() if k not in ("series", "aggregate")}}
               for code, rec in rows.items() if not rec["aggregate"]]
    records.sort(key=lambda r: (r["rank"] if r["rank"] is not None else 10**9, r["iso3"]))
    return {"countries": records, "count": len(records), **_provenance(rows)}


async def catalog() -> dict:
    rows = await _load()
    indicators = []
    for indicator in INDICATORS:
        years = _metadata(rows)["columns"][indicator]
        coverage = {str(y): sum(not r["aggregate"] and r["series"][indicator][y] is not None
                                for r in rows.values()) for y in years}
        available = [y for y in years if coverage[str(y)]]
        indicators.append({"id": indicator, **_indicator(indicator, rows), "years": years,
                           "minYear": min(years) if years else None, "maxYear": max(years) if years else None,
                           "latestYear": max(available) if available else None, "coverage": coverage,
                           "countryCount": max(coverage.values(), default=0)})
    return {"indicators": indicators, **_provenance(rows)}


async def series(iso3: str, indicator: str = "hdi", start: int = YEAR_MIN, end: int | None = None) -> dict:
    rows = await _load()
    info = _indicator(indicator, rows)
    code, rec = _country(iso3, rows)
    end = _metadata(rows)["maxYear"] if end is None else end
    _year(start, rows)
    _year(end, rows)
    if start > end:
        raise ValueError(f"年份范围越界：{start}–{end}")
    return {"iso3": code, "country": rec["country"], **info,
            "time": [str(y) for y in range(start, end + 1)],
            "values": [rec["series"][indicator].get(y) for y in range(start, end + 1)], **_provenance(rows)}


async def snapshot(iso3: str, year: int | str = "latest", indicator: str = "hdi") -> dict:
    rows = await _load()
    info = _indicator(indicator, rows)
    code, rec = _country(iso3, rows)
    period = _year(year, rows)
    values = rec["series"][indicator]
    if period is None:
        period = max((y for y, v in values.items() if v is not None), default=None)
    value = values.get(period)
    return {"iso3": code, "country": rec["country"], **info, "period": str(period) if period is not None else None,
            "value": value, "status": "ok" if value is not None else "missing", "hdicode": rec["hdicode"],
            "region": rec["region"], **_provenance(rows)}


async def compare(countries: str | list[str], indicator: str = "hdi", year: int | str = "latest") -> dict:
    codes = countries.split(",") if isinstance(countries, str) else countries
    codes = [c.strip().upper() for c in codes]
    if not 2 <= len(codes) <= 5 or len(set(codes)) != len(codes):
        raise ValueError("请选择 2–5 个不重复的国家")
    rows = await _load()
    info = _indicator(indicator, rows)
    records = [_country(c, rows) for c in codes]
    if any(c == "WLD" for c in codes):
        raise ValueError("国家对比请选择国家；全球汇总可单独查询")
    period = _year(year, rows)
    if period is None:
        common = set.intersection(*(set(y for y, v in rec["series"][indicator].items() if v is not None)
                                   for _, rec in records))
        period = max(common, default=None)
    items = [{"iso3": c, "country": rec["country"], "value": rec["series"][indicator].get(period),
              "status": "ok" if rec["series"][indicator].get(period) is not None else "missing"}
             for c, rec in records]
    return {**info, "period": str(period) if period is not None else None, "items": items,
            "status": "ok" if all(item["status"] == "ok" for item in items) else "missing", **_provenance(rows)}
