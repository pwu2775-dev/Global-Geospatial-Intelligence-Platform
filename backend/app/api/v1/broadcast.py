"""广播电视信源代理 — Radio-Browser（电台）/ Shoutcast（可选）/ iptv-org（电视直播）。

- Radio-Browser：免费无密钥，全球电台目录，支持按名称/国家/标签/地理位置检索。
- Shoutcast：需开发者密钥（.env: SHOUTCAST_API_KEY），无密钥时优雅降级为空。
- iptv-org（GitHub IPTV）：公开 JSON（channels/streams/countries），服务端合并+按国家索引+缓存。

统一走后端代理以解决 CORS、服务器轮询与数据合并；前端拿到规范化后的可直接播放地址。
"""

from __future__ import annotations

import asyncio
import re
import time
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.core.bounded_cache import BoundedLRUCache
from app.services.key_store import key_store, request_with_rotation

router = APIRouter(prefix="/broadcast", tags=["broadcast"])

# Radio-Browser 无单一稳定入口，需在多个镜像间容错切换（all. 主机常不可用）
_RB_MIRRORS = [
    "https://de2.api.radio-browser.info",
    "https://de1.api.radio-browser.info",
]
_rb_ok: list[str] = []  # 记住可用镜像，后续优先复用

_IPTV_CHANNELS = "https://iptv-org.github.io/api/channels.json"
_IPTV_STREAMS = "https://iptv-org.github.io/api/streams.json"
_IPTV_LOGOS = "https://iptv-org.github.io/api/logos.json"
_IPTV_COUNTRIES = "https://iptv-org.github.io/api/countries.json"

# Free-TV/IPTV：社区维护的分国家 M3U 播放列表，作为 iptv-org 的补充/兜底源。
# 走 jsDelivr 镜像（raw.githubusercontent.com 在部分网络环境下不可达）。
_FREETV_URLS = [
    "https://cdn.jsdelivr.net/gh/Free-TV/IPTV@master/playlist.m3u8",
    "https://fastly.jsdelivr.net/gh/Free-TV/IPTV@master/playlist.m3u8",
    "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8",
]

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_MAX_PLAYLIST_BYTES = 128 * 1024
_SHOUTCAST_PLAYLIST_HOST = "yp.shoutcast.com"
_SHOUTCAST_PLAYLIST_PATH = "/sbin/tunein-station.pls"

# 键含用户查询词（rb:search:{q} 等）→ 必须封顶（审查报告 2.27）；最大读取 TTL 6h（IPTV 索引）
_cache = BoundedLRUCache(256, max_age=6 * 3600)


async def _get_json(key: str, url: str, ttl: float, timeout: float = 25.0):
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < ttl:
        return hit[1]
    async with httpx.AsyncClient(timeout=timeout, headers=_UA, follow_redirects=True) as client:
        r = await client.get(url)
        r.raise_for_status()
        data = r.json()
    _cache[key] = (now, data)
    return data


# ── 电台（Radio-Browser）──────────────────────────────────────────────────────

def _norm_station(s: dict) -> dict:
    """Radio-Browser station → 规范化输出。"""
    return {
        "uuid": s.get("stationuuid"),
        "name": (s.get("name") or "").strip() or "未命名电台",
        "url": s.get("url_resolved") or s.get("url"),
        "homepage": s.get("homepage"),
        "favicon": s.get("favicon"),
        "country": s.get("country"),
        "countrycode": s.get("countrycode"),
        "state": s.get("state"),
        "language": s.get("language"),
        "tags": s.get("tags"),
        "codec": s.get("codec"),
        "bitrate": s.get("bitrate"),
        "votes": s.get("votes"),
        "clickcount": s.get("clickcount"),
        "lat": s.get("geo_lat"),
        "lon": s.get("geo_long"),
    }


async def _rb_fetch(path_qs: str, timeout: float = 8.0) -> list:
    """竞速当前镜像，总预算小于前端 15 秒；故障绝不伪装为成功空结果。"""
    order = _rb_ok + [m for m in _RB_MIRRORS if m not in _rb_ok]
    async with httpx.AsyncClient(timeout=timeout, headers=_UA, follow_redirects=True) as client:
        async def fetch(base: str):
            try:
                r = await client.get(base + path_qs)
                if r.status_code != 200:
                    return None
                data = r.json()
                if isinstance(data, list):
                    if base not in _rb_ok:
                        _rb_ok.insert(0, base)      # 记住可用镜像
                        del _rb_ok[3:]
                    return data
            except (httpx.HTTPError, ValueError):
                pass
            return None
        tasks = [asyncio.create_task(fetch(base)) for base in order]
        try:
            async with asyncio.timeout(timeout):
                for completed in asyncio.as_completed(tasks):
                    data = await completed
                    if data is not None:
                        return data
        except TimeoutError:
            pass
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    raise HTTPException(status_code=503, detail="广播目录暂不可用（Radio-Browser 请求失败），请稍后重试。")


async def _rb_search(params: dict, cache_key: str, ttl: float = 300.0) -> list[dict]:
    now = time.time()
    hit = _cache.get(cache_key)
    if hit and now - hit[0] < ttl:
        return hit[1]  # type: ignore[return-value]
    data = await _rb_fetch("/json/stations/search?" + urlencode(params))
    out = [_norm_station(s) for s in data if isinstance(s, dict) and (s.get("url_resolved") or s.get("url"))]
    _cache[cache_key] = (now, out)
    return out


@router.get("/radio/search")
async def radio_search(
    q: str = Query("", max_length=120),
    country: str = Query("", max_length=2, description="ISO 国家码，如 CN/US"),
    tag: str = Query("", max_length=60),
    limit: int = Query(60, ge=1, le=200),
):
    """按名称/国家/标签检索电台（按点播量排序）。"""
    params: dict = {
        "hidebroken": "true",
        "order": "clickcount",
        "reverse": "true",
        "limit": limit,
    }
    if q:
        params["name"] = q
    if country:
        params["countrycode"] = country.upper()
    if tag:
        params["tag"] = tag.lower()
    key = f"rb:search:{q}:{country}:{tag}:{limit}"
    return {"stations": await _rb_search(params, key)}


@router.get("/radio/nearby")
async def radio_nearby(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(250.0, ge=1, le=2000),
    limit: int = Query(80, ge=1, le=200),
):
    """按地理位置就近检索电台（用于点击地图城市 → 本地电台）。"""
    params = {
        "hidebroken": "true",
        "has_geo_info": "true",
        "geo_lat": round(lat, 4),
        "geo_long": round(lon, 4),
        "geo_distance": int(radius_km * 1000),
        "order": "distance",
        "limit": limit,
    }
    key = f"rb:near:{round(lat,2)}:{round(lon,2)}:{int(radius_km)}:{limit}"
    return {"stations": await _rb_search(params, key, ttl=180.0)}


@router.get("/radio/top")
async def radio_top(limit: int = Query(600, ge=50, le=1500)):
    """全球热门且带地理坐标的电台（用于地图电台图层叠加）。"""
    params = {
        "hidebroken": "true",
        "has_geo_info": "true",
        "order": "clickcount",
        "reverse": "true",
        "limit": limit,
    }
    key = f"rb:top:{limit}"
    stations = await _rb_search(params, key, ttl=1800.0)
    pts = [s for s in stations if s.get("lat") is not None and s.get("lon") is not None]
    return {"stations": pts}


# ── Shoutcast（可选，需密钥）──────────────────────────────────────────────────

@router.get("/shoutcast/search")
async def shoutcast_search(
    q: str = Query("", max_length=120),
    limit: int = Query(50, ge=1, le=200),
):
    """Shoutcast 电台目录检索（需 SHOUTCAST_API_KEY，缺失时返回空并提示）。"""
    if not key_store.is_configured("shoutcast"):
        return {"stations": [], "enabled": False,
                "note": "未配置 SHOUTCAST_API_KEY，Shoutcast 源已停用；电台请用 Radio-Browser。"}
    base = "http://api.shoutcast.com/legacy"

    async def _call(key: str) -> httpx.Response:
        params = {"k": key, "limit": limit}
        url = (f"{base}/stationsearch?" + urlencode({**params, "search": q})) if q \
            else (f"{base}/Top500?" + urlencode(params))
        async with httpx.AsyncClient(timeout=20, headers=_UA, follow_redirects=True) as client:
            return await client.get(url)

    try:
        r = await request_with_rotation("shoutcast", _call)
        if r is None:
            return {"stations": [], "enabled": False, "note": "未配置 SHOUTCAST_API_KEY"}
        r.raise_for_status()
        text = r.text
    except httpx.HTTPError:
        return {"stations": [], "enabled": True, "note": "Shoutcast 暂不可达。"}
    # 解析 XML（station 元素带 id/name/genre/br/mt）
    import xml.etree.ElementTree as ET
    out: list[dict] = []
    try:
        root = ET.fromstring(text)
        for st in root.iter("station"):
            sid = st.get("id")
            if not sid:
                continue
            out.append({
                "uuid": f"sc:{sid}",
                "name": (st.get("name") or "").strip() or "Shoutcast",
                # tunein .pls，播放时经 /broadcast/stream/resolve 解析为直连
                "url": f"http://yp.shoutcast.com/sbin/tunein-station.pls?id={sid}",
                "needs_resolve": True,
                "genre": st.get("genre"),
                "bitrate": st.get("br"),
                "codec": st.get("mt"),
                "listeners": st.get("lc"),
            })
    except ET.ParseError:
        return {"stations": [], "enabled": True, "note": "Shoutcast 响应解析失败。"}
    return {"stations": out, "enabled": True}


def _is_allowed_playlist_url(url: str) -> bool:
    """Only accept the exact Shoutcast tune-in URL emitted by this service."""
    try:
        parsed = urlsplit(url)
        return (
            parsed.scheme.lower() in {"http", "https"}
            and parsed.hostname == _SHOUTCAST_PLAYLIST_HOST
            and parsed.username is None
            and parsed.password is None
            and parsed.port is None
            and parsed.path == _SHOUTCAST_PLAYLIST_PATH
            and parsed.fragment == ""
            and re.fullmatch(r"id=[0-9]+", parsed.query) is not None
        )
    except ValueError:
        return False


def _is_http_stream_url(url: str) -> bool:
    try:
        parsed = urlsplit(url)
        return parsed.scheme.lower() in {"http", "https"} and parsed.hostname is not None
    except ValueError:
        return False


def _first_stream_url(text: str) -> str | None:
    """Return the first HTTP(S) stream in a PLS/M3U document."""
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        candidate = line.split("=", 1)[1].strip() if re.match(r"(?i)^file[0-9]*=", line) else line
        if _is_http_stream_url(candidate):
            return candidate
    return None


@router.get("/stream/resolve")
async def stream_resolve(url: str = Query(..., max_length=800)):
    """Resolve a trusted Shoutcast playlist without acting as a general URL proxy."""
    if not _is_allowed_playlist_url(url):
        return {"url": None}

    try:
        async with httpx.AsyncClient(
            timeout=15,
            headers=_UA,
            follow_redirects=False,
        ) as client:
            async with client.stream("GET", url) as response:
                response.raise_for_status()
                body = bytearray()
                async for chunk in response.aiter_bytes(chunk_size=8192):
                    body.extend(chunk)
                    if len(body) > _MAX_PLAYLIST_BYTES:
                        return {"url": None}
    except (httpx.HTTPError, ValueError):
        return {"url": None}

    text = body.decode("utf-8", errors="replace")
    return {"url": _first_stream_url(text)}


# ── 电视直播（iptv-org / GitHub IPTV）─────────────────────────────────────────

async def _iptv_index() -> dict:
    """构建并缓存：country_code → [规范化频道(含直连流)]，以及全部频道列表。"""
    key = "iptv:index"
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 21600.0:  # 6h
        return hit[1]  # type: ignore[return-value]
    channels = await _get_json("iptv:channels", _IPTV_CHANNELS, 21600.0, timeout=40)
    streams = await _get_json("iptv:streams", _IPTV_STREAMS, 21600.0, timeout=40)
    logos = await _get_json("iptv:logos", _IPTV_LOGOS, 21600.0, timeout=40)
    # channel_id → 首个可用流
    stream_by_ch: dict[str, dict] = {}
    if isinstance(streams, list):
        for s in streams:
            ch = s.get("channel")
            u = s.get("url")
            if not ch or not u or ch in stream_by_ch:
                continue
            stream_by_ch[ch] = s
    # channel_id → 台标（优先 in_use）
    logo_by_ch: dict[str, str] = {}
    if isinstance(logos, list):
        for lg in logos:
            ch, u = lg.get("channel"), lg.get("url")
            if not ch or not u:
                continue
            if ch not in logo_by_ch or lg.get("in_use"):
                logo_by_ch[ch] = u
    by_country: dict[str, list[dict]] = {}
    all_list: list[dict] = []
    if isinstance(channels, list):
        for c in channels:
            cid = c.get("id")
            st = stream_by_ch.get(cid)
            if not st:
                continue  # 仅保留有可播放流的频道
            item = {
                "id": cid,
                "name": (c.get("name") or "").strip() or cid,
                "country": c.get("country"),
                "logo": logo_by_ch.get(cid),
                "categories": c.get("categories") or [],
                "url": st.get("url"),
                # 部分流需 referer/UA（浏览器无法注入，仅标记）
                "restricted": bool(st.get("referrer") or st.get("user_agent")),
            }
            all_list.append(item)
            cc = (c.get("country") or "").upper()
            if cc:
                by_country.setdefault(cc, []).append(item)
    idx = {"by_country": by_country, "all": all_list}
    _cache[key] = (now, idx)
    return idx


_EXTINF_ATTR = re.compile(r'([\w-]+)="([^"]*)"')


def _parse_m3u(text: str) -> list[dict]:
    """解析 M3U：#EXTINF 属性行 + 下一行流地址。仅保留浏览器可直接播放的流
    （youtube/twitch 等页面链接需专用播放器，剔除）。"""
    out: list[dict] = []
    pending: dict | None = None
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("#EXTINF"):
            attrs = dict(_EXTINF_ATTR.findall(line))
            pending = {
                "name": (line.split(",", 1)[-1].strip() if "," in line else "") or attrs.get("tvg-name", ""),
                "logo": attrs.get("tvg-logo") or None,
                "country": (attrs.get("tvg-country") or "").upper()[:2],
                "group": attrs.get("group-title") or "",
                "tvg_id": attrs.get("tvg-id") or None,
            }
        elif pending is not None and line and not line.startswith("#"):
            u = line
            low = u.lower()
            playable = ".m3u8" in low or low.endswith(".mp4")
            if playable and "youtube.com" not in low and "twitch.tv" not in low:
                pending["url"] = u
                out.append(pending)
            pending = None
    return out


async def _freetv_index() -> dict:
    """Free-TV 播放列表 → {by_country, all}（与 iptv-org 输出同构）。"""
    key, now = "freetv:index", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 21600.0:      # 6h
        return hit[1]  # type: ignore[return-value]
    text = ""
    async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as client:
        for url in _FREETV_URLS:            # 多镜像容错
            try:
                r = await client.get(url)
                if r.status_code == 200 and r.text.lstrip().startswith("#EXTM3U"):
                    text = r.text
                    break
            except httpx.HTTPError:
                continue
    if not text:
        stale = _cache.get(key)
        return stale[1] if stale else {"by_country": {}, "all": []}  # type: ignore[return-value]

    by_country: dict[str, list[dict]] = {}
    all_list: list[dict] = []
    for i, c in enumerate(_parse_m3u(text)):
        item = {
            "id": c.get("tvg_id") or f"freetv:{i}",
            "name": c["name"] or "未命名频道",
            "country": c["country"] or None,
            "logo": c["logo"],
            "categories": [c["group"]] if c["group"] else [],
            "url": c["url"],
            "restricted": False,
            "source": "free-tv",
        }
        all_list.append(item)
        if item["country"]:
            by_country.setdefault(item["country"], []).append(item)
    idx = {"by_country": by_country, "all": all_list}
    _cache[key] = (now, idx)
    return idx


def _norm_name(n: str) -> str:
    """用于跨源去重的名称归一化（去符号/空格/大小写）。"""
    return re.sub(r"[^a-z0-9一-鿿]", "", (n or "").lower())


async def _tv_index() -> dict:
    """合并 iptv-org（主）与 Free-TV（补充）：同名同国的频道以 iptv-org 为准。"""
    key, now = "tv:merged", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 21600.0:
        return hit[1]  # type: ignore[return-value]
    try:
        primary = await _iptv_index()
    except (httpx.HTTPError, ValueError):
        primary = {"by_country": {}, "all": []}
    try:
        extra = await _freetv_index()
    except (httpx.HTTPError, ValueError):
        extra = {"by_country": {}, "all": []}

    # 就地标注来源，使 all 与 by_country 引用同一批对象（避免两处字段不一致）
    for c in primary["all"]:
        c.setdefault("source", "iptv-org")
    seen = {(_norm_name(c["name"]), (c.get("country") or "")) for c in primary["all"]}
    merged_all = list(primary["all"])
    by_country: dict[str, list[dict]] = {k: list(v) for k, v in primary["by_country"].items()}
    for c in extra["all"]:
        sig = (_norm_name(c["name"]), c.get("country") or "")
        if sig in seen:
            continue
        seen.add(sig)
        merged_all.append(c)
        if c.get("country"):
            by_country.setdefault(c["country"], []).append(c)
    idx = {"by_country": by_country, "all": merged_all}
    _cache[key] = (now, idx)
    return idx


@router.get("/tv/countries")
async def tv_countries():
    """有可播放电视频道的国家列表（code/name/flag + 频道数）。"""
    try:
        idx = await _tv_index()
        meta = await _get_json("iptv:countries", _IPTV_COUNTRIES, 21600.0)
    except (httpx.HTTPError, ValueError):
        return {"countries": []}
    name_by_code = {}
    flag_by_code = {}
    if isinstance(meta, list):
        for m in meta:
            code = (m.get("code") or "").upper()
            name_by_code[code] = m.get("name")
            flag_by_code[code] = m.get("flag")
    out = []
    for code, chans in idx["by_country"].items():
        out.append({
            "code": code,
            "name": name_by_code.get(code, code),
            "flag": flag_by_code.get(code),
            "count": len(chans),
        })
    out.sort(key=lambda x: x["name"] or x["code"])
    return {"countries": out}


@router.get("/tv/bycountry")
async def tv_bycountry(
    code: str = Query(..., min_length=2, max_length=2),
    limit: int = Query(300, ge=1, le=1000),
):
    """某国家的可播放电视频道（iptv-org + Free-TV 合并）。"""
    try:
        idx = await _tv_index()
    except (httpx.HTTPError, ValueError):
        return {"channels": []}
    chans = idx["by_country"].get(code.upper(), [])
    return {"channels": chans[:limit]}


@router.get("/tv/search")
async def tv_search(
    q: str = Query(..., min_length=1, max_length=80),
    limit: int = Query(80, ge=1, le=300),
):
    """按名称检索可播放电视频道（全球，iptv-org + Free-TV 合并）。"""
    try:
        idx = await _tv_index()
    except (httpx.HTTPError, ValueError):
        return {"channels": []}
    ql = q.lower()
    out = [c for c in idx["all"] if ql in (c["name"] or "").lower()]
    return {"channels": out[:limit]}
