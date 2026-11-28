"""OSINT data sources — proxies for feeds needing CORS/timestamp handling.

Raster tile sources (NASA GIBS, OpenRailwayMap, OpenSeaMap, RainViewer) are added
directly client-side; here we proxy the JSON feeds (USGS quakes, GDACS disasters)
and provide RainViewer's latest radar timestamp.
"""

from __future__ import annotations

import asyncio
import json
import math
import re
import time
from datetime import datetime, timedelta, timezone
from html import unescape
from typing import Literal
from urllib.parse import quote, urlparse
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Body, HTTPException, Query, Request, Response

from app.api.v1 import osint_data as D
from app.api.v1._errors import client_error, upstream_error
from app.services import hurricanes as hurricanes_service
from app.services import camera_archive
from app.services import local_data
from app.services.tc_category import tc_category
from app.services import ooni as ooni_service
from app.core.redact import upstream_error_text
from app.core.bounded_cache import BoundedLRUCache
from app.services.key_store import key_store, request_with_rotation


def _parse_trackdate(s):
    """GDACS trackdate 'DD/MM/YYYY HH:MM:SS' → (短标签 'MM-DD HH:MM', 是否预报)。"""
    if not s:
        return None, False
    try:
        dt = datetime.strptime(s, "%d/%m/%Y %H:%M:%S").replace(tzinfo=timezone.utc)
    except (ValueError, TypeError):
        return None, False
    return dt.strftime("%m-%d %H:%M"), dt > datetime.now(timezone.utc)

router = APIRouter(prefix="/osint", tags=["osint"])

_OONI_WINDOW = Literal["24h", "7d", "30d"]
_OONI_CATEGORY = Literal["web", "im", "circumvention"]


@router.get("/ooni/countries")
async def ooni_countries(
    window: _OONI_WINDOW = "7d",
    category: _OONI_CATEGORY = "web",
):
    """OONI 国家级网络测量聚合。异常不等于平台自行确认的封锁。"""
    try:
        return await ooni_service.fetch_countries(window, category)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"OONI upstream unavailable: {exc}") from exc


@router.get("/ooni/country/{cc}")
async def ooni_country(
    cc: str,
    window: _OONI_WINDOW = "7d",
    category: _OONI_CATEGORY = "web",
):
    """OONI 单国每日趋势、ASN 与测试类型下钻。"""
    if not re.fullmatch(r"[A-Za-z]{2}", cc):
        raise HTTPException(status_code=422, detail="country code must be ISO alpha-2")
    try:
        return await ooni_service.fetch_country_detail(cc.upper(), window, category)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"OONI upstream unavailable: {exc}") from exc

_WIND = D.WIND
_SOLAR = D.SOLAR
_THERMAL = D.THERMAL
_POLAR = D.POLAR
_RADIO = D.RADIO
_OBSERVATORY = D.OBSERVATORY
_OILFIELD = D.OILFIELD
_OFFSHORE = D.OFFSHORE
_SPECIAL = D.SPECIAL
_CITIES = D.CITIES

# 主缓存：普通 JSON 结果。用户参数（bbox/坐标/查询词）直接构成缓存键，必须封顶，
# 否则脚本化扫参数即可无界吃内存（审查报告 1.2）。max_age=7 天取各读取 TTL 的最大值。
_cache = BoundedLRUCache(256, max_age=7 * 86400)
# 大条目缓存：建筑要素/三维路网/地形浮雕网格（单条可达数 MB），48 条封顶
_big_cache = BoundedLRUCache(48, max_age=7 * 86400)
_BIG_KEY_PREFIXES = ("bld:", "rd3d:", "relief:")


def _cache_for_key(key: str) -> BoundedLRUCache:
    return _big_cache if key.startswith(_BIG_KEY_PREFIXES) else _cache


async def _cached_get(key: str, url: str, ttl: float):
    now = time.time()
    if key in _cache and now - _cache[key][0] < ttl:
        return _cache[key][1]
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.get(url, headers={"User-Agent": "GGIP/1.0"})
        r.raise_for_status()
        data = r.json()
    _cache[key] = (now, data)
    return data


def _store(key: str, now: float, value):
    _cache_for_key(key)[key] = (now, value)
    return value


async def _cached_get_multi(key: str, urls: list[str], ttl: float):
    """依次尝试多个镜像 URL（首个成功即用），任一成功则缓存。
    用于 raw.githubusercontent.com 等在部分网络下不稳定的源（优先走 jsDelivr 镜像）。"""
    now = time.time()
    if key in _cache and now - _cache[key][0] < ttl:
        return _cache[key][1]
    last_exc: Exception | None = None
    async with httpx.AsyncClient(timeout=25, headers={"User-Agent": "GGIP/1.0"}, follow_redirects=True) as client:
        for url in urls:
            try:
                r = await client.get(url)
                r.raise_for_status()
                data = r.json()
                _cache[key] = (now, data)
                return data
            except (httpx.HTTPError, ValueError) as exc:
                last_exc = exc
                continue
    raise last_exc or RuntimeError("all mirrors failed")


def _etag_matches(header: str | None, etag: str) -> bool:
    if not header:
        return False
    return any(part.strip().removeprefix("W/") == etag for part in header.split(","))


def _json_bytes_response(request: Request, body: bytes, etag: str, max_age: int = 3600) -> Response:
    """原样返回 JSON 字节 + ETag/Cache-Control；If-None-Match 命中返回 304。"""
    headers = {"ETag": etag, "Cache-Control": f"public, max-age={max_age}"}
    if _etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


async def _local_geojson(dataset_id: str) -> dict | None:
    """这份基础数据若已被用户下载到本地，就直接读盘，不再打上游。

    「本地数据」面板里的 ne-admin0/ne-admin1/timezone-boundaries/vatsim-boundaries
    就是给这几条端点准备的：它们原本只有进程内缓存，后端每次重启或 TTL 到期都要
    重下 0.3–3 MB，是这些图层最明显的首屏等待。没下载过则返回 None，照旧走上游。
    """
    return await local_data.read_local_json(dataset_id)


@router.get("/earthquakes")
async def earthquakes(
    period: str = Query("day", pattern="^(hour|day|week|month)$"),
    min_mag: float = Query(2.5, ge=0, le=10),
):
    """USGS earthquakes (GeoJSON) for the given period, filtered by magnitude."""
    mag_key = "significant" if min_mag >= 6 else ("4.5" if min_mag >= 4.5 else ("2.5" if min_mag >= 2.5 else "1.0"))
    url = f"https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/{mag_key}_{period}.geojson"
    try:
        data = await _cached_get(f"quake:{mag_key}:{period}", url, ttl=300)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})
    return data


@router.get("/disasters")
async def disasters():
    """GDACS global disaster alerts (GeoJSON)。

    注：GDACS 已下线旧版 `geteventlist/MAP`（不带 eventtype 参数直接 400），
    改用 `geteventlist/SEARCH`，返回结构（FeatureCollection）与旧接口一致。
    """
    url = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
    try:
        return await _cached_get("gdacs", url, ttl=600)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


# ── 冲突态势：实时战线 + 静态/半静态冲突区 ──────────────────────────────────────

# 静态/半静态冲突区（参照公开 OSINT 整理，非实时；前端须明确标注"静态/半静态"）。
# severity: war(交战) / high(高烈度) / elevated(紧张)。as_of 为资料截至月份。
_CONFLICT_ZONES = [
    ("ukraine", "乌克兰战争", "war", 48.5, 31.2, "俄乌战争，东部及南部活跃战线（实时战线见 DeepStateMap 图层）。", "https://deepstatemap.live/"),
    ("gaza", "加沙冲突", "war", 31.35, 34.35, "加沙地带军事行动与人道危机。", "https://israelpalestine.liveuamap.com/"),
    ("sudan", "苏丹内战", "war", 15.0, 30.0, "苏丹武装部队(SAF)与快速支援部队(RSF)冲突。", "https://liveuamap.com/"),
    ("myanmar", "缅甸内战", "war", 19.5, 96.5, "军政府与反对派武装的内部冲突。", "https://liveuamap.com/"),
    ("yemen", "也门战争", "war", 15.5, 48.0, "胡塞武装行动、红海海上威胁与联军打击。", "https://yemen.liveuamap.com/"),
    ("drc", "刚果(金)东部冲突", "war", -1.0, 28.5, "M23 反叛攻势与东部地区动荡。", "https://drc.liveuamap.com/"),
    ("syria", "叙利亚", "high", 35.0, 38.5, "持续内战与局部叛乱。", "https://syria.liveuamap.com/"),
    ("lebanon", "黎巴嫩边境", "high", 33.377, 35.483, "黎巴嫩南部跨境军事行动。", "https://lebanon.liveuamap.com/"),
    ("red-sea", "红海航运威胁", "high", 16.0, 40.0, "胡塞武装对过往船只的反舰导弹与无人机袭击。", "https://yemen.liveuamap.com/"),
    ("sahel", "萨赫勒动荡", "high", 14.0, 5.0, "马里、布基纳法索、尼日尔的叛乱与政变。", "https://africa.liveuamap.com/"),
    ("somalia", "索马里", "high", 5.0, 46.0, "青年党叛乱与反恐行动。", "https://africa.liveuamap.com/"),
    ("taiwan-strait", "台湾海峡", "elevated", 24.0, 119.5, "军事演训增多与地区紧张。", "https://china.liveuamap.com/"),
    ("korean-dmz", "朝鲜半岛军事分界线", "elevated", 38.3, 127.0, "跨境对峙与军事姿态。", "https://liveuamap.com/"),
    ("iraq", "伊拉克动荡", "elevated", 33.3, 44.4, "民兵活动与反恐行动。", "https://iraq.liveuamap.com/"),
    ("ethiopia", "埃塞俄比亚", "elevated", 9.0, 38.7, "多地民族矛盾与地区冲突。", "https://africa.liveuamap.com/"),
]
_CONFLICT_AS_OF = "2026-06"  # 静态资料截至月份（更新时同步修改）


@router.get("/conflicts")
async def conflict_zones():
    """全球冲突/紧张区（静态/半静态，参照公开 OSINT 整理，非实时）。
    属性含 severity(war/high/elevated)、desc、source_url、as_of、static=true。"""
    return {
        "type": "FeatureCollection",
        "meta": {"static": True, "as_of": _CONFLICT_AS_OF,
                 "note": "静态/半静态汇编，非实时；实时战线请启用乌克兰战线图层"},
        "features": [
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
             "properties": {"id": i, "name": n, "severity": sev, "desc": d,
                            "source_url": url, "as_of": _CONFLICT_AS_OF, "static": True}}
            for i, n, sev, lat, lon, d, url in _CONFLICT_ZONES
        ],
    }


@router.get("/frontlines")
async def frontlines():
    """乌克兰实时战线（DeepStateMap, GeoJSON 多边形）。
    返回内层 FeatureCollection；每个要素自带 fill/stroke 颜色（占领状态语义）。
    缓存 30 分钟。来源：deepstatemap.live（数据按其条款使用）。"""
    key = "frontlines"
    now = time.time()
    if key in _cache and now - _cache[key][0] < 1800:
        return _cache[key][1]
    url = "https://deepstatemap.live/api/history/last"
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            r = await client.get(url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) GGIP/1.0",
                "Accept": "application/json", "Referer": "https://deepstatemap.live/",
            })
            r.raise_for_status()
            raw = r.json()
        fc = raw.get("map") if isinstance(raw, dict) else None
        if not fc or fc.get("type") != "FeatureCollection":
            raise ValueError("unexpected DeepStateMap payload")
        fc["meta"] = {"source": "DeepStateMap", "datetime": raw.get("datetime"), "realtime": True}
        _cache[key] = (now, fc)
        return fc
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


# ── 批次三：环境 / 赛博 / 全球新闻 ──────────────────────────────────────────────

@router.get("/aurora")
async def aurora():
    """极光带预报（NOAA SWPC OVATION）。GeoJSON 点(prob 概率%)，按概率过滤+降采样。"""
    key, now = "aurora", time.time()
    if key in _cache and now - _cache[key][0] < 300:
        return _cache[key][1]
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.get("https://services.swpc.noaa.gov/json/ovation_aurora_latest.json",
                                  headers={"User-Agent": "GGIP/1.0"})
            r.raise_for_status()
            raw = r.json()
        feats = []
        for i, c in enumerate(raw.get("coordinates", [])):
            if len(c) < 3 or c[2] < 8 or i % 2:  # 概率过低或降采样跳过
                continue
            lon = c[0] - 360 if c[0] > 180 else c[0]
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, c[1]]},
                          "properties": {"prob": c[2]}})
        return _store(key, now, {"type": "FeatureCollection", "features": feats,
                                 "meta": {"source": "NOAA SWPC OVATION", "forecast_time": raw.get("Forecast Time"), "realtime": True}})
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/weather-alerts")
async def weather_alerts():
    """美国国家气象局(NWS)活跃天气预警(GeoJSON 多边形，仅含几何要素)。"""
    key, now = "nws-alerts", time.time()
    if key in _cache and now - _cache[key][0] < 300:
        return _cache[key][1]
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.get("https://api.weather.gov/alerts/active?status=actual&message_type=alert",
                                  headers={"User-Agent": "GGIP/1.0 (situational-awareness)", "Accept": "application/geo+json"})
            r.raise_for_status()
            raw = r.json()
        feats = [f for f in raw.get("features", []) if f.get("geometry")]
        return _store(key, now, {"type": "FeatureCollection", "features": feats,
                                 "meta": {"source": "NWS", "count": len(feats), "realtime": True}})
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/air-quality")
async def air_quality():
    """全球主要城市空气质量(Open-Meteo, 无密钥)。PM2.5 + US AQI。"""
    key, now = "airq", time.time()
    if key in _cache and now - _cache[key][0] < 1800:
        return _cache[key][1]
    cities = _CITIES
    lats = ",".join(str(c[2][1]) for c in cities)
    lons = ",".join(str(c[2][0]) for c in cities)
    url = (f"https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lats}&longitude={lons}"
           "&current=pm2_5,us_aqi")
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.get(url)
            r.raise_for_status()
            arr = r.json()
        if isinstance(arr, dict):
            arr = [arr]
        feats = []
        for c, res in zip(cities, arr, strict=False):
            cur = res.get("current", {})
            if cur.get("pm2_5") is None:
                continue
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": c[2]},
                          "properties": {"name": c[0], "pm2_5": cur.get("pm2_5"), "us_aqi": cur.get("us_aqi")}})
        return _store(key, now, {"type": "FeatureCollection", "features": feats,
                                 "meta": {"source": "Open-Meteo Air Quality", "realtime": True}})
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/cyber-threats")
async def cyber_threats():
    """活跃僵尸网络 C2 服务器(abuse.ch Feodo Tracker)，经 ip-api 地理定位。"""
    key, now = "cyber", time.time()
    if key in _cache and now - _cache[key][0] < 3600:
        return _cache[key][1]
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.get("https://feodotracker.abuse.ch/downloads/ipblocklist.json",
                                  headers={"User-Agent": "GGIP/1.0"})
            r.raise_for_status()
            rows = r.json()
            ips = [{"query": x["ip_address"]} for x in rows if x.get("ip_address")][:100]
            geo = {}
            if ips:
                g = await client.post("http://ip-api.com/batch?fields=status,lat,lon,country,query", json=ips)
                if g.status_code == 200:
                    for e in g.json():
                        if e.get("status") == "success":
                            geo[e["query"]] = e
        feats = []
        for x in rows:
            e = geo.get(x.get("ip_address"))
            if not e:
                continue
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [e["lon"], e["lat"]]},
                          "properties": {"ip": x.get("ip_address"), "malware": x.get("malware"), "port": x.get("port"),
                                         "as_name": x.get("as_name"), "country": e.get("country"),
                                         "first_seen": x.get("first_seen"), "last_online": x.get("last_online")}})
        return _store(key, now, {"type": "FeatureCollection", "features": feats,
                                 "meta": {"source": "abuse.ch Feodo Tracker + ip-api", "realtime": True}})
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


def _parse_gdelt_pointdata(text: str):
    feats = []
    for line in text.strip().split("\n"):
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        try:
            lat, lon = float(parts[0]), float(parts[1])
        except ValueError:
            continue
        if lat == 0 and lon == 0:
            continue
        name = re.sub(r"<[^>]*>", "", parts[2]).strip()[:160]
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                      "properties": {"name": name, "url": parts[3] if len(parts) > 3 else ""}})
    return feats


@router.get("/gdelt")
async def gdelt_news():
    """GDELT 全球新闻地理热点(DOC pointdata)。上游限流较严，缓存30分钟，失败回退上次/空。"""
    key, now = "gdelt", time.time()
    if key in _cache and now - _cache[key][0] < 1800:
        return _cache[key][1]
    empty = {"type": "FeatureCollection", "features": [], "meta": {"source": "GDELT", "note": "上游限流或暂无数据，稍后自动刷新"}}

    def fallback(status: str) -> dict:
        cached_at, payload = _cache.get(key, (None, empty))
        # Add response metadata without poisoning the reusable successful cache.
        return {**payload, "meta": {**payload.get("meta", {}), "stale": True,
                "upstream_status": status, "cached_at": cached_at,
                "source_updated_at": cached_at}}

    q = quote("conflict OR protest OR disaster OR attack")
    url = f"https://api.gdeltproject.org/api/v2/doc/doc?query={q}&mode=pointdata&format=csv&timespan=24h&maxrecords=200"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.get(url, headers={"User-Agent": "Mozilla/5.0 GGIP/1.0"})
        if r.status_code != 200 or "<!DOCTYPE" in r.text or "limit" in r.text.lower():
            return fallback(f"HTTP {r.status_code} or rate-limited payload")
        feats = _parse_gdelt_pointdata(r.text)
        if not feats:
            return fallback("empty or unparseable payload")
        return _store(key, now, {"type": "FeatureCollection", "features": feats,
                                 "meta": {"source": "GDELT DOC 2.0", "realtime": True,
                                          "stale": False, "upstream_status": "ok",
                                          "cached_at": now, "source_updated_at": now}})
    except Exception:  # noqa: BLE001
        return fallback("request failed")


# ── 批次四：CCTV / 互联网中断 / 海事要冲 / 制裁检索 / Telegram ────────────────────


# ── CCTV 追加机构的解析器（纯函数，便于单测；端点均为各机构公开 API，
#    来源参考 OSIRIS 开源实现的同名机构接口） ────────────────────────────────

def _cctv_taiwan(cams: list) -> list:
    """台湾交通部公路局 THB：快照 = html 页面地址 + /snapshot（直出 JPEG）。"""
    out = []
    for c in cams or []:
        lat, lon = c.get("gisy"), c.get("gisx")
        page = (c.get("html") or "").rstrip("/")
        if not lat or not lon or not page:
            continue
        out.append((c.get("stakenumber") or "THB Camera", lon, lat,
                    f"{page}/snapshot", "THB 台湾公路局", "Taiwan"))
    return out


def _cctv_newzealand(xml_text: str) -> list:
    """新西兰 NZTA trafficnz：XML，相机位置取 journey 起点经纬度。"""
    out = []
    for block in re.findall(r"<camera>(.*?)</camera>", xml_text or "", re.S):
        def g(tag: str, _block: str = block) -> str | None:
            m = re.search(rf"<{tag}>(.*?)</{tag}>", _block, re.S)
            return m.group(1).strip() if m else None
        lat, lon, img = g("startLatitude"), g("startLongitude"), g("imageUrl")
        if not lat or not lon or not img:
            continue
        try:
            lat, lon = float(lat), float(lon)
        except ValueError:
            continue
        desc = (g("description") or "NZ Camera")[:70]
        hw = g("highway") or ""
        out.append((f"{hw} {desc}".strip(), lon, lat,
                    f"https://trafficnz.info{img}", "NZTA 新西兰", "New Zealand"))
    return out


def _cctv_oregon(items: dict) -> list:
    """俄勒冈 ODOT TripCheck：Esri 风格 JSON，快照 = RoadCams/cams/<filename>。"""
    out = []
    for f in (items or {}).get("features") or []:
        a = f.get("attributes") or {}
        lat, lon, fn = a.get("latitude"), a.get("longitude"), a.get("filename")
        if not lat or not lon or not fn:
            continue
        out.append((a.get("title") or "ODOT Camera", lon, lat,
                    f"https://tripcheck.com/RoadCams/cams/{fn}", "ODOT 俄勒冈", "Oregon"))
    return out


_HK_BOUNDS = (22.1, 22.6, 113.8, 114.5)  # (minLat, maxLat, minLon, maxLon)
_HK_TRAILING_KEY_RE = re.compile(r"\s*\[[^\]]*\]\s*$")


def _cctv_hongkong(xml_text: str) -> list:
    """香港运输署 CCTV：data.gov.hk 静态 XML 位置索引(~1000 路，免密钥)。
    来源参考 OSIRIS(github.com/simplifaisoul/osiris)开源实现的同名信源解析逻辑。"""
    out = []
    seen: set[str] = set()
    for block in re.findall(r"<image>(.*?)</image>", xml_text or "", re.S):
        def g(tag: str, _block: str = block) -> str | None:
            m = re.search(rf"<{tag}>(.*?)</{tag}>", _block, re.S)
            return unescape(m.group(1).strip()) if m else None

        key, url = g("key"), g("url")
        lat_s, lon_s = g("latitude"), g("longitude")
        if not key or not url or key in seen or not lat_s or not lon_s:
            continue
        try:
            lat, lon = float(lat_s), float(lon_s)
        except ValueError:
            continue
        min_lat, max_lat, min_lon, max_lon = _HK_BOUNDS
        if not (min_lat <= lat <= max_lat and min_lon <= lon <= max_lon):
            continue
        seen.add(key)
        desc = _HK_TRAILING_KEY_RE.sub("", g("description") or "")
        city = g("district") or g("region") or "Hong Kong"
        out.append((desc or f"HK Camera {key}", lon, lat, url, "运输署 香港", city))
    return out


def _cctv_caltrans(data: dict) -> list:
    """加州 Caltrans CCTV：ArcGIS FeatureServer 查询接口，免密钥。
    来源参考 OSIRIS(github.com/simplifaisoul/osiris)开源实现的同名信源解析逻辑。"""
    out = []
    for feature in (data or {}).get("features") or []:
        p = feature.get("attributes") or {}
        lat, lon, url = p.get("latitude"), p.get("longitude"), p.get("currentImageURL")
        if not lat or not lon or not url:
            continue
        name = p.get("locationName") or "Caltrans"
        city = p.get("nearbyPlace") or p.get("county") or "California"
        out.append((name, lon, lat, url, "Caltrans 加州", city))
    return out


def _cctv_nsw(data: dict) -> list:
    """新南威尔士 Live Traffic NSW(Transport for NSW，CC BY 4.0)：GeoJSON，href 直出 JPEG。"""
    out = []
    for f in (data or {}).get("features") or []:
        p = f.get("properties") or {}
        coords = (f.get("geometry") or {}).get("coordinates") or []
        href = p.get("href")
        if len(coords) < 2 or not href:
            continue
        out.append(((p.get("title") or "NSW Camera")[:80], coords[0], coords[1],
                    href, "Live Traffic NSW 澳洲", "New South Wales"))
    return out


def _cctv_ontario(cams: list) -> list:
    """安大略 511(OGL-Ontario)：每个站点含 1~3 个视角，取第一个启用的视角作快照，
    其余视角不展开(避免同一点重叠三个标记)。"""
    out = []
    for c in cams or []:
        lat, lon = c.get("Latitude"), c.get("Longitude")
        view = next((v for v in c.get("Views") or [] if v.get("Status") == "Enabled" and v.get("Url")), None)
        if not lat or not lon or not view:
            continue
        name = f"{c.get('Roadway') or ''} {c.get('Location') or ''}".strip()
        out.append((name[:80] or "Ontario 511 Camera", lon, lat, view["Url"],
                    "Ontario 511 加拿大", "Ontario"))
    return out


def _cctv_drivebc(cams: list) -> list:
    """不列颠哥伦比亚 DriveBC(OGL-BC)：跳过关闭/过期(marked_stale)的相机，
    图片路径是相对路径，补全域名。"""
    out = []
    for c in cams or []:
        coords = (c.get("location") or {}).get("coordinates") or []
        path = (c.get("links") or {}).get("imageDisplay")
        if len(coords) < 2 or not path or not c.get("is_on") or c.get("marked_stale"):
            continue
        name = c.get("name_override") or c.get("name") or "DriveBC Camera"
        out.append((name[:80], coords[0], coords[1], f"https://www.drivebc.ca{path}",
                    "DriveBC 加拿大", c.get("region_name") or "British Columbia"))
    return out


def _cctv_calgary(rows: list) -> list:
    """卡尔加里开放数据(OGL-Calgary，Socrata k7p9-kppz)：源里的图片链接是 http://，
    升级为 https 以免被 https 页面的混合内容拦截。"""
    out = []
    for r in rows or []:
        coords = (r.get("point") or {}).get("coordinates") or []
        url = (r.get("camera_url") or {}).get("url")
        if len(coords) < 2 or not url:
            continue
        if url.startswith("http://"):
            url = "https://" + url[len("http://"):]
        out.append(((r.get("camera_location") or "Calgary Camera")[:80], coords[0], coords[1],
                    url, "Open Calgary 加拿大", "Calgary"))
    return out


_CCTV_MI_COORD = re.compile(r"lat=(-?\d+\.\d+)&lon=(-?\d+\.\d+)")
_CCTV_MI_SRC = re.compile(r'src="([^"]+)"')


def _cctv_michigan(cams: list) -> list:
    """密歇根 MiDrive：坐标藏在 county 字段的链接（lat=..&lon=..）里，正则提取。"""
    out = []
    for c in cams or []:
        m = _CCTV_MI_COORD.search(c.get("county") or "")
        src = _CCTV_MI_SRC.search(c.get("image") or "")
        if not m or not src:
            continue
        name = f"{(c.get('route') or '').strip()}{(c.get('location') or '').strip()}".strip()
        out.append((name[:80] or "MiDrive Camera", float(m.group(2)), float(m.group(1)),
                    src.group(1), "MiDrive 密歇根", "Michigan"))
    return out


def _live_camera_features() -> list:
    """人工核实的直播摄像头固定清单 → GeoJSON Feature 列表。纯本地数据，不发起
    任何网络请求——供 /cctv(合并图层)与 /cctv/live(面板快速通道)共用。"""
    feats = []
    for name, props, coords in D.LIVE_CAMERAS:
        lon, lat = coords
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                      "properties": {"name": name, "kind": "live", **props}})
    return feats


@router.get("/cctv/live")
async def cctv_live():
    """监控摄像头面板的快速通道：只返回人工核实的直播摄像头(kind="live")，
    不触发 /cctv 合并端点里那 8 个交通局上游请求——避免面板"直播"分类的加载
    被无关的、可能缓慢或不可达的交通局接口拖住(2026-09-03，用户反馈直播分类
    卡在加载中排查后发现)。"""
    feats = _live_camera_features()
    return {"type": "FeatureCollection", "features": feats,
            "meta": {"source": "核实直播源", "count": len(feats), "realtime": True}}


@router.get("/cctv")
async def cctv():
    """监控画面：交通局静态快照(伦敦TfL / 华盛顿WSDOT / 新加坡LTA / 荷兰NDW /
    台湾THB / 新西兰NZTA / 俄勒冈ODOT / 密歇根MiDrive / 香港运输署 / 加州Caltrans /
    澳洲NSW / 安大略511 / 不列颠哥伦比亚DriveBC / 卡尔加里，
    kind="snapshot") 与经核实的公开直播摄像头(kind="live"，YouTube 嵌入播放)
    合并为同一图层。直播部分为人工核实的固定清单(见 osint_data.LIVE_CAMERAS)，
    不依赖上游请求，交通局快照即便全部失败也仍会返回。香港/加州两源解析逻辑
    参考 OSIRIS(github.com/simplifaisoul/osiris)开源实现。"""
    key, now = "cctv", time.time()
    if key in _cache and now - _cache[key][0] < 300:
        return _cache[key][1]
    feats: list = []

    async def tfl(client):
        r = await client.get("https://api.tfl.gov.uk/Place/Type/JamCam")
        out = []
        for c in r.json():
            lat, lon = c.get("lat"), c.get("lon")
            if lat is None or lon is None:
                continue
            img = next((p.get("value") for p in c.get("additionalProperties", []) if p.get("key") == "imageUrl"), None)
            out.append((c.get("commonName", "London JamCam"), lon, lat, img, "TfL 伦敦", "London"))
        return out

    async def wsdot(client):
        r = await client.get("https://data.wsdot.wa.gov/log/public/cameras.json")
        out = []
        for c in r.json():
            loc = c.get("CameraLocation") or {}
            lat, lon = loc.get("Latitude"), loc.get("Longitude")
            if not lat or not lon or not c.get("ImageURL"):
                continue
            out.append((c.get("Title", "WSDOT Camera"), lon, lat, c.get("ImageURL"), "WSDOT 华盛顿州", "Washington"))
        return out

    async def singapore(client):
        r = await client.get("https://api.data.gov.sg/v1/transport/traffic-images")
        out = []
        cams = (((r.json().get("items") or [{}])[0]).get("cameras")) or []
        for c in cams:
            loc = c.get("location") or {}
            if not loc.get("latitude") or not loc.get("longitude") or not c.get("image"):
                continue
            out.append((f"Camera {c.get('camera_id')}", loc["longitude"], loc["latitude"], c.get("image"), "LTA 新加坡", "Singapore"))
        return out

    async def ndw(client):
        r = await client.get("https://opendata.ndw.nu/cameras.json")
        out = []
        for c in (r.json() or [])[:1500]:
            lat, lon = c.get("lat"), c.get("lng") or c.get("lon")
            if not lat or not lon:
                continue
            out.append((c.get("name", "NL Camera"), lon, lat, c.get("imageUrl"), "RWS 荷兰", "Netherlands"))
        return out

    async def taiwan(client):
        r = await client.get("https://thbapp.thb.gov.tw/services/cctv/thb")
        return _cctv_taiwan(r.json())

    async def newzealand(client):
        r = await client.get("https://trafficnz.info/service/traffic/rest/4/cameras/all")
        return _cctv_newzealand(r.text)

    async def oregon(client):
        r = await client.get("https://www.tripcheck.com/Scripts/map/data/cctvinventory.js")
        return _cctv_oregon(r.json())

    async def michigan(client):
        r = await client.get("https://mdotjboss.state.mi.us/MiDrive/camera/list",
                             headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        return _cctv_michigan(r.json())

    async def hongkong(client):
        r = await client.get("https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml")
        return _cctv_hongkong(r.text)

    async def caltrans(client):
        r = await client.get(
            "https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/CCTV/FeatureServer/0/query"
            "?where=1%3D1&outFields=*&f=json")
        return _cctv_caltrans(r.json())

    async def nsw(client):
        r = await client.get("https://data.livetraffic.com/cameras/traffic-cam.json")
        return _cctv_nsw(r.json())

    async def ontario(client):
        r = await client.get("https://511on.ca/api/v2/get/cameras?format=json")
        return _cctv_ontario(r.json())

    async def drivebc(client):
        r = await client.get("https://www.drivebc.ca/api/webcams/")
        return _cctv_drivebc(r.json())

    async def calgary(client):
        r = await client.get("https://data.calgary.ca/resource/k7p9-kppz.json?$limit=5000")
        return _cctv_calgary(r.json())

    import asyncio
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "Mozilla/5.0 GGIP/1.0"}) as client:
        results = await asyncio.gather(tfl(client), wsdot(client), singapore(client), ndw(client),
                                       taiwan(client), newzealand(client), oregon(client), michigan(client),
                                       hongkong(client), caltrans(client),
                                       nsw(client), ontario(client), drivebc(client), calgary(client),
                                       return_exceptions=True)
    exc_count = 0
    for res in results:
        if isinstance(res, Exception):
            exc_count += 1
            continue
        for name, lon, lat, img, source, city in res:
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                          "properties": {"name": name, "feed_url": img, "source": source, "city": city,
                                         "kind": "snapshot"}})

    feats.extend(_live_camera_features())

    # 全部 14 个外部源都失败时只缓存 30 秒：否则一次网络抖动会把"空图层"
    # 按 5 分钟完整 TTL 钉住，上游恢复后用户仍拿不到画面（审查报告 2.4）。
    # 直播部分固定可用，失败与否按外部源整体计。
    ok_or_error = {"type": "FeatureCollection", "features": feats,
                   "meta": {"source": "监控画面(交通局快照+核实直播源)", "count": len(feats), "realtime": True}}
    if exc_count == len(results):
        _cache[key] = (now - 270, ok_or_error)   # 30 秒后到期
        return ok_or_error
    return _store(key, now, ok_or_error)


# ── 监控快照：窗口化查看 / 下载 / 历史影像 ──────────────────────────────────────
# 设计见 docs/superpowers/specs/2026-10-04-camera-viewer-design.md。
#
# 为什么必须有图片代理：跨域图片的 <a download> 会被浏览器忽略（退化为跳转打开），
# 而在浏览器里 fetch 取 blob 需要 CORS 头——实测 TfL、新加坡 LTA 的图片 CDN 都
# 不发 Access-Control-Allow-Origin。代理顺带成为"查看即留档"的落点。

# 实测于 2026-10-04：从 /osint/cctv 的真实结果（7676 个要素）中收集到的快照图片主机。
# 不按后缀或正则泛匹配——这是"本项目快照源实际使用的 CDN"的显式清单。
_CCTV_IMAGE_HOSTS = frozenset({
    "cwwp2.dot.ca.gov", "tripcheck.com", "www.drivebc.ca", "tdcctv.data.one.gov.hk",
    "s3-eu-west-1.amazonaws.com", "micamerasimages.net", "trafficnz.info",
    "webcams.transport.nsw.gov.au", "trafficcam.calgary.ca", "mdotjboss.state.mi.us",
    "images.data.gov.sg", "data.livetraffic.com",
})
_CCTV_MAX_IMAGE_BYTES = 8 * 1024 * 1024

# 原生历史能力（实测）：只有新加坡 LTA 的 traffic-images 接受 date_time 参数，
# 实测可回溯 ≥1 年。其余 13 个源的原图被上游原地覆盖，只能靠本平台归档。
_LTA_SINGAPORE_SOURCE = "LTA 新加坡"
_LTA_TRAFFIC_URL = "https://api.data.gov.sg/v1/transport/traffic-images"
_SGT = timezone(timedelta(hours=8))


def _allowed_cctv_hosts() -> set[str]:
    """静态实测清单 ∪ 当前相机清单里出现的图片主机。

    后者让白名单自我维护：某个源换了 CDN，或台湾 THB / 荷兰 NDW / 安大略 511
    这类当前取数失败的源恢复后，无需改代码即可下载（它们的图片主机现在无从实测）。
    """
    hosts = set(_CCTV_IMAGE_HOSTS)
    hit = _cache.get("cctv")
    if hit:
        for feature in ((hit[1] or {}).get("features") or []):
            url = (feature.get("properties") or {}).get("feed_url")
            host = urlparse(url).hostname if isinstance(url, str) else None
            if host:
                hosts.add(host.lower())
    return hosts


def _reject_cctv_url(url: str) -> str | None:
    """返回拒绝原因；通过则返回 None。"""
    parsed = urlparse(url or "")
    if parsed.scheme not in ("http", "https"):
        return "只允许 http/https"
    host = (parsed.hostname or "").lower()
    if host not in _allowed_cctv_hosts():
        return f"主机不在监控快照白名单内: {host or '(空)'}"
    return None


async def _fetch_cctv_image(url: str) -> tuple[bytes, str]:
    """抓取一张快照图。重定向后**重新校验最终主机**——否则白名单可被一次跳转绕过。"""
    async with httpx.AsyncClient(timeout=25, headers={"User-Agent": "Mozilla/5.0 GGIP/1.0"},
                                 follow_redirects=True) as client:
        response = await client.get(url)
        response.raise_for_status()
        final_host = (urlparse(str(response.url)).hostname or "").lower()
        if final_host not in _allowed_cctv_hosts():
            raise ValueError(f"重定向到了白名单外的主机: {final_host or '(空)'}")
        ctype = (response.headers.get("content-type") or "").lower()
        if ctype and not ctype.startswith("image/"):
            raise ValueError(f"上游返回的不是图片（{ctype}）")
        data = response.content
        if len(data) > _CCTV_MAX_IMAGE_BYTES:
            raise ValueError("图片超过大小上限")
        if not data:
            raise ValueError("上游返回空图片")
        return data, ctype or "image/jpeg"


def _require_cam(cam: str) -> None:
    if not camera_archive.valid_cam_key(cam):
        raise HTTPException(status_code=400, detail="非法的相机标识")


def _image_response(data: bytes, ctype: str, filename: str | None) -> Response:
    headers = {"Cache-Control": "no-store"}
    if filename:
        # 下载：让浏览器直接落盘。文件名只含 ASCII 与短横线，避免 Content-Disposition 编码问题
        headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    return Response(content=data, media_type=ctype, headers=headers)


def _frame_filename(cam: str, taken_at: str) -> str:
    safe = re.sub(r"[^0-9A-Za-z]+", "-", taken_at or "").strip("-") or "frame"
    return f"cctv-{cam.replace(':', '-')}-{safe}.jpg"


@router.get("/cctv/snapshot")
async def cctv_snapshot(cam: str = Query(...), url: str = Query(...), download: bool = Query(False)):
    """代理一张快照图并**顺便留档**（查看即留档）。

    归档失败不影响看图：拿不到本地副本时照旧把上游图片回给浏览器，宁可没留档，
    也不能因为磁盘问题让用户看不到画面。
    """
    _require_cam(cam)
    reason = _reject_cctv_url(url)
    if reason:
        raise HTTPException(status_code=400, detail=reason)
    try:
        data, ctype = await _fetch_cctv_image(url)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"上游取图失败: {local_data.err_text(exc)}") from exc

    taken_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    try:
        # save_frame 末尾的保留淘汰会全盘 rglob 扫描，挪线程跑，别占事件循环
        #（审查报告 2.7；留档失败不影响看图）
        await asyncio.to_thread(camera_archive.save_frame, cam, data, taken_at, "archive")
    except Exception:  # noqa: BLE001 — 留档是尽力而为，不能拖垮看图
        pass
    return _image_response(data, ctype, _frame_filename(cam, taken_at) if download else None)


@router.get("/cctv/history")
async def cctv_history(cam: str = Query(...), source: str = Query("")):
    """某相机可用的历史帧 + 该来源是否支持上游原生历史。"""
    _require_cam(cam)
    native = (source or "").strip() == _LTA_SINGAPORE_SOURCE
    note = ("上游提供按时刻回溯（实测可回溯 ≥1 年），可选任意时刻取图"
            if native else
            "上游只保留当前画面、原图被原地覆盖，不提供历史；下列帧均为本平台查看时留存")
    return {"cam": cam, "source": source,
            "native_history": native, "native_note": note,
            "frames": camera_archive.list_frames(cam),
            "stats": camera_archive.stats()}


@router.get("/cctv/history/frame")
async def cctv_history_frame(cam: str = Query(...), file: str = Query(...), download: bool = Query(False)):
    """取一帧本平台留存的画面。"""
    _require_cam(cam)
    # 只允许索引里登记过的文件名，杜绝用 file 参数做路径穿越
    entry = next((f for f in camera_archive.list_frames(cam) if f.get("file") == file), None)
    if entry is None:
        raise HTTPException(status_code=404, detail="该帧不在归档索引中")
    path = camera_archive.camera_dir(cam) / file
    try:
        data = path.read_bytes()
    except OSError as exc:
        raise HTTPException(status_code=404, detail="该帧文件已不存在") from exc
    return _image_response(data, "image/jpeg", _frame_filename(cam, str(entry.get("t", ""))) if download else None)


@router.get("/cctv/history/upstream")
async def cctv_history_upstream(cam: str = Query(...), at: str = Query(...),
                                lat: float = Query(...), lon: float = Query(...),
                                download: bool = Query(False)):
    """向上游回溯某一时刻的画面（目前仅新加坡 LTA 支持），并把它按**该历史时刻**留档。"""
    _require_cam(cam)
    try:
        when = datetime.fromisoformat(at.replace("Z", "+00:00"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="at 必须是 ISO 时间") from exc
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)

    # 该接口的 date_time 按**新加坡本地时**解释（实测：传 UTC 会整体差 8 小时）
    params = {"date_time": when.astimezone(_SGT).strftime("%Y-%m-%dT%H:%M:%S")}
    try:
        async with httpx.AsyncClient(timeout=25, headers={"User-Agent": "Mozilla/5.0 GGIP/1.0"}) as client:
            response = await client.get(_LTA_TRAFFIC_URL, params=params)
            response.raise_for_status()
            items = (response.json() or {}).get("items") or []
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"上游历史查询失败: {local_data.err_text(exc)}") from exc
    if not items:
        raise HTTPException(status_code=404, detail="该时刻上游没有可用画面")

    cameras = items[0].get("cameras") or []
    best, best_d = None, None
    for camera in cameras:
        loc = camera.get("location") or {}
        try:
            d = abs(float(loc["latitude"]) - lat) + abs(float(loc["longitude"]) - lon)
        except (KeyError, TypeError, ValueError):
            continue
        if best_d is None or d < best_d:
            best, best_d = camera, d
    # 相机不会移动；容差取 ~0.02°（约 2 km），只为吸收各地坐标系的小差异，
    # 不足以把"另一台相机"错配进来
    if best is None or best_d is None or best_d > 0.02:
        raise HTTPException(status_code=404, detail="该时刻上游没有这台相机")

    url = best.get("image")
    if not isinstance(url, str) or not url:
        raise HTTPException(status_code=404, detail="该时刻的相机没有画面地址")
    reason = _reject_cctv_url(url)
    if reason:
        raise HTTPException(status_code=400, detail=reason)
    try:
        data, ctype = await _fetch_cctv_image(url)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"上游取图失败: {local_data.err_text(exc)}") from exc

    taken = str(items[0].get("timestamp") or params["date_time"])
    try:
        # 同 cctv/snapshot：留档与全盘淘汰挪线程（审查报告 2.7）
        await asyncio.to_thread(camera_archive.save_frame, cam, data, taken, "upstream")
    except Exception:  # noqa: BLE001
        pass
    return _image_response(data, ctype, _frame_filename(cam, taken) if download else None)


@router.delete("/cctv/history")
async def cctv_history_clear(cam: str = Query(...)):
    """清空某相机的本平台归档。"""
    _require_cam(cam)
    return {"cam": cam, "removed": camera_archive.clear_camera(cam)}


# ── NASA EONET 自然事件（野火/风暴/火山/冰山等；免密钥，借鉴 OSIRIS 同款信源） ──

_EONET_CATEGORY_ZH = {
    "Wildfires": "野火", "Severe Storms": "强风暴", "Volcanoes": "火山",
    "Sea and Lake Ice": "海/湖冰", "Floods": "洪水", "Earthquakes": "地震",
    "Drought": "干旱", "Dust and Haze": "沙尘/霾", "Landslides": "滑坡",
    "Snow": "降雪", "Water Color": "水色异常", "Temperature Extremes": "极端温度",
    "Manmade": "人为事件",
}


def _normalize_eonet(payload: dict) -> dict:
    """EONET v3 events → GeoJSON。多几何取最新一个；Polygon 取环均值作代表点。"""
    feats = []
    for ev in (payload or {}).get("events") or []:
        geoms = ev.get("geometry") or []
        if not geoms:
            continue
        g = geoms[-1]
        gt, coords = g.get("type"), g.get("coordinates")
        date = g.get("date")
        if gt == "Point" and isinstance(coords, list) and len(coords) >= 2:
            lon, lat = float(coords[0]), float(coords[1])
        elif gt == "Polygon" and coords:
            ring = coords[0] or []
            if not ring:
                continue
            # 用 bbox 中点作代表点（首尾闭合的重复顶点会带偏算术平均）
            xs = [float(c[0]) for c in ring]
            ys = [float(c[1]) for c in ring]
            lon = (min(xs) + max(xs)) / 2
            lat = (min(ys) + max(ys)) / 2
        else:
            continue
        cats = ev.get("categories") or [{}]
        cat = (cats[0] or {}).get("title") or "Unknown"
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 4), round(lat, 4)]},
            "properties": {
                "title": ev.get("title"),
                "category": cat,
                "category_zh": _EONET_CATEGORY_ZH.get(cat, cat),
                "date": date,
                "link": next((sd.get("url") for sd in ev.get("sources") or [] if sd.get("url")), None),
            },
        })
    return {"type": "FeatureCollection", "features": feats,
            "meta": {"source": "NASA EONET v3 (open events)", "count": len(feats), "realtime": True}}


@router.get("/eonet")
async def eonet():
    """NASA EONET 自然事件（open 状态，野火/风暴/火山/冰山/沙尘等）。GeoJSON 点。"""
    key, now = "eonet", time.time()
    if key in _cache and now - _cache[key][0] < 900:
        return _cache[key][1]
    try:
        async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
            r = await client.get("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=300")
            r.raise_for_status()
            payload = r.json()
    except (httpx.HTTPError, ValueError) as e:
        raise HTTPException(status_code=502, detail=f"EONET 不可达：{e!r}"[:120]) from e
    out = _normalize_eonet(payload)
    return _store(key, now, out)


# ── NASA FIRMS 活动火点（VIIRS/SUOMI NRT；需免费 FIRMS_MAP_KEY） ────────────────

@router.get("/firms")
async def firms(
    west: float = Query(-180), south: float = Query(-60),
    east: float = Query(180), north: float = Query(75),
    day: int = Query(1, ge=1, le=7),
):
    """NASA FIRMS 近实时活动火点（VIIRS_SNPP_NRT）。需免费 FIRMS_MAP_KEY；未配置时 enabled=false。"""
    if not key_store.is_configured("firms"):
        return {"type": "FeatureCollection", "features": [], "enabled": False,
                "note": "未配置 FIRMS_MAP_KEY。免费申请：https://firms.modaps.eosdis.nasa.gov/api/map_key/ ，"
                        "填入根目录 .env 或在左侧「密钥」面板手动填写即可启用。"}
    # 面积护栏：FIRMS area API 对查询范围有限制，钳制到合理 bbox
    west, east = max(-180.0, west), min(180.0, east)
    south, north = max(-90.0, south), min(90.0, north)
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise HTTPException(status_code=400, detail="bbox 无效")
    # 缓存键与上游 URL 用同一份取整 bbox：此前键取整、URL 原始精度，相邻 bbox
    # 会在 TTL 内互相拿到对方的火点集合（审查报告 2.6）
    q_west, q_south, q_east, q_north = round(west), round(south), round(east), round(north)
    key, now = f"firms:{q_west}:{q_south}:{q_east}:{q_north}:{day}", time.time()
    if key in _cache and now - _cache[key][0] < 300:
        return _cache[key][1]

    async def _call(map_key: str) -> httpx.Response:
        url = (f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{map_key}"
               f"/VIIRS_SNPP_NRT/{q_west},{q_south},{q_east},{q_north}/{day}")
        async with httpx.AsyncClient(timeout=30, headers={"User-Agent": "GGIP/1.0"}) as client:
            return await client.get(url)

    try:
        r = await request_with_rotation("firms", _call, field="map_key")
    except httpx.HTTPError as e:
        # FIRMS 的 map_key 在请求网址路径里，repr(e) 会带完整网址——只保留状态码/类名
        raise HTTPException(status_code=502, detail=f"FIRMS 不可达：{upstream_error_text(e)}") from e
    if r is None:
        return {"type": "FeatureCollection", "features": [], "enabled": False, "note": "未配置 FIRMS_MAP_KEY"}
    try:
        r.raise_for_status()
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"FIRMS 不可达：{upstream_error_text(e)}") from e
    text = r.text
    rows = [ln.split(",") for ln in text.strip().splitlines() if ln.strip()]
    feats = []
    for row in rows[1:]:  # 首行表头：latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight
        if len(row) < 10:
            continue
        try:
            lat, lon = float(row[0]), float(row[1])
            bright = float(row[2]) if row[2] else None
        except ValueError:
            continue
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"bright": bright, "acq_date": row[5],
                           "acq_time": row[6], "confidence": row[9], "daynight": row[13] if len(row) > 13 else ""},
        })
    return _store(key, now, {"type": "FeatureCollection", "features": feats,
                             "enabled": True,
                             "meta": {"source": "NASA FIRMS VIIRS_SNPP_NRT", "count": len(feats), "realtime": True}})


_COUNTRY_CENTROIDS = {
    "AF": [65, 33], "AL": [20, 41], "DZ": [3, 28], "AO": [18.5, -12.5], "AR": [-64, -34], "AM": [45, 40],
    "AU": [134, -25], "AT": [14, 47.5], "AZ": [50, 40.5], "BD": [90, 24], "BY": [28, 53], "BE": [4, 50.8],
    "BR": [-51, -10], "BG": [25.5, 42.7], "KH": [105, 12.5], "CM": [12, 6], "CA": [-96, 62], "CL": [-71, -30],
    "CN": [105, 35], "CO": [-72, 4], "CD": [24, -3], "CG": [15.8, -0.2], "HR": [16, 45.2], "CU": [-79.5, 22],
    "CZ": [15.5, 49.8], "DK": [10, 56], "EC": [-78.5, -2], "EG": [30, 27], "ET": [39.5, 9], "FI": [26, 64],
    "FR": [2, 46], "DE": [10, 51], "GH": [-1.5, 8], "GR": [22, 39], "GT": [-90.4, 15.5], "HN": [-86.6, 14.8],
    "HU": [19.5, 47], "IN": [79, 22], "ID": [120, -5], "IR": [53, 32], "IQ": [44, 33], "IE": [-8, 53],
    "IL": [34.8, 31.5], "IT": [12.5, 42.8], "JP": [138, 36], "JO": [36.5, 31], "KZ": [67, 48], "KE": [38, 1],
    "KW": [47.5, 29.5], "LB": [35.8, 33.9], "LY": [17, 27], "LT": [24, 55.5], "MG": [47, -19], "MY": [112, 3],
    "MX": [-102, 23.5], "MA": [-6, 32], "MZ": [35, -18.2], "MM": [96.5, 22], "NP": [84, 28.2], "NL": [5.5, 52.5],
    "NZ": [174, -41], "NG": [8, 10], "NO": [8, 62], "PK": [70, 30], "PS": [35.2, 31.9], "PA": [-80, 9],
    "PE": [-76, -10], "PH": [122, 12.5], "PL": [19.5, 52], "PT": [-8, 39.5], "RO": [25, 46], "RU": [100, 60],
    "SA": [45, 25], "SN": [-14.5, 14.5], "RS": [21, 44], "SG": [103.8, 1.35], "SK": [19.5, 48.7], "ZA": [24, -29],
    "KR": [128, 36], "ES": [-4, 40], "SD": [30, 15], "SE": [16, 62], "CH": [8, 47], "SY": [38, 35], "TW": [121, 23.7],
    "TZ": [35, -6], "TH": [101, 15], "TR": [35, 39], "UA": [32, 49], "AE": [54, 24], "GB": [-2, 54], "US": [-97, 38],
    "UZ": [65, 41.5], "VE": [-66, 8], "VN": [106, 16], "YE": [48, 15.5], "ZM": [28, -14], "ZW": [30, -20],
}


@router.get("/internet-outages")
async def internet_outages():
    """互联网中断监测(Georgia Tech IODA)。按国家定位的中断事件 GeoJSON 点。"""
    key, now = "ioda", time.time()
    if key in _cache and now - _cache[key][0] < 300:
        return _cache[key][1]
    ts = int(now)
    url = (f"https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events?from={ts - 86400}&until={ts}"
           "&entityType=country&limit=200")
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.get(url, headers={"User-Agent": "GGIP/1.0", "Accept": "application/json"})
            r.raise_for_status()
            events = r.json().get("data", [])
        feats = []
        for i, e in enumerate(events):
            code = (e.get("location") or "").split("/")[-1]
            cc = _COUNTRY_CENTROIDS.get(code)
            if not cc:
                continue
            jlon = ((i * 137.5) % 200 - 100) / 100 * 2
            jlat = ((i * 251.3) % 200 - 100) / 100 * 2
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [cc[0] + jlon, cc[1] + jlat]},
                          "properties": {"country": code, "score": e.get("score", 0),
                                         "datasource": (e.get("datasource", "") or "").replace("_", " "),
                                         "start": e.get("start"), "duration": e.get("duration")}})
        return _store(key, now, {"type": "FeatureCollection", "features": feats,
                                 "meta": {"source": "IODA (Georgia Tech)", "count": len(feats), "realtime": True}})
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


# 全球海运战略要冲（静态参照公开资料）。risk: critical/high/elevated/moderate/low
_CHOKEPOINTS = [
    ("霍尔木兹海峡", 56.25, 26.57, "约 2100 万桶/日 原油", "high"),
    ("马六甲海峡", 101.50, 2.50, "约 1600 万桶/日 原油", "moderate"),
    ("苏伊士运河", 32.34, 30.43, "约占全球贸易 12%", "elevated"),
    ("曼德海峡", 43.33, 12.58, "约 620 万桶/日 原油", "critical"),
    ("巴拿马运河", -79.68, 9.08, "约占全球贸易 5%", "low"),
    ("土耳其海峡", 29.07, 41.12, "约 300 万桶/日 原油", "moderate"),
    ("丹麦海峡", 12.60, 55.70, "约 320 万桶/日 原油", "low"),
    ("好望角", 18.47, -34.36, "苏伊士替代航线", "low"),
    ("台湾海峡", 119.00, 24.00, "约 88% 大型船舶经过", "elevated"),
    ("龙目海峡", 115.72, -8.47, "马六甲替代航线", "low"),
]


@router.get("/chokepoints")
async def chokepoints():
    """全球海运战略要冲(静态)。前端叠加实时 AIS 船舶计数实现态势增强。"""
    return {"type": "FeatureCollection",
            "meta": {"static": True, "note": "要冲位置为静态参照；实时船舶数由前端 AIS 叠加"},
            "features": [
                {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                 "properties": {"name": n, "traffic": t, "risk": risk}}
                for n, lon, lat, t, risk in _CHOKEPOINTS
            ]}


# ── OFAC 制裁检索（OpenSanctions us_ofac_sdn，CC-BY）──
_SDN_URL = "https://data.opensanctions.org/datasets/latest/us_ofac_sdn/targets.simple.csv"
_sdn: dict = {"ts": 0.0, "rows": []}


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^0-9a-z一-鿿\s]+", " ", (s or "").lower())).strip()


async def _load_sdn():
    now = time.time()
    if _sdn["rows"] and now - _sdn["ts"] < 86400:
        return _sdn["rows"]
    import csv
    import io
    async with httpx.AsyncClient(timeout=40) as client:
        r = await client.get(_SDN_URL, headers={"Accept": "text/csv", "User-Agent": "GGIP/1.0"})
        r.raise_for_status()
        text = r.text
    reader = csv.DictReader(io.StringIO(text))
    rows = []
    for row in reader:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        aliases = [a.strip() for a in (row.get("aliases") or "").split(";") if a.strip()]
        rows.append({
            "id": row.get("id", ""), "schema": row.get("schema", "LegalEntity"), "name": name,
            "aliases": aliases, "countries": [c.strip() for c in (row.get("countries") or "").split(";") if c.strip()],
            "programs": [p.strip() for p in (row.get("program_ids") or row.get("programs") or "").split(";") if p.strip()],
            "_norm": [_norm(name)] + [_norm(a) for a in aliases],
        })
    _sdn["rows"], _sdn["ts"] = rows, now
    return rows


@router.get("/sanctions")
async def sanctions(query: str = Query("", min_length=0), schema: str = Query(""), limit: int = Query(25, ge=1, le=100)):
    """OFAC SDN 制裁名单检索(OpenSanctions 镜像)。按姓名/别名子串匹配,可按类型过滤。"""
    q = _norm(query)
    if len(q) < 2:
        return client_error({"query": query, "total": 0, "matches": [], "error": "查询至少需要2个字符"})
    try:
        rows = await _load_sdn()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"query": query, "total": 0, "matches": [], "error": f"名单加载失败: {exc}"})
    exact, sub = [], []
    seen = set()
    for e in rows:
        if schema and e["schema"] != schema:
            continue
        if any(n == q for n in e["_norm"]):
            bucket = exact
        elif any(q in n for n in e["_norm"]):
            bucket = sub
        else:
            continue
        if e["id"] in seen:
            continue
        seen.add(e["id"])
        bucket.append({k: e[k] for k in ("id", "schema", "name", "aliases", "countries", "programs")})
        if len(exact) + len(sub) >= limit * 4:
            break
    matches = (exact + sub)[:limit]
    return {"query": query, "schema": schema or None, "total": len(matches), "matches": matches,
            "source": "OpenSanctions / US OFAC SDN"}


# ── Telegram 公开频道地理解析 ──
_TG_CHANNELS = ["OSINTtechnical", "Faytuks", "Liveuamap", "war_monitor", "IntelCrab"]
_TG_PLACES = {
    "ukraine": [31.272, 49.487], "乌克兰": [31.272, 49.487], "kyiv": [30.523, 50.450], "基辅": [30.523, 50.450],
    "russia": [105.318, 61.524], "俄罗斯": [105.318, 61.524], "moscow": [37.617, 55.755], "莫斯科": [37.617, 55.755],
    "israel": [34.851, 31.046], "以色列": [34.851, 31.046], "gaza": [34.333, 31.416], "加沙": [34.333, 31.416],
    "iran": [53.688, 32.427], "伊朗": [53.688, 32.427], "lebanon": [35.862, 33.854], "黎巴嫩": [35.862, 33.854],
    "syria": [38.996, 34.802], "叙利亚": [38.996, 34.802], "yemen": [48.516, 15.552], "也门": [48.516, 15.552],
    "china": [104.195, 35.861], "中国": [104.195, 35.861], "taiwan": [120.960, 23.697], "台湾": [120.960, 23.697],
    "red sea": [40.0, 18.0], "红海": [40.0, 18.0], "sudan": [30.0, 15.0], "苏丹": [30.0, 15.0],
    "kharkiv": [36.23, 49.99], "kherson": [32.62, 46.64], "donetsk": [37.80, 48.00], "bakhmut": [38.0, 48.59],
    "tel aviv": [34.78, 32.08], "beirut": [35.50, 33.89], "damascus": [36.29, 33.51], "tehran": [51.39, 35.69],
}
_TG_RISK = ["war", "missile", "strike", "attack", "military", "conflict", "drone", "nuclear", "invasion",
            "killed", "destroyed", "frontline", "escalation", "shelling", "airstrike"]


def _tg_parse(html: str, channel: str):
    items = []
    block_re = re.compile(r'tgme_widget_message_text[^>]*>(.*?)</div>', re.S)
    date_re = re.compile(r'tgme_widget_message_date" href="(https://t\.me/[^"]+)"[^>]*>.*?datetime="([^"]+)"', re.S)
    dates = date_re.findall(html)
    for i, m in enumerate(block_re.findall(html)):
        text = re.sub(r"<br\s*/?>", "\n", m)
        text = re.sub(r"<[^>]+>", "", text).replace("&quot;", '"').replace("&amp;", "&").strip()
        if len(text) < 12:
            continue
        link = dates[i][0] if i < len(dates) else f"https://t.me/{channel}"
        items.append({"text": text[:280], "link": link, "channel": channel})
    return items[-8:]


@router.get("/telegram")
async def telegram():
    """Telegram 公开频道 OSINT 地理解析(t.me/s/ 预览,无需令牌)。按地名词典定位 + 风险评分。"""
    key, now = "telegram", time.time()
    if key in _cache and now - _cache[key][0] < 300:
        return _cache[key][1]
    import asyncio
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36"}

    async def fetch(client, ch):
        try:
            r = await client.get(f"https://t.me/s/{ch}", headers=headers)
            if r.status_code != 200:
                return []
            return _tg_parse(r.text, ch)
        except Exception:  # noqa: BLE001
            return []

    async with httpx.AsyncClient(timeout=12, follow_redirects=True) as client:
        results = await asyncio.gather(*[fetch(client, ch) for ch in _TG_CHANNELS])
    feats = []
    for arr in results:
        for it in arr:
            low = it["text"].lower()
            coords = None
            for kw, c in _TG_PLACES.items():
                if kw in low:
                    coords = c
                    break
            if not coords:
                continue
            risk = min(10, 1 + sum(2 for k in _TG_RISK if k in low))
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": coords},
                          "properties": {"text": it["text"], "link": it["link"], "channel": it["channel"], "risk": risk}})
    return _store(key, now, {"type": "FeatureCollection", "features": feats,
                             "meta": {"source": "Telegram 公开频道", "count": len(feats), "realtime": True}})


# ── 工具集成：Overpass(受限 OSM 查询) / OSRM(路线规划) ───────────────────────────

_OVERPASS_MAX_QUERY_LENGTH = 4096
_OVERPASS_MAX_SELECTORS = 12
_OVERPASS_MAX_SPAN_DEGREES = 3.0
_OVERPASS_MAX_RESPONSE_BYTES = 8 * 1024 * 1024
_OVERPASS_SELECTOR = re.compile(
    r"(?is)^(node|way|relation)"
    r"(?P<filters>(?:\[[^\[\]\r\n]+\])+?)"
    r"\(\s*(?P<s>-?\d+(?:\.\d+)?)\s*,\s*(?P<w>-?\d+(?:\.\d+)?)\s*,"
    r"\s*(?P<n>-?\d+(?:\.\d+)?)\s*,\s*(?P<e>-?\d+(?:\.\d+)?)\s*\)$"
)
_OVERPASS_ENVELOPE = re.compile(
    r"(?is)^\[out:json\]\[timeout:(?P<timeout>\d+)\];\s*"
    r"\(\s*(?P<body>.*?)\s*\);\s*out\s+geom;$"
)
_overpass_slots = asyncio.Semaphore(2)
# 单一 overpass-api.de 在部分网络环境下整体不可达（本地代理按 SNI 拦截），
# 与 humanitarian.py 的 _OVERPASS_MIRRORS 同款多镜像容错——记住上次成功的镜像，
# 后续请求优先尝试它，全部失败才报 502。两处各自维护一份镜像状态，不跨模块共享
# （同项目里 CBERS-4A/Sentinel-2 各自独立域名白名单的惯例一致）。
_OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
_overpass_ok_mirror: str | None = None


def _validate_overpass_query(query: str) -> str | None:
    """Allow tagged bbox selectors only; reject global/recursive Overpass programs."""
    if not query:
        return "查询为空"
    if len(query) > _OVERPASS_MAX_QUERY_LENGTH:
        return "查询过长"

    envelope = _OVERPASS_ENVELOPE.fullmatch(query.strip())
    if envelope is None:
        return "查询格式仅支持 [out:json][timeout:N];(...);out geom;"
    if int(envelope.group("timeout")) > 30:
        return "timeout 不得超过 30 秒"

    selectors = [part.strip() for part in envelope.group("body").split(";") if part.strip()]
    if not selectors or len(selectors) > _OVERPASS_MAX_SELECTORS:
        return f"selector 数量必须为 1-{_OVERPASS_MAX_SELECTORS}"

    for selector in selectors:
        match = _OVERPASS_SELECTOR.fullmatch(selector)
        if match is None or re.search(r"(?i)\b(?:around|area|bbox|id|newer|user|uid)\s*:", match.group("filters")):
            return "selector 必须是带标签过滤和显式 bbox 的 node/way/relation"
        try:
            south, west, north, east = (
                float(match.group(name)) for name in ("s", "w", "n", "e")
            )
        except ValueError:
            return "bbox 无效"
        if not (-90 <= south < north <= 90 and -180 <= west < east <= 180):
            return "bbox 无效"
        # 浮点容差：前端 bbox 常由视口导出，跨度可能算出 3.0000000000000036
        if north - south > _OVERPASS_MAX_SPAN_DEGREES + 1e-6 or east - west > _OVERPASS_MAX_SPAN_DEGREES + 1e-6:
            return "查询范围过大"
    return None


class _OverpassTooLarge(Exception):
    """响应体超过大小上限——这是该镜像本身的真实结果，不是连通性问题，
    不应触发换镜像重试（换了也大概率还是太大）。"""


async def _fetch_overpass_json(query: str, read_timeout: float = 35) -> dict:
    """按镜像顺序尝试，成功后记住可用镜像；全部连通性失败才抛出最后一个异常。"""
    global _overpass_ok_mirror
    order = ([_overpass_ok_mirror] if _overpass_ok_mirror else []) + [
        m for m in _OVERPASS_MIRRORS if m != _overpass_ok_mirror
    ]
    last_exc: Exception | None = None
    async with _overpass_slots:
        for url in order:
            try:
                async with httpx.AsyncClient(timeout=read_timeout) as client:
                    async with client.stream(
                        "POST", url, data={"data": query}, headers={"User-Agent": "GGIP/1.0"},
                    ) as response:
                        response.raise_for_status()
                        body = bytearray()
                        async for chunk in response.aiter_bytes(chunk_size=65536):
                            body.extend(chunk)
                            if len(body) > _OVERPASS_MAX_RESPONSE_BYTES:
                                raise _OverpassTooLarge()
                _overpass_ok_mirror = url
                return httpx.Response(200, content=bytes(body)).json()
            except _OverpassTooLarge:
                raise
            except (httpx.HTTPError, ValueError) as exc:
                last_exc = exc
                continue
    raise last_exc or httpx.HTTPError("Overpass 无可用镜像")


async def _fetch_one_mirror(url: str, query: str, read_timeout: float) -> dict:
    """向单个 Overpass 镜像取数；成功返回 {"elements": [...]}，失败抛异常。

    与 _fetch_overpass_json 的逐镜像串行不同，这里不维护全局「当前可用镜像」状态，
    供并行多镜像版本按镜像独立判定（谁成功、谁失败各自记录）。
    """
    async with httpx.AsyncClient(timeout=read_timeout) as client:
        async with client.stream(
            "POST", url, data={"data": query}, headers={"User-Agent": "GGIP/1.0"},
        ) as response:
            response.raise_for_status()
            body = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=65536):
                body.extend(chunk)
                if len(body) > _OVERPASS_MAX_RESPONSE_BYTES:
                    raise _OverpassTooLarge(url)
    return httpx.Response(200, content=bytes(body)).json()


async def _fetch_overpass_multi(query: str, read_timeout: float = 35) -> tuple[list[dict], list[dict]]:
    """并行向全部 Overpass 镜像取同一查询，返回 (elements, 各镜像状态)。

    速度优先：三个镜像返回的是同一份 OSM 库，只要有一个镜像先成功返回数据，
    立即返回该份结果，不再等其余慢/超时的镜像（它们标为 pending「未等待」）。
    这比「等全部镜像」在任一镜像慢时快得多。

    诚实披露：pending 明确表示「该镜像尚未返回时已取到别的镜像结果，未继续等待」，
    绝不把 pending 与 failed/empty 混写。只有「全部镜像都完成且无一成功」时，
    才返回完整状态（此时 pending 为空，每个镜像都是 ok/empty/failed/timeout/too_large）。
    """
    tasks = {u: asyncio.create_task(_fetch_one_mirror(u, query, read_timeout)) for u in _OVERPASS_MIRRORS}
    # 状态：按镜像原序记录；成功(有数据) 返回 ok，其余最终状态在下方填
    status: dict[str, str] = {u: "pending" for u in _OVERPASS_MIRRORS}
    elems_by_url: dict[str, list[dict]] = {}
    pending = set(tasks.values())

    while pending:
        done, _ = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
        for t in done:
            url = next(u for u, tk in tasks.items() if tk is t)
            pending.discard(t)
            try:
                data = t.result()
                els = data.get("elements", []) if isinstance(data, dict) else []
            except _OverpassTooLarge:
                status[url] = "too_large"
                continue
            except httpx.TimeoutException:
                status[url] = "timeout"
                continue
            except (httpx.HTTPError, ValueError):
                status[url] = "failed"
                continue
            # 成功拿到数据：立即返回（其余镜像保持 pending，未继续等待）
            status[url] = "ok" if els else "empty"
            elems_by_url[url] = els
            if els:
                # 首个有数据的镜像：返回结果，其余标 pending（取消在途任务）
                merged = _dedupe_elements([els])
                mirrors = [
                    {"url": u, "status": status[u],
                     "count": len(elems_by_url.get(u, []))}
                    for u in _OVERPASS_MIRRORS
                ]
                for t2 in pending:
                    t2.cancel()
                return merged, mirrors

    # 走到这里说明所有镜像都完成且无一返回数据（全部 empty/失败/超时/过大）
    merged: list[dict] = []
    mirrors = [
        {"url": u, "status": status[u], "count": len(elems_by_url.get(u, []))}
        for u in _OVERPASS_MIRRORS
    ]
    return merged, mirrors


def _dedupe_elements(groups: list[list[dict]]) -> list[dict]:
    """按 (type, id) 去重合并多组 Overpass elements。"""
    seen: set[tuple[str, int]] = set()
    merged: list[dict] = []
    for els in groups:
        for el in els:
            t = el.get("type")
            elid = el.get("id")
            if not isinstance(t, str) or not isinstance(elid, int):
                merged.append(el)
                continue
            key = (t, elid)
            if key in seen:
                continue
            seen.add(key)
            merged.append(el)
    return merged


def _overpass_to_geojson(data: dict, limit: int | None = 8000) -> dict:
    """把 Overpass 的 elements 转成 GeoJSON FeatureCollection。

    从 /overpass 端点提取出来，供「区域数据集」复用——两处必须用同一套转换规则
    （尤其 relation 只取 way member、闭合 way 才算 Polygon），否则同一个选区在
    「区域数据导出」和「下载到本地」两条路径上会得到不同的几何。
    """
    feats = []
    for el in (data.get("elements", []) if limit is None else data.get("elements", [])[:limit]):
        t = el.get("type")
        tags = el.get("tags", {}) or {}
        if t == "node" and el.get("lat") is not None:
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [el["lon"], el["lat"]]},
                          "properties": tags})
        elif t == "way" and el.get("geometry"):
            coords = [[g["lon"], g["lat"]] for g in el["geometry"]]
            if len(coords) < 2:
                continue
            closed = coords[0] == coords[-1] and len(coords) >= 4
            geom = ({"type": "Polygon", "coordinates": [coords]} if closed
                    else {"type": "LineString", "coordinates": coords})
            feats.append({"type": "Feature", "geometry": geom, "properties": tags})
        elif t == "relation":
            for m in el.get("members", []):
                if m.get("type") == "way" and m.get("geometry"):
                    coords = [[g["lon"], g["lat"]] for g in m["geometry"]]
                    if len(coords) >= 2:
                        feats.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords},
                                      "properties": tags})
    return {"type": "FeatureCollection", "features": feats, "meta": {"count": len(feats), "source": "Overpass API"}}


@router.post("/overpass")
async def overpass(payload: dict = Body(...)):
    """Execute a bounded tagged-bbox Overpass query and return GeoJSON.

    并行打全部 Overpass 镜像（同一 OSM 库、不同接入点），按 (type,id) 去重合并；
    meta.mirrors 逐镜像披露 ok/empty/failed/timeout/too_large，诚实反映实际来源。
    """
    q = ((payload or {}).get("query") or "").strip()
    validation_error = _validate_overpass_query(q)
    if validation_error:
        return client_error(
            {"type": "FeatureCollection", "features": [], "error": validation_error, "error_code": "validation"}
        )
    try:
        elements, mirrors = await _fetch_overpass_multi(q)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": f"Overpass 失败: {exc}", "error_code": "upstream"})

    if not elements and not any(m["status"] == "ok" for m in mirrors):
        # 全部镜像均未返回任何元素：可能是空结果，也可能是全部失败/超时/过大。
        # 诚实区分——若存在「失败而非空」的镜像，不能伪装成「0 结果」。
        hard = [m for m in mirrors if m["status"] in ("failed", "timeout", "too_large")]
        if hard and not any(m["status"] == "ok" for m in mirrors):
            return upstream_error({
                "type": "FeatureCollection", "features": [],
                "meta": {"count": 0, "source": "Overpass API", "mirrors": mirrors},
                "error": "Overpass 全部镜像不可用或无结果",
                "error_code": "noMirrors",
            })

    fc = _overpass_to_geojson({"elements": elements}, limit=None)
    ok_urls = [m["url"] for m in mirrors if m["status"] == "ok"]
    fc["meta"] = {
        "count": fc["meta"]["count"],
        "source": "Overpass API",
        "mirrors": mirrors,
        "used_mirrors": ok_urls,
    }
    return fc


def _bld_height(tags: dict) -> float:
    """从 OSM 标签推断建筑高度（米）：height > 楼层×3.2 > 默认 6。"""
    h = tags.get("height") or tags.get("building:height")
    if h:
        try:
            return max(1.0, float(str(h).replace("m", "").replace(",", ".").split()[0]))
        except (ValueError, IndexError):
            pass
    lv = tags.get("building:levels") or tags.get("levels")
    if lv:
        try:
            return max(3.0, float(str(lv).split(";")[0].split(",")[0]) * 3.3)
        except (ValueError, IndexError):
            pass
    # 无高度/楼层标签时给一个可读的城市默认高度（约 4 层），以呈现立体
    return 12.0


def _bld_min_height(tags: dict) -> float:
    """建筑离地基座高度（架空/悬空建筑）。"""
    v = tags.get("min_height")
    if v:
        try:
            return max(0.0, float(str(v).replace("m", "").split()[0]))
        except (ValueError, IndexError):
            pass
    lv = tags.get("building:min_level")
    if lv:
        try:
            return max(0.0, float(lv) * 3.2)
        except ValueError:
            pass
    return 0.0


@router.get("/buildings")
async def buildings(bbox: str = Query(..., description="视野包围盒 w,s,e,n（经纬度）")):
    """OSM 建筑轮廓（含高度，供三维拉伸）。仅街区级范围可查，过大则拒绝以免 Overpass 超载。"""
    try:
        w, s, e, n = (float(x) for x in bbox.split(","))
    except (ValueError, TypeError):
        return upstream_error({"type": "FeatureCollection", "features": [], "error": "bbox 无效"})
    if e < w:
        w, e = e, w
    if n < s:
        s, n = n, s
    # 面积保护：建筑极密，范围过大直接返回空（前端应放大到街区级再显示）
    if (e - w) > 0.06 or (n - s) > 0.06:
        return {"type": "FeatureCollection", "features": [], "note": "范围过大，请放大到街区级别再显示建筑"}

    key = f"bld:{round(w, 3)},{round(s, 3)},{round(e, 3)},{round(n, 3)}"
    now = time.time()
    hit = _cache_for_key(key).get(key)
    if hit and now - hit[0] < 3600:
        return hit[1]

    q = ("[out:json][timeout:50];("
         f'way["building"]({s},{w},{n},{e});'
         f'relation["building"]["type"="multipolygon"]({s},{w},{n},{e});'
         ");out geom;")
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            r = await client.post("https://overpass-api.de/api/interpreter",
                                  data={"data": q}, headers={"User-Agent": "GGIP/1.0"})
            r.raise_for_status()
            data = r.json()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": f"Overpass 失败: {exc}"})

    feats: list = []

    def _add_poly(coords: list, tags: dict) -> None:
        if len(coords) < 4:
            return
        if coords[0] != coords[-1]:
            coords = coords + [coords[0]]
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [coords]},
            "properties": {
                "height": round(_bld_height(tags), 1),
                "min_height": round(_bld_min_height(tags), 1),
                "name": tags.get("name"),
                "building": tags.get("building"),
            },
        })

    for el in data.get("elements", [])[:7000]:
        t = el.get("type")
        tags = el.get("tags", {}) or {}
        if t == "way" and el.get("geometry"):
            _add_poly([[g["lon"], g["lat"]] for g in el["geometry"]], tags)
        elif t == "relation":
            for m in el.get("members", []):
                if m.get("type") == "way" and m.get("role", "outer") in ("outer", "") and m.get("geometry"):
                    _add_poly([[g["lon"], g["lat"]] for g in m["geometry"]], tags)

    out = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "OpenStreetMap via Overpass"}}
    return _store(key, now, out)


# ── 三维路网（立交桥/高架/隧道，供 deck.gl PathLayer 叠加渲染） ──────────────────

_ROAD3D_LAYER_HEIGHT_M = 6.0  # OSM layer 每级对应的近似米数（示意性，非精确测绘高程）

_ROAD3D_HIGHWAYS = (
    "motorway|trunk|primary|secondary|tertiary"
    "|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link"
)

_ROAD3D_WIDTHS = {
    "motorway": 8.0, "motorway_link": 5.0, "trunk": 7.0, "trunk_link": 4.5,
    "primary": 6.0, "primary_link": 4.0, "secondary": 5.0, "secondary_link": 3.5,
    "tertiary": 4.5, "tertiary_link": 3.5,
}


def _road3d_elevation(tags: dict) -> float:
    """从 OSM layer/bridge/tunnel 标签推断可视化高度（米）。

    OSM 的 layer 标签只是相对堆叠层级（通常 -5..5），不是真实测绘高程；这里只求
    "看得出立交桥在地面路上方跨过、隧道在下方穿过"的示意效果，不是精确到米的
    真实高度——跟图层里其它"近似"标注（国际日期变更线等）是同一个态度。
    """
    layer = None
    layer_raw = tags.get("layer")
    if layer_raw is not None:
        try:
            layer = int(float(str(layer_raw).split(";")[0].split(",")[0]))
        except (ValueError, IndexError):
            layer = None
    if layer is None:
        if str(tags.get("bridge", "")).lower() not in ("", "no"):
            layer = 1
        elif str(tags.get("tunnel", "")).lower() not in ("", "no"):
            layer = -1
        else:
            layer = 0
    return layer * _ROAD3D_LAYER_HEIGHT_M


def _road3d_width(tags: dict) -> float:
    """道路可视宽度（米），用于 PathLayer 的 getWidth——按道路等级估算，非实测路宽。
    刻意比真实路面宽度收窄（2026-09-04：用户反馈按接近真实车道宽度渲染时，
    互通立交处相邻匝道/上下行车道紧挨在一起会视觉上糊成一大片色块，分不清
    是几条道——跟"国际日期变更线"一样是示意性效果，宽度往小了取，靠前端叠加
    的深色描边（casing）区分相邻道路，而不是靠真实路宽本身撑开间距）。"""
    hw = tags.get("highway", "")
    if hw in _ROAD3D_WIDTHS:
        return _ROAD3D_WIDTHS[hw]
    lanes = tags.get("lanes")
    if lanes:
        try:
            return max(3.0, float(str(lanes).split(";")[0].split(",")[0]) * 2.0)
        except (ValueError, IndexError):
            pass
    return 3.5


_ROAD3D_DEFAULT_LANES = {
    "motorway": 4, "trunk": 4, "primary": 4, "secondary": 2, "tertiary": 2,
    "motorway_link": 1, "trunk_link": 1, "primary_link": 1, "secondary_link": 1, "tertiary_link": 1,
}
_ROAD3D_LANE_WIDTH_M = 3.25  # 车道线/人行横道用的近似单车道宽（示意）


def _road3d_lanes(tags: dict) -> tuple[int, bool]:
    """(总车道数, 是否来自 OSM lanes 标签)。无标签或标签离谱(0 / >12)时按道路等级给默认值，
    并标记 False——前端据此说明"车道数为按等级估算，非实测"，不把默认值当真实数据展示。"""
    default = _ROAD3D_DEFAULT_LANES.get(tags.get("highway", ""), 2)
    raw = tags.get("lanes")
    if raw is not None:
        try:
            n = int(float(str(raw).split(";")[0].split(",")[0]))
            if 1 <= n <= 12:
                return n, True
        except (ValueError, IndexError):
            pass
    return default, False


def _road3d_oneway(tags: dict) -> bool:
    ow = str(tags.get("oneway", "")).lower()
    if ow in ("yes", "true", "1", "-1"):
        return True
    if ow in ("no", "false", "0"):
        return False
    return tags.get("highway") == "motorway" or tags.get("junction") == "roundabout"


def _bearing_deg(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = math.pi / 180
    dl = (lon2 - lon1) * r
    y = math.sin(dl) * math.cos(lat2 * r)
    x = math.cos(lat1 * r) * math.sin(lat2 * r) - math.sin(lat1 * r) * math.cos(lat2 * r) * math.cos(dl)
    return (math.atan2(y, x) / r + 360) % 360


def _dist_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = math.pi / 180
    dx = (lon2 - lon1) * r * math.cos((lat1 + lat2) / 2 * r)
    dy = (lat2 - lat1) * r
    return math.hypot(dx, dy) * 6371008.8


def _parse_road3d_crossings(elements: list[dict]) -> list[dict]:
    """人行横道 → Point features（kind=crossing）。
    · crossing 节点：落在某条已取到的道路上，取该路段走向，过街方向 = 走向 ±90°，
      长度 = 车道数×单车道宽 + 余量；找不到所属道路（如落在未取的小街上）或 crossing=unmarked 的跳过；
    · footway=crossing 的 way：用它自己的走向和长度。
    OSM 里带 crossing 标记的节点在很多地区并不全，这里只画有数据的。"""
    road_by_node: dict[int, tuple[dict, int]] = {}
    for el in elements:
        if el.get("type") != "way" or not el.get("geometry") or not el.get("nodes"):
            continue
        tags = el.get("tags") or {}
        if tags.get("highway") not in _ROAD3D_WIDTHS:
            continue
        for i, nid in enumerate(el["nodes"]):
            road_by_node.setdefault(nid, (el, i))

    feats: list[dict] = []

    def add(lon: float, lat: float, walk: float, length: float, elev: float) -> None:
        feats.append({
            "type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"kind": "crossing", "walk_bearing": round(walk % 360, 1),
                           "length_m": round(length, 1), "elevation": elev},
        })

    for el in elements:
        tags = el.get("tags") or {}
        if el.get("type") == "node" and tags.get("highway") == "crossing":
            if str(tags.get("crossing", "")).lower() == "unmarked":
                continue
            hit = road_by_node.get(el.get("id"))
            if not hit or el.get("lon") is None or el.get("lat") is None:
                continue
            way, i = hit
            g = way["geometry"]
            a, b = g[max(i - 1, 0)], g[min(i + 1, len(g) - 1)]
            if a is b or (a.get("lon"), a.get("lat")) == (b.get("lon"), b.get("lat")):
                continue
            road_bearing = _bearing_deg(a["lon"], a["lat"], b["lon"], b["lat"])
            lanes, _ = _road3d_lanes(way.get("tags") or {})
            add(el["lon"], el["lat"], road_bearing + 90, lanes * _ROAD3D_LANE_WIDTH_M + 1.0,
                _road3d_elevation(way.get("tags") or {}))
        elif el.get("type") == "way" and tags.get("footway") == "crossing" and el.get("geometry"):
            g = el["geometry"]
            if len(g) < 2:
                continue
            a, b = g[0], g[-1]
            length = _dist_m(a["lon"], a["lat"], b["lon"], b["lat"])
            if length < 2:
                continue
            add((a["lon"] + b["lon"]) / 2, (a["lat"] + b["lat"]) / 2,
                _bearing_deg(a["lon"], a["lat"], b["lon"], b["lat"]), length, _road3d_elevation(tags))
    return feats


def _parse_road3d_elements(elements: list[dict]) -> list[dict]:
    """把 Overpass elements（仅取带展开几何的 way）转成带高度/宽度属性的 LineString features。"""
    feats: list[dict] = []
    for el in elements:
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        tags = el.get("tags", {}) or {}
        coords = [[g["lon"], g["lat"]] for g in el["geometry"] if g.get("lon") is not None and g.get("lat") is not None]
        if len(coords) < 2:
            continue
        lanes, lanes_tagged = _road3d_lanes(tags)
        feats.append({
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {
                "lanes": lanes,
                "lanes_tagged": lanes_tagged,
                "oneway": _road3d_oneway(tags),
                "elevation": round(_road3d_elevation(tags), 1),
                "width": round(_road3d_width(tags), 1),
                "highway": tags.get("highway"),
                "bridge": str(tags.get("bridge", "")).lower() not in ("", "no"),
                "tunnel": str(tags.get("tunnel", "")).lower() not in ("", "no"),
                "name": tags.get("name"),
            },
        })
    return feats


_OVERPASS_MIRRORS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)
_overpass_ok: str | None = None


async def _fetch_overpass_raw(query: str) -> dict:
    """按镜像顺序尝试（主站高峰期常 504），成功后记住可用镜像优先走它；全部失败抛最后一个异常。"""
    global _overpass_ok
    order = ([_overpass_ok] if _overpass_ok else []) + [m for m in _OVERPASS_MIRRORS if m != _overpass_ok]
    last: Exception | None = None
    for url in order:
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                r = await client.post(url, data={"data": query}, headers={"User-Agent": "GGIP/1.0"})
                r.raise_for_status()
                data = r.json()
            _overpass_ok = url
            return data
        except (httpx.HTTPError, ValueError) as exc:
            last = exc
    raise last or httpx.HTTPError("Overpass 无可用镜像")


@router.get("/roads3d")
async def roads3d(bbox: str = Query(..., description="视野包围盒 w,s,e,n（经纬度）")):
    """OSM 主干道路网络（含桥梁/隧道 layer 推断出的高度），供三维立交渲染。
    仅街区/城区级范围可查（比建筑物稍宽松——道路比建筑稀疏），过大则拒绝。"""
    try:
        w, s, e, n = (float(x) for x in bbox.split(","))
    except (ValueError, TypeError):
        return client_error({"type": "FeatureCollection", "features": [], "error": "bbox 无效"})
    if e < w:
        w, e = e, w
    if n < s:
        s, n = n, s
    if (e - w) > 0.08 or (n - s) > 0.08:
        return {"type": "FeatureCollection", "features": [], "note": "范围过大，请放大到城区级别再显示三维路网"}

    key = f"rd3d:{round(w, 3)},{round(s, 3)},{round(e, 3)},{round(n, 3)}"
    now = time.time()
    hit = _cache_for_key(key).get(key)
    if hit and now - hit[0] < 3600:
        return hit[1]

    bb = f"({s},{w},{n},{e})"
    q = (f'[out:json][timeout:50];(way["highway"~"^({_ROAD3D_HIGHWAYS})$"]{bb};'
         f'node["highway"="crossing"]{bb};way["footway"="crossing"]{bb};);out geom;')
    try:
        data = await _fetch_overpass_raw(q)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": f"Overpass 失败: {exc}"})

    elements = data.get("elements", [])
    roads = _parse_road3d_elements([e for e in elements if (e.get("tags") or {}).get("highway") in _ROAD3D_WIDTHS][:6000])
    crossings = _parse_road3d_crossings(elements)[:4000]
    out = {"type": "FeatureCollection", "features": roads + crossings,
           "meta": {"count": len(roads), "crossings": len(crossings), "source": "OpenStreetMap via Overpass"}}
    return _store(key, now, out)


@router.get("/route")
async def route(coords: str = Query(...), profile: str = Query("driving")):
    """OSRM 路线规划代理（对标 FacilMap 导航）。coords='lon,lat;lon,lat[;...]'。"""
    prof = profile if profile in ("driving", "walking", "cycling") else "driving"
    url = f"https://router.project-osrm.org/route/v1/{prof}/{coords}?overview=full&geometries=geojson&steps=true"
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.get(url, headers={"User-Agent": "GGIP/1.0"})
            r.raise_for_status()
            data = r.json()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": str(exc), "routes": []})
    if data.get("code") != "Ok" or not data.get("routes"):
        return upstream_error({"error": data.get("message", "无可用路线"), "routes": []})
    rt = data["routes"][0]
    steps = []
    for leg in rt.get("legs", []):
        for s in leg.get("steps", []):
            m = s.get("maneuver", {}) or {}
            steps.append({"type": m.get("type"), "modifier": m.get("modifier"),
                          "name": s.get("name") or "", "distance": s.get("distance", 0)})
    return {"geometry": rt["geometry"], "distance": rt["distance"], "duration": rt["duration"],
            "profile": prof, "steps": steps}


@router.get("/timezone")
async def timezone_lookup(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    """经纬度 → IANA 时区 + 当地时间。借用 Open-Meteo 的 timezone=auto 解析能力
    (免密钥，不请求任何天气变量，只要 timezone=auto 就会返回时区解析结果)。
    只缓存时区解析结果(不随时间变化)，当地时间用缓存的 UTC 偏移量现算，
    避免返回一个几十分钟前缓存下来的陈旧时间戳。"""
    key = f"tz:{round(lat, 2)}:{round(lon, 2)}"
    url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&timezone=auto"
    try:
        data = await _cached_get(key, url, ttl=86400)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": str(exc)})
    tz_name = data.get("timezone")
    offset_s = data.get("utc_offset_seconds")
    if tz_name is None or offset_s is None:
        return upstream_error({"error": "时区解析失败：上游未返回 timezone 字段"})
    # 用固定偏移量构造 tzinfo 而不是"UTC 时刻加偏移量再贴 UTC 标签"——后者数值
    # 正确但 isoformat() 会错误地带上 "+00:00" 后缀，谎称这是 UTC 时刻。
    local_now = datetime.now(timezone(timedelta(seconds=offset_s)))
    return {
        "timezone": tz_name,
        "abbreviation": data.get("timezone_abbreviation"),
        "utc_offset_seconds": offset_s,
        "local_time": local_now.isoformat(timespec="seconds"),
    }


# ── 专业地理/地质：高程剖面 + 点位地形地质 ──────────────────────────────────────

def _haversine_m(a, b) -> float:
    from math import radians, sin, cos, asin, sqrt
    lon1, lat1, lon2, lat2 = map(radians, [a[0], a[1], b[0], b[1]])
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * asin(sqrt(h))


@router.get("/elevation")
async def elevation(path: str = Query(...), samples: int = Query(80, ge=2, le=100)):
    """高程剖面：沿折线等距采样高程(Open-Meteo Elevation, 无密钥)。
    path='lon,lat;lon,lat[;...]'。返回剖面点 + 统计(距离/最高/最低/爬升/下降)。"""
    try:
        verts = [[float(x) for x in p.split(",")] for p in path.split(";") if "," in p]
    except ValueError:
        return upstream_error({"error": "路径格式错误", "profile": []})
    if len(verts) < 2:
        return client_error({"error": "至少需要 2 个点", "profile": []})
    cum = [0.0]
    for i in range(1, len(verts)):
        cum.append(cum[-1] + _haversine_m(verts[i - 1], verts[i]))
    total = cum[-1]
    pts = []  # (cum_dist, lon, lat)
    for k in range(samples):
        target = total * k / (samples - 1)
        j = 1
        while j < len(cum) - 1 and cum[j] < target:
            j += 1
        seg = cum[j] - cum[j - 1] or 1.0
        f = (target - cum[j - 1]) / seg
        lon = verts[j - 1][0] + (verts[j][0] - verts[j - 1][0]) * f
        lat = verts[j - 1][1] + (verts[j][1] - verts[j - 1][1]) * f
        pts.append((target, lon, lat))
    lats = ",".join(f"{p[2]:.5f}" for p in pts)
    lons = ",".join(f"{p[1]:.5f}" for p in pts)
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.get(f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}")
            r.raise_for_status()
            elev = r.json().get("elevation", [])
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"高程获取失败: {exc}", "profile": []})
    profile = [{"d": round(pts[i][0]), "e": elev[i]} for i in range(min(len(pts), len(elev))) if elev[i] is not None]
    if not profile:
        return upstream_error({"error": "无高程数据", "profile": []})
    es = [p["e"] for p in profile]
    gain = sum(max(0, es[i] - es[i - 1]) for i in range(1, len(es)))
    loss = sum(max(0, es[i - 1] - es[i]) for i in range(1, len(es)))
    return {"profile": profile, "distance": round(total), "min": min(es), "max": max(es),
            "gain": round(gain), "loss": round(loss), "source": "Open-Meteo Elevation"}


async def _fetch_elevation_batch(lats: list[float], lons: list[float]) -> list[float | None] | None:
    """批量取高程(Open-Meteo，免密钥)，按 100 点分块+退避重试+限流间隔。
    返回顺序与输入一致；整体失败（重试耗尽）返回 None，调用方据此判断 502。

    2026-09-08 修复：Open-Meteo 免费额度是按分钟计的滑动窗口限流（非"请求间隔
    太密"这种可以靠短退避绕开的限流），实测在旧版 0.4s 间隔 + 1.2s 起步的退避
    下，请求数一旦超过约 5~6 个 100 点分块（约 500~600 点）就会持续 429，且
    3 次重试（1.2/2.4/3.6s）都不足以等到窗口重置，导致大网格请求（本函数原本
    只服务 viewshed，其 3000 点上限对应 30 个分块，同样会踩中——只是此前没人
    凑够这个规模去触发）整体失败。改为：区分 429（按滑动窗口重置的量级退避，
    而不是"重试快一点"）与其它瞬时错误（沿用短退避）；分块间隔加大到 1.0s
    降低触发 429 的概率。这会让大网格请求明显变慢，但对"一次性导出"这类场景
    是可接受的取舍——慢但可靠，好过快但经常整体失败。"""
    elevs: list[float | None] = []
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            chunks = list(range(0, len(lats), 100))
            for ci, k in enumerate(chunks):
                la = lats[k:k + 100]; lo = lons[k:k + 100]
                params = {"latitude": ",".join(str(x) for x in la), "longitude": ",".join(str(x) for x in lo)}
                for attempt in range(3):
                    try:
                        r = await client.get("https://api.open-meteo.com/v1/elevation", params=params)
                        r.raise_for_status()
                        elevs.extend(r.json().get("elevation", []))
                        break
                    except httpx.HTTPStatusError as exc:
                        if attempt == 2:
                            return None
                        if exc.response.status_code == 429:
                            await asyncio.sleep(15.0 * (attempt + 1))  # 滑动窗口限流，短退避没用
                        else:
                            await asyncio.sleep(1.2 * (attempt + 1))
                    except Exception:
                        if attempt == 2:
                            return None
                        await asyncio.sleep(1.2 * (attempt + 1))   # 退避重试
                if ci < len(chunks) - 1:
                    await asyncio.sleep(1.0)                        # 限流间隔，避免 429
    except Exception:  # noqa: BLE001
        return None
    return elevs


@router.get("/terrain-relief")
async def terrain_relief(bbox: str = Query(...), rows: int = Query(12, ge=4, le=24), cols: int = Query(70, ge=10, le=100)):
    """地形浮雕网格（rows×cols 高程，Open-Meteo），供首页三维侧视地形块。
    标志性地形以 bbox 指定。静态地形，缓存 7 天。"""
    key = f"relief:{bbox}:{rows}:{cols}"
    now = time.time()
    big = _cache_for_key(key)
    if key in big and now - big[key][0] < 7 * 86400:
        return big[key][1]
    try:
        w, s, e, n = [float(x) for x in bbox.split(",")]
    except ValueError:
        return upstream_error({"rows": [], "error": "bad bbox"})
    lats = [s + (n - s) * j / (rows - 1) for j in range(rows)]
    lons = [w + (e - w) * i / (cols - 1) for i in range(cols)]
    grid_lat = [la for la in lats for _ in lons]
    grid_lon = [lo for _ in lats for lo in lons]
    elevs = await _fetch_elevation_batch(grid_lat, grid_lon)
    if elevs is None:
        return upstream_error({"rows": [], "error": "高程获取失败"})
    out_rows = [[(elevs[j * cols + i] if j * cols + i < len(elevs) and elevs[j * cols + i] is not None else 0)
                 for i in range(cols)] for j in range(rows)]
    res = {"rows": out_rows, "bbox": [w, s, e, n]}
    big[key] = (now, res)
    return res


@router.get("/elevation-grid")
async def elevation_grid(
    bbox: str = Query(..., description="w,s,e,n"),
    cols: int = Query(60, ge=4, le=90),
    rows: int = Query(60, ge=4, le=90),
):
    """区域高程网格（Open-Meteo，SRTM 基础约 90m 分辨率），供「区域数据导出」的
    ASCII Grid（.asc）导出使用——与首页装饰用的 /terrain-relief 是两个独立端点：
    后者行列上限低（24×100）且缓存 7 天，语义上是"首页地标浮雕块"，本端点专门
    服务真实数据导出。行列上限定为 90（8100 点，81 个 100 点分块）——2026-09-08
    实测 Open-Meteo 免费额度是按分钟计的滑动窗口限流，更大的网格即使加长退避
    也无法在合理时间内可靠完成（见 _fetch_elevation_batch 的修复说明），90 是
    "能在约 80~100 秒内稳定拿到完整数据"与"网格分辨率"之间的实测取舍，不是
    随意设的数字。不缓存（导出场景参数组合发散，缓存命中率低，反而占内存）。
    row/col 顺序与 /terrain-relief 一致：out_rows[0] 是选区最南一行，逐行
    往北——ASCII Grid 文件要求从北到南书写，前端负责在写文件时反转行顺序，
    这里保持与既有端点
    一致的原始语义不额外处理。"""
    try:
        w, s, e, n = [float(x) for x in bbox.split(",")]
    except ValueError:
        return client_error({"rows": [], "error": "bbox 格式错误"})
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
        return client_error({"rows": [], "error": "bbox 无效"})
    if (n - s) > 3.0 + 1e-6 or (e - w) > 3.0 + 1e-6:
        return client_error({"rows": [], "error": "选区跨度不得超过 3°，请缩小选区"})

    lats = [s + (n - s) * j / (rows - 1) for j in range(rows)]
    lons = [w + (e - w) * i / (cols - 1) for i in range(cols)]
    grid_lat = [la for la in lats for _ in lons]
    grid_lon = [lo for _ in lats for lo in lons]
    elevs = await _fetch_elevation_batch(grid_lat, grid_lon)
    if elevs is None:
        return upstream_error({"rows": [], "error": "高程获取失败"})
    out_rows = [[(elevs[j * cols + i] if j * cols + i < len(elevs) and elevs[j * cols + i] is not None else None)
                 for i in range(cols)] for j in range(rows)]
    return {"rows": out_rows, "bbox": [w, s, e, n], "cols": cols, "rows_n": rows}


# ── 通视/视域分析（Viewshed / Line-of-Sight）────────────────────────────────────

_EARTH_R_M = 6371000.0
_REFRACTION_K = 0.13  # 标准大气折射系数，与专业通视分析工具的默认值一致

_MAX_VIEWSHED_SAMPLES = 3000  # rays × samples_per_ray 上限：Open-Meteo 分块耗时线性增长


def _destination_point(lat: float, lon: float, bearing_deg: float, distance_m: float) -> tuple[float, float]:
    """从 (lat,lon) 沿方位角 bearing_deg（0=正北，顺时针）走 distance_m 米后的坐标（球面大圆）。"""
    from math import asin, atan2, cos, degrees, radians, sin

    br = radians(bearing_deg)
    lat1 = radians(lat)
    lon1 = radians(lon)
    ang = distance_m / _EARTH_R_M
    lat2 = asin(sin(lat1) * cos(ang) + cos(lat1) * sin(ang) * cos(br))
    lon2 = lon1 + atan2(sin(br) * sin(ang) * cos(lat1), cos(ang) - sin(lat1) * sin(lat2))
    return degrees(lat2), degrees(lon2)


def _curvature_drop_m(distance_m: float) -> float:
    """地球曲率+大气折射修正下降量（米）：标准视线分析公式，k=0.13。"""
    return (distance_m ** 2) * (1 - _REFRACTION_K) / (2 * _EARTH_R_M)


def _ray_visibility(observer_elev_m: float, samples: list[tuple[float, float]]) -> list[bool]:
    """沿单条射线由近到远的经典地平线扫描：samples=[(distance_m, effective_elevation_m), ...]，
    effective_elevation_m 已由调用方叠加目标高度、扣除曲率修正。某点相对观察点的仰角
    (用 (e-observer)/d 的比值代替 atan，保序不改变判定)若创下沿途新高即为可见，
    否则被更早、角度更陡的地形挡住。允许"挡住之后翻过更高的山脊又重新可见"。"""
    out: list[bool] = []
    max_ratio = float("-inf")
    for d, e in samples:
        if d <= 0:
            out.append(True)
            continue
        ratio = (e - observer_elev_m) / d
        visible = ratio >= max_ratio
        if visible:
            max_ratio = ratio
        out.append(visible)
    return out


@router.get("/viewshed")
async def viewshed(
    lat: float = Query(...), lon: float = Query(...),
    radius_km: float = Query(10, gt=0, le=50),
    rays: int = Query(72, ge=8, le=144),
    samples_per_ray: int = Query(24, ge=5, le=60),
    observer_height_m: float = Query(1.7, ge=0, le=200),
    target_height_m: float = Query(0, ge=0, le=200),
):
    """通视/视域分析（Viewshed）：从观察点按角度环扫，判定沿途各采样点是否可见。

    纯地形几何视线判定（Open-Meteo 免密钥高程栅格 + 地球曲率/大气折射修正
    k=0.13），**不考虑建筑物、植被或大气能见度遮挡**，仅反映裸地地形本身的
    通视关系——这一局限必须在前端弹窗/说明文字里保留。
    """
    if rays * samples_per_ray > _MAX_VIEWSHED_SAMPLES:
        return client_error({
            "type": "FeatureCollection", "features": [],
            "error": f"rays × samples_per_ray 不能超过 {_MAX_VIEWSHED_SAMPLES}，请调小采样密度",
        })

    radius_m = radius_km * 1000
    ray_points: list[list[tuple[float, float, float]]] = []
    for r in range(rays):
        bearing = 360.0 * r / rays
        pts = []
        for s in range(1, samples_per_ray + 1):
            d = radius_m * s / samples_per_ray
            plat, plon = _destination_point(lat, lon, bearing, d)
            pts.append((plat, plon, d))
        ray_points.append(pts)

    flat_lats = [lat] + [p[0] for ray in ray_points for p in ray]
    flat_lons = [lon] + [p[1] for ray in ray_points for p in ray]

    elevs = await _fetch_elevation_batch(flat_lats, flat_lons)
    if elevs is None or len(elevs) < len(flat_lats):
        return upstream_error({"type": "FeatureCollection", "features": [], "error": "高程数据获取失败"})

    observer_ground = elevs[0] or 0.0
    observer_elev = observer_ground + observer_height_m

    idx = 1
    features: list[dict] = []
    for ray in ray_points:
        samples: list[tuple[float, float]] = []
        for (_plat, _plon, d) in ray:
            e = elevs[idx]; idx += 1
            effective = (e if e is not None else observer_ground) + target_height_m - _curvature_drop_m(d)
            samples.append((d, effective))
        visibilities = _ray_visibility(observer_elev, samples)
        for (plat, plon, d), (_d, _e), vis in zip(ray, samples, visibilities, strict=True):
            features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [plon, plat]},
                "properties": {"visible": vis, "distance_m": round(d)},
            })

    return {
        "type": "FeatureCollection", "features": features,
        "meta": {
            "observer": {"lat": lat, "lon": lon, "ground_elevation": observer_ground, "eye_elevation": observer_elev},
            "rays": rays, "samples_per_ray": samples_per_ray, "radius_km": radius_km,
            "observer_height_m": observer_height_m, "target_height_m": target_height_m,
            "count": len(features), "source": "Open-Meteo Elevation",
            "note": "纯地形几何视线判定(含地球曲率/折射修正 k=0.13)，不考虑建筑/植被/大气遮挡",
        },
    }


@router.get("/point-terrain")
async def point_terrain(lat: float = Query(...), lon: float = Query(...)):
    """点位地形地质：高程(Open-Meteo) + 地质单元(Macrostrat, CC-BY)。"""
    key = f"pt:{lat:.3f}:{lon:.3f}"
    now = time.time()
    if key in _cache and now - _cache[key][0] < 3600:
        return _cache[key][1]
    out = {"elevation": None, "geology": None}
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
        try:
            r = await client.get(f"https://api.open-meteo.com/v1/elevation?latitude={lat}&longitude={lon}")
            ev = r.json().get("elevation", [])
            out["elevation"] = ev[0] if ev else None
        except Exception:  # noqa: BLE001
            pass
        try:
            r = await client.get(f"https://macrostrat.org/api/v2/geologic_units/map?lat={lat}&lng={lon}")
            data = (r.json().get("success", {}) or {}).get("data", [])
            if data:
                u = data[0]
                out["geology"] = {
                    "name": u.get("name") or u.get("strat_name") or "—",
                    "lithology": u.get("lith") or "—",
                    "period": (u.get("b_int_name") or "") + ((" – " + u.get("t_int_name")) if u.get("t_int_name") and u.get("t_int_name") != u.get("b_int_name") else ""),
                    "age_bottom": u.get("b_age"), "age_top": u.get("t_age"),
                    "comments": (u.get("descrip") or u.get("comments") or "")[:200],
                }
        except Exception:  # noqa: BLE001
            pass
    return _store(key, now, out)


# ── 行政区划边界（Natural Earth，公有领域）──────────────────────────────────────

@router.get("/boundaries")
async def boundaries(request: Request, level: int = Query(0, ge=0, le=1)):
    """行政区划边界 GeoJSON（Natural Earth 50m）。level=0 国界 / level=1 一级行政区。
    属性含多语言名(NAME_ZH/NAME_EN 或 name_zh/name)。缓存 7 天。"""
    f = "ne_50m_admin_0_countries" if level == 0 else "ne_50m_admin_1_states_provinces"
    local = await local_data.read_local_json_bytes("ne-admin0" if level == 0 else "ne-admin1")
    if local is not None:
        return _json_bytes_response(request, *local)
    # jsDelivr 镜像优先（部分网络下 raw.githubusercontent.com 不可达），再退回 GitHub raw
    urls = [
        f"https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/{f}.geojson",
        f"https://fastly.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/{f}.geojson",
        f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/{f}.geojson",
    ]
    try:
        return await _cached_get_multi(f"boundaries:{level}", urls, ttl=7 * 86400)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


# ── 争议海域声索线（中立参考图层）────────────────────────────────────────────
# 坐标取自 OpenStreetMap relation 3939323（"九段线"，社区维护，显式标注
# disputed=yes，禁止与 boundary=administrative 关系混用）。这是目前唯一能找到
# 已核实坐标来源的南海声索线；越南/菲律宾/马来西亚等其他声索方虽同样存在公开
# 主张，但未找到可核实的公开线状坐标数据集，故未收录——宁可留白也不臆造坐标。
#
# 已知与现状的差异：2023-08-28 中国自然资源部发布的《2023年版标准地图》在
# 台湾以东新增一段（媒体称"十段线"）。经核实，OSM relation 3939323 截至
# 2026-09（含最近一次编辑）仍只维护经典 9 段版本，未找到该新增段的可核实
# 公开坐标源（自然资源部标准地图服务 bzdt.ch.mnr.gov.cn 只提供地图浏览/瓦片，
# 无可下载的矢量坐标）。故本图层目前仍是 2023 年版之前的经典九段线，并非
# 中方现行标准地图的最新状态——下方 disclaimer 与 name_zh 均如实注明这一点，
# 待找到可核实坐标后再补第 10 段。
_NINE_DASH_LINE: list[list[list[float]]] = [
    [[121.155413, 20.760339], [121.418524, 21.149840], [121.595258, 21.393516], [121.714137, 21.564545]],
    [[119.109175, 16.022119], [119.107514, 15.646633], [119.101858, 15.497077], [119.117879, 15.234763], [119.123824, 15.047709]],
    [[111.922264, 3.396197], [112.171647, 3.483410], [112.420601, 3.570395], [112.653636, 3.657455], [112.840717, 3.760691]],
    [[115.678823, 7.213272], [115.853652, 7.407967], [116.012817, 7.587715], [116.172134, 7.767425], [116.315729, 7.932190]],
    [[119.475583, 18.035321], [119.601299, 18.270174], [119.715639, 18.516159], [119.829385, 18.737091], [119.928814, 18.920972]],
    [[118.582364, 11.075534], [118.677988, 11.284358], [118.787187, 11.505709], [118.869713, 11.690278], [118.980325, 11.937011]],
    [[109.415796, 15.964370], [109.509076, 15.816314], [109.602533, 15.657879], [109.713728, 15.444468], [109.805437, 15.241210], [109.859609, 15.084830]],
    [[108.178947, 7.061722], [108.187076, 6.846845], [108.194523, 6.609625], [108.214463, 6.439975], [108.233562, 6.236604], [108.264716, 6.078151]],
    [[110.337243, 12.096540], [110.325711, 11.996693], [110.303258, 11.824407], [110.252097, 11.616627], [110.201894, 11.454370], [110.124007, 11.292728], [110.046103, 11.131081]],
]


@router.get("/disputed-boundaries")
async def disputed_boundaries():
    """南海声索线（中立参考图层，纯静态数据，不依赖任何外部实时源）。

    仅作地缘信息参考，不代表本平台对任一方主权或海洋权益主张的认可或背书。
    默认不开启；每个要素均带 claimant/source 属性以标明其归属与数据来源。
    """
    feats = [{
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": seg},
        "properties": {
            "claimant": "CN-TW",
            "claimant_zh": "中国大陆/台湾当局主张线",
            "name_zh": "九段线（经典版，不含2023年新增台湾以东段）",
            "name_en": "Nine-Dash Line (classic, pre-2023; excludes the segment added east of Taiwan)",
            "disputed": True,
            "source": "OpenStreetMap relation 3939323",
        },
    } for seg in _NINE_DASH_LINE]
    return {
        "type": "FeatureCollection",
        "features": feats,
        "meta": {
            "disclaimer": (
                "本图层仅作中立地缘信息参考，不代表本平台对任一方主权/海洋权益主张的认可或背书。"
                "当前仅收录已核实坐标来源的经典九段线；其他声索方（越南/菲律宾/马来西亚等）"
                "因缺乏可核实的公开线状坐标数据集，暂未收录。"
                "另外，中国自然资源部2023年版标准地图已在台湾以东新增一段（俗称'十段线'），"
                "但暂未找到该新增段的可核实公开坐标数据源，故本图层尚未包含这一段，"
                "并非中方现行标准地图的最新状态。"
            ),
            "sources": ["OpenStreetMap relation 3939323 (disputed=yes)"],
        },
    }


def _tz_offset_seconds(tzid: str | None) -> float | None:
    """IANA 时区名 → 当前 UTC 偏移秒数(现算，随夏令时变化)。tzid 非法/为空返回 None。"""
    if not tzid:
        return None
    try:
        offset = datetime.now(ZoneInfo(tzid)).utcoffset()
    except Exception:  # noqa: BLE001 — 未知时区名（数据源里偶尔混入非标准值）
        return None
    return offset.total_seconds() if offset is not None else None


_tz_local_cache: dict[str, bytes] = {}


def _build_tz_bytes(body: bytes) -> bytes:
    raw = json.loads(body)
    feats = []
    for f in raw.get("features") or []:
        props = dict(f.get("properties") or {})
        props["utc_offset_seconds"] = _tz_offset_seconds(props.get("tzid"))
        feats.append({**f, "properties": props})
    out = {"type": "FeatureCollection", "features": feats,
           "meta": {"source": "simplified-timezone-boundaries", "count": len(feats)}}
    return json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


@router.get("/timezones")
async def timezone_boundaries(request: Request):
    """全球时区区划边界(简化版 IANA tzid 多边形，406 个)。数据来自
    dejurin/simplified-timezone-boundaries（基于 evansiroky/timezone-boundary-builder
    简化而来，MIT 协议），边界几何缓存 7 天；每个要素附带当前 UTC 偏移量
    (zoneinfo 现算，随夏令时变化，不随边界几何一起缓存)，供前端按偏移量分色。"""
    local = await local_data.read_local_json_bytes("timezone-boundaries")
    if local is not None:
        # 每个要素的 UTC 偏移随夏令时变化，所以不能原样返回文件；但整份结果按「文件版本 + 当前小时」缓存成字节，
        # 一小时内只算一次（原先每次请求都重新解析 + 建 406 个要素 + 编码）。
        body, file_etag = local
        hour = int(time.time() // 3600)
        etag = f'{file_etag[:-1]}-h{hour}"'
        cached = _tz_local_cache.get(etag)
        if cached is None:
            cached = await asyncio.to_thread(_build_tz_bytes, body)
            _tz_local_cache.clear()
            _tz_local_cache[etag] = cached
        return _json_bytes_response(request, cached, etag, max_age=600)
    raw = None
    if raw is None:
        urls = [
            "https://cdn.jsdelivr.net/gh/dejurin/simplified-timezone-boundaries@main/output.geojson",
            "https://fastly.jsdelivr.net/gh/dejurin/simplified-timezone-boundaries@main/output.geojson",
            "https://raw.githubusercontent.com/dejurin/simplified-timezone-boundaries/main/output.geojson",
        ]
        try:
            raw = await _cached_get_multi("tz-boundaries-raw", urls, ttl=7 * 86400)
        except Exception as exc:  # noqa: BLE001
            return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})

    feats = []
    for f in raw.get("features") or []:
        props = dict(f.get("properties") or {})
        props["utc_offset_seconds"] = _tz_offset_seconds(props.get("tzid"))
        feats.append({**f, "properties": props})
    return {"type": "FeatureCollection", "features": feats,
            "meta": {"source": "simplified-timezone-boundaries", "count": len(feats)}}


@router.get("/airspace")
async def airspace_fir(request: Request):
    """全球航空空域区划：FIR/UIR 边界(VATSpy Data Project, GeoJSON, 约1038个)。
    属性含 id(FIR代码)/region/division/oceanic 及 label_lon/label_lat 标注坐标。"""
    local = await local_data.read_local_json_bytes("vatsim-boundaries")
    if local is not None:
        return _json_bytes_response(request, *local)
    urls = [
        "https://cdn.jsdelivr.net/gh/vatsimnetwork/vatspy-data-project@master/Boundaries.geojson",
        "https://fastly.jsdelivr.net/gh/vatsimnetwork/vatspy-data-project@master/Boundaries.geojson",
        "https://raw.githubusercontent.com/vatsimnetwork/vatspy-data-project/master/Boundaries.geojson",
    ]
    try:
        return await _cached_get_multi("airspace-fir", urls, ttl=7 * 86400)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/cables")
async def submarine_cables():
    """Global submarine cable routes (TeleGeography, GeoJSON)."""
    try:
        return await _cached_get("cables", "https://www.submarinecablemap.com/api/v3/cable/cable-geo.json", ttl=86400)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/cable-landings")
async def cable_landings():
    """Submarine cable landing points (TeleGeography, GeoJSON)."""
    try:
        return await _cached_get("landings", "https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json", ttl=86400)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/volcanoes")
async def volcanoes():
    """Holocene volcanoes (Smithsonian Global Volcanism Program, GeoJSON)."""
    url = ("https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=2.0.0"
           "&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes"
           "&outputFormat=application/json")
    try:
        return await _cached_get("volcanoes", url, ttl=86400)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})


@router.get("/datacenters")
async def datacenters():
    """Major hyperscale cloud regions (curated AWS/Azure/GCP/Oracle/Alibaba)."""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, "provider": p}}
        for n, p, c in _DATACENTERS
    ]}


@router.get("/nuclear")
async def nuclear_plants():
    """Major nuclear power plants (curated)."""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, "country": cn, "capacity_mw": mw}}
        for n, cn, mw, c in _NUCLEAR
    ]}


_tc_category = tc_category  # 已搬到 app/services/tc_category.py，保留原名兼容既有引用


async def _arcgis_layer(i: int):
    """单个图层：15 分钟缓存；上游偶发 TLS/连接错误时重试 3 次，仍失败则沿用过期缓存
    (气旋预报每 3~6 小时才更新，旧数据远好于空图层)。"""
    key, now = f"tc-arcgis-{i}", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 900:
        return hit[1]
    last: Exception | None = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
                r = await client.get(hurricanes_service.query_url(i))
                r.raise_for_status()
                data = r.json()
            if not isinstance(data, dict) or "features" not in data:
                raise ValueError("ArcGIS 响应缺少 features")
            return _store(key, now, data)
        except (httpx.HTTPError, ValueError) as exc:
            last = exc
            await asyncio.sleep(0.6 * (attempt + 1))
    if hit:
        return hit[1]
    raise last  # type: ignore[misc]


async def _arcgis_cyclones():
    """活跃气旋主源(ArcGIS Active Hurricanes，覆盖全部活跃气旋)。失败或为空返回 None，
    由调用方回退 GDACS(仅收录达告警阈值的气旋，覆盖面小得多)。"""
    try:
        results = await asyncio.gather(*[_arcgis_layer(i) for i in (0, 1, 2, 3, 4)])
        # build 也要在 try 内：个别 Point 要素缺 coordinates 时 KeyError 会让 GDACS
        # 回退链路整个走不到（审查报告 2.15）
        fc, storms = hurricanes_service.build(dict(zip((0, 1, 2, 3, 4), results, strict=True)), _tc_category)
    except Exception:  # noqa: BLE001
        return None
    return (fc, storms) if storms else None


@router.get("/cyclones")
async def cyclones():
    """全球热带气旋（台风/飓风）：历史+预报路径、预报锥、强度分级。主源 ArcGIS Active
    Hurricanes(全部活跃气旋)，不可用时回退 GDACS(只含达告警阈值者)。"""
    primary = await _arcgis_cyclones()
    if primary:
        return primary[0]
    try:
        lst = await _cached_get("tc-list", "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=TC", ttl=900)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})

    # 去重：每个 eventid 取最高 episodeid
    events: dict[int, tuple] = {}
    for f in lst.get("features", []):
        p = f.get("properties", {})
        if p.get("eventtype") != "TC":
            continue
        try:
            eid = int(p.get("eventid")); ep = int(p.get("episodeid"))
        except (TypeError, ValueError):
            continue
        if eid not in events or ep > events[eid][0]:
            events[eid] = (ep, p.get("eventname") or p.get("name") or f"TC-{eid}", p.get("alertlevel"))

    out: list[dict] = []
    for eid, (ep, name, alert) in list(events.items())[:25]:
        url = f"https://www.gdacs.org/contentdata/resources/TC/{eid}/geojson_{eid}_{ep}.geojson"
        try:
            g = await _cached_get(f"tc-{eid}-{ep}", url, ttl=1800)
        except Exception:  # noqa: BLE001
            continue

        # 当前强度（质心）决定整条路径配色
        centroid_ws = None
        for f in g.get("features", []):
            if f.get("properties", {}).get("Class") == "Point_Centroid":
                centroid_ws = f["properties"].get("windspeed")
                break
        scat, sname, scolor = _tc_category(centroid_ws)

        for f in g.get("features", []):
            pr = f.get("properties", {}) or {}
            geom = f.get("geometry")
            cls = str(pr.get("Class", ""))
            if not geom:
                continue
            if cls == "Poly_Cones":
                kind = "cone"
            elif cls.startswith("Line_"):
                kind = "track"
            elif cls == "Point_Centroid":
                kind = "center"
            elif cls.startswith("Point_"):
                kind = "point"
            else:
                continue  # 跳过风圈/告警多边形，避免杂乱
            ws = pr.get("windspeed")
            cat, catname, color = _tc_category(ws) if (kind in ("point", "center") and ws) else (scat, sname, scolor)
            tlabel, is_forecast = _parse_trackdate(pr.get("trackdate"))
            out.append({
                "type": "Feature", "geometry": geom,
                "properties": {
                    "kind": kind, "name": name, "alert": alert,
                    "windspeed": ws, "category": cat, "catname": catname,
                    "color": color, "stormcolor": scolor,
                    "stormstatus": pr.get("stormstatus"),
                    "time": tlabel, "forecast": 1 if is_forecast else 0,
                    "date": pr.get("fromdate"),
                },
            })

    return {"type": "FeatureCollection", "features": out, "count": len(events)}


@router.get("/cyclones/list")
async def cyclones_list():
    """全球活跃热带气旋摘要列表（用于侧栏列表 + 详情面板）。数据源同 /cyclones。"""
    primary = await _arcgis_cyclones()
    if primary:
        return {"storms": primary[1], "count": len(primary[1])}
    try:
        lst = await _cached_get("tc-list", "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=TC", ttl=900)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"storms": [], "error": str(exc)})

    events: dict[int, tuple] = {}
    for f in lst.get("features", []):
        p = f.get("properties", {})
        if p.get("eventtype") != "TC":
            continue
        try:
            eid = int(p.get("eventid")); ep = int(p.get("episodeid"))
        except (TypeError, ValueError):
            continue
        if eid not in events or ep > events[eid][0]:
            events[eid] = (ep, p.get("eventname") or p.get("name") or f"TC-{eid}", p.get("alertlevel"))

    storms = []
    for eid, (ep, name, alert) in list(events.items())[:30]:
        url = f"https://www.gdacs.org/contentdata/resources/TC/{eid}/geojson_{eid}_{ep}.geojson"
        try:
            g = await _cached_get(f"tc-{eid}-{ep}", url, ttl=1800)
        except Exception:  # noqa: BLE001
            continue
        cur_lat = cur_lon = cur_ws = None
        profile = []
        status = None
        for f in g.get("features", []):
            pr = f.get("properties", {}) or {}
            cls = str(pr.get("Class", ""))
            if cls == "Point_Centroid":
                geom = f.get("geometry") or {}
                co = geom.get("coordinates") or [None, None]
                cur_lon, cur_lat = co[0], co[1]
                cur_ws = pr.get("windspeed")
                status = pr.get("stormstatus")
            elif cls.startswith("Point_") and pr.get("windspeed") is not None:
                try:
                    profile.append(round(float(pr.get("windspeed"))))
                except (TypeError, ValueError):
                    pass

        def _ws_int(v) -> int | None:
            try:
                return round(float(v))
            except (TypeError, ValueError):
                return None

        # 质心风速与普通点一样做数值兜底（审查报告 3.4：cur_ws 为非数值字符串时
        # float() 抛 ValueError → 500）
        cur_ws_val = _ws_int(cur_ws)
        cat, catname, color = _tc_category(cur_ws)
        maxws = max(profile) if profile else (cur_ws_val or 0)
        storms.append({
            "id": str(eid), "name": name, "alert": alert, "status": status,
            "lat": cur_lat, "lon": cur_lon,
            "windspeed": cur_ws_val,
            "maxwind": maxws, "category": cat, "catname": catname, "color": color,
            "profile": profile[:40],
        })
    # 按强度排序
    storms.sort(key=lambda s: s.get("maxwind") or 0, reverse=True)
    return {"storms": storms, "count": len(storms)}


@router.get("/mil-aircraft")
async def mil_aircraft():
    """实时公开军用航空器（来源 adsb.lol /v2/mil,纯公开 ADS-B 数据）。"""
    try:
        data = await _cached_get("mil-ac", "https://api.adsb.lol/v2/mil", ttl=20)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})
    ac = data.get("ac") or data.get("aircraft") or []
    feats = []
    for a in ac:
        lat, lon = a.get("lat"), a.get("lon")
        if lat is None or lon is None:
            continue
        feats.append({
            "type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {
                "hex": a.get("hex"), "flight": (a.get("flight") or "").strip(),
                "type": a.get("t"), "alt": a.get("alt_baro"),
                "gs": a.get("gs"), "track": a.get("track") or 0,
            },
        })
    return {"type": "FeatureCollection", "features": feats}


@router.get("/launch-sites")
async def launch_sites():
    """主要航天发射场（公开资料整理）。"""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, "country": cn, "operator": op}}
        for n, cn, op, c in _LAUNCH_SITES
    ]}


@router.get("/nuclear-military")
async def nuclear_military():
    """主要军用/核武相关设施（公开资料整理）。"""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, "country": cn, "type": t}}
        for n, cn, t, c in _NUCLEAR_MIL
    ]}


def _fc(rows):
    """rows: [(name, props_dict, [lon,lat])] → GeoJSON FeatureCollection。"""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, **p}} for n, p, c in rows]}


@router.get("/power-wind")
async def power_wind():
    """主要风力发电场（公开资料）。"""
    return _fc(_WIND)


@router.get("/power-solar")
async def power_solar():
    """主要太阳能发电站（公开资料）。"""
    return _fc(_SOLAR)


@router.get("/power-thermal")
async def power_thermal():
    """主要火力发电站（公开资料）。"""
    return _fc(_THERMAL)


@router.get("/polar-stations")
async def polar_stations():
    """极地科考站（公开资料）。"""
    return _fc(_POLAR)


@router.get("/radio-telescopes")
async def radio_telescopes():
    """射电望远镜 / 天线阵 / 深空网（公开资料）。"""
    return _fc(_RADIO)


@router.get("/observatories")
async def observatories():
    """大型天文台 / 光学望远镜（公开资料）。"""
    return _fc(_OBSERVATORY)


@router.get("/oil-fields")
async def oil_fields():
    """主要油田（公开资料）。"""
    return _fc(_OILFIELD)


@router.get("/offshore-platforms")
async def offshore_platforms():
    """主要海上油气平台/钻井（公开资料）。"""
    return _fc(_OFFSHORE)


@router.get("/special-facilities")
async def special_facilities():
    """战略地下设施 / 种子库 / 防核掩体等（公开资料）。"""
    return _fc(_SPECIAL)


@router.get("/population")
async def population():
    """主要城市人口（用于人口密度热力图,公开资料）。"""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, "pop": pop}} for n, pop, c in _CITIES]}


_POP_NEARBY_TTL = 120  # Overpass 是分钟级限流，短缓存避免重复打穿上游
_pop_nearby_cache = BoundedLRUCache(256, max_age=_POP_NEARBY_TTL)   # bbox 键封顶（审查报告 1.2）


@router.get("/population-nearby")
async def population_nearby(
    bbox: str = Query(..., description="查询范围 min_lon,min_lat,max_lon,max_lat（跨度 ≤3°）"),
):
    """圈定区域内的 OSM 聚落人口参考值（供「人群估算」等工具的地域性辅助）。

    诚实口径：OSM 大量聚落缺 population 标签，缺标签时按 place 等级（city/town/
    village/suburb）取缺省量级并标 population_estimated=True；这是「聚落点人口」的
    求和，不是「区域内均匀人口密度」，也不等于区域内实际人数（点按重心落入范围计）。
    """
    try:
        w, s, e, n = (float(x) for x in bbox.split(","))
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="bbox 须为 min_lon,min_lat,max_lon,max_lat") from None
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
        raise HTTPException(status_code=400, detail="bbox 越界或顺序错误")
    if (e - w) > 3.0 or (n - s) > 3.0:
        raise HTTPException(status_code=400, detail="bbox 任一边跨度须 ≤3°，过大范围请分批查询")

    key = f"popnear:{w:.3f},{s:.3f},{e:.3f},{n:.3f}"
    now = time.time()
    if (hit := _pop_nearby_cache.get(key)) and now - hit[0] < _POP_NEARBY_TTL:
        return hit[1]

    try:
        from app.api.v1.simulation import parse_place  # 延迟导入，避免模块循环
        box = f"{s},{w},{n},{e}"
        query = f"""[out:json][timeout:50];
(
  node["place"~"^(city|town|village|suburb)$"]({box});
  way["place"~"^(city|town|village|suburb)$"]({box});
);
out center 800;"""
        data = await _fetch_overpass_raw(query)
        elements = data.get("elements") or []
        places = [p for p in (parse_place(el) for el in elements) if p]
    except Exception as exc:  # noqa: BLE001
        return upstream_error({
            "bbox": [w, s, e, n], "count": 0, "total": None, "any_estimated": False,
            "places": [], "error": f"OSM 聚落人口暂不可达：{exc}",
        })

    total = sum(p["population"] for p in places)
    any_estimated = any(p["population_estimated"] for p in places)
    places.sort(key=lambda p: p["population"], reverse=True)
    out = {
        "bbox": [w, s, e, n],
        "count": len(places),
        "total": total,
        "any_estimated": any_estimated,
        "places": places,
        "note": ("OSM 聚落人口参考：大量聚落缺 population 标签，缺标签时按 place 等级取缺省量级"
                 "（population_estimated=实际未标）；是聚落点人口求和，非区域均匀密度，不等于区域内实际人数。"),
    }
    _pop_nearby_cache[key] = (now, out)
    return out


@router.get("/military-bases")
async def military_bases():
    """主要军事基地（公开资料整理,[name, country, [lon,lat]]）。"""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": c},
         "properties": {"name": n, "country": cn}}
        for n, cn, c in _MIL_BASES
    ]}


@router.get("/radar")
async def radar_meta():
    """RainViewer latest global precipitation-radar frame (host + tile path)."""
    try:
        meta = await _cached_get("rainviewer", "https://api.rainviewer.com/public/weather-maps.json", ttl=120)
        host = meta.get("host", "https://tilecache.rainviewer.com")
        past = meta.get("radar", {}).get("past", [])
        nowcast = meta.get("radar", {}).get("nowcast", [])
        latest = (past[-1] if past else None) or (nowcast[0] if nowcast else None)
        return {"host": host, "path": latest.get("path") if latest else None,
                "time": latest.get("time") if latest else None}
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"host": None, "path": None, "error": str(exc)})


# ── 主要超大规模云数据中心区域（人工整理，[name, provider, [lon,lat]]）──────────
_DATACENTERS = [
    ("AWS us-east-1 (N. Virginia)", "AWS", [-77.46, 38.95]),
    ("AWS us-west-2 (Oregon)", "AWS", [-119.69, 45.87]),
    ("AWS eu-west-1 (Ireland)", "AWS", [-6.26, 53.41]),
    ("AWS eu-central-1 (Frankfurt)", "AWS", [8.68, 50.11]),
    ("AWS ap-northeast-1 (Tokyo)", "AWS", [139.69, 35.69]),
    ("AWS ap-southeast-1 (Singapore)", "AWS", [103.85, 1.32]),
    ("AWS ap-southeast-2 (Sydney)", "AWS", [151.21, -33.87]),
    ("AWS ap-south-1 (Mumbai)", "AWS", [72.88, 19.08]),
    ("AWS sa-east-1 (São Paulo)", "AWS", [-46.63, -23.55]),
    ("AWS ap-east-1 (Hong Kong)", "AWS", [114.17, 22.32]),
    ("Azure East US (Virginia)", "Azure", [-79.42, 37.37]),
    ("Azure West Europe (Netherlands)", "Azure", [4.90, 52.37]),
    ("Azure North Europe (Ireland)", "Azure", [-6.26, 53.34]),
    ("Azure Southeast Asia (Singapore)", "Azure", [103.82, 1.35]),
    ("Azure Japan East (Tokyo)", "Azure", [139.77, 35.68]),
    ("Azure Australia East (Sydney)", "Azure", [151.21, -33.86]),
    ("Azure UK South (London)", "Azure", [-0.13, 51.51]),
    ("Azure Central US (Iowa)", "Azure", [-93.62, 41.59]),
    ("GCP us-central1 (Iowa)", "GCP", [-95.86, 41.26]),
    ("GCP europe-west1 (Belgium)", "GCP", [3.82, 50.45]),
    ("GCP europe-west4 (Netherlands)", "GCP", [5.80, 53.44]),
    ("GCP asia-east1 (Taiwan)", "GCP", [120.96, 24.05]),
    ("GCP asia-northeast1 (Tokyo)", "GCP", [139.69, 35.69]),
    ("GCP asia-southeast1 (Singapore)", "GCP", [103.70, 1.34]),
    ("GCP us-west1 (Oregon)", "GCP", [-121.20, 45.60]),
    ("GCP southamerica-east1 (São Paulo)", "GCP", [-46.63, -23.55]),
    ("Oracle Ashburn (Virginia)", "Oracle", [-77.49, 39.02]),
    ("Oracle Frankfurt", "Oracle", [8.68, 50.11]),
    ("Alibaba Hangzhou", "Alibaba", [120.16, 30.27]),
    ("Alibaba Beijing", "Alibaba", [116.41, 39.90]),
    ("Alibaba Singapore", "Alibaba", [103.85, 1.29]),
    ("Tencent Guangzhou", "Tencent", [113.26, 23.13]),
    ("Huawei Cloud Gui'an", "Huawei", [106.30, 26.40]),
]

# ── 主要核电站（人工整理，[name, country, capacity_MW, [lon,lat]]）──────────────
_NUCLEAR = [
    ("Kashiwazaki-Kariwa", "Japan", 7965, [138.60, 37.43]),
    ("Bruce", "Canada", 6430, [-81.60, 44.32]),
    ("Hanul (Uljin)", "South Korea", 6189, [129.38, 37.09]),
    ("Hanbit (Yeonggwang)", "South Korea", 5875, [126.42, 35.42]),
    ("Zaporizhzhia", "Ukraine", 5700, [34.59, 47.51]),
    ("Gravelines", "France", 5460, [2.13, 51.01]),
    ("Paluel", "France", 5320, [0.63, 49.86]),
    ("Cattenom", "France", 5200, [6.22, 49.42]),
    ("Yangjiang", "China", 6516, [111.99, 21.71]),
    ("Hongyanhe", "China", 5634, [121.48, 39.80]),
    ("Taishan", "China", 3500, [112.97, 21.91]),
    ("Fuqing", "China", 5000, [119.45, 25.45]),
    ("Vogtle", "USA", 4536, [-81.76, 33.14]),
    ("Palo Verde", "USA", 3937, [-112.86, 33.39]),
    ("Browns Ferry", "USA", 3494, [-87.12, 34.70]),
    ("Sizewell", "UK", 1198, [1.62, 52.21]),
    ("Olkiluoto", "Finland", 3300, [21.44, 61.24]),
    ("Leningrad", "Russia", 4400, [29.05, 59.85]),
    ("Kudankulam", "India", 2000, [77.71, 8.17]),
    ("Barakah", "UAE", 5380, [52.20, 23.97]),
    ("Doel", "Belgium", 2911, [4.26, 51.32]),
    ("Ringhals", "Sweden", 4190, [12.11, 57.26]),
]


# ── 主要军事基地（公开资料/OSM 整理，[name, country, [lon,lat]]）────────────────
_MIL_BASES = [
    ("Naval Station Norfolk", "USA", [-76.33, 36.95]),
    ("Joint Base Pearl Harbor-Hickam", "USA", [-157.96, 21.35]),
    ("Edwards AFB", "USA", [-117.88, 34.91]),
    ("Nellis AFB", "USA", [-115.03, 36.24]),
    ("Naval Base San Diego", "USA", [-117.13, 32.68]),
    ("Wright-Patterson AFB", "USA", [-84.05, 39.81]),
    ("Fort Liberty (Bragg)", "USA", [-79.00, 35.14]),
    ("Ramstein Air Base", "Germany", [7.60, 49.44]),
    ("RAF Lakenheath", "UK", [0.56, 52.41]),
    ("NSA Naples", "Italy", [14.18, 40.88]),
    ("Aviano Air Base", "Italy", [12.60, 46.03]),
    ("Incirlik Air Base", "Turkey", [35.42, 37.00]),
    ("Naval Support Activity Bahrain (5th Fleet)", "Bahrain", [50.61, 26.21]),
    ("Al Udeid Air Base", "Qatar", [51.32, 25.12]),
    ("Camp Lemonnier", "Djibouti", [43.15, 11.55]),
    ("Diego Garcia", "UK/USA", [72.41, -7.31]),
    ("Kadena Air Base", "Japan", [127.77, 26.36]),
    ("Yokosuka Naval Base (7th Fleet)", "Japan", [139.66, 35.29]),
    ("Misawa Air Base", "Japan", [141.37, 40.70]),
    ("Osan Air Base", "South Korea", [127.03, 37.09]),
    ("Camp Humphreys", "South Korea", [127.02, 36.96]),
    ("Andersen AFB (Guam)", "USA", [144.93, 13.58]),
    ("Naval Base Guam", "USA", [144.66, 13.43]),
    ("Yulin Naval Base", "China", [109.51, 18.23]),
    ("Qingdao Naval Base", "China", [120.27, 36.10]),
    ("Djibouti PLA Support Base", "China", [43.07, 11.59]),
    ("Severomorsk (Northern Fleet)", "Russia", [33.42, 69.07]),
    ("Sevastopol Naval Base", "Russia/Ukraine", [33.53, 44.62]),
    ("Tartus Naval Facility", "Syria/Russia", [35.87, 34.90]),
    ("Hmeimim Air Base", "Syria/Russia", [35.95, 35.40]),
    ("INS Kadamba (Karwar)", "India", [74.13, 14.82]),
    ("RAAF Tindal", "Australia", [132.38, -14.52]),
    ("HMAS Stirling", "Australia", [115.68, -32.24]),
    ("BA 188 (Djibouti)", "France", [43.16, 11.55]),
    ("Toulon Naval Base", "France", [5.92, 43.11]),
    ("Portsmouth Naval Base", "UK", [-1.10, 50.80]),
    ("Rota Naval Station", "Spain", [-6.35, 36.62]),
    ("Thule / Pituffik Space Base", "Greenland/USA", [-68.70, 76.53]),
    ("Changi Naval Base", "Singapore", [103.99, 1.32]),
    ("Subic Bay (former)", "Philippines", [120.27, 14.79]),
]


# ── 主要航天发射场（公开资料，[name, country, operator, [lon,lat]]）──────────────
_LAUNCH_SITES = [
    ("肯尼迪航天中心 (KSC)", "USA", "NASA", [-80.65, 28.57]),
    ("卡纳维拉尔角太空军基地", "USA", "USSF/SpaceX", [-80.58, 28.49]),
    ("范登堡太空军基地", "USA", "USSF", [-120.61, 34.74]),
    ("瓦勒普斯飞行设施", "USA", "NASA", [-75.48, 37.94]),
    ("拜科努尔航天发射场", "Kazakhstan", "Roscosmos", [63.34, 45.92]),
    ("普列谢茨克航天发射场", "Russia", "VKS", [40.57, 62.93]),
    ("东方航天发射场 (Vostochny)", "Russia", "Roscosmos", [128.33, 51.88]),
    ("酒泉卫星发射中心", "China", "CNSA", [100.29, 40.96]),
    ("西昌卫星发射中心", "China", "CNSA", [102.03, 28.25]),
    ("太原卫星发射中心", "China", "CNSA", [111.61, 38.85]),
    ("文昌航天发射场", "China", "CNSA", [110.95, 19.61]),
    ("圭亚那航天中心 (Kourou)", "France/ESA", "ESA/Arianespace", [-52.77, 5.24]),
    ("种子岛宇宙中心", "Japan", "JAXA", [130.97, 30.40]),
    ("内之浦宇宙空间观测所", "Japan", "JAXA", [131.08, 31.25]),
    ("萨迪什·达万航天中心", "India", "ISRO", [80.23, 13.73]),
    ("罗弗特航天发射场 (Mahia)", "New Zealand", "Rocket Lab", [177.86, -39.26]),
    ("帕尔马奇姆空军基地", "Israel", "IAI", [34.69, 31.88]),
    ("古阿姆罗 (Naro)", "South Korea", "KARI", [127.53, 34.43]),
    ("塞姆南航天中心", "Iran", "ISA", [53.95, 35.24]),
    ("索哈发射场", "North Korea", "NADA", [124.71, 39.66]),
    ("斯里哈里科塔", "India", "ISRO", [80.23, 13.72]),
    ("博卡奇卡 (Starbase)", "USA", "SpaceX", [-97.18, 25.997]),
]

# ── 主要军用/核相关设施（公开资料，[name, country, type, [lon,lat]]）─────────────
_NUCLEAR_MIL = [
    ("潘泰克斯工厂 (Pantex)", "USA", "核武器组装", [-101.56, 35.32]),
    ("Y-12 国家安全综合体", "USA", "铀加工", [-84.25, 35.99]),
    ("洛斯阿拉莫斯国家实验室", "USA", "武器研发", [-106.30, 35.84]),
    ("劳伦斯利弗莫尔实验室", "USA", "武器研发", [-121.71, 37.69]),
    ("内华达国家安全场区", "USA", "核试验场", [-116.05, 37.12]),
    ("萨罗夫 (Arzamas-16)", "Russia", "武器研发", [43.32, 54.93]),
    ("斯涅任斯克 (Chelyabinsk-70)", "Russia", "武器研发", [60.73, 56.08]),
    ("马雅克生产联合体", "Russia", "钚加工", [60.80, 55.69]),
    ("新地岛核试验场", "Russia", "核试验场", [54.00, 73.40]),
    ("罗布泊核试验基地", "China", "核试验场", [90.30, 40.80]),
    ("阿尔德马斯顿 (AWE)", "UK", "武器研发", [-1.13, 51.36]),
    ("瓦尔迪沃斯托克潜艇基地", "Russia", "战略核潜艇", [132.40, 42.95]),
    ("金斯湾潜艇基地", "USA", "战略核潜艇", [-81.51, 30.80]),
    ("班戈潜艇基地", "USA", "战略核潜艇", [-122.71, 47.72]),
    ("法斯莱恩海军基地", "UK", "战略核潜艇", [-4.82, 56.07]),
    ("浏阳/葫芦岛潜艇基地", "China", "海军基地", [120.83, 40.71]),
    ("巴贺 (Bhabha) 原子研究中心", "India", "核研究", [72.92, 19.01]),
    ("卡胡塔 (Kahuta)", "Pakistan", "铀浓缩", [73.39, 33.62]),
    ("迪莫纳核研究中心", "Israel", "核设施", [35.14, 31.00]),
    ("宁边核设施", "North Korea", "钚加工", [125.75, 39.80]),
]
