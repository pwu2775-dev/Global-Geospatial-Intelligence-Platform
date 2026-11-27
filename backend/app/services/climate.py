"""全球气候指标聚合：温室气体、气温、海冰、海洋热含量、排放与城市空气质量。

契约见 docs/global-climate-and-typhoon-history-design.md C 节。
- 数据文件经 `local_data.ensure_dataset` 取得本地路径再读盘解析；解析函数全部是纯函数(接受文本)。
- 任一指标失败只让该指标 available:false，概览整体仍可返回。
- 不编造数据：缺测保持 None，海平面上升固定列入 gaps。
"""

from __future__ import annotations

import asyncio
import csv
import io
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import httpx

from app.services import local_data

SPARK_MAX = 60
SLOTS = 366  # daily_by_year 的槽位数：按“月-日”对齐，含 2 月 29 日

GAPS = [{"id": "sea_level", "name": "全球平均海平面上升",
         "reason": "尚未找到可直接读取的可靠公开数据文件，暂不提供",
         "reason_id": "seaLevelUnavailable"}]

_NOAA_NOTE_IDS = {
    "使用去季节化 trend 列(已剔除季节循环，便于看长期变化)": "noaaTrend",
    "文件无去季节化列，使用月均 average 列(含季节循环)": "noaaAverage",
}

# 每个指标的静态元数据
META: dict[str, dict[str, Any]] = {
    "co2": {"name_zh": "大气 CO₂ 浓度", "unit": "ppm", "group": "ghg", "dataset": "co2", "kind": "monthly"},
    "ch4": {"name_zh": "大气 CH₄ 浓度", "unit": "ppb", "group": "ghg", "dataset": "ch4", "kind": "monthly"},
    "n2o": {"name_zh": "大气 N₂O 浓度", "unit": "ppb", "group": "ghg", "dataset": "n2o", "kind": "monthly"},
    "gistemp": {"name_zh": "全球地表温度距平", "unit": "℃", "group": "temperature", "dataset": "gistemp", "kind": "annual"},
    "era5_t2": {"name_zh": "全球日均 2 米气温", "unit": "℃", "group": "temperature", "dataset": "era5_t2", "kind": "daily_by_year"},
    "oisst": {"name_zh": "全球日均海表温度", "unit": "℃", "group": "ocean", "dataset": "oisst", "kind": "daily_by_year"},
    "seaice": {"name_zh": "北极海冰范围", "unit": "百万 km²", "group": "cryosphere", "dataset": "seaice", "kind": "daily_by_year"},
    "ocean_heat": {"name_zh": "海洋热含量距平", "unit": "距平(源站原始单位)", "group": "ocean", "dataset": "ocean_heat", "kind": "annual"},
    "owid_emissions": {"name_zh": "全球 CO₂ 排放量", "unit": "Mt CO₂", "group": "emissions", "dataset": "owid_co2", "kind": "annual"},
}
INDICATOR_IDS = list(META)


# ---------------------------------------------------------------- 通用工具

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def is_leap(year: int) -> bool:
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)


# 闰年月天数表，用于“月-日 -> 0..365 槽位”，2 月 29 日固定占槽位 59
_MONTH_DAYS_LEAP = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
_MONTH_START = [sum(_MONTH_DAYS_LEAP[:i]) for i in range(12)]


def slot_of(month: int, day: int) -> int:
    """月-日 → 闰年口径的 0 基槽位(1 月 1 日=0，2 月 29 日=59，12 月 31 日=365)。"""
    return _MONTH_START[month - 1] + day - 1


def slot_label(slot: int) -> tuple[int, int]:
    """槽位 → (月, 日)。"""
    for m in range(11, -1, -1):
        if slot >= _MONTH_START[m]:
            return m + 1, slot - _MONTH_START[m] + 1
    return 1, 1


def _to_float(text: Any) -> float | None:
    try:
        v = float(str(text).strip())
    except (TypeError, ValueError):
        return None
    return v if v == v else None


def downsample(values: list[float], limit: int = SPARK_MAX) -> list[float]:
    """均匀抽稀到不超过 limit 个点，并保证保留最后一个点。"""
    if len(values) <= limit:
        return list(values)
    step = (len(values) - 1) / (limit - 1)
    out = [values[round(i * step)] for i in range(limit)]
    out[-1] = values[-1]
    return out


def linear_fit(xs: list[float], ys: list[float]) -> tuple[float, float, float]:
    """最小二乘：返回 (斜率, 截距, R²)；仅供后端内部/测试，前端另有同口径实现。"""
    n = len(xs)
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
    slope = sxy / sxx
    syy = sum((y - my) ** 2 for y in ys)
    r2 = (sxy * sxy) / (sxx * syy) if syy else 1.0
    return slope, my - slope * mx, r2


# ---------------------------------------------------------------- 解析(纯函数)

def parse_noaa_gml(text: str) -> tuple[list[tuple[str, float]], str, str]:
    """解析 NOAA GML 全球月均文件。

    `#` 开头为注释；最后一行注释是列头(year month decimal average average_unc trend trend_unc)。
    列头含 trend 列时使用去季节化的 trend，否则退回 average。
    返回 (points[(YYYY-MM, 值)], 所用列名, 说明)。缺测(<= -99)被丢弃。
    """
    header: list[str] = []
    rows: list[list[str]] = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith("#"):
            cols = s.lstrip("# ").split()
            if cols[:2] == ["year", "month"]:
                header = cols
            continue
        rows.append(s.split())
    if not header:
        header = ["year", "month", "decimal", "average", "average_unc", "trend", "trend_unc"]
    if "trend" in header:
        col, note = header.index("trend"), "使用去季节化 trend 列(已剔除季节循环，便于看长期变化)"
        used = "trend"
    else:
        col, note = header.index("average"), "文件无去季节化列，使用月均 average 列(含季节循环)"
        used = "average"
    points: list[tuple[str, float]] = []
    for r in rows:
        if len(r) <= col:
            continue
        try:
            y, m = int(r[0]), int(r[1])
        except ValueError:
            continue
        v = _to_float(r[col])
        if v is None or v <= -99:
            continue
        points.append((f"{y:04d}-{m:02d}", v))
    return points, used, note


def parse_gistemp(text: str) -> list[tuple[str, float]]:
    """解析 GISTEMP 表：第 1 行标题、第 2 行表头；J-D 为年均距平(℃)，`***` 缺失(该年被丢弃)。"""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    hdr_idx = next((i for i, ln in enumerate(lines) if ln.startswith("Year,")), None)
    if hdr_idx is None:
        raise ValueError("GISTEMP 表头缺失")
    reader = csv.DictReader(lines[hdr_idx:])
    out: list[tuple[str, float]] = []
    for row in reader:
        try:
            y = int(row["Year"])
        except (KeyError, ValueError, TypeError):
            continue
        v = _to_float(row.get("J-D"))  # `***` 转换失败即 None
        if v is not None:
            out.append((str(y), v))
    return out


def align_year_values(year: int, data: list[Any]) -> list[float | None]:
    """把一年的日值列表对齐到 366 个“月-日”槽位。

    Climate Reanalyzer 的 JSON 每年都给 366 项，平年最后一项是 null 补位，
    即数据是按“第几天”顺序排的；直接当槽位用会让 3 月起整体错一天。
    这里平年在 2 月 29 日槽位插入 None，并丢弃末尾补位，闰年原样使用。
    """
    vals = [_to_float(v) for v in data]
    if is_leap(year):
        vals = (vals + [None] * SLOTS)[:SLOTS]
    else:
        vals = (vals + [None] * 365)[:365]
        vals = vals[:59] + [None] + vals[59:]
    return vals


def parse_daily_json(text: str) -> dict[int, list[float | None]]:
    """解析 Climate Reanalyzer 逐年逐日 JSON：仅 name 为纯数字字符串的是年份，其余(均值/±2σ 等)排除。"""
    arr = json.loads(text)
    out: dict[int, list[float | None]] = {}
    for item in arr:
        name = str(item.get("name", ""))
        if name.isdigit() and len(name) == 4:
            out[int(name)] = align_year_values(int(name), item.get("data") or [])
    return out


def parse_seaice(text: str) -> dict[int, list[float | None]]:
    """解析 NSIDC 北极海冰日值 CSV：前两行是表头，列 Year,Month,Day,Extent,Missing,Source。"""
    rows = list(csv.reader(io.StringIO(text)))
    out: dict[int, list[float | None]] = {}
    for r in rows[2:]:
        if len(r) < 4:
            continue
        try:
            y, m, d = int(r[0]), int(r[1]), int(r[2])
        except ValueError:
            continue
        v = _to_float(r[3])
        if v is None or v < 0:
            continue
        if m == 2 and d == 29 and not is_leap(y):
            continue
        out.setdefault(y, [None] * SLOTS)[slot_of(m, d)] = v
    return out


def parse_ocean_heat(text: str) -> list[tuple[str, float]]:
    """解析 {"result":{"1851":{"departure":0.01},...}}。"""
    res = (json.loads(text) or {}).get("result") or {}
    out: list[tuple[str, float]] = []
    for k, v in res.items():
        val = _to_float((v or {}).get("departure"))
        if str(k).isdigit() and val is not None:
            out.append((str(k), val))
    return sorted(out)


def _owid_rows(text: str):
    return csv.DictReader(io.StringIO(text))


def parse_owid_world(text: str) -> list[tuple[str, float]]:
    """OWID 全球序列：按 country=="World" 取(World 的 iso_code 为空，不能靠 iso_code 判断)。"""
    out = []
    for r in _owid_rows(text):
        if r.get("country") != "World":
            continue
        v = _to_float(r.get("co2"))
        if v is not None:
            out.append((str(int(r["year"])), v))
    return sorted(out)


def parse_owid_top(text: str, year: int | None, limit: int) -> tuple[int, list[dict], float | None]:
    """OWID 年度国家排名。iso_code 为空的是聚合/区域行(含 World)，必须排除。
    year 为 None 时取“有国家级数据的最新年份”。返回 (年份, 条目, 该年全球总量)。"""
    by_year: dict[int, list[dict]] = {}
    world: dict[int, float] = {}
    for r in _owid_rows(text):
        try:
            y = int(r["year"])
        except (KeyError, ValueError):
            continue
        co2 = _to_float(r.get("co2"))
        if r.get("country") == "World" and co2 is not None:
            world[y] = co2
        iso = (r.get("iso_code") or "").strip()
        if not iso or co2 is None:
            continue
        by_year.setdefault(y, []).append({
            "country": r["country"], "iso_code": iso, "co2_mt": co2,
            "co2_per_capita": _to_float(r.get("co2_per_capita")),
        })
    if not by_year:
        raise ValueError("OWID 无国家级数据")
    use = year if year in by_year else max(by_year)
    items = sorted(by_year[use], key=lambda d: d["co2_mt"], reverse=True)[:limit]
    return use, items, world.get(use)


# ---------------------------------------------------------------- change_label

def monthly_change_fields(points: list[tuple[str, float]], unit: str) -> tuple[str, dict[str, Any]] | None:
    if not points:
        return None
    t, v = points[-1]
    y, m = int(t[:4]), t[5:7]
    prev = dict(points).get(f"{y - 10:04d}-{m}")
    if prev is None:
        return None
    diff = v - prev
    label = f"较 10 年前同月 {diff:+.1f} {unit}"
    return label, {"value": diff, "unit": unit, "digits": 1}


def monthly_change(points: list[tuple[str, float]], unit: str) -> str | None:
    """CO2/CH4/N2O：最新月与 10 年前同月之差。"""
    fields = monthly_change_fields(points, unit)
    return fields[0] if fields else None


def annual_change_fields(points: list[tuple[str, float]], unit: str, digits: int = 2) -> tuple[str, dict[str, Any]] | None:
    if not points:
        return None
    t, v = points[-1]
    prev = dict(points).get(str(int(t) - 10))
    if prev is None:
        return None
    diff = v - prev
    label = f"较 10 年前 {diff:+.{digits}f} {unit}".strip()
    return label, {"value": diff, "unit": unit, "digits": digits}


def annual_change(points: list[tuple[str, float]], unit: str, digits: int = 2) -> str | None:
    """年序列：最新一年较 10 年前的变化。"""
    fields = annual_change_fields(points, unit, digits)
    return fields[0] if fields else None


def owid_change_fields(points: list[tuple[str, float]]) -> tuple[str, dict[str, Any]] | None:
    if not points:
        return None
    t, v = points[-1]
    prev = dict(points).get(str(int(t) - 10))
    if not prev:
        return None
    diff = (v - prev) / prev * 100
    return f"较 10 年前 {diff:+.1f}%", {"value": diff, "digits": 1}


def latest_daily(years: dict[int, list[float | None]]) -> tuple[int, int, float] | None:
    """最新有值的 (年, 槽位, 值)。"""
    for y in sorted(years, reverse=True):
        vals = years[y]
        for i in range(len(vals) - 1, -1, -1):
            if vals[i] is not None:
                return y, i, vals[i]  # type: ignore[return-value]
    return None


def climatology_mean(years: dict[int, list[float | None]], slot: int, y0: int, y1: int) -> float | None:
    vs = [years[y][slot] for y in years if y0 <= y <= y1 and years[y][slot] is not None]
    return sum(vs) / len(vs) if vs else None  # type: ignore[arg-type]


def daily_change_fields(years: dict[int, list[float | None]], base: tuple[int, int], unit: str, digits: int) -> tuple[str, dict[str, Any]] | None:
    last = latest_daily(years)
    if not last:
        return None
    _, slot, v = last
    mean = climatology_mean(years, slot, *base)
    if mean is None:
        return None
    diff = v - mean
    label = f"较 {base[0]}–{base[1]} 同日均值 {diff:+.{digits}f} {unit}"
    return label, {"value": diff, "unit": unit, "digits": digits,
                   "baseStart": base[0], "baseEnd": base[1]}


def daily_change(years: dict[int, list[float | None]], base: tuple[int, int], unit: str, digits: int) -> str | None:
    """日值：最新日值相对 base=(起,止 年) 同日均值的偏差。"""
    fields = daily_change_fields(years, base, unit, digits)
    return fields[0] if fields else None


def _daily_spark(years: dict[int, list[float | None]]) -> list[float]:
    """最近约一年的日值(按时间顺序)抽稀成迷你趋势线。"""
    seq: list[float] = []
    for y in sorted(years)[-2:]:
        seq.extend(v for v in years[y] if v is not None)
    return downsample(seq[-366:])


# ---------------------------------------------------------------- 构建指标/序列(纯函数)

def _base(ind_id: str, fetched_at: str | None) -> dict[str, Any]:
    m = META[ind_id]
    src = local_data.spec(m["dataset"])
    return {"id": ind_id, "name_zh": m["name_zh"], "unit": m["unit"], "group": m["group"],
            "source_name": src.source_name, "source_url": src.source_url, "fetched_at": fetched_at}


def _empty(ind_id: str, fetched_at: str | None, note: str,
           note_id: str | None = None, note_params: dict[str, Any] | None = None) -> dict[str, Any]:
    d = _base(ind_id, fetched_at)
    d.update({"available": False, "latest_value": None, "latest_label": None,
              "change_label": None, "spark": [], "note": note,
              "note_id": note_id, "note_params": note_params or {},
              "change_id": None, "change_params": {}})
    return d


def build_indicator(ind_id: str, text: str, fetched_at: str | None) -> dict[str, Any]:
    """由文件文本构建 Indicator。解析失败/无数据由调用方按 available:false 处理。"""
    m = META[ind_id]
    d = _base(ind_id, fetched_at)
    unit, note = m["unit"], None
    note_id, note_params = None, {}
    change, change_id, change_params = None, None, {}
    if ind_id in ("co2", "ch4", "n2o"):
        pts, _, note = parse_noaa_gml(text)
        if not pts:
            raise ValueError("无有效数据行")
        latest_label, latest_value = pts[-1]
        fields = monthly_change_fields(pts, unit)
        change = fields[0] if fields else None
        change_id = "monthly10y"
        change_params = fields[1] if fields else {}
        note_id = _NOAA_NOTE_IDS.get(note)
        spark = downsample([v for _, v in pts[-120:]])
    elif ind_id == "gistemp":
        pts = parse_gistemp(text)
        if not pts:
            raise ValueError("无有效数据行")
        latest_label, latest_value = pts[-1]
        fields = annual_change_fields(pts, unit)
        change = fields[0] if fields else None
        change_id = "annual10y"
        change_params = fields[1] if fields else {}
        spark = downsample([v for _, v in pts[-60:]])
        note = "相对 1951–1980 的距平；仅取已完整的年份(J-D 年均)"
        note_id = "gistempAnomalyAnnual"
    elif ind_id == "ocean_heat":
        pts = parse_ocean_heat(text)
        if not pts:
            raise ValueError("无有效数据行")
        latest_label, latest_value = pts[-1]
        fields = annual_change_fields(pts, "", 2)
        change = fields[0] if fields else None
        change_id = "annual10y"
        change_params = fields[1] if fields else {}
        spark = downsample([v for _, v in pts[-60:]])
        note = "二手聚合(global-warming.org)，非官方直连；单位以源站为准"
        note_id = "secondaryAggregateFull"
    elif ind_id == "owid_emissions":
        pts = parse_owid_world(text)
        if not pts:
            raise ValueError("无有效数据行")
        latest_label, latest_value = pts[-1]
        fields = owid_change_fields(pts)
        change = fields[0] if fields else None
        change_id = "owidPct"
        change_params = fields[1] if fields else {}
        spark = downsample([v for _, v in pts[-60:]])
        note = "Our World in Data 整理的全球化石燃料与水泥 CO₂ 排放，不含土地利用变化"
        note_id = "owidOverviewEmissions"
    else:
        years = parse_seaice(text) if ind_id == "seaice" else parse_daily_json(text)
        last = latest_daily(years)
        if not last:
            raise ValueError("无有效数据行")
        y, slot, latest_value = last
        mo, dy = slot_label(slot)
        latest_label = f"{y:04d}-{mo:02d}-{dy:02d}"
        base = (1981, 2010) if ind_id == "seaice" else (1991, 2020)
        fields = daily_change_fields(years, base, unit, 2)
        change = fields[0] if fields else None
        change_id = "dailySameDay"
        change_params = fields[1] if fields else {}
        spark = _daily_spark(years)
        try:
            from datetime import date
            lag = (date.today() - date(y, mo, dy)).days
        except ValueError:
            lag = 0
        if lag > 45:
            note = f"上游数据截至 {latest_label}，已滞后 {lag} 天(数据源停更)，非当前值"
            note_id = "staleUpstream"
            note_params = {"as_of": latest_label, "lag_days": lag}
    d.update({"available": True, "latest_value": latest_value, "latest_label": latest_label,
              "change_label": change, "spark": spark, "note": note,
              "note_id": note_id, "note_params": note_params,
              "change_id": change_id, "change_params": change_params})
    return d


def _pts(pairs: list[tuple[str, float]]) -> list[dict]:
    return [{"t": t, "v": v} for t, v in pairs]


def build_series(ind_id: str, text: str, fetched_at: str | None) -> dict[str, Any]:
    m = META[ind_id]
    d = _base(ind_id, fetched_at)
    d.pop("id"), d.pop("group")
    d.update({"id": ind_id, "kind": m["kind"], "note": None, "note_id": None, "note_params": {}})
    if ind_id in ("co2", "ch4", "n2o"):
        pts, _, note = parse_noaa_gml(text)
        d.update(points=_pts(pts), note=note, note_id=_NOAA_NOTE_IDS.get(note))
    elif ind_id == "gistemp":
        d.update(points=_pts(parse_gistemp(text)), note="相对 1951–1980 的年均距平",
                 note_id="gistempAnomalySeries")
    elif ind_id == "ocean_heat":
        d.update(points=_pts(parse_ocean_heat(text)), note="二手聚合(global-warming.org)，非官方直连",
                 note_id="secondaryAggregateShort")
    elif ind_id == "owid_emissions":
        d.update(points=_pts(parse_owid_world(text)), note="OWID World 行，化石燃料与水泥 CO₂",
                 note_id="owidSeriesWorldRow")
    else:
        years = parse_seaice(text) if ind_id == "seaice" else parse_daily_json(text)
        d["years"] = [{"year": y, "values": years[y]} for y in sorted(years)]
        d["note"] = (f"values 按“月-日”对齐到 {SLOTS} 个槽位(索引 59 为 2 月 29 日，平年为 null)；"
                     "最新一年未到日期的槽位为 null")
        d["note_id"] = "dailySlotAlignment"
        d["note_params"] = {"slots": SLOTS, "leap_index": 59}
    return d


# ---------------------------------------------------------------- 读盘 + 进程内缓存

_cache: dict[tuple[str, float], Any] = {}


def _fetched_at(dataset: str, path: Path) -> str | None:
    meta = local_data.read_meta(dataset) or {}
    if meta.get("fetched_at"):
        return meta["fetched_at"]
    try:
        return datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat().replace("+00:00", "Z")
    except OSError:
        return None


async def _load(ind_id: str, builder: Callable[[str, str, str | None], dict]) -> dict:
    """ensure_dataset 取路径→读盘→解析；结果按 (指标,文件 mtime) 缓存。异常向上抛。"""
    ds = META[ind_id]["dataset"]
    path = await local_data.ensure_dataset(ds)
    mtime = path.stat().st_mtime
    key = (f"{builder.__name__}:{ind_id}", mtime)
    if key in _cache:
        return _cache[key]
    text = await asyncio.to_thread(path.read_text, "utf-8", "replace")
    result = await asyncio.to_thread(builder, ind_id, text, _fetched_at(ds, path))
    for k in [k for k in _cache if k[0] == key[0]]:
        _cache.pop(k)
    _cache[key] = result
    return result


async def get_indicator(ind_id: str) -> dict:
    try:
        return await _load(ind_id, build_indicator)
    except Exception as exc:  # noqa: BLE001  单指标失败不影响整体
        return _empty(ind_id, None, f"数据不可用：{exc}",
                      note_id="datasetUnavailable", note_params={"detail": str(exc)})


async def get_overview() -> dict:
    items = await asyncio.gather(*(get_indicator(i) for i in INDICATOR_IDS))
    return {"generated_at": _now_iso(), "indicators": list(items), "gaps": [dict(g) for g in GAPS]}


async def get_series(ind_id: str) -> dict:
    """上游/文件失败时抛异常，由路由转成 502。"""
    return await _load(ind_id, build_series)


async def get_top_emitters(year: int | None, limit: int) -> dict:
    path = await local_data.ensure_dataset("owid_co2")
    mtime = path.stat().st_mtime
    key = (f"top:{year}:{limit}", mtime)
    if key in _cache:
        return _cache[key]
    text = await asyncio.to_thread(path.read_text, "utf-8", "replace")
    used, items, world = await asyncio.to_thread(parse_owid_top, text, year, limit)
    for it in items:
        it["share_pct"] = (it["co2_mt"] / world * 100) if world else None
    result = {"year": used, "world_co2_mt": world, "items": items,
              "source_name": "Our World in Data", "fetched_at": _fetched_at("owid_co2", path)}
    if len(_cache) > 64:
        _cache.clear()
    _cache[key] = result
    return result


# ---------------------------------------------------------------- 空气质量

AQ_SOURCE = "Open-Meteo Air Quality API(CAMS 模式，非地面实测)"
AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
AQ_TTL = 30 * 60

# (英文名, 中文名, 国家, 纬度, 经度)
CITIES: list[tuple[str, str, str, float, float]] = [
    ("Beijing", "北京", "中国", 39.9042, 116.4074),
    ("Shanghai", "上海", "中国", 31.2304, 121.4737),
    ("Guangzhou", "广州", "中国", 23.1291, 113.2644),
    ("Hong Kong", "香港", "中国", 22.3193, 114.1694),
    ("Tokyo", "东京", "日本", 35.6762, 139.6503),
    ("Seoul", "首尔", "韩国", 37.5665, 126.9780),
    ("New Delhi", "新德里", "印度", 28.6139, 77.2090),
    ("Mumbai", "孟买", "印度", 19.0760, 72.8777),
    ("Kolkata", "加尔各答", "印度", 22.5726, 88.3639),
    ("Jakarta", "雅加达", "印度尼西亚", -6.2088, 106.8456),
    ("Bangkok", "曼谷", "泰国", 13.7563, 100.5018),
    ("Lahore", "拉合尔", "巴基斯坦", 31.5204, 74.3587),
    ("Dhaka", "达卡", "孟加拉国", 23.8103, 90.4125),
    ("Cairo", "开罗", "埃及", 30.0444, 31.2357),
    ("Lagos", "拉各斯", "尼日利亚", 6.5244, 3.3792),
    ("Johannesburg", "约翰内斯堡", "南非", -26.2041, 28.0473),
    ("Nairobi", "内罗毕", "肯尼亚", -1.2921, 36.8219),
    ("Istanbul", "伊斯坦布尔", "土耳其", 41.0082, 28.9784),
    ("Moscow", "莫斯科", "俄罗斯", 55.7558, 37.6173),
    ("Paris", "巴黎", "法国", 48.8566, 2.3522),
    ("London", "伦敦", "英国", 51.5074, -0.1278),
    ("Berlin", "柏林", "德国", 52.5200, 13.4050),
    ("Madrid", "马德里", "西班牙", 40.4168, -3.7038),
    ("Rome", "罗马", "意大利", 41.9028, 12.4964),
    ("New York", "纽约", "美国", 40.7128, -74.0060),
    ("Los Angeles", "洛杉矶", "美国", 34.0522, -118.2437),
    ("Chicago", "芝加哥", "美国", 41.8781, -87.6298),
    ("Mexico City", "墨西哥城", "墨西哥", 19.4326, -99.1332),
    ("Sao Paulo", "圣保罗", "巴西", -23.5505, -46.6333),
    ("Buenos Aires", "布宜诺斯艾利斯", "阿根廷", -34.6037, -58.3816),
    ("Lima", "利马", "秘鲁", -12.0464, -77.0428),
    ("Bogota", "波哥大", "哥伦比亚", 4.7110, -74.0721),
    ("Sydney", "悉尼", "澳大利亚", -33.8688, 151.2093),
    ("Melbourne", "墨尔本", "澳大利亚", -37.8136, 144.9631),
    ("Auckland", "奥克兰", "新西兰", -36.8485, 174.7633),
    ("Dubai", "迪拜", "阿联酋", 25.2048, 55.2708),
    ("Tehran", "德黑兰", "伊朗", 35.6892, 51.3890),
    ("Riyadh", "利雅得", "沙特阿拉伯", 24.7136, 46.6753),
    ("Toronto", "多伦多", "加拿大", 43.6532, -79.3832),
    ("Singapore", "新加坡", "新加坡", 1.3521, 103.8198),
]

# US EPA AQI 6 档：(上限, 等级, 颜色)
_AQI_BANDS = [
    (50, "优", "#00e400"),
    (100, "中等", "#ffff00"),
    (150, "对敏感人群不健康", "#ff7e00"),
    (200, "不健康", "#ff0000"),
    (300, "非常不健康", "#8f3f97"),
]
AQI_HAZARDOUS = ("有害", "#7e0023")
AQI_UNKNOWN = ("暂无", "#6b7280")


def aqi_level(aqi: float | None) -> tuple[str, str]:
    """US AQI → (等级, 颜色)。None 返回“暂无”，绝不当作 0。"""
    if aqi is None:
        return AQI_UNKNOWN
    for top, name, color in _AQI_BANDS:
        if aqi <= top:
            return name, color
    return AQI_HAZARDOUS


def _aq_query_params() -> dict[str, str]:
    return {"latitude": ",".join(str(c[3]) for c in CITIES),
            "longitude": ",".join(str(c[4]) for c in CITIES),
            "current": "pm2_5,us_aqi", "timezone": "GMT"}


async def _request_air_quality() -> Any:
    """一次多坐标请求，3 次重试；失败抛 RuntimeError。"""
    last: Exception | None = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
                r = await client.get(AQ_URL, params=_aq_query_params(), headers={"User-Agent": "GGIP/1.0"})
                r.raise_for_status()
                return r.json()
        except Exception as exc:  # noqa: BLE001
            last = exc
            await asyncio.sleep(0.5 * (attempt + 1))
    raise RuntimeError(f"Open-Meteo 空气质量请求失败: {last}")


def build_air_quality(payload: Any) -> list[dict]:
    """按 CITIES 顺序把上游数组配对；缺项/缺值如实为 None。"""
    rows = payload if isinstance(payload, list) else [payload]
    if len(rows) != len(CITIES):
        raise ValueError(f"上游返回 {len(rows)} 项，期望 {len(CITIES)}")
    out = []
    for (name, zh, country, lat, lon), row in zip(CITIES, rows, strict=True):
        cur = (row or {}).get("current") or {}
        aqi = _to_float(cur.get("us_aqi"))
        pm = _to_float(cur.get("pm2_5"))
        level, color = aqi_level(aqi)
        out.append({"name": name, "name_zh": zh, "country": country, "lat": lat, "lon": lon,
                    "pm2_5": pm, "us_aqi": aqi, "level": level, "color": color,
                    "time": cur.get("time") or ""})
    return out


_aq_cache: dict[str, Any] = {"at": 0.0, "data": None}


async def get_air_quality() -> dict:
    """缓存 30 分钟；上游失败时若有旧缓存则沿用旧数据，否则抛异常(路由转 502)。"""
    now = time.time()
    if _aq_cache["data"] and now - _aq_cache["at"] < AQ_TTL:
        return _aq_cache["data"]
    try:
        cities = build_air_quality(await _request_air_quality())
    except Exception:
        if _aq_cache["data"]:
            return _aq_cache["data"]
        raise
    data = {"generated_at": _now_iso(), "source": AQ_SOURCE, "cities": cities}
    _aq_cache.update(at=now, data=data)
    return data
