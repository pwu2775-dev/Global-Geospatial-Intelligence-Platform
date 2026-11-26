"""Service status — live latency/health of external data sources used by the app."""

from __future__ import annotations

import asyncio
import json
import time
import hashlib

import httpx
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.services.aisstream import ais_service
from app.services.key_store import KEY_SOURCES, TEST_FUNCS, key_store
from app.services.status_catalog import ADDITIONAL_SERVICES, KEY_STATUS_NAMES
from app.services.status_ids import STATUS_SOURCE_IDS
from app.services import local_receivers

router = APIRouter(prefix="/status", tags=["status"])

_cache: dict[str, tuple[float, object]] = {}
_TTL = 20
_probe_cache: dict[str, tuple[float, dict]] = {}
_probe_slots = asyncio.Semaphore(24)

# (name, category, url, method)
def _services() -> list[tuple[str, str, str, str]]:
    svc = [
        # ── 已有核心信源 ──
        ("Open-Meteo 气象", "weather", "https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&current=temperature_2m", "GET"),
        ("RainViewer 雷达", "weather", "https://api.rainviewer.com/public/weather-maps.json", "GET"),
        ("GDACS 灾害/台风", "hazard", "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH", "GET"),
        ("活跃气旋 ArcGIS", "hazard", "https://services9.arcgis.com/RHVPKKiFTONKtxq3/arcgis/rest/services/Active_Hurricanes_v1/FeatureServer/0/query?where=1%3D1&returnCountOnly=true&f=json", "GET"),
        ("USGS 地震", "geo", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_day.geojson", "GET"),
        ("Smithsonian 火山", "geo", "https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application/json&count=1", "GET"),
        ("GADM 行政区划", "geo", "https://geodata.ucdavis.edu/gadm/gadm4.1/json/gadm41_CHN_0.json", "HEAD"),
        ("WorldPop 人口栅格", "geo", "https://www.worldpop.org/rest/data/pop", "GET"),
        ("US Census 人口普查", "geo", "https://api.census.gov/data/2020/dec/pl?get=NAME&for=state:*", "HEAD"),
        ("GHSL 全球人居栅格", "geo", "https://human-settlement.emergency.copernicus.eu/download.php", "HEAD"),
        ("adsb.lol 军机", "military", "https://api.adsb.lol/v2/mil", "GET"),
        ("OpenSky 航班", "aircraft", "https://opensky-network.org/api/states/all?lamin=0&lamax=1&lomin=0&lomax=1", "GET"),
        ("TeleGeography 海缆", "infra", "https://www.submarinecablemap.com/api/v3/cable/cable-geo.json", "HEAD"),
        ("NASA GIBS 卫星", "imagery", "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml", "HEAD"),
        ("Nominatim 搜索", "search", "https://nominatim.openstreetmap.org/search?q=test&format=json&limit=1", "GET"),
        ("Photon 搜索 (OSM)", "search", "https://photon.komoot.io/api/?q=test&limit=1", "GET"),
        ("CARTO 底图", "basemap", "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json", "GET"),

        # ── 气象增强产品（不同子域名，与 forecast 各自独立可用性） ──
        ("Open-Meteo 历史归档", "weather", "https://archive-api.open-meteo.com/v1/archive?latitude=0&longitude=0&start_date=2024-01-01&end_date=2024-01-01&daily=temperature_2m_max", "GET"),
        ("Open-Meteo 海洋浪高", "weather", "https://marine-api.open-meteo.com/v1/marine?latitude=0&longitude=0&current=wave_height", "GET"),
        ("NWS 气象预警", "weather", "https://api.weather.gov/alerts/active?status=actual&message_type=alert", "GET"),
        ("Argo 海洋浮标 (EMODnet)", "weather", "https://erddap.emodnet-physics.eu/erddap/tabledap/ArgoFloats.dds", "GET"),
        ("USGS NWIS 水文", "weather", "https://waterservices.usgs.gov/nwis/iv/?format=json&sites=01646500&parameterCd=00060&siteStatus=all", "GET"),
        ("GBIF 生物多样性", "geo", "https://api.gbif.org/v1/occurrence/search?limit=1", "GET"),

        # ── 灾害增强信源 ──
        ("NASA EONET 自然事件", "hazard", "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=1", "GET"),

        # ── 地理基础数据/路由 ──
        ("Overpass API (OSM)", "geo", "https://overpass-api.de/api/interpreter?data=[out:json];out;", "GET"),
        # 探测坐标不能用 0,0;0,0 —— OSRM 对这个退化(零长度)请求本身返回 400，
        # 与服务是否可用无关；换两个柏林市内的真实坐标点。
        ("OSRM 路由", "geo", "https://router.project-osrm.org/route/v1/driving/13.388,52.517;13.397,52.529", "GET"),
        ("RDAP 注册信息", "geo", "https://rdap.org/ip/1.1.1.1", "GET"),
        ("IP 地理定位 (ipwho.is)", "geo", "https://ipwho.is/1.1.1.1", "GET"),
        # 用 HEAD 只确认 13 MB 的代码表可下载，不真的拉下来。
        ("UNECE UN/LOCODE 代码表", "geo", "https://unlocode.unece.org/downloads/unlocode-latest.zip", "HEAD"),

        # ── 底图/影像瓦片 ──
        ("Esri 世界影像", "basemap", "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/0/0/0", "HEAD"),
        ("EOX Sentinel-2 无云底图", "basemap", "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/0/0/0.jpg", "HEAD"),
        # z0/0/0 这张瓦片在该服务器上不存在(该图层从 z2 起才有数据)，换一张真实存在的瓦片。
        ("日本国土地理院底图", "basemap", "https://cyberjapandata.gsi.go.jp/xyz/pale/5/28/12.png", "HEAD"),

        # ── 航空增强信源 ──
        ("airplanes.live 全量ADS-B", "aircraft", "https://api.airplanes.live/v2/point/0/0/1", "GET"),
        ("VATSIM 网络数据", "aircraft", "https://data.vatsim.net/v3/vatsim-data.json", "HEAD"),
        # 探测根路径没有意义(该服务器只有具体 mount 路径下才有内容，根路径恒 404)；
        # 换成 atc.py 实际探测用的同款真实 mount(ATL 塔台)。
        ("LiveATC 音频流", "aircraft", "https://d.liveatc.net/katl_twr", "HEAD"),
        # AWC 是免密钥的公开接口；探针用最小查询(单站 METAR)而不是全量快照，
        # 免得每次状态轮询都去拉 261 KB。
        ("AWC 航空气象", "aircraft", "https://aviationweather.gov/api/data/metar?ids=VHHH&format=json", "GET"),
        # 用 HEAD 只取响应头，不下载 5–8 MB 的年度 CSV。
        ("EUROCONTROL 机场运行量", "aircraft", "https://www.eurocontrol.int/performance/data/download/csv/airport_traffic_2026.csv", "HEAD"),

        # ── 广播/电视/电台 ──
        ("Radio-Browser 电台目录", "broadcast", "https://de1.api.radio-browser.info/json/stats", "GET"),
        ("iptv-org 频道目录", "broadcast", "https://iptv-org.github.io/api/countries.json", "HEAD"),

        # ── 人道/冲突/OSINT ──
        # ReliefWeb v2 要求经审批的 appname，探针不能自己编一个（会被当滥用请求 403）——
        # 未配置时不探测，直接反映"未配置"这个真实状态，与生产端点行为一致。
        *([("ReliefWeb 灾害目录", "humanitarian",
            f"https://api.reliefweb.int/v2/disasters?appname={key_store.active_value('reliefweb', 'appname')}&limit=1", "GET")]
          if key_store.is_configured("reliefweb") else []),
        ("GDELT 事件数据库", "humanitarian", "https://api.gdeltproject.org/api/v2/doc/doc?query=test&mode=pointdata&format=csv&timespan=1h&maxrecords=1", "GET"),
        ("DeepStateMap 战线", "humanitarian", "https://deepstatemap.live/api/history/last", "GET"),
        ("OONI 网络审查测量", "humanitarian", "https://api.ooni.io/api/v1/measurements?limit=1", "GET"),
        ("UCDP 冲突事件库", "humanitarian", "https://ucdp.uu.se/downloads/ged/ged241-csv.zip", "HEAD"),

        # ── 交通 ──
        ("IMF PortWatch 港口", "transport", "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/PortWatch_ports/FeatureServer/1?f=json", "GET"),
        ("Digitraffic 列车定位", "transport", "https://rata.digitraffic.fi/api/v1/train-locations/latest", "GET"),
        ("Digitraffic 芬兰 AIS", "transport", "https://meri.digitraffic.fi/api/ais/v1/locations", "GET"),
        ("NOAA NDBC 浮标站", "weather", "https://www.ndbc.noaa.gov/activestations.xml", "HEAD"),
        ("CityBikes 共享单车", "transport", "https://api.citybik.es/v2/networks?fields=id", "GET"),

        # ── 经济 ──
        ("World Bank 数据", "economy", "https://api.worldbank.org/v2/country?format=json&per_page=1", "GET"),
        ("Eurostat 统计 API", "economy", "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/mar_go_aa?format=JSON&lang=EN", "GET"),
        ("UNCTADstat 连通性指数", "economy", "https://unctadstat-api.unctad.org/api/reportMetadata/US.LSCI", "GET"),

        # ── 航天 ──
        ("CelesTrak 卫星轨道", "space", "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle", "GET"),
        ("The Space Devs 发射计划", "space", "https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=1", "GET"),
    ]
    if key_store.is_configured("maptiler"):
        svc.append(("MapTiler 地形/影像", "basemap",
                    f"https://api.maptiler.com/maps/hybrid/style.json?key={key_store.active_value('maptiler')}", "GET"))
    # FRED 探针必须带真实密钥——不带 api_key 恒定 400("Variable api_key is not set")，
    # 跟服务本身是否可用无关；未配置密钥时不探测，直接反映"未配置"。
    if key_store.is_configured("fred"):
        svc.append(("FRED 经济数据", "economy",
                    f"https://api.stlouisfed.org/fred/series/observations?series_id=GNPCA&file_type=json&api_key={key_store.active_value('fred')}", "GET"))
    # OpenAQ v3 用 X-API-Key 请求头鉴权（不进 URL）；探针机制默认只带 User-Agent，故这里
    # 额外带上 headers（第 5 元组元素）。不带 key 恒 401，未配置时不探测，直接反映"未配置"。
    if key_store.is_configured("openaq"):
        svc.append(
            ("OpenAQ 空气质量", "weather", "https://api.openaq.org/v3/parameters?limit=1", "GET",
             {"X-API-Key": key_store.active_value("openaq")}),
        )
    # OpenCage key 走 query 参数，未配置时不探测（不带 key 恒 401）。
    if key_store.is_configured("opencage"):
        svc.append(
            ("OpenCage 地理编码", "geo",
             f"https://api.opencagedata.com/geocode/v1/json?q=Berlin&limit=1&key={key_store.active_value('opencage')}",
             "GET"),
        )
    return svc + ADDITIONAL_SERVICES


def _public_status(result: dict) -> dict:
    source_id = STATUS_SOURCE_IDS.get(result["name"])
    return {**result, "id": source_id} if source_id else result


def _unknown(name: str, category: str, note: str, error_code: str) -> dict:
    return {"name": name, "category": category, "status": "unknown",
            "http": None, "latency_ms": None, "error": note, "error_code": error_code}


async def _key_probe(source_id: str, name: str, category: str) -> dict:
    if not key_store.is_configured(source_id):
        frontend_key = source_id in {"maptiler", "mapillary", "openweather"}
        return _unknown(name, category, "未配置（前端独立密钥不在此探测范围）" if frontend_key else "未配置",
                        "frontendKey" if frontend_key else "unconfigured")
    credentials = {f.name: key_store.active_value(source_id, f.name) for f in KEY_SOURCES[source_id].fields}
    fingerprint = hashlib.sha256(json.dumps(credentials, sort_keys=True).encode()).hexdigest()
    cache_key = f"key:{source_id}:{fingerprint}"
    cached = _probe_cache.get(cache_key)
    if cached and time.time() - cached[0] < (600 if cached[1]["status"] in {"up", "slow"} else 60):
        return cached[1]
    start = time.perf_counter()
    try:
        # 复用密钥面板的实际鉴权/语义校验；GeoNames 的 HTTP 200 错误不会误判为正常。
        async with _probe_slots:
            ok, _ = await asyncio.wait_for(TEST_FUNCS[source_id](credentials), timeout=8)
        elapsed = round((time.perf_counter() - start) * 1000)
        result = {"name": name, "category": category, "status": ("slow" if elapsed > 1500 else "up") if ok else "down",
                  "http": None, "latency_ms": elapsed}
        if not ok:
            result["error"] = "鉴权或数据请求失败"
            result["error_code"] = "probeFailed"
    except Exception as exc:  # noqa: BLE001
        result = {"name": name, "category": category, "status": "down",
                  "http": None, "latency_ms": None, "error": type(exc).__name__}
    # 不返回上游报错文本，避免其中包含密钥；限制探测频率，避免消耗免费配额。
    _probe_cache[cache_key] = (time.time(), result)
    return result


def _extra_status_tasks(probe_names: set[str]):
    return [_key_probe(sid, name, cat) for sid, (name, cat) in KEY_STATUS_NAMES.items() if name not in probe_names]


def _internal_statuses() -> list[dict]:
    results = [_public_status({"name": "AIS 数据流 (AISStream)", "category": "internal",
                               "status": "up" if ais_service.connected else "down", "http": None, "latency_ms": None})]
    # 只读已有接收快照；打开状态面板不会擅自连接未启用的局域网接收机。
    for receiver in local_receivers.list_receivers():
        adsb = receiver["kind"] == "adsb"
        name = f"本地 {'ADS-B' if adsb else 'AIS'} · {receiver['name']} [{receiver['id']}]"
        identity = {
            "id": f"receiver:{receiver['id']}",
            "label_id": "local-adsb" if adsb else "local-ais",
            "label_values": {"name": receiver["name"], "id": receiver["id"]},
        }
        cached = local_receivers._results.get(receiver["id"])
        if not receiver["enabled"] or not cached:
            disabled = not receiver["enabled"]
            results.append({**_unknown(name, "receiver", "已停用" if disabled else "尚未接收数据",
                                       "disabled" if disabled else "noData"), **identity})
            continue
        value = local_receivers.fresh_result(cached[1])
        state = value.get("state")
        result = {"name": name, "category": "receiver", "status": "up" if state == "connected" else "slow" if state == "stale" else "down",
                  "http": None, "latency_ms": None}
        results.append({**result, **identity})
    return results


def _summary(results: list[dict]) -> dict:
    summary = {state: sum(r["status"] == state for r in results) for state in ("up", "slow", "down")}
    unknown = sum(r["status"] == "unknown" for r in results)
    if unknown:
        summary["unknown"] = unknown
    return {**summary, "total": len(results)}


async def _probe(client: httpx.AsyncClient, name: str, cat: str, url: str, method: str,
                 headers: dict | None = None, body: str | None = None) -> dict:
    cache_key = f"public:{name}:{url}"
    cached = _probe_cache.get(cache_key)
    if name in {s[0] for s in ADDITIONAL_SERVICES} and cached and time.time() - cached[0] < 300:
        return cached[1]
    t0 = time.perf_counter()
    try:
        req_headers = {"User-Agent": "GGIP/1.0", **(headers or {})}
        async with client.stream(method, url, headers=req_headers, content=body) as r:
            if method == "HEAD" and r.status_code in {405, 501}:
                # 不支持 HEAD 的数据 API 仍可能正常；GET 流式只读响应头，不下载大数据集。
                return await _probe(client, name, cat, url, "GET", headers, body)
            ms = round((time.perf_counter() - t0) * 1000)
            ok = r.status_code < 400
            if name == "adsbdb 航空器资料" and r.status_code == 404:
                # 查无此机是业务结果，API 已正常响应，不等于整个信源中断。
                await r.aread()
                try:
                    ok = r.json().get("response") == "unknown aircraft"
                except (ValueError, AttributeError):
                    pass
            status = "up" if ok else "down"
            if ok and ms > 1500:
                status = "slow"
            result = {"name": name, "category": cat, "status": status, "http": r.status_code, "latency_ms": ms}
            if name in {s[0] for s in ADDITIONAL_SERVICES}:
                _probe_cache[cache_key] = (time.time(), result)
            return result
    except Exception as exc:  # noqa: BLE001
        return {"name": name, "category": cat, "status": "down", "http": None,
                "latency_ms": None, "error": type(exc).__name__}


@router.get("/services")
async def service_status():
    """Probe external services concurrently; return status + latency (cached 20s)."""
    now = time.time()
    if "s" in _cache and now - _cache["s"][0] < _TTL:
        return _cache["s"][1]

    async with httpx.AsyncClient(timeout=8, follow_redirects=True) as client:
        specs = _services()
        results = await asyncio.gather(*[_probe(client, *s) for s in specs], *_extra_status_tasks({s[0] for s in specs}))

    # 内部服务
    internal = _internal_statuses()

    payload = {
        "services": [_public_status(result) for result in results] + internal,
        "summary": _summary(list(results) + internal),
        "checked_at": now,
    }
    _cache["s"] = (now, payload)
    return payload


async def _service_status_stream():
    """逐个探测完成即产出一条 SSE 事件，不等 ~40 项全部探测完才一次性返回——
    前端可以边探测边显示，而不是长时间空白后突然刷出一整屏。
    最后追加一条 event: done，带汇总计数，前端据此知道"已探测完毕"。
    """
    results = []

    async with httpx.AsyncClient(timeout=8, follow_redirects=True) as client:
        specs = _services()
        tasks = [asyncio.create_task(coro) for coro in [*(_probe(client, *s) for s in specs), *_extra_status_tasks({s[0] for s in specs})]]
        for coro in asyncio.as_completed(tasks):
            result = _public_status(await coro)
            results.append(result)
            yield f"data: {json.dumps(result)}\n\n"

    for internal in _internal_statuses():
        results.append(internal)
        yield f"data: {json.dumps(internal)}\n\n"

    summary = _summary(results)
    yield f"event: done\ndata: {json.dumps({'summary': summary, 'checked_at': time.time()})}\n\n"


@router.get("/services/stream")
async def service_status_stream():
    """同一批探测，逐条 SSE 推送（供渐进式加载的信源列表/拓扑视图使用）。"""
    return StreamingResponse(_service_status_stream(), media_type="text/event-stream",
                              headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
