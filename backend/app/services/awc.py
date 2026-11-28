"""AWC（NOAA/NWS Aviation Weather Center）航空气象数据服务。

数据源：美国联邦政府作品（公有领域），全部接口免 API 密钥：
- METAR 全量快照（gzip 压缩 CSV，上游约每 5 分钟刷新）
- International SIGMET（顶层 JSON 数组）
- TAF（按站号查询，JSON）

快照机制：METAR / SIGMET 各在内存里保留一份最近成功快照（TTL 600 秒），
过期后重新拉取；拉取失败时回退旧快照并把 meta["stale"] 置 True——
只有从未成功过才向上抛错。TAF 按站号独立缓存 600 秒。
上游限额 100 请求/分钟，调用方不得高频轮询本模块。
"""

from __future__ import annotations

import asyncio
import csv
import gzip
import io
import json
import ssl
import time

from app.core.bounded_cache import BoundedLRUCache
import httpx

ATTR = "NOAA/NWS Aviation Weather Center（美国联邦政府作品，公有领域）"
TTL_METAR = 600.0
TTL_SIGMET = 600.0
TTL_TAF = 600.0
FLIGHT_CATEGORIES = ("VFR", "MVFR", "IFR", "LIFR")

_METAR_URL = "https://aviationweather.gov/data/cache/metars.cache.csv.gz"
_SIGMET_URL = "https://aviationweather.gov/api/data/isigmet?format=json"
_TAF_URL = "https://aviationweather.gov/api/data/taf"

_UA = {"User-Agent": "GGIP/1.0 (+aviation-weather)"}
_ALTIM_HG_TO_HPA = 33.8639

# SIGMET hazard → 中文；未收录的原样回退 hazard 值
_HAZARD_ZH = {
    "VA": "火山灰",
    "TS": "雷暴",
    "TURB": "颠簸",
    "ICE": "积冰",
    "TC": "热带气旋",
    "MTW": "山地波",
    "DS": "尘暴",
    "SS": "沙暴",
    "RDOACT": "放射性云",
    "GR": "冰雹",
}

_metar_cache = {"ts": 0.0, "stations": None, "meta": {}}
_sigmet_cache = {"ts": 0.0, "items": None, "meta": {}}
_taf_cache = BoundedLRUCache(256)   # ident 用户输入 → 封顶；值是 {"ts","data"} 自定义形态，不传 max_age

# 进程内只构造一次 SSL 上下文：每次新建会同步加载 certifi CA 包（约 0.8 s）
# 并卡死事件循环——本项目的既定坑。
_ssl_ctx: ssl.SSLContext | None = None


def _get_ssl_ctx() -> ssl.SSLContext:
    global _ssl_ctx
    if _ssl_ctx is None:
        _ssl_ctx = ssl.create_default_context()
    return _ssl_ctx


async def _fetch_text(url: str, params: dict | None = None) -> str:
    async with httpx.AsyncClient(
        timeout=30.0, follow_redirects=True, headers=_UA, verify=_get_ssl_ctx()
    ) as client:
        r = await client.get(url, params=params)
    r.raise_for_status()
    data = r.content
    if data[:2] == b"\x1f\x8b":      # 快照是 .gz，但服务端不一定带 Content-Encoding
        data = gzip.decompress(data)
    return data.decode("utf-8", errors="replace")


def _num(value: str, cast=float):
    """数值列：空串/"null" → None；"0" 必须保留为 0（合法观测值）。"""
    v = (value or "").strip()
    if not v or v.lower() == "null":
        return None
    try:
        return cast(v)
    except (TypeError, ValueError):
        return None


def _text(value: str) -> str | None:
    v = (value or "").strip()
    return v if v and v.lower() != "null" else None


def parse_metar_csv(text: str) -> dict[str, dict]:
    """解析 METAR 快照 CSV → {station_id: record}。纯函数，无 IO。

    表头 44 列，其中 sky_cover / cloud_base_ft_agl 各重复出现 4 次，
    禁止 DictReader——按首次出现的下标取值。缺坐标的站不入索引。
    """
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        return {}
    idx: dict[str, int] = {}
    for i, name in enumerate(header):
        if name not in idx:         # 重复列只记首次出现的下标
            idx[name] = i

    def cell(row: list[str], name: str) -> str:
        i = idx.get(name)
        if i is None or i >= len(row):
            return ""
        return row[i].strip()

    sky_i = idx.get("sky_cover", -1)
    out: dict[str, dict] = {}
    for row in reader:
        if not any(row):
            continue
        if len(row) < len(header):
            row = row + [""] * (len(header) - len(row))
        sid = cell(row, "station_id")
        lat = _num(cell(row, "latitude"))
        lon = _num(cell(row, "longitude"))
        if not sid or lat is None or lon is None:
            continue                # 缺坐标的站无法落图，不入索引
        clouds = []
        if sky_i >= 0:
            for k in range(4):      # 四组 (sky_cover, cloud_base_ft_agl)，按首次出现下标取
                cover = row[sky_i + 2 * k].strip()
                base = row[sky_i + 2 * k + 1].strip() if sky_i + 2 * k + 1 < len(row) else ""
                if not cover and not base:
                    continue        # 跳过空对
                clouds.append({"cover": _text(cover), "base_ft": _num(base, int)})
        altim = _num(cell(row, "altim_in_hg"))
        out[sid] = {
            "station": sid,
            "raw": cell(row, "raw_text"),
            "observed_at": cell(row, "observation_time"),
            "lat": lat,
            "lon": lon,
            "elev_m": _num(cell(row, "elevation_m")),
            "temp_c": _num(cell(row, "temp_c")),
            "dewp_c": _num(cell(row, "dewpoint_c")),
            "wind_dir": _num(cell(row, "wind_dir_degrees"), int),
            "wind_kt": _num(cell(row, "wind_speed_kt"), int),
            "gust_kt": _num(cell(row, "wind_gust_kt"), int),
            "visibility": _text(cell(row, "visibility_statute_mi")),
            "qnh_hpa": round(altim * _ALTIM_HG_TO_HPA, 1) if altim is not None else None,
            "flight_category": _text(cell(row, "flight_category")),
            "wx": _text(cell(row, "wx_string")) or "",
            "metar_type": cell(row, "metar_type"),
            "clouds": clouds,
        }
    return out


async def metar_stations() -> tuple[dict[str, dict], dict]:
    """全量 METAR 快照索引。TTL 600 秒；上游失败回退旧快照并置 stale。"""
    cached = _metar_cache["stations"]
    if cached is not None and time.time() - float(_metar_cache["ts"]) < TTL_METAR:
        return cached, {**_metar_cache["meta"], "stale": False}
    try:
        text = await _fetch_text(_METAR_URL)
        stations = await asyncio.to_thread(parse_metar_csv, text)
    except Exception:
        if cached is not None:      # 降级：返回上一份成功快照
            return cached, {**_metar_cache["meta"], "stale": True}
        raise
    _metar_cache["ts"] = time.time()
    _metar_cache["stations"] = stations
    _metar_cache["meta"] = {
        "fetched_at": _metar_cache["ts"], "stale": False, "count": len(stations),
    }
    return stations, dict(_metar_cache["meta"])


async def metar_for(idents: list[str]) -> dict[str, dict]:
    """从快照索引取指定站的 METAR 记录；不发起任何上游请求。"""
    stations = _metar_cache["stations"] or {}
    out = {}
    for ident in idents:
        rec = stations.get((ident or "").strip().upper())
        if rec is not None:
            out[rec["station"]] = rec
    return out


def _unwrap_ring(ring: list[list[float]]) -> list[list[float]]:
    """让环在经度上连续，避免跨 180° 的多边形被画成横贯全球的假带。

    上游对经度的表示并不统一：多数 SIGMET 用 -180..180，但部分 FIR（实测 UHMM 马加丹、
    NZZO 楠迪）给的是 **0..360 东向连续值**（如 W17756 报成 182.067）。两种表示都不能直接
    丢给 MapLibre：GeoJSON 环在投影空间里是直线段连接，174.7 → -177.9 会被画成跨 352° 的
    长条。这里只在环的经度跨度超过 180° 时把负经度整体 +360，使其连续；跨度正常的不动。
    """
    lons = [p[0] for p in ring]
    if max(lons) - min(lons) <= 180:
        return ring
    return [[lon + 360 if lon < 0 else lon, lat] for lon, lat in ring]


def _parse_sigmets(raw_items: object, now: float) -> tuple[list[dict], int, int, int]:
    """解析 SIGMET 数组 → (items, expired, unplottable, auto_closed)。

    上游大量给出**未显式闭合**的环（首点 != 末点）：实测 156 条里有 30 条如此，
    它们都是合法 AREA 多边形，只是没重复首点。GeoJSON 的 Polygon 环必须闭合，
    所以这里**自动补上闭合点**而不是丢弃——静默丢弃会少报约 19% 的在效危险区。
    只有闭合后仍不足 4 个位置的条目才真的无法构成 Polygon，单独计数。
    """
    if not isinstance(raw_items, list):
        raise ValueError("SIGMET 响应不是顶层数组")
    items: list[dict] = []
    expired = unplottable = auto_closed = 0
    for raw in raw_items:
        if not isinstance(raw, dict):
            unplottable += 1
            continue
        valid_to = raw.get("validTimeTo")
        if not isinstance(valid_to, (int, float)) or valid_to <= now:
            expired += 1
            continue
        coords = raw.get("coords") or []
        ring = [[c.get("lon"), c.get("lat")] for c in coords if isinstance(c, dict)]
        ring = [pt for pt in ring
                if pt[0] is not None and pt[1] is not None and -90 <= pt[1] <= 90]
        if len(ring) >= 3 and ring[0] != ring[-1]:
            ring = ring + [list(ring[0])]      # 自动闭合，不丢数据
            auto_closed += 1
        if len(ring) < 4:                       # 闭合后仍不足 4 个位置 → 构不成 Polygon
            unplottable += 1
            continue
        ring = _unwrap_ring(ring)
        hazard = raw.get("hazard") or ""
        items.append({
            "icao_id": raw.get("icaoId"),
            "fir": raw.get("firId"),
            "fir_name": raw.get("firName"),
            "series": raw.get("seriesId"),
            "hazard": hazard,
            "hazard_zh": _HAZARD_ZH.get(hazard, hazard),
            "qualifier": raw.get("qualifier"),
            "valid_from": raw.get("validTimeFrom"),
            "valid_to": valid_to,
            "base_ft": _num(str(raw.get("base")), int) if raw.get("base") is not None else None,
            "top_ft": _num(str(raw.get("top")), int) if raw.get("top") is not None else None,
            "ring": ring,
            "raw": raw.get("rawSigmet"),
        })
    return items, expired, unplottable, auto_closed


async def sigmets() -> tuple[list[dict], dict]:
    """有效期内的 International SIGMET。TTL 600 秒；降级规则同 metar_stations。"""
    cached = _sigmet_cache["items"]
    if cached is not None and time.time() - float(_sigmet_cache["ts"]) < TTL_SIGMET:
        return cached, {**_sigmet_cache["meta"], "stale": False}
    try:
        text = await _fetch_text(_SIGMET_URL)
        items, expired, dropped, auto_closed = await asyncio.to_thread(
            _parse_sigmets, json.loads(text), time.time()
        )
    except Exception:
        if cached is not None:
            return cached, {**_sigmet_cache["meta"], "stale": True}
        raise
    _sigmet_cache["ts"] = time.time()
    _sigmet_cache["items"] = items
    _sigmet_cache["meta"] = {
        "fetched_at": _sigmet_cache["ts"], "stale": False, "count": len(items),
        "expired": expired, "dropped": dropped, "auto_closed": auto_closed,
    }
    return list(items), dict(_sigmet_cache["meta"])


async def taf_for(ident: str) -> dict | None:
    """单站 TAF，按站号缓存 600 秒；无数据/失败返回 None（或上一份缓存）。"""
    ident = (ident or "").strip().upper()
    now = time.time()
    entry = _taf_cache.get(ident)
    if entry is not None and now - float(entry["ts"]) < TTL_TAF:
        return entry["data"]
    try:
        text = await _fetch_text(_TAF_URL, params={"ids": ident, "format": "json"})
        data = json.loads(text)
        rec = data[0] if isinstance(data, list) and data else None
    except Exception:
        return entry["data"] if entry is not None else None
    _taf_cache[ident] = {"ts": time.time(), "data": rec}
    return rec


_STATIONS_URL = "https://aviationweather.gov/data/cache/stations.cache.xml.gz"
STATIONS_DATASET_ID = "awc-stations"

# 站点参考表缓存：键为 (路径, mtime, size) 或 "upstream"
_station_cache: dict = {"key": None, "stations": {}}


def parse_stations_xml(text: str) -> dict[str, dict]:
    """解析 AWC 站点参考 XML → {station_id: record}。纯函数，无 IO。

    实测 9,947 站。站名在 `<site>` 元素里而不是 `<name>`；很多站是海浮标/船舶，
    没有 country/state —— 缺失就不填，不要编造。
    """
    import xml.etree.ElementTree as ET

    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return {}
    out: dict[str, dict] = {}
    for st in root.iter("Station"):
        sid = (st.findtext("station_id") or "").strip().upper()
        if not sid:
            continue
        out[sid] = {
            "station": sid,
            "name": (st.findtext("site") or "").strip() or None,
            "country": (st.findtext("country") or "").strip() or None,
            "state": (st.findtext("state") or "").strip() or None,
            "elev_m": _num(st.findtext("elevation_m") or ""),
            "lat": _num(st.findtext("latitude") or ""),
            "lon": _num(st.findtext("longitude") or ""),
        }
    return out


async def station_reference() -> dict[str, dict]:
    """AWC 全球气象站参考表（半静态，**本地优先**）：{station_id: {name, country, ...}}。

    METAR 快照里**没有站名**，这份参考表补上站名/国家/州/海拔，让图层弹窗显示
    "Hong Kong Intl" 而不是只有 VHHH。

    取不到时返回空字典并让调用方降级（只显示代码）——**不抛异常**，因为站名只是锦上添花，
    不该让它把整个航空气象接口拖挂。
    """
    from app.services import local_data

    path = local_data.local_file_or_none(STATIONS_DATASET_ID)
    if path is not None:
        try:
            stat = path.stat()
            key = (str(path), stat.st_mtime, stat.st_size)
        except OSError:
            key = None
    else:
        key = "upstream"

    if key is not None and _station_cache["key"] == key and _station_cache["stations"]:
        return _station_cache["stations"]

    try:
        if path is not None:
            import gzip
            raw = path.read_bytes()
            text = gzip.decompress(raw).decode("utf-8", errors="replace") \
                if raw[:2] == b"\x1f\x8b" else raw.decode("utf-8", errors="replace")
        else:
            text = await _fetch_text(_STATIONS_URL)
    except Exception:
        return _station_cache["stations"]  # 有旧的就用旧的，没有就空

    stations = await asyncio.to_thread(parse_stations_xml, text)
    if stations:
        _station_cache["key"] = key
        _station_cache["stations"] = stations
    return stations


def reset_cache() -> None:
    """清空全部缓存对象的内容（保持对象本身存在）。"""
    _metar_cache["ts"] = 0.0
    _metar_cache["stations"] = None
    _metar_cache["meta"] = {}
    _sigmet_cache["ts"] = 0.0
    _sigmet_cache["items"] = None
    _sigmet_cache["meta"] = {}
    _taf_cache.clear()
    _station_cache["key"] = None
    _station_cache["stations"] = {}
