"""NOAA NDBC 浮标服务——海上**现场实测**。

与气象海洋面板里现有的 Open-Meteo / NASA POWER 等模式/再分析资料不同，NDBC 返回的是
浮标、固定平台、DART 海啸浮标等站点的**实测**读数，用来补「实测 vs 模式」的缺口。

两个上游（免密钥，实测 200）：

1. ``activestations.xml``：站点表（约 1354 站），字段 ``id/name/owner/pgm/type/lat/lon/elev``。
2. ``latest_obs/latest_obs.txt``：最新观测，固定宽文本按空白切分 22 列，**缺失值字面量为 ``MM``**。

诚实口径（必须原样告知用户）：

- ``MM`` / 空 / 非数字一律 ``None``，**绝不写 0**（0 是合法实测值，与缺失不是一回事）。
- 观测有**时刻**（``obs_time``），不是「当前」；约 10 分钟更新。
- 无坐标的观测照常返回，但调用方不得落图。
"""

from __future__ import annotations

import asyncio
import time
import xml.etree.ElementTree as ET

import httpx

STATIONS_URL = "https://www.ndbc.noaa.gov/activestations.xml"
LATEST_URL = "https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt"
UA = {"User-Agent": "GGIP/1.0"}

TYPE_ZH = {"buoy": "浮标", "fixed": "固定平台", "dart": "DART 海啸浮标", "oilrig": "石油平台",
           "tao": "锚系浮标", "usv": "无人船", "other": "其他"}
FIELD_ZH = {"WDIR": "风向", "WSPD": "风速", "GST": "阵风", "WVHT": "波高", "DPD": "主波周期",
            "APD": "平均周期", "MWD": "波向", "PRES": "气压", "PTDY": "气压倾向", "ATMP": "气温",
            "WTMP": "水温", "DEWP": "露点", "VIS": "能见度", "TIDE": "潮位"}
FIELD_UNITS = {"WDIR": "degT", "WSPD": "m/s", "GST": "m/s", "WVHT": "m", "DPD": "s", "APD": "s",
               "MWD": "degT", "PRES": "hPa", "PTDY": "hPa", "ATMP": "degC", "WTMP": "degC",
               "DEWP": "degC", "VIS": "nmi", "TIDE": "ft"}

# latest_obs 数据行切分后的列序号：0=STN 1=LAT 2=LON 3..7=时间 8..21=14 个气象海洋字段
_TIME_INDEX = {"Y": 3, "Mo": 4, "D": 5, "h": 6, "mi": 7}
_FIELD_INDEX = {"WDIR": 8, "WSPD": 9, "GST": 10, "WVHT": 11, "DPD": 12, "APD": 13, "MWD": 14,
                "PRES": 15, "PTDY": 16, "ATMP": 17, "WTMP": 18, "DEWP": 19, "VIS": 20, "TIDE": 21}

STATIONS_TTL = 3600.0   # 站表几小时不变
LATEST_TTL = 300.0      # 观测约 10 分钟更新，缓存 5 分钟

_cache: dict = {"stations": None, "stations_at": 0.0, "latest": None, "latest_at": 0.0}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.update({"stations": None, "stations_at": 0.0, "latest": None, "latest_at": 0.0})


def _num(value: object) -> float | None:
    """``MM`` / 空 / 非数字 → ``None``；**绝不写 0**。"""
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.upper() == "MM":
        return None
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def parse_stations(xml_text: str) -> list[dict]:
    """NDBC 站点表 XML → 站点记录。纯函数，无 IO。

    未知 ``type`` 回落 ``其他``；缺失属性（含 lat/lon/elev）一律 ``None``。
    """
    root = ET.fromstring(xml_text)
    out: list[dict] = []
    for el in root.iter("station"):
        stype = el.get("type")
        out.append({
            "id": el.get("id"),
            "name": el.get("name"),
            "owner": el.get("owner"),
            "pgm": el.get("pgm"),
            "type": stype,
            "type_zh": TYPE_ZH.get(stype or "", "其他"),
            "lat": _num(el.get("lat")),
            "lon": _num(el.get("lon")),
            "elev": _num(el.get("elev")),
        })
    return out


def parse_latest(text: str) -> dict[str, dict]:
    """最新观测文本 → ``{站号: {"lat","lon","obs_time","fields"}}``。纯函数，无 IO。

    - 跳过 ``#`` 开头的表头/注释行；
    - 数据行按空白切分，**不足 22 列的行跳过**（无法确认字段位置，不猜）；
    - 时间列拼成 ISO ``YYYY-MM-DDTHH:MM``；
    - ``fields`` 含全部 14 个字段的键，值缺失为 ``None``。
    """
    out: dict[str, dict] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        tokens = line.split()
        if len(tokens) < 22:
            continue
        obs_time = (
            f"{tokens[_TIME_INDEX['Y']]:0>4}-{tokens[_TIME_INDEX['Mo']]:0>2}-"
            f"{tokens[_TIME_INDEX['D']]:0>2}T{tokens[_TIME_INDEX['h']]:0>2}:"
            f"{tokens[_TIME_INDEX['mi']]:0>2}"
        )
        fields = {name: _num(tokens[idx]) for name, idx in _FIELD_INDEX.items()}
        out[tokens[0]] = {
            "lat": _num(tokens[1]),
            "lon": _num(tokens[2]),
            "obs_time": obs_time,
            "fields": fields,
        }
    return out


async def _fetch_text(url: str) -> str:
    """GET 上游原文；任何失败都抛异常，绝不返回空串。"""
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(url, headers=UA)
        response.raise_for_status()
        return response.text


async def stations() -> tuple[list[dict], dict]:
    """站点表（按 TTL 3600 缓存）。失败抛异常。"""
    now = time.time()
    cached = _cache["stations"]
    if cached is not None and now < _cache["stations_at"]:
        return cached[0], dict(cached[1])
    text = await _fetch_text(STATIONS_URL)
    items = parse_stations(text)
    meta = {"count": len(items), "source": "NOAA NDBC"}
    _cache["stations"] = (items, meta)
    _cache["stations_at"] = now + STATIONS_TTL
    return items, dict(meta)


async def _latest_obs() -> dict[str, dict]:
    """最新观测（按 TTL 300 缓存）。失败抛异常。"""
    now = time.time()
    cached = _cache["latest"]
    if cached is not None and now < _cache["latest_at"]:
        return cached
    text = await _fetch_text(LATEST_URL)
    observations = parse_latest(text)
    _cache["latest"] = observations
    _cache["latest_at"] = now + LATEST_TTL
    return observations


async def buoys(types: list[str] | None = None) -> dict:
    """站点表与最新观测**并发**取回并 join。

    - ``points`` = 站表全集（按 ``types`` 过滤类型），**不**为「有观测但不在站表里」的站造点；
    - ``observations`` = 全部观测（键为站号）；有站表但无观测的站自然缺键；
    - ``updated`` = 所有观测里最新的 ``obs_time``（ISO 字符串按字典序即时间序）。

    任一上游失败 → 抛异常（不返回空列表冒充「没有浮标」）。
    """
    (station_items, _stations_meta), observations = await asyncio.gather(stations(), _latest_obs())
    allowed = set(types) if types else None
    points = [s for s in station_items if allowed is None or s.get("type") in allowed]
    obs_times = [o["obs_time"] for o in observations.values() if o.get("obs_time")]
    return {
        "count": len(points),
        "updated": max(obs_times) if obs_times else None,
        "points": points,
        "observations": observations,
        "meta": {"source": "NOAA NDBC", "note": "海上现场实测，约 10 分钟更新"},
    }
