"""EUROCONTROL 欧洲机场每日运行量（Aviation Intelligence Portal 年度 CSV）。

数据源：EUROCONTROL（欧洲航空安全组织）Aviation Intelligence Portal，公开逐年 CSV，
下载地址 `https://www.eurocontrol.int/performance/data/download/csv/airport_traffic_<YYYY>.csv`，
**无需任何密钥**。可用年份 2016–2026，单文件 5–8 MB、十万行量级；最新年度通常只到当年 8 月底。

每一行是「某机场某天」的起飞/到达/合计航班数。总量列 `FLT_DEP_1/FLT_ARR_1/FLT_TOT_1`
覆盖全部机场；IFR 口径列 `FLT_DEP_IFR_2/FLT_ARR_IFR_2/FLT_TOT_IFR_2` **仅部分机场提供**：
2026 文件里 377 座机场中只有 95 座给出 IFR 口径，其余只有总量。上游用空字符串表示「未提供该口径」，
解析时必须还原成 `None`，绝不能当成 0；统计与界面要如实区分「没有数据」与「当天真的为零」，
也不得对全部机场宣称有 IFR 口径。

优先读本地：若该年份的数据集已由面板下载到本地（`local_data.local_file_or_none` 命中），直接读盘；
否则实时走上游。重复调用按「年份 + 文件指纹」（本地 mtime/size 或 upstream）在内存缓存，
避免每次重解析 8 MB。上游不可达且本地缺失时抛异常，不返回空列表冒充「欧洲没有航班数据」。
"""

from __future__ import annotations

import asyncio
import csv
import io
import time
from pathlib import Path

import httpx

from app.services import local_data

CSV_BASE = "https://www.eurocontrol.int/performance/data/download/csv"
DATASET = "airport_traffic"
MIN_YEAR, MAX_YEAR = 2016, 2026

_UA = "GGIP/1.0"
_IFR_NOTE = "IFR 口径仅 {with_ifr} / {total} 座机场提供，其余机场上游只有总量"
# 实测发现的第二件事，比"部分机场没有 IFR"更容易被误读，必须一并下发：
# 两个序列不是子集关系，不能拿 IFR 去和总量比大小、算占比。
_IFR_BASIS_NOTE = (
    "IFR 字段与总量**不是同一计量口径，不构成子集关系**：实测 2026 年 21,624 行给出 IFR，"
    "其中 3,007 行（13.9%，涉及 83 座机场）IFR 反而大于总量。"
    "因此不要把 IFR 当作总量的占比、分子或差额来展示与计算。"
)

# 年份 → (指纹, rows, meta)。指纹为 (来源, 路径/mtime/size) 或 ("upstream", 年份)；
# 文件被重新下载/替换后自动失效。
_cache: dict[int, tuple[tuple, list[dict], dict]] = {}


def csv_url(year: int) -> str:
    if not (MIN_YEAR <= year <= MAX_YEAR):
        raise ValueError(f"年份 {year} 超出 EUROCONTROL 机场数据范围 {MIN_YEAR}–{MAX_YEAR}")
    return f"{CSV_BASE}/{DATASET}_{year}.csv"


def available_years() -> list[int]:
    """可用年份，降序（最新在前）。"""
    return list(range(MAX_YEAR, MIN_YEAR - 1, -1))


def local_dataset_id(year: int) -> str:
    return f"eurocontrol-airport-traffic-{year}"


def _to_int(value: object) -> int | None:
    """数值列转 int：空串 / 缺失 / 非数字一律 None（空 IFR 不能变成 0）。"""
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        return int(text)
    except ValueError:
        return None


def parse_csv(text: str) -> list[dict]:
    rows: list[dict] = []
    for raw in csv.DictReader(io.StringIO(text)):
        date = (raw.get("FLT_DATE") or "").strip()
        icao = (raw.get("APT_ICAO") or "").strip()
        if not date or not icao:
            continue
        rows.append({
            "date": date,
            "year": _to_int(raw.get("YEAR")),
            "month": _to_int(raw.get("MONTH_NUM")),
            "icao": icao,
            "airport": (raw.get("APT_NAME") or "").strip(),
            "state": (raw.get("STATE_NAME") or "").strip(),
            "dep": _to_int(raw.get("FLT_DEP_1")),
            "arr": _to_int(raw.get("FLT_ARR_1")),
            "total": _to_int(raw.get("FLT_TOT_1")),
            "ifr_dep": _to_int(raw.get("FLT_DEP_IFR_2")),
            "ifr_arr": _to_int(raw.get("FLT_ARR_IFR_2")),
            "ifr_total": _to_int(raw.get("FLT_TOT_IFR_2")),
        })
    return rows


def _sum_opt(values) -> int:
    """只累加非 None 的值；真正的 0 计入但不改变和。"""
    return sum(v for v in values if v is not None)


def summarize(rows, *, start=None, end=None, top=20) -> dict:
    selected = [r for r in rows
                if (start is None or r["date"] >= start) and (end is None or r["date"] <= end)]
    if not selected:
        return {
            "rows": 0,
            "range": None,
            "days": 0,
            "airports_total": 0,
            "airports_with_ifr": 0,
            "ifr_note": _IFR_NOTE.format(with_ifr=0, total=0),
            "totals": {"dep": 0, "arr": 0, "total": 0},
            "daily": [],
            "airports": [],
        }

    by_date: dict[str, list[dict]] = {}
    by_icao: dict[str, list[dict]] = {}
    for r in selected:
        by_date.setdefault(r["date"], []).append(r)
        by_icao.setdefault(r["icao"], []).append(r)

    daily = [
        {"date": date,
         "dep": _sum_opt(r["dep"] for r in group),
         "arr": _sum_opt(r["arr"] for r in group),
         "total": _sum_opt(r["total"] for r in group)}
        for date, group in sorted(by_date.items())
    ]

    airports = []
    for icao, group in by_icao.items():
        ifr_values = [r["ifr_total"] for r in group if r["ifr_total"] is not None]
        first = group[0]
        airports.append({
            "icao": icao,
            "airport": first["airport"],
            "state": first["state"],
            "dep": _sum_opt(r["dep"] for r in group),
            "arr": _sum_opt(r["arr"] for r in group),
            "total": _sum_opt(r["total"] for r in group),
            "ifr_total": sum(ifr_values) if ifr_values else None,
            "days": len({r["date"] for r in group}),
        })
    airports.sort(key=lambda a: (-a["total"], a["icao"]))

    dates = sorted(by_date)
    airports_with_ifr = sum(1 for group in by_icao.values()
                            if any(r["ifr_total"] is not None for r in group))
    airports_total = len(by_icao)
    return {
        "rows": len(selected),
        "range": {"start": dates[0], "end": dates[-1]},
        "days": len(dates),
        "airports_total": airports_total,
        "airports_with_ifr": airports_with_ifr,
        "ifr_note": _IFR_NOTE.format(with_ifr=airports_with_ifr, total=airports_total),
        "ifr_basis_note": _IFR_BASIS_NOTE,
        "totals": {"dep": _sum_opt(r["dep"] for r in selected),
                   "arr": _sum_opt(r["arr"] for r in selected),
                   "total": _sum_opt(r["total"] for r in selected)},
        "daily": daily,
        "airports": airports[:top],
    }


# 上游当年 CSV 是逐日/逐月追加的：缓存指纹按 6 小时时间片轮换，否则首次拉取的
# 快照会一直命中到进程重启（审查报告 2.17）
_UPSTREAM_FINGERPRINT_TTL = 6 * 3600


def _meta(year: int, source: str, rows: list[dict]) -> dict:
    dates = [r["date"] for r in rows]
    return {
        "year": year,
        "source": source,
        "rows": len(rows),
        "airports": len({r["icao"] for r in rows}),
        "airports_with_ifr": len({r["icao"] for r in rows if r["ifr_total"] is not None}),
        "range": {"start": min(dates), "end": max(dates)} if dates else None,
    }


def _local_fingerprint(path: Path) -> tuple:
    st = path.stat()
    return ("local", str(path), st.st_mtime_ns, st.st_size)


async def _download(year: int) -> str:
    url = csv_url(year)
    try:
        async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
            response = await client.get(url, headers={"User-Agent": _UA})
            response.raise_for_status()
            return response.text
    except (httpx.HTTPError, OSError) as exc:
        raise RuntimeError(
            f"EUROCONTROL {year} 年 CSV 下载失败: {local_data.err_text(exc)}"
        ) from exc


async def load_year(year: int) -> tuple[list[dict], dict]:
    """取某年份的全部记录与元信息：优先读本地副本，缺失才走上游；失败抛异常。"""
    try:
        path = local_data.local_file_or_none(local_dataset_id(year))
    except KeyError:
        # 只有 2025/2026 登记进了注册表；其余年份没有本地副本，直接走上游。
        path = None

    hit = _cache.get(year)
    if path is not None:
        try:
            fingerprint: tuple | None = _local_fingerprint(path)
        except OSError:
            fingerprint = None
        if fingerprint is not None and hit is not None and hit[0] == fingerprint:
            return hit[1], hit[2]
        text = await asyncio.to_thread(path.read_text, encoding="utf-8")
        source = "local"
    else:
        fingerprint = ("upstream", year, int(time.time() // _UPSTREAM_FINGERPRINT_TTL))
        if hit is not None and hit[0] == fingerprint:
            return hit[1], hit[2]
        text = await _download(year)
        source = "upstream"

    rows = parse_csv(text)
    meta = _meta(year, source, rows)
    if fingerprint is not None:
        _cache[year] = (fingerprint, rows, meta)
    return rows, meta


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()
