"""Map layers and styles API endpoints."""

from __future__ import annotations

import time

import httpx
from fastapi import APIRouter, Response
from fastapi.responses import JSONResponse

from app.services.key_store import key_store, request_with_rotation

router = APIRouter(prefix="/map", tags=["map"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}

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
    sub = meta["subdomains"][int(quad[-1]) % len(meta["subdomains"])] if quad else meta["subdomains"][0]
    url = meta["template"].replace("{quadkey}", quad).replace("{subdomain}", sub).replace("{culture}", "zh-CN")
    try:
        async with httpx.AsyncClient(timeout=15, headers=_UA, follow_redirects=True) as c:
            r = await c.get(url)
            if r.status_code != 200 or not r.content:
                return JSONResponse({"error": "upstream miss"}, status_code=404)
            return Response(content=r.content, media_type="image/jpeg",
                            headers={"Cache-Control": "public, max-age=86400"})
    except httpx.HTTPError:
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)


# ── 天地图"全球境界"官方边界注记瓦片代理 ───────────────────────────────────────
# 天地图 WMTS 是标准 z/x/y 服务，不像 Bing 需要 quadkey 转换；仍走后端代理是为了
# 把 TIANDITU_API_KEY 留在服务端，不下发到浏览器网络面板可见的请求里。
# ibo_w = "全球境界"图层·球面墨卡托投影(w)，与 MapLibre 使用的瓦片坐标系一致。
_TIANDITU_TILE_URL = "http://t{sub}.tianditu.gov.cn/ibo_w/wmts"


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
    sub = (x + y) % 8  # t0-t7 任选，按坐标分散请求
    url = _TIANDITU_TILE_URL.format(sub=sub)

    async def _call(tk: str) -> httpx.Response:
        params = {
            "SERVICE": "WMTS", "REQUEST": "GetTile", "VERSION": "1.0.0",
            "LAYER": "ibo", "STYLE": "default", "TILEMATRIXSET": "w", "FORMAT": "tiles",
            "TILEMATRIX": z, "TILEROW": y, "TILECOL": x, "tk": tk,
        }
        async with httpx.AsyncClient(timeout=15, headers=_UA, follow_redirects=True) as c:
            return await c.get(url, params=params)

    try:
        r = await request_with_rotation("tianditu", _call)
        if r is None or r.status_code != 200 or not r.content:
            return JSONResponse({"error": "upstream miss"}, status_code=404)
        return Response(content=r.content, media_type=r.headers.get("content-type", "image/png"),
                        headers={"Cache-Control": "public, max-age=86400"})
    except httpx.HTTPError:
        return JSONResponse({"error": "upstream unreachable"}, status_code=502)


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
            {"id": "osint-landcover-10m", "name": "Land Cover 10m (incl. Cropland)", "description": "Sentinel-2 10m land cover, 11 classes incl. Crops (Esri/Impact Observatory/Microsoft)", "type": "raster", "enabled_by_default": False},
            {"id": "osint-gdelt", "name": "Global News Hotspots", "description": "GDELT geo-located news events (24h)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-airquality", "name": "Air Quality (PM2.5)", "description": "Open-Meteo PM2.5 / US AQI (major cities)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-cyber", "name": "Botnet C2 Servers", "description": "abuse.ch Feodo active C2 (geolocated)", "type": "geojson", "enabled_by_default": False},
            {"id": "osint-ooni", "name": "Network Interference Measurements", "description": "OONI country-level anomaly and confirmed measurement aggregates", "type": "geojson", "enabled_by_default": False},
            {"id": "weather-alerts", "name": "Weather Alerts (US/NWS)", "description": "NWS active warnings (official, US-only)", "type": "geojson", "enabled_by_default": False},
            {"id": "space-aurora", "name": "Aurora Oval", "description": "NOAA SWPC OVATION aurora forecast", "type": "heatmap", "enabled_by_default": False},
            {"id": "osint-cctv", "name": "Live Surveillance Feeds", "description": "Traffic cam snapshots (TfL/WSDOT/LTA/NDW/HK TD/Caltrans/...) + curated public live video streams", "type": "geojson", "enabled_by_default": False},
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
            {"id": "transport-ports", "name": "Ports In-Port Vessels", "description": "Vessels currently in 2000+ ports worldwide (PortWatch/IMF, satellite AIS, daily estimate)", "type": "geojson", "enabled_by_default": False},
            {"id": "transit-nl", "name": "NL Transit Vehicles (live)", "description": "Netherlands trains/metro/trams/buses real-time positions (OVapi GTFS-RT)", "type": "geojson", "enabled_by_default": False},
            {"id": "trains-fi", "name": "Finland Trains (live)", "description": "Finnish railways real-time train positions (Digitraffic/Fintraffic)", "type": "geojson", "enabled_by_default": False},
            {"id": "road-tms", "name": "Road Traffic Sensors (FI)", "description": "Finnish TMS road sensors: speed/flow per station (Digitraffic)", "type": "geojson", "enabled_by_default": False},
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
                "id": "user-pins",
                "name": "My Pins",
                "description": "Manually placed pins (map right-click menu → Add Pin); stored locally in this browser only",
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
