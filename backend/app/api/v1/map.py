"""Map layers and styles API endpoints."""

from __future__ import annotations

import asyncio
import json
import os
import socket
import time
from collections import OrderedDict

import httpx
from fastapi import APIRouter, Header, Query, Response
from fastapi.responses import JSONResponse

from app.api.v1._errors import client_error, upstream_error
from app.core.redact import upstream_error_text
from app.services.key_store import key_store, request_with_rotation

router = APIRouter(prefix="/map", tags=["map"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}
_cloud_lock = asyncio.Lock()

# ── 经后端代理的静态瓦片通用内存缓存（LRU） ────────────────────────────────────
# 动机（2026-11-09 Firefox 实测）：天地图边界代理单瓦片 1–13s，且浏览器平移返回
# 原处后 MapLibre 仍会重新请求，视口来回浏览的加载时间完全被上游摆布。
# 服务端命中后直接回内存（<5ms）；瓦片内容几乎不变（边界/影像），命中走长 TTL，
# 上游 404（确无此块，如深海区）走短 TTL 负缓存，防止反复打上游。502 不缓存。
_TILE_CACHE: "OrderedDict[tuple, tuple[float, str, bytes, str]]" = OrderedDict()
_TILE_CACHE_MAX_ENTRIES = 4096   # 单瓦片 15–60KB，装满约 100–250MB
_TILE_CACHE_TTL_OK = 86400
_TILE_CACHE_TTL_MISS = 300

# ── 本地代理动态发现 ──────────────────────────────────────────────────────────
# 2026-11-09 实测：本机必须经本地代理上网（直连 os error 10061），而代理软件重启后
# 监听端口会变（env 里的 HTTP_PROXY 随进程启动时固化，会失效）——曾导致后端持续
# 502"连接被拒"。策略：启动时优先环境变量、失效则扫描常见本地代理端口；上游连接
# 失败时限频重扫并重建客户端；已缓存的瓦片在代理抖动期间"过期仍可用"兜底。
_PROXY_CANDIDATE_PORTS = (7897, 7890, 10809, 10808, 45600, 33210)


def _tcp_open(host: str, port: int, timeout: float = 0.3) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _resolve_local_proxy() -> str | None:
    """找到一个当前活着的本地代理（env 优先，其次常见端口扫描）；找不到返回 None。"""
    from urllib.parse import urlsplit
    envp = (os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
            or os.environ.get("HTTP_PROXY") or os.environ.get("http_proxy"))
    cands: list[str] = []
    if envp:
        cands.append(envp.rstrip("/"))
    cands += [f"http://127.0.0.1:{p}" for p in _PROXY_CANDIDATE_PORTS]
    for c in cands:
        try:
            s = urlsplit(c)
            if s.hostname and s.port and _tcp_open(s.hostname, s.port):
                return c
        except (ValueError, OSError):
            continue
    return None


def _build_tile_http(proxy: str | None) -> httpx.AsyncClient:
    mounts = {"all://": httpx.AsyncHTTPTransport(proxy=proxy)} if proxy else None
    client = httpx.AsyncClient(timeout=15, follow_redirects=True, trust_env=False,
                               mounts=mounts, limits=httpx.Limits(max_connections=48))
    client._ggip_proxy = proxy  # type: ignore[attr-defined]
    return client


_TILE_HTTP = _build_tile_http(_resolve_local_proxy())
_TILE_HTTP_LAST_REBUILD = 0.0


async def _on_tile_upstream_connect_error() -> None:
    """上游连接失败（多半是本地代理端口变了）：限频重扫代理并重建客户端。"""
    global _TILE_HTTP, _TILE_HTTP_LAST_REBUILD
    now = time.time()
    if now - _TILE_HTTP_LAST_REBUILD < 30:
        return
    _TILE_HTTP_LAST_REBUILD = now
    old, old_proxy = _TILE_HTTP, getattr(_TILE_HTTP, "_ggip_proxy", None)
    proxy = await asyncio.to_thread(_resolve_local_proxy)
    if proxy == old_proxy and not old.is_closed:
        return  # 端口没变，重建无意义
    client = _build_tile_http(proxy)
    _TILE_HTTP = client
    if not old.is_closed:
        asyncio.get_running_loop().create_task(old.aclose())


def _tile_cache_get_stale(key: tuple, max_age: int | None = None):
    """上游失联时的兜底：不做 TTL 检查，只要缓存里还有条目就返回。"""
    ent = _TILE_CACHE.get(key)
    if ent is None:
        return None
    ts, kind, content, ctype = ent
    if kind != "ok" or (max_age is not None and time.time() - ts > max_age):
        return None
    _TILE_CACHE.move_to_end(key)
    return kind, content, ctype


def _tile_cache_get(key: tuple, max_age: int = _TILE_CACHE_TTL_OK):
    ent = _TILE_CACHE.get(key)
    if ent is None:
        return None
    ts, kind, content, ctype = ent
    ttl = max_age if kind == "ok" else _TILE_CACHE_TTL_MISS
    if time.time() - ts > ttl:
        return None
    _TILE_CACHE.move_to_end(key)
    return kind, content, ctype


def _tile_cache_put(key: tuple, kind: str, content: bytes, ctype: str) -> None:
    _TILE_CACHE[key] = (time.time(), kind, content, ctype)
    _TILE_CACHE.move_to_end(key)
    while len(_TILE_CACHE) > _TILE_CACHE_MAX_ENTRIES:
        _TILE_CACHE.popitem(last=False)


def _tile_response(kind: str, content: bytes, ctype: str, max_age: int = _TILE_CACHE_TTL_OK) -> Response:
    """瓦片成功响应：带 Cache-Control + 缓存命中调试头（X-GGIP-TileCache）。
    kind: ok=上游新取 / ok-hit=缓存命中 / stale=上游失联时回退过期缓存。"""
    return Response(content=content, media_type=ctype,
                    headers={"Cache-Control": f"public, max-age={0 if kind == 'stale' else max_age}",
                             "X-GGIP-TileCache": kind if kind in ("ok-hit", "stale") else "miss"})


@router.get("/clouds")
async def global_cloud_image():
    """固定云图源同源代理：防止浏览器网络/CORS问题，成功结果缓存两小时。"""
    async with _cloud_lock:
        cached = _cache.get("global-cloud-image")
        if cached and time.time() - cached[0] < 7200:
            return Response(cached[1], media_type="image/jpeg", headers={"Cache-Control": "public, max-age=7200"})
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=_UA) as client:
                async with client.stream("GET", "https://clouds.matteason.co.uk/images/4096x2048/clouds.jpg") as response:
                    response.raise_for_status()
                    data = bytearray()
                    async for chunk in response.aiter_bytes():
                        data.extend(chunk)
                        if len(data) > 8 * 1024 * 1024:
                            raise ValueError("云图过大")
            if not data.startswith(b"\xff\xd8\xff"):
                raise ValueError("云图格式异常")
        except (httpx.HTTPError, ValueError):
            return JSONResponse({"error": "云图源暂不可用，请稍后重试"}, status_code=502, headers={"Cache-Control": "no-store"})
        image = bytes(data)
        _cache["global-cloud-image"] = (time.time(), image)
        return Response(image, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=7200"})

# ── Bing Maps 卫星影像瓦片代理 ─────────────────────────────────────────────────
# MapLibre 的栅格 source 只支持 {z}/{x}/{y}(/{ratio}/{bbox-epsg-3857}) 占位符，
# 没有自定义瓦片 URL 生成钩子；而 Bing 的瓦片地址是基于 quadkey 编码的，
# 因此无法像 Esri/MapTiler 那样直接把模板交给浏览器，必须由后端做 z/x/y → quadkey
# 转换后转发请求（顺带把密钥留在服务端，不下发到前端）。
_BING_META_URL = "https://dev.virtualearth.net/REST/v1/Imagery/Metadata/Aerial"


def _tile_to_quadkey(x: int, y: int, z: int) -> str:
    digits = []
    for i in range(z, 0, -1):
        digit = 0
        mask = 1 << (i - 1)
        if x & mask:
            digit += 1
        if y & mask:
            digit += 2
        digits.append(str(digit))
    return "".join(digits)


async def _bing_tile_template() -> dict | None:
    """取瓦片 URL 模板 + 可用子域（用于分散请求），缓存 24 小时。"""
    if not key_store.is_configured("bing_maps"):
        return None
    ck = "bing:meta"
    now = time.time()
    hit = _cache.get(ck)
    if hit and now - hit[0] < 86400:
        return hit[1]  # type: ignore[return-value]

    async def _call(key: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=20, headers=_UA, follow_redirects=True) as c:
            return await c.get(_BING_META_URL, params={"output": "json", "key": key})

    try:
        r = await request_with_rotation("bing_maps", _call)
        if r is None:
            return None
        r.raise_for_status()
        j = r.json()
        res = j["resourceSets"][0]["resources"][0]
        meta = {"template": res["imageUrl"], "subdomains": res.get("imageUrlSubdomains") or ["t0"]}
    except (httpx.HTTPError, ValueError, KeyError, IndexError):
        return None
    _cache[ck] = (now, meta)
    return meta


@router.get("/tile/bing/{z}/{x}/{y}.jpg")
async def bing_satellite_tile(z: int, x: int, y: int):
    """Bing Maps 卫星影像瓦片（需 BING_MAPS_API_KEY，未配置时返回 404）。"""
    if not (1 <= z <= 21):
        return JSONResponse({"error": "zoom out of range"}, status_code=400)
    meta = await _bing_tile_template()
    if not meta:
        return JSONResponse(
            {"error": "Bing Maps not configured",
             "note": "未配置 BING_MAPS_API_KEY，免费申请：https://www.bingmapsportal.com/"},
            status_code=404,
        )
    quad = _tile_to_quadkey(x, y, z)
    ck = ("bing", quad)
    hit = _tile_cache_get(ck)
    if hit:
        kind, content, ctype = hit
        if kind == "ok":
            return _tile_response("ok-hit", content, ctype)
        return JSONResponse({"error": "upstream miss"}, status_code=404)
    sub = meta["subdomains"][int(quad[-1]) % len(meta["subdomains"])] if quad else meta["subdomains"][0]
    url = meta["template"].replace("{quadkey}", quad).replace("{subdomain}", sub).replace("{culture}", "zh-CN")
    try:
        r = await _TILE_HTTP.get(url)
        if r.status_code != 200 or not r.content:
            if r.status_code == 404:
                _tile_cache_put(ck, "miss", b"", "")
            return JSONResponse({"error": "upstream miss"}, status_code=404)
        ctype = r.headers.get("content-type", "image/jpeg")
        _tile_cache_put(ck, "ok", r.content, ctype)
        return _tile_response("ok", r.content, ctype)
    except httpx.HTTPError:
        # 上游失联（多半是本地代理端口变了）：限频重扫代理重建客户端；
        # 代理抖动期间用"过期仍可用"的缓存条目兜底，避免地图上整层瓦片消失。
        await _on_tile_upstream_connect_error()
        stale = _tile_cache_get_stale(ck)
        if stale:
            kind, content, ctype = stale
            if kind == "ok":
                return _tile_response("stale", content, ctype)
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)


# ── TomTom 交通拥堵矢量瓦片代理 ────────────────────────────────────────────────
# TomTom 是标准 z/x/y 瓦片服务，不像 Bing 需要 quadkey 转换，但密钥仍要留在
# 服务端（不下发到前端网络面板可见的请求里），且原始瓦片按分钟级更新，缓存
# 时间要短很多（60 秒），否则同一瓦片被反复重绘请求会很快打穿每日配额。

_TOMTOM_FLOW_TYPES = {"absolute", "relative", "relative-delay"}
_TOMTOM_TILE_CACHE_SECONDS = 60
_TOMTOM_TILE_STALE_SECONDS = 300


@router.get("/tile/traffic-flow/{z}/{x}/{y}.pbf")
async def traffic_flow_tile(z: int, x: int, y: int, type: str = "relative"):  # noqa: A002
    """TomTom 交通拥堵矢量瓦片（需 TOMTOM_API_KEY，未配置时返回 404）。"""
    if type not in _TOMTOM_FLOW_TYPES:
        return JSONResponse({"error": "invalid type"}, status_code=400)
    if not (0 <= z <= 22):
        return JSONResponse({"error": "zoom out of range"}, status_code=400)
    if not key_store.is_configured("tomtom"):
        return JSONResponse(
            {"error": "TomTom not configured",
             "note": "未配置 TOMTOM_API_KEY，免费申请：https://developer.tomtom.com/user-guide/how-to-get-an-api-key"},
            status_code=404,
        )
    ck = ("tomtom-flow", type, z, x, y)
    ctype = "application/x-protobuf"
    hit = _tile_cache_get(ck, _TOMTOM_TILE_CACHE_SECONDS)
    if hit:
        return _tile_response("ok-hit", hit[1], ctype, _TOMTOM_TILE_CACHE_SECONDS)

    async def _call(key: str) -> httpx.Response:
        return await _TILE_HTTP.get(
            f"https://api.tomtom.com/traffic/map/4/tile/flow/{type}/{z}/{x}/{y}.pbf",
            params={"key": key},
            headers=_UA,
        )

    try:
        r = await request_with_rotation("tomtom", _call)
        if r is None or r.status_code != 200 or not r.content:
            return JSONResponse({"error": "upstream miss"}, status_code=404)
    except httpx.HTTPError:
        # 上游失联（多半是本地代理端口变了）：限频重扫代理重建客户端；
        # 代理抖动期间用"过期仍可用"的缓存条目兜底，避免地图上整层瓦片消失。
        await _on_tile_upstream_connect_error()
        stale = _tile_cache_get_stale(ck, _TOMTOM_TILE_STALE_SECONDS)
        if stale:
            kind, content, ctype = stale
            if kind == "ok":
                return _tile_response("stale", content, ctype)
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)
    _tile_cache_put(ck, "ok", r.content, ctype)
    return _tile_response("ok", r.content, ctype, _TOMTOM_TILE_CACHE_SECONDS)


# ── TomTom 交通事故/施工/封路检索 ─────────────────────────────────────────────

_TOMTOM_INCIDENTS_URL = "https://api.tomtom.com/traffic/services/5/incidentDetails"
_TOMTOM_INCIDENTS_MAX_SPAN_DEGREES = 1.5
_TOMTOM_INCIDENTS_CACHE_SECONDS = 300
_traffic_incidents_inflight: dict[str, "asyncio.Future[dict]"] = {}

_ICON_CATEGORY_ZH = {
    0: "未知", 1: "事故", 2: "雾", 3: "危险路况", 4: "降雨", 5: "结冰",
    6: "拥堵", 7: "车道关闭", 8: "道路封闭", 9: "道路施工", 10: "大风",
    11: "洪水", 14: "车辆故障",
}
_MAGNITUDE_ZH = {0: "未知", 1: "轻微", 2: "中等", 3: "严重", 4: "不明确"}


def _traffic_incident(feature: dict) -> dict | None:
    props = feature.get("properties") or {}
    geometry = feature.get("geometry")
    if not isinstance(geometry, dict):
        return None
    icon = props.get("iconCategory")
    magnitude = props.get("magnitudeOfDelay")
    events = props.get("events") or []
    description = None
    if events and isinstance(events, list) and isinstance(events[0], dict):
        description = events[0].get("description")
    return {
        "id": props.get("id") or feature.get("id"),
        "geometry": geometry,
        "icon_category": icon,
        "icon_category_zh": _ICON_CATEGORY_ZH.get(icon, "其它"),
        "magnitude_of_delay": magnitude,
        "magnitude_of_delay_zh": _MAGNITUDE_ZH.get(magnitude, "未知"),
        "delay_s": props.get("delay"),
        "description": description,
    }


async def _fetch_traffic_incidents(bbox: list[float]) -> dict:
    async def _call(key: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=20, headers=_UA, follow_redirects=True) as c:
            return await c.get(_TOMTOM_INCIDENTS_URL, params={
                "key": key, "bbox": ",".join(str(v) for v in bbox),
                "fields": "{incidents{type,geometry{type,coordinates},"
                          "properties{id,iconCategory,magnitudeOfDelay,delay,"
                          "events{description,code,iconCategory}}}}",
            })
    r = await request_with_rotation("tomtom", _call)
    if r is None:
        return {"incidents": [], "meta": {"count": 0, "bbox": bbox,
                "source": "TomTom Traffic Incidents", "configured": False}}
    r.raise_for_status()
    data = r.json()
    raw_features = (data.get("incidents") or []) if isinstance(data, dict) else []
    incidents = [inc for f in raw_features if isinstance(f, dict) and (inc := _traffic_incident(f)) is not None]
    return {"incidents": incidents, "meta": {"count": len(incidents), "bbox": bbox,
            "source": "TomTom Traffic Incidents", "configured": True}}


@router.get("/traffic-incidents")
async def traffic_incidents(
    south: float = Query(..., ge=-90, le=90),
    west: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-90, le=90),
    east: float = Query(..., ge=-180, le=180),
):
    """按 bbox 检索 TomTom 交通事故/施工/封路（未配置密钥时返回空+configured:false，不是错误）。"""
    if north <= south or east <= west:
        return client_error({"incidents": [], "error": "bbox 无效（north/south、east/west 需南小于北、西小于东）"})
    if north - south > _TOMTOM_INCIDENTS_MAX_SPAN_DEGREES + 1e-6 or east - west > _TOMTOM_INCIDENTS_MAX_SPAN_DEGREES + 1e-6:
        return client_error({"incidents": [], "error": "查询范围过大（对角跨度不得超过 1.5°），请缩小区域"})
    if not key_store.is_configured("tomtom"):
        return {"incidents": [], "meta": {"count": 0, "bbox": [west, south, east, north],
                "source": "TomTom Traffic Incidents", "configured": False}}

    bbox = [west, south, east, north]
    key = f"map:traffic-incidents:{','.join(f'{v:.3f}' for v in bbox)}"
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _TOMTOM_INCIDENTS_CACHE_SECONDS:
        return hit[1]
    future = _traffic_incidents_inflight.get(key)
    if future is None:
        async def _load() -> dict:
            result = await _fetch_traffic_incidents(bbox)
            _cache[key] = (time.time(), result)
            return result
        future = asyncio.ensure_future(_load())
        _traffic_incidents_inflight[key] = future
        future.add_done_callback(lambda _done, _k=key: _traffic_incidents_inflight.pop(_k, None))
    try:
        return await asyncio.shield(future)
    except httpx.HTTPError as exc:
        # TomTom 把 key 放在请求网址参数里，异常文本不能带网址（审查报告 1.3）
        return upstream_error({"incidents": [], "meta": {"count": 0,
                              "error": f"TomTom 事故检索暂不可达：{upstream_error_text(exc)}"}})


# ── 天地图"全球境界"官方边界注记瓦片代理 ───────────────────────────────────────
# 天地图 WMTS 是标准 z/x/y 服务，不像 Bing 需要 quadkey 转换；仍走后端代理是为了
# 把 TIANDITU_API_KEY 留在服务端，不下发到浏览器网络面板可见的请求里。
# ibo_w = "全球境界"图层·球面墨卡托投影(w)，与 MapLibre 使用的瓦片坐标系一致。
_TIANDITU_TILE_URL = "http://t{sub}.tianditu.gov.cn/ibo_w/wmts"
_TIANDITU_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Referer": "https://map.tianditu.gov.cn/",
}


@router.get("/tile/tianditu-boundary/{z}/{x}/{y}.png")
async def tianditu_boundary_tile(z: int, x: int, y: int):
    """天地图官方"全球境界"边界注记瓦片（需 TIANDITU_API_KEY，未配置时返回 404）。"""
    if not key_store.is_configured("tianditu"):
        return JSONResponse(
            {"error": "Tianditu not configured",
             "note": "未配置 TIANDITU_API_KEY，免费申请：https://console.tianditu.gov.cn/api/key"},
            status_code=404,
        )
    if not (1 <= z <= 18):
        return JSONResponse({"error": "zoom out of range"}, status_code=400)
    # 缓存命中（含 404 负缓存）直接返回，不再碰上游
    ck = ("tdt-ibo", z, x, y)
    hit = _tile_cache_get(ck)
    if hit:
        kind, content, ctype = hit
        if kind == "ok":
            return _tile_response("ok-hit", content, ctype)
        return JSONResponse({"error": "upstream miss"}, status_code=404)
    sub = (x + y) % 8  # t0-t7 任选，按坐标分散请求
    url = _TIANDITU_TILE_URL.format(sub=sub)

    async def _call(tk: str) -> httpx.Response:
        params = {
            "SERVICE": "WMTS", "REQUEST": "GetTile", "VERSION": "1.0.0",
            "LAYER": "ibo", "STYLE": "default", "TILEMATRIXSET": "w", "FORMAT": "tiles",
            "TILEMATRIX": z, "TILEROW": y, "TILECOL": x, "tk": tk,
        }
        # 天地图控制台创建的多是"浏览器端"密钥：服务端按 User-Agent 判断，非浏览器 UA 会被 403
        # （code 301012 "Key权限类型为:浏览器端，请使用浏览器访问"），所以这里必须带浏览器 UA。
        # 共享连接池 + 直连（不走系统代理）：省 TCP 建连、避开代理软件抖动。
        return await _TILE_HTTP.get(url, params=params, headers=_TIANDITU_HEADERS)

    try:
        r = await request_with_rotation("tianditu", _call)
        if r is None:
            return JSONResponse({"error": "upstream unreachable"}, status_code=502)
        if r.status_code == 404:
            _tile_cache_put(ck, "miss", b"", "")
            return JSONResponse({"error": "upstream miss"}, status_code=404)  # 该块瓦片确实没有
        if r.status_code != 200 or not r.content or "json" in r.headers.get("content-type", ""):
            # 上游拒绝（密钥类型/白名单/额度/WAF）：带上原因返回 502，别再伪装成"没有这块瓦片"的 404，
            # 否则图层永远静默空白、日志里也看不出问题。
            return JSONResponse({"error": "upstream rejected", "status": r.status_code,
                                 "detail": r.text[:200]}, status_code=502)
        ctype = r.headers.get("content-type", "image/png")
        _tile_cache_put(ck, "ok", r.content, ctype)
        return _tile_response("ok", r.content, ctype)
    except httpx.HTTPError:
        # 上游失联（多半是本地代理端口变了）：限频重扫代理重建客户端；
        # 代理抖动期间用"过期仍可用"的缓存条目兜底，避免地图上整层瓦片消失。
        await _on_tile_upstream_connect_error()
        stale = _tile_cache_get_stale(ck)
        if stale:
            kind, content, ctype = stale
            if kind == "ok":
                return _tile_response("stale", content, ctype)
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)


# 天地图影像（卫星）瓦片代理：与上方「全球境界」边界注记共用同一套密钥与
# WAF 绕过方式（浏览器 UA + 官方 Referer），仅 LAYER 从 ibo 换成 img。
# 坐标系口径：天地图公开在线服务在中国境内按 GCJ-02 加偏，img_w 是 Web Mercator
# 投影，铺到 WGS-84 的 MapLibre 上境内会有约 300–500 米偏移；境外通常无偏。
# 前端叠加此底图时须明确标注该偏移，本代理只转发瓦片、不做像素级纠偏。
_TIANDITU_SAT_LAYER = "img"  # 影像（卫星）；cia=影像注记、vec=矢量、cva=矢量注记


async def _tianditu_sat_tile(z: int, x: int, y: int):
    if not key_store.is_configured("tianditu"):
        return JSONResponse(
            {"error": "Tianditu not configured",
             "note": "未配置 TIANDITU_API_KEY，免费申请：https://console.tianditu.gov.cn/api/key"},
            status_code=404,
        )
    if not (1 <= z <= 18):
        return JSONResponse({"error": "zoom out of range"}, status_code=400)
    ck = ("tdt-" + _TIANDITU_SAT_LAYER, z, x, y)
    hit = _tile_cache_get(ck)
    if hit:
        kind, content, ctype = hit
        if kind == "ok":
            return _tile_response("ok-hit", content, ctype)
        return JSONResponse({"error": "upstream miss"}, status_code=404)
    sub = (x + y) % 8
    url = f"http://t{sub}.tianditu.gov.cn/{_TIANDITU_SAT_LAYER}_w/wmts"

    async def _call(tk: str) -> httpx.Response:
        params = {
            "SERVICE": "WMTS", "REQUEST": "GetTile", "VERSION": "1.0.0",
            "LAYER": _TIANDITU_SAT_LAYER, "STYLE": "default", "TILEMATRIXSET": "w", "FORMAT": "tiles",
            "TILEMATRIX": z, "TILEROW": y, "TILECOL": x, "tk": tk,
        }
        return await _TILE_HTTP.get(url, params=params, headers=_TIANDITU_HEADERS)

    try:
        r = await request_with_rotation("tianditu", _call)
        if r is None:
            return JSONResponse({"error": "upstream unreachable"}, status_code=502)
        if r.status_code == 404:
            _tile_cache_put(ck, "miss", b"", "")
            return JSONResponse({"error": "upstream miss"}, status_code=404)
        if r.status_code != 200 or not r.content or "json" in r.headers.get("content-type", ""):
            return JSONResponse({"error": "upstream rejected", "status": r.status_code,
                                 "detail": r.text[:200]}, status_code=502)
        ctype = r.headers.get("content-type", "image/jpeg")
        _tile_cache_put(ck, "ok", r.content, ctype)
        return _tile_response("ok", r.content, ctype)
    except httpx.HTTPError:
        # 上游失联（多半是本地代理端口变了）：限频重扫代理重建客户端；
        # 代理抖动期间用"过期仍可用"的缓存条目兜底，避免地图上整层瓦片消失。
        await _on_tile_upstream_connect_error()
        stale = _tile_cache_get_stale(ck)
        if stale:
            kind, content, ctype = stale
            if kind == "ok":
                return _tile_response("stale", content, ctype)
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)


@router.get("/tile/tianditu-satellite/{z}/{x}/{y}.jpg")
async def tianditu_satellite_tile(z: int, x: int, y: int):
    """天地图影像（卫星）瓦片代理。中国境内为 GCJ-02 加偏，境外通常无偏；
    需 TIANDITU_API_KEY，未配置时返回 404。"""
    return await _tianditu_sat_tile(z, x, y)


# ── Protomaps daily build 同源代理 ────────────────────────────────────────────
# build.protomaps.com 的 CORS 只放行 localhost:3000 / localhost:5173 等开发端口（2026-11-28 实测，
# 127.0.0.1:47615 / localhost:8000 / tauri.localhost 预检都是 403）。网页开发版恰好跑在 5173 才能直连；
# 桌面版和任何部署地址都会探测失败，底图静默回落到默认深色样式——表现为「选了 Protomaps Light 还是深色」。
# 前端改为经此代理按 Range 读取。归档整份上百 GB：必须带有界 Range，单次上限 8 MB。
_PROTOMAPS_BUILD_URL = "https://build.protomaps.com/{name}.pmtiles"
_PROTOMAPS_MAX_RANGE = 8 * 1024 * 1024
_PROTOMAPS_CACHE_MAX_BODY = 512 * 1024   # 头部/目录块与普通瓦片会反复读，小块进 LRU
_PROTOMAPS_PASS_HEADERS = ("content-type", "content-range", "content-length", "etag", "last-modified", "accept-ranges")


def _parse_bounded_range(value: str | None) -> tuple[int, int] | None:
    import re
    m = re.fullmatch(r"bytes=(\d+)-(\d+)", (value or "").strip())
    if not m:
        return None
    start, end = int(m.group(1)), int(m.group(2))
    if end < start or end - start + 1 > _PROTOMAPS_MAX_RANGE:
        return None
    return start, end


@router.get("/protomaps/{name}.pmtiles")
async def protomaps_build(name: str, range: str | None = Header(default=None)):
    """转发 Protomaps daily build 的 Range 读取（同源，绕开上游 CORS 白名单）。上游 404 原样返回，供前端回溯探测日期。"""
    if not (len(name) == 8 and name.isdigit()):
        return JSONResponse({"error": "invalid build name"}, status_code=400)
    rng = _parse_bounded_range(range)
    if rng is None:
        return JSONResponse({"error": "bounded Range header required"}, status_code=416)
    ck = ("protomaps", name, rng)
    ent = _TILE_CACHE.get(ck)
    if ent is not None and time.time() - ent[0] < _TILE_CACHE_TTL_OK:
        _TILE_CACHE.move_to_end(ck)
        _ts, _kind, body, meta = ent
        return Response(content=body, status_code=206, headers={**json.loads(meta), "X-GGIP-TileCache": "ok-hit"})
    try:
        expected_len = rng[1] - rng[0] + 1
        # 必须流式转发：归档整份上百 GB，若先 .get() 读完整个响应体再检查上游是否
        # 无视 Range，一次异常的上游（或中间代理）返回 200 全量就会把内存打爆（审查报告 2.8）。
        async with _TILE_HTTP.stream("GET", _PROTOMAPS_BUILD_URL.format(name=name),
                                     headers={**_UA, "Range": f"bytes={rng[0]}-{rng[1]}"}) as r:
            if r.status_code == 404:
                return JSONResponse({"error": "build not found"}, status_code=404)
            if r.status_code not in (200, 206):
                return JSONResponse({"error": "upstream rejected", "status": r.status_code}, status_code=502)
            # 上游声明要发的字节数已超出请求范围跨度 → 它无视了 Range，正文绝不开读
            declared = r.headers.get("content-length")
            if declared is not None and declared.isdigit() and int(declared) > expected_len:
                return JSONResponse({"error": "upstream ignored Range"}, status_code=502)
            buf = bytearray()
            async for chunk in r.aiter_bytes():
                buf += chunk
                if len(buf) > expected_len:
                    # 边读边限长：读到超出请求范围立即中断，内存占用始终 ≤ 范围长度
                    return JSONResponse({"error": "upstream ignored Range"}, status_code=502)
            body = bytes(buf)
            headers = {k: r.headers[k] for k in _PROTOMAPS_PASS_HEADERS if k in r.headers and k != "content-length"}
    except httpx.HTTPError:
        await _on_tile_upstream_connect_error()
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)
    headers["Cache-Control"] = "public, max-age=86400"
    if len(body) <= _PROTOMAPS_CACHE_MAX_BODY:
        _tile_cache_put(ck, "ok", body, json.dumps(headers))
    return Response(content=body, status_code=r.status_code, headers=headers)


@router.get("/layers")
async def get_map_layers():
    """Get all available map layers with metadata."""
    return {
        "basemaps": [
            {
                "id": "osm-standard",
                "name": "OpenStreetMap Standard",
                "type": "raster",
                "url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                "attribution": "© OpenStreetMap contributors",
                "min_zoom": 0,
                "max_zoom": 19,
            },
            {
                "id": "carto-positron",
                "name": "CartoDB Positron (Light)",
                "type": "vector",
                "style_url": "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
                "attribution": "© CartoDB, © OpenStreetMap contributors",
            },
            {
                "id": "carto-dark",
                "name": "CartoDB Dark Matter",
                "type": "vector",
                "style_url": "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
                "attribution": "© CartoDB, © OpenStreetMap contributors",
            },
            {
                "id": "esri-satellite",
                "name": "ESRI World Imagery (Satellite)",
                "type": "raster",
                "url": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                "attribution": "© Esri",
                "min_zoom": 0,
                "max_zoom": 18,
            },
            {
                "id": "esri-terrain",
                "name": "ESRI Terrain (Topographic)",
                "type": "raster",
                "url": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}",
                "attribution": "© Esri",
                "min_zoom": 0,
                "max_zoom": 16,
            },
            {
                "id": "eox-s2cloudless",
                "name": "Sentinel-2 Cloudless (2025)",
                "type": "raster",
                "url": "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg",
                "attribution": "© EOX IT Services GmbH · Sentinel-2 cloudless by EOX (Copernicus Sentinel data) · non-commercial use",
                "min_zoom": 0,
                "max_zoom": 15,
            },
            {
                "id": "gibs-truecolor",
                "name": "NASA GIBS VIIRS True Color (near-real-time)",
                "type": "raster",
                "url": "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_CorrectedReflectance_TrueColor/default/{date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg",
                "attribution": "NASA EOSDIS GIBS / VIIRS",
                "min_zoom": 0,
                "max_zoom": 9,
            },
            {
                "id": "bing-satellite",
                "name": "Bing Maps Aerial (Microsoft)",
                "type": "raster",
                "url": "/api/v1/map/tile/bing/{z}/{x}/{y}.jpg",
                "attribution": "© Microsoft / Bing Maps",
                "min_zoom": 1,
                "max_zoom": 19,
                "requires_key": "BING_MAPS_API_KEY",
            },
            {
                "id": "tianditu-satellite",
                "name": "Tianditu Imagery (天地图影像)",
                "type": "raster",
                "url": "/api/v1/map/tile/tianditu-satellite/{z}/{x}/{y}.jpg",
                "attribution": "天地图影像 · 国家基础地理信息中心（中国境内 GCJ-02 加偏，境外通常无偏）",
                "min_zoom": 1,
                "max_zoom": 18,
                "requires_key": "TIANDITU_API_KEY",
            },
            {
                "id": "gsi-pale",
                "name": "GSI Japan Pale (国土地理院 淡色地図)",
                "type": "raster",
                "url": "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png",
                "attribution": "© 国土地理院 (Geospatial Information Authority of Japan)",
                "min_zoom": 2,
                "max_zoom": 18,
            },
            {
                "id": "gsi-photo",
                "name": "GSI Japan Aerial (国土地理院 航空写真)",
                "type": "raster",
                "url": "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg",
                "attribution": "© 国土地理院 (Geospatial Information Authority of Japan)",
                "min_zoom": 2,
                "max_zoom": 18,
            },
        ],
        "overlays": [
            {
                "id": "ships-local", "name": "Local AIS Receiver", "description": "User configured LAN AIS receivers",
                "type": "geojson", "refresh_interval": 2, "enabled_by_default": False,
            },
            {
                "id": "aircraft-local", "name": "Local SDR ADS-B", "description": "User configured local readsb/dump1090 receivers",
                "type": "geojson", "refresh_interval": 2, "enabled_by_default": False,
            },
            {
                "id": "aircraft",
                "name": "Flight Tracking (ADS-B)",
                "description": "Real-time aircraft positions worldwide",
                "type": "geojson",
                "refresh_interval": 10,
                "enabled_by_default": True,
            },
            {
                "id": "weather-temperature",
                "name": "Temperature",
                "description": "Current 2m air temperature",
                "type": "heatmap",
                "unit": "°C",
                "enabled_by_default": False,
            },
            {
                "id": "weather-wind",
                "name": "Wind",
                "description": "Wind speed and direction at 10m",
                "type": "particles",
                "unit": "km/h",
                "enabled_by_default": False,
            },
            {
                "id": "weather-precipitation",
                "name": "Precipitation",
                "description": "Precipitation amount and type",
                "type": "raster",
                "unit": "mm",
                "enabled_by_default": False,
            },
            {
                "id": "weather-clouds",
                "name": "Cloud Cover",
                "description": "Satellite-derived cloud cover",
                "type": "raster",
                "unit": "%",
                "enabled_by_default": False,
            },
            {
                "id": "weather-pressure",
                "name": "Pressure (MSL)",
                "description": "Mean sea-level pressure field",
                "type": "heatmap",
                "unit": "hPa",
                "enabled_by_default": False,
            },
            {
                "id": "weather-cyclones",
                "name": "Tropical Cyclones",
                "description": "Typhoon/hurricane tracks + forecast cones",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "weather-ocean-current",
                "name": "Ocean Currents",
                "description": "Animated ocean current flow (Open-Meteo Marine)",
                "type": "particles",
                "enabled_by_default": False,
            },
            {
                "id": "weather-waves",
                "name": "Waves",
                "description": "Animated wave field, colored by significant wave height (Open-Meteo Marine)",
                "type": "particles",
                "enabled_by_default": False,
            },
            {
                "id": "weather-sea-ice",
                "name": "Sea Ice",
                "description": "Sea ice concentration (NASA GIBS / AMSR2)",
                "type": "raster",
                "enabled_by_default": False,
            },
            {
                "id": "weather-tides",
                "name": "Tides (NOAA)",
                "description": "NOAA tide gauge stations + live water level (US/territories)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "ships",
                "name": "Ship Tracking (AIS)",
                "description": "Real-time vessel positions worldwide",
                "type": "geojson",
                "refresh_interval": 15,
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-ports",
                "name": "Ports",
                "description": "Major seaports and terminals",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-airports",
                "name": "Airports",
                "description": "Airports and airfields",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-airspace",
                "name": "Airspace (FIR)",
                "description": "Global flight information regions",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-navaids",
                "name": "Aviation Navigation Aids",
                "description": "VOR/DME/NDB/TACAN ground navigation aids and beacons (~11k worldwide, OurAirports public domain; reference data, not for actual navigation)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-waypoints",
                "name": "Aviation Waypoints (US)",
                "description": "US enroute waypoints (~32k, FAA CIFP public domain; download the FAA CIFP dataset in Local Data first)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "weather-aviation-metar",
                "name": "Airport Flight Category (METAR)",
                "description": "Observed flight category (VFR/MVFR/IFR/LIFR) from METAR reports at "
                               "~5,200 stations worldwide (NOAA/NWS Aviation Weather Center, public "
                               "domain). Stations whose category the upstream does not provide are "
                               "not plotted; observation time is shown per station.",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "weather-aviation-sigmet",
                "name": "SIGMET Hazard Areas",
                "description": "In-force international SIGMET hazard areas (volcanic ash, thunderstorm, "
                               "turbulence, icing, tropical cyclone) as polygons, aggregated by "
                               "NOAA/NWS Aviation Weather Center. Each SIGMET is issued by the FIR "
                               "meteorological authority named in its text, not by the aggregator.",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-railways",
                "name": "Railways",
                "description": "OpenRailwayMap network",
                "type": "raster",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-seamarks",
                "name": "Sea Marks",
                "description": "OpenSeaMap nautical marks",
                "type": "raster",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-buildings",
                "name": "Buildings (3D)",
                "description": "OSM building footprints, extruded (high zoom)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "infrastructure-roads-3d",
                "name": "Road Network (3D)",
                "description": "OSM bridges/overpasses/tunnels rendered at approximate real height (deck.gl overlay)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "osint-satellite",
                "name": "Satellite (MODIS)",
                "description": "NASA GIBS true-color daily imagery",
                "type": "raster",
                "enabled_by_default": False,
            },
            {
                "id": "osint-fires",
                "name": "Active Fires",
                "description": "NASA GIBS VIIRS thermal anomalies",
                "type": "raster",
                "enabled_by_default": False,
            },
            {
                "id": "osint-radar",
                "name": "Precip Radar",
                "description": "RainViewer global radar (near real-time)",
                "type": "raster",
                "enabled_by_default": False,
            },
            {
                "id": "osint-quakes",
                "name": "Earthquakes",
                "description": "USGS seismic events (24h)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "osint-volcanoes",
                "name": "Volcanoes",
                "description": "Smithsonian Holocene volcanoes",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {"id": "osint-landcover", "name": "Land Cover", "description": "MODIS land cover classification (NASA GIBS)", "type": "raster", "enabled_by_default": False},
            {"id": "osint-ndvi", "name": "Vegetation Index (NDVI)", "description": "MODIS 8-day NDVI composite (NASA GIBS)", "type": "raster", "enabled_by_default": False},
            {"id": "bio-gbif-density", "name": "GBIF Occurrence Density", "description": "GBIF aggregated occurrence record density tiles (api.gbif.org/v2/map, key-free); parameterized by the taxon selected in the Biology panel, all taxa when nothing selected — reflects sampling effort, NOT species richness or true range", "type": "raster", "enabled_by_default": False},
            {"id": "osint-landcover-10m", "name": "Land Cover 10m (incl. Cropland)", "description": "Sentinel-2 10m land cover, 11 classes incl. Crops (Esri/Impact Observatory/Microsoft)", "type": "raster", "enabled_by_default": False},
            {"id": "osint-gdelt", "name": "Global News Hotspots", "description": "GDELT geo-located news events (24h)", "type": "geojson", "enabled_by_default": False},
            {"id": "news-by-country", "name": "News (by country)", "description": "Live news aggregated by country from publishers' official RSS; dot size = item count, color = best source tier; click to filter the news panel", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-airquality", "name": "Air Quality (PM2.5)", "description": "Open-Meteo PM2.5 / US AQI (major cities)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-cyber", "name": "Botnet C2 Servers", "description": "abuse.ch Feodo active C2 (geolocated)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-taiwan-adiz", "name": "Taiwan Strait Military Activity", "description": "Taiwan MND daily PLA activity diagrams (schematic, not measured tracks) with ADIZ and median line", "type": "geojson", "enabled_by_default": False},
            {"id": "terrain-rainpath", "name": "Rain Drop Flow Path", "description": "Right-click a point: where would a raindrop flow downhill (DEM steepest descent), with river names (OSM) and admin areas", "type": "geojson", "enabled_by_default": False},
            {"id": "terrain-hypsometric", "name": "Hypsometric Tint", "description": "Elevation-tinted relief (low green to high white); AWS Terrain Tiles; mutually exclusive with land cover / NDVI / true-colour / geostationary imagery", "type": "raster", "enabled_by_default": False},
            {"id": "env-subsolar", "name": "Subsolar Point", "description": "Where the Sun is at the zenith right now, with the next 24 hours of ground track (client-side astronomy)", "type": "geojson", "enabled_by_default": False},
            {"id": "weather-lightning", "name": "Lightning Strikes (Blitzortung)", "description": "Live global lightning from the Blitzortung volunteer network: age-coloured strikes, rate chart and hotspots (relative activity, non-commercial use)", "type": "geojson", "enabled_by_default": False},
            {"id": "weather-geosat", "name": "Geostationary Satellite Loop", "description": "GOES-East/West and Himawari-9 GeoColor, visible, clean IR and air-mass imagery with 10-minute animation (NASA GIBS, ~1 h latency)", "type": "raster", "enabled_by_default": False},
            {"id": "osint-ooni", "name": "Network Interference Measurements", "description": "OONI country-level anomaly and confirmed measurement aggregates", "type": "geojson", "enabled_by_default": False},
            {"id": "weather-alerts", "name": "Weather Alerts (US/NWS)", "description": "NWS active warnings (official, US-only)", "type": "geojson", "enabled_by_default": False},
            {"id": "space-hf-absorption", "name": "HF Radio Absorption (D-RAP)", "description": "Dayside shortwave absorption from GOES X-ray flux and solar zenith angle (NOAA D-RAP formula); historical times approximated from DONKI flare class", "type": "geojson", "enabled_by_default": False},
            {"id": "space-aurora-kp", "name": "Auroral Boundary (Kp)", "description": "Equatorward auroral boundary estimated from Kp (dipole approximation), works for past storms; polar cap absorption during SEP events", "type": "geojson", "enabled_by_default": False},
            {"id": "space-aurora", "name": "Aurora Oval", "description": "NOAA SWPC OVATION aurora forecast", "type": "heatmap", "enabled_by_default": False},
            {"id": "osint-cctv", "name": "Live Surveillance Feeds", "description": "Traffic cam snapshots (TfL/WSDOT/LTA/NDW/HK TD/Caltrans/NSW/Ontario/DriveBC/Calgary/...) + curated public live video streams", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-outages", "name": "Internet Outages", "description": "IODA internet outage events (24h)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-telegram", "name": "Telegram OSINT", "description": "Geoparsed public Telegram channels", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-eonet", "name": "Natural Events (NASA EONET)", "description": "Open natural events: wildfires, storms, volcanoes, sea ice, dust (NASA EONET v3)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-firms", "name": "Active Fire Hotspots (NASA FIRMS)", "description": "VIIRS near-real-time fire hotspots, viewport-scoped (requires free FIRMS_MAP_KEY)", "type": "geojson", "enabled_by_default": False, "requires_key": "FIRMS_MAP_KEY"},
            {"id": "osint-recon", "name": "RECON Geo Results", "description": "Geo pins from RECON toolbox (DNS resolve / IP intel / WHOIS registrant country); city-level estimates, country-level for registrants", "type": "geojson", "enabled_by_default": False},
            {
                "id": "strategic-cables",
                "name": "Submarine Cables",
                "description": "Global subsea cable routes",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "strategic-datacenters",
                "name": "Data Centers",
                "description": "Hyperscale cloud regions",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "strategic-nuclear",
                "name": "Nuclear Plants",
                "description": "Major nuclear power stations",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "mil-aircraft",
                "name": "Military Aircraft",
                "description": "Public ADS-B military flights (adsb.lol)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "mil-bases",
                "name": "Military Bases",
                "description": "Major installations (open sources)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "mil-nuclear",
                "name": "Nuclear/Weapons Facilities",
                "description": "Strategic nuclear sites (open sources)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {"id": "admin-countries", "name": "Country Borders", "description": "National boundaries (Natural Earth)", "type": "geojson", "enabled_by_default": False},
            {"id": "admin-provinces", "name": "Provinces/States", "description": "First-level admin boundaries (Natural Earth)", "type": "geojson", "enabled_by_default": False},
            {"id": "admin-disputed", "name": "Disputed Claims (South China Sea)", "description": "Neutral reference layer — classic nine-dash line only (verified source); not an endorsement of any party's sovereignty claim; the segment China's 2023 standard map added east of Taiwan is not yet included pending a verifiable coordinate source", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-air-accidents", "name": "Aviation Accident Records", "description": "Notable aviation accidents with date and fatalities (Wikidata, CC0) — not an official accident database; not exhaustive", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-marine-casualties", "name": "Maritime Casualty Records", "description": "Notable maritime disasters / sinkings with date and fatalities (Wikidata, CC0) — not an official casualty database; not exhaustive", "type": "geojson", "enabled_by_default": False},
            {"id": "admin-eez", "name": "Maritime Boundaries (EEZ)", "description": "Exclusive Economic Zone boundary lines — baselines, 12/200 NM limits, median lines, treaty lines, unsettled claims (Marine Regions / VLIZ, CC BY 4.0); a data-set reference, not a legal determination", "type": "raster", "enabled_by_default": False},
            {"id": "admin-tianditu-boundary", "name": "Tianditu Official Boundary Overlay", "description": "China's National Geomatics Center (NGCC) official boundary-annotation tiles, as officially published — current government position, not authored by this platform", "type": "raster", "enabled_by_default": False, "requires_key": "TIANDITU_API_KEY"},
            {"id": "conflict-frontlines", "name": "Ukraine Frontline", "description": "Real-time front line (DeepStateMap)", "type": "geojson", "enabled_by_default": False},
            {"id": "conflict-zones", "name": "Conflict Zones", "description": "Global conflict/tension zones (static/semi-static)", "type": "geojson", "enabled_by_default": False},
            {"id": "energy-wind", "name": "Wind Farms", "description": "Major wind power", "type": "geojson", "enabled_by_default": False},
            {"id": "energy-solar", "name": "Solar Plants", "description": "Major solar power", "type": "geojson", "enabled_by_default": False},
            {"id": "energy-thermal", "name": "Thermal Plants", "description": "Major fossil power", "type": "geojson", "enabled_by_default": False},
            {"id": "energy-grid-lines", "name": "Transmission Grid", "description": "Global power lines (OpenInfraMap/OSM, voltage-coded)", "type": "vector", "enabled_by_default": False},
            {"id": "energy-grid-substations", "name": "Substations", "description": "Global substations (OpenInfraMap/OSM)", "type": "vector", "enabled_by_default": False},
            {"id": "energy-grid-plants", "name": "Power Plants (Full)", "description": "All power plants/generators (OpenInfraMap/OSM)", "type": "vector", "enabled_by_default": False},
            {"id": "energy-pipelines", "name": "Oil/Gas Pipelines", "description": "Petroleum pipelines & sites (OpenInfraMap/OSM)", "type": "vector", "enabled_by_default": False},
            {"id": "energy-live-power", "name": "Live Grid Power Data", "description": "Real-time demand + fuel-mix markers: 40 curated US balancing authorities (EIA) + UK national point (Carbon Intensity API); not global coverage", "type": "geojson", "enabled_by_default": False},
            {"id": "infrastructure-telecom", "name": "Telecom Network", "description": "Communication lines & data centers (OpenInfraMap/OSM)", "type": "vector", "enabled_by_default": False},
            {"id": "infrastructure-water", "name": "Water Network", "description": "Water/wastewater pipelines & plants (OpenInfraMap/OSM)", "type": "vector", "enabled_by_default": False},
            {"id": "research-polar", "name": "Polar Stations", "description": "Antarctic/Arctic research", "type": "geojson", "enabled_by_default": False},
            {"id": "research-radio", "name": "Radio Telescopes", "description": "Radio/DSN antennas & arrays", "type": "geojson", "enabled_by_default": False},
            {"id": "research-observatory", "name": "Observatories", "description": "Optical telescopes", "type": "geojson", "enabled_by_default": False},
            {"id": "strategic-oil", "name": "Oil Fields", "description": "Major oil fields", "type": "geojson", "enabled_by_default": False},
            {"id": "strategic-offshore", "name": "Offshore Platforms", "description": "Offshore oil/gas", "type": "geojson", "enabled_by_default": False},
            {"id": "strategic-special", "name": "Strategic Facilities", "description": "Bunkers, seed vaults, archives", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-population", "name": "Population Density", "description": "Major-city population heatmap", "type": "heatmap", "enabled_by_default": False},
            {
                "id": "space-satellites",
                "name": "Satellites",
                "description": "Live orbital objects (SGP4/TLE)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "space-launch",
                "name": "Launch Sites",
                "description": "Spaceports (open sources)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "space-launch-events",
                "name": "Upcoming Launches",
                "description": "Scheduled launch events over the next weeks (Launch Library 2)",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "terrain-hillshade",
                "name": "Hillshade",
                "description": "Terrain relief shading (depth)",
                "type": "terrain",
                "enabled_by_default": True,
            },
            {
                "id": "terrain-3d",
                "name": "3D Terrain",
                "description": "Elevation relief (Google-Earth style)",
                "type": "terrain",
                "enabled_by_default": False,
            },
            {
                "id": "terrain-contours",
                "name": "Contours",
                "description": "Elevation contour lines",
                "type": "vector",
                "enabled_by_default": False,
            },
            {
                "id": "routes-air",
                "name": "Airline Routes",
                "description": "Global airline route network",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "routes-sea",
                "name": "Shipping Lanes",
                "description": "Major maritime corridors",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {"id": "routes-chokepoints", "name": "Maritime Chokepoints", "description": "Strategic straits + live AIS ship counts", "type": "geojson", "enabled_by_default": False},
            {"id": "broadcast-radio", "name": "Radio Stations", "description": "Global radio stations (Radio-Browser); click to listen", "type": "geojson", "enabled_by_default": False},
            {"id": "broadcast-hfsdr", "name": "HF SDR Receivers", "description": "Global KiwiSDR shortwave receiver network; click to tune remotely", "type": "geojson", "enabled_by_default": False},
            {"id": "conflict-events", "name": "Armed Conflict Events", "description": "ACLED battles/explosions/protests with fatalities (needs free credentials)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-humanitarian", "name": "Humanitarian Crises", "description": "ReliefWeb (UN OCHA) disasters and crises (needs free appname)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-outbreaks", "name": "Disease Outbreaks", "description": "WHO Disease Outbreak News, geoparsed to country centroids", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-disaster-extents", "name": "Disaster Extents (OSM)", "description": "Community-mapped damage extents (landslide/flood); not official boundaries, no casualty data", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-sentinel2-scenes", "name": "Sentinel-2 Scene Footprints", "description": "Per-scene acquisition time, cloud cover and footprints from Element 84 Earth Search", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-cbers4a-scenes", "name": "CBERS-4A Scene Footprints", "description": "CBERS-4A/WPM 2m scene footprints by real acquisition time, South America coverage (INPE Brazil Data Cube)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-vantor-events", "name": "Vantor Disaster Event Imagery", "description": "Curated disaster event catalog footprints (formerly Maxar Open Data, 0.3-0.8m; CC BY-NC 4.0) — not global search", "type": "geojson", "enabled_by_default": False},
            {"id": "transport-ports", "name": "Ports In-Port Vessels", "description": "Vessels currently in 2000+ ports worldwide (PortWatch/IMF, satellite AIS, daily estimate)", "type": "geojson", "enabled_by_default": False},
            {"id": "transit-nl", "name": "NL Transit Vehicles (live)", "description": "Netherlands trains/metro/trams/buses real-time positions (OVapi GTFS-RT)", "type": "geojson", "enabled_by_default": False},
            {"id": "trains-fi", "name": "Finland Trains (live)", "description": "Finnish railways real-time train positions (Digitraffic/Fintraffic)", "type": "geojson", "enabled_by_default": False},
            {"id": "road-tms", "name": "Road Traffic Sensors (FI)", "description": "Finnish TMS road sensors: speed/flow per station (Digitraffic)", "type": "geojson", "enabled_by_default": False},
            {"id": "road-congestion", "name": "Road Congestion Flow", "description": "TomTom vector tiles: relative speed ratio per road segment (requires TOMTOM_API_KEY)", "type": "vector", "enabled_by_default": False},
            {"id": "road-incidents", "name": "Traffic Incidents", "description": "TomTom accidents/roadworks/closures within viewport (requires TOMTOM_API_KEY)", "type": "geojson", "enabled_by_default": False},
            {"id": "road-signals", "name": "Traffic Signal Locations", "description": "OSM highway=traffic_signals node positions only — not real-time phase state (z14+)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-mapillary", "name": "Mapillary Street-Level Coverage", "description": "Crowd-sourced street imagery coverage (CC BY-SA 4.0); click a point to open the street-level viewer (requires VITE_MAPILLARY_API_KEY)", "type": "vector", "enabled_by_default": False, "requires_key": "VITE_MAPILLARY_API_KEY"},
            {"id": "osint-3dmr", "name": "3DMR 3D Models", "description": "Crowd-sourced 3D models from 3dmr.eu (FOSSGIS); sparse worldwide landmark models, click a marker to load the model", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-plateau", "name": "PLATEAU 3D Buildings (Japan)", "description": "MLIT Project PLATEAU 3D city models as 3D Tiles; Japan only, LOD1 is untextured massing", "type": "vector", "enabled_by_default": False},
            {"id": "osint-osm2world", "name": "OSM2World 3D Tiles", "description": "OSM2World glTF 3D tiles; coverage limited to Central Europe (approx 5.6-16.9E, 45.1-55.8N), not global", "type": "vector", "enabled_by_default": False},
            {"id": "transport-disruptions", "name": "Port Disruptions (PortWatch)", "description": "Port disruption events: cyclone/flood/drought with alert level (IMF PortWatch)", "type": "geojson", "enabled_by_default": False},
            {"id": "transport-bikeshare", "name": "Bike Share Networks (live)", "description": "800+ bike share operators worldwide; click a network to load live station availability (CityBikes)", "type": "geojson", "enabled_by_default": False},
            {"id": "geology-macrostrat", "name": "World Geology (Macrostrat)", "description": "Global bedrock geology units with standard geologic colors (Macrostrat, CC-BY)", "type": "vector", "enabled_by_default": False},
            {"id": "night-lights", "name": "Night Lights / Light Pollution", "description": "City lights from VIIRS Black Marble 2016 composite — light pollution overview", "type": "raster", "enabled_by_default": False},
            {"id": "astro-subpoints", "name": "Sun & Moon Subpoints (live)", "description": "Where the Sun and Moon are directly overhead right now (computed locally)", "type": "geojson", "enabled_by_default": False},
            {
                "id": "env-terminator",
                "name": "Day/Night Terminator",
                "description": "Sun terminator & night shading",
                "type": "overlay",
                "enabled_by_default": False,
            },
            {
                "id": "grid-geo",
                "name": "Graticule",
                "description": "Latitude/longitude grid",
                "type": "grid",
                "enabled_by_default": False,
            },
            {
                "id": "grid-utm",
                "name": "UTM/MGRS Zones",
                "description": "Grid zone designators (GZD)",
                "type": "grid",
                "enabled_by_default": False,
            },
            {
                "id": "grid-mgrs",
                "name": "MGRS Grid",
                "description": "Military 100km squares",
                "type": "grid",
                "enabled_by_default": False,
            },
            {
                "id": "grid-timezones",
                "name": "Timezone Boundaries",
                "description": "IANA timezone zones colored by current UTC offset, plus the International Date Line",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "user-plot",
                "name": "Tactical Plot",
                "description": "Military symbols, routes, area annotations and text; stored locally in this browser, GeoJSON import/export",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "user-pins",
                "name": "My Pins",
                "description": "Manually placed pins (map right-click menu → Add Pin); stored locally in this browser only",
                "type": "geojson",
                "enabled_by_default": False,
            },
            {
                "id": "user-import",
                "name": "Imported Data",
                "description": "User-imported GeoJSON / road-network files rendered as a managed layer (style, color-by-field, attribute popup); stored locally in this browser only",
                "type": "geojson",
                "enabled_by_default": False,
            },
        ],
    }


@router.get("/styles")
async def get_map_styles():
    """Get predefined map styles."""
    return {
        "default": "carto-positron",
        "styles": {
            "light": {
                "name": "Light",
                "style_url": "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
            },
            "dark": {
                "name": "Dark",
                "style_url": "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
            },
            "satellite": {
                "name": "Satellite",
                "tiles": [
                    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                ],
            },
            "terrain": {
                "name": "Terrain",
                "tiles": [
                    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}"
                ],
            },
        },
    }


@router.get("/mosaic-tile/{source}/{z}/{x}/{y}")
async def mosaic_export_tile(source: str, z: int, x: int, y: int, release: int | None = Query(default=None)):
    from app.services.mosaic_tiles import export_tile
    return await export_tile(source, z, x, y, release)
