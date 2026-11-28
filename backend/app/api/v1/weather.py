"""Weather API endpoints — grid data + forecasts."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import time
from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from geoalchemy2.shape import to_shape
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.bounded_cache import BoundedLRUCache, BoundedLockPool
from app.core.database import get_db
from app.schemas.weather import (
    CurrentWeatherResponse,
    ForecastResponse,
    WeatherLayerInfo,
)
from app.services import land_mask
from app.services.geo_service import GeoService
from app.services.openmeteo import openmeteo_client
from app.api.v1._errors import upstream_error

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/weather", tags=["weather"])

# Cache for grid data (simple in-memory, use Redis in production)
_grid_cache: dict[str, tuple[float, dict]] = {}
_CACHE_TTL = 3600  # 1 hour — weather changes slowly; keep API calls low

# Per-key locks so concurrent requests for the same region (wind + heatmap both
# fire on moveend) collapse into a single upstream Open-Meteo call.
_grid_locks = BoundedLockPool(256)   # 按键锁也要能回收，否则每个新网格点常驻一把锁


def _lock_for(key: str) -> asyncio.Lock:
    return _grid_locks.get(key)

# Snap step (degrees) for cache stability. Every viewport is rounded outward
# to this grid before fetching, so small pans reuse the same cached result
# instead of hammering Open-Meteo (whose free tier counts each bulk location
# toward the rate limit).
_SNAP = 5.0


def _snap_bbox(min_lon, min_lat, max_lon, max_lat):
    """Round a bbox outward to the _SNAP grid and clamp to the world."""
    smin_lon = math.floor(min_lon / _SNAP) * _SNAP
    smin_lat = math.floor(min_lat / _SNAP) * _SNAP
    smax_lon = math.ceil(max_lon / _SNAP) * _SNAP
    smax_lat = math.ceil(max_lat / _SNAP) * _SNAP
    # Ensure non-degenerate span
    if smax_lon - smin_lon < _SNAP:
        smax_lon = smin_lon + _SNAP
    if smax_lat - smin_lat < _SNAP:
        smax_lat = smin_lat + _SNAP
    return (
        max(-180, smin_lon), max(-90, smin_lat),
        min(180, smax_lon),  min(90,  smax_lat),
    )


def _grid_key(min_lon, min_lat, max_lon, max_lat) -> str:
    return f"{min_lon:.1f},{min_lat:.1f},{max_lon:.1f},{max_lat:.1f}"


def _synthetic_samples(all_lats: list[float], all_lons: list[float]) -> list[dict]:
    """Generate a physically-real *zonal* climatology field.

    Used only when Open-Meteo is unavailable (e.g. free-tier rate limit) and no
    cached data exists, so overlays still render. Models Earth's mean global
    circulation as latitude bands — trade easterlies, mid-latitude westerlies,
    polar easterlies — so the flow looks like real horizontal wind bands and
    NEVER swirls in fake circles. Flagged via source="synthetic-fallback".
    """
    samples: list[dict] = []
    for lat, lon in zip(all_lats, all_lons, strict=True):
        alat = abs(lat)
        rlon = math.radians(lon)

        # Zonal (east–west) wind by latitude band. cos(|lat|/30·π) period = 60°:
        #   |lat|~0  → easterly (trade winds)
        #   |lat|~30 → westerly (mid-latitude westerlies)
        #   |lat|~60 → easterly (polar easterlies)
        zonal = -11.0 * math.cos(alat / 30.0 * math.pi)
        zonal += 2.5 * math.sin(rlon * 2)          # mild longitudinal variation
        u = zonal
        # Weak meridional drift toward the equator within the trades.
        v = -2.0 * math.sin(alat / 30.0 * math.pi) * (1 if lat >= 0 else -1)

        speed = math.hypot(u, v)
        # Meteorological direction the wind comes FROM (deg)
        direction = (math.degrees(math.atan2(-u, -v)) + 360) % 360

        # Temperature: warm equator → cold poles + mild longitudinal wave.
        temp = 32.0 * math.cos(math.radians(lat)) - 8.0 + 3.0 * math.sin(rlon * 2)

        # Cloud cover: ITCZ + mid-latitude storm bands (function of latitude).
        cloud = max(0.0, min(100.0,
            70.0 * math.exp(-(alat / 12.0) ** 2) +          # equatorial cloud band
            60.0 * math.exp(-((alat - 55.0) / 15.0) ** 2) + # mid-lat storm track
            10.0))
        precip = max(0.0, (cloud - 60.0) / 40.0 * 5.0) if cloud > 60 else 0.0
        pressure = 1013.0 + 14.0 * math.cos(alat / 22.0 * math.pi)

        samples.append({
            "lat": lat, "lon": lon,
            "temperature_2m": round(temp, 1),
            "precipitation": round(precip, 2),
            "cloud_cover": round(cloud),
            "pressure_msl": round(pressure, 1),
            "wind_speed_10m": round(speed, 1),
            "wind_direction_10m": round(direction, 1),
        })
    return samples


@router.get("/grid")
async def get_weather_grid(
    bbox: str = Query(description="min_lon,min_lat,max_lon,max_lat"),
    resolution: float = Query(default=2.0, ge=0.5, le=10.0, description="Grid cell size in degrees"),
):
    """Get gridded weather data for a bounding box.

    Returns wind (u,v components), temperature, precipitation,
    cloud cover, and pressure at grid points within the bbox.
    Data is interpolated from Open-Meteo API calls at sampled locations.
    """
    # Parse bbox
    try:
        parts = [float(x.strip()) for x in bbox.split(",")]
        if len(parts) != 4:
            raise ValueError
        min_lon, min_lat, max_lon, max_lat = parts
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid bbox. Use: min_lon,min_lat,max_lon,max_lat") from None

    # Clamp, then snap outward to a coarse grid so nearby viewports share cache.
    min_lon = max(-180, min(min_lon, 180))
    max_lon = max(-180, min(max_lon, 180))
    min_lat = max(-90, min(min_lat, 90))
    max_lat = max(-90, min(max_lat, 90))
    min_lon, min_lat, max_lon, max_lat = _snap_bbox(min_lon, min_lat, max_lon, max_lat)

    # Check cache (keyed by snapped bbox only — wind & heatmap share one entry)
    key = _grid_key(min_lon, min_lat, max_lon, max_lat)
    now = datetime.now(timezone.utc).timestamp()
    if key in _grid_cache:
        ts, data = _grid_cache[key]
        if now - ts < _CACHE_TTL:
            return data

    # Collapse concurrent same-region requests into one upstream call.
    async with _lock_for(key):
        # Re-check: another request may have populated the cache while we waited.
        if key in _grid_cache:
            ts, data = _grid_cache[key]
            if now - ts < _CACHE_TTL:
                return data
        return await _build_grid(key, min_lon, min_lat, max_lon, max_lat)


async def _build_grid(key, min_lon, min_lat, max_lon, max_lat):
    now = datetime.now(timezone.utc).timestamp()

    # Fixed 12×12 grid — single bulk Open-Meteo call (one request, 144 locations).
    # Open-Meteo's free tier counts each location toward the rate limit, so we
    # keep the count moderate and lean on aggressive bbox-snapped caching.
    GRID_COLS = 12
    GRID_ROWS = 12

    lon_step = (max_lon - min_lon) / max(GRID_COLS - 1, 1)
    lat_step = (max_lat - min_lat) / max(GRID_ROWS - 1, 1)
    sample_lons = [round(min_lon + i * lon_step, 4) for i in range(GRID_COLS)]
    sample_lats = [round(min_lat + j * lat_step, 4) for j in range(GRID_ROWS)]

    # Row-major order: iterate lats (rows) outer, lons (cols) inner
    all_lats = [lat for lat in sample_lats for _ in sample_lons]
    all_lons = [lon for _ in sample_lats for lon in sample_lons]

    # ONE bulk API call for all grid points
    CURRENT_VARS = "temperature_2m,precipitation,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m"
    bulk_params = {
        "latitude":  ",".join(str(v) for v in all_lats),
        "longitude": ",".join(str(v) for v in all_lons),
        "current": CURRENT_VARS,
        "timezone": "UTC",
        "forecast_days": 1,
    }

    # Fetch with one retry on transient rate-limit; fall back to stale cache.
    bulk_data = None
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            response = await openmeteo_client.client.get(
                "https://api.open-meteo.com/v1/forecast",
                params=bulk_params,
                timeout=30,
            )
            response.raise_for_status()
            bulk_data = response.json()
            break
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt == 0:
                await asyncio.sleep(1.2)

    source = "open-meteo"

    if bulk_data is None:
        logger.warning(
            "Open-Meteo grid fetch failed for %s, falling back: %s", key, last_exc
        )
        # Prefer stale cache for this region if we ever had real data.
        if key in _grid_cache:
            return _grid_cache[key][1]
        # Otherwise synthesise a plausible field so overlays still render.
        samples = _synthetic_samples(all_lats, all_lons)
        source = "synthetic-fallback"
    else:
        # bulk_data is a list when multiple locations are requested
        if isinstance(bulk_data, dict):
            bulk_data = [bulk_data]  # single location fallback

        samples = []
        for i, item in enumerate(bulk_data):
            if i >= len(all_lats):
                break
            cur = item.get("current", {})
            samples.append({
                "lat": all_lats[i],
                "lon": all_lons[i],
                "temperature_2m":   cur.get("temperature_2m"),
                "precipitation":    cur.get("precipitation"),
                "cloud_cover":      cur.get("cloud_cover"),
                "pressure_msl":     cur.get("pressure_msl"),
                "wind_speed_10m":   cur.get("wind_speed_10m"),
                "wind_direction_10m": cur.get("wind_direction_10m"),
            })

        if not samples:
            samples = _synthetic_samples(all_lats, all_lons)
            source = "synthetic-fallback"

    # Convert wind direction+speed to u,v components for particles
    for s in samples:
        wd = s["wind_direction_10m"] or 0
        ws = s["wind_speed_10m"] or 0
        rad = math.radians(wd)
        s["wind_u"] = -ws * math.sin(rad)  # u = -speed * sin(dir)
        s["wind_v"] = -ws * math.cos(rad)  # v = -speed * cos(dir)

    # Find min/max for each variable (for colormap normalization)
    temps = [s["temperature_2m"] for s in samples if s["temperature_2m"] is not None]
    precip = [s["precipitation"] for s in samples if s["precipitation"] is not None]
    pressures = [s["pressure_msl"] for s in samples if s["pressure_msl"] is not None]

    response_data = {
        "bbox": [min_lon, min_lat, max_lon, max_lat],
        "resolution": round(lon_step, 4),
        "cols": GRID_COLS,   # always 12
        "rows": GRID_ROWS,   # always 12
        "points": samples,
        "ranges": {
            "temperature": [min(temps) if temps else -30, max(temps) if temps else 50],
            "precipitation": [0, max(precip) if precip else 10],
            "cloud_cover": [0, 100],
            "pressure": [min(pressures) if pressures else 950, max(pressures) if pressures else 1050],
            "wind_speed": [0, max(s["wind_speed_10m"] or 0 for s in samples)],
        },
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "source": source,
    }

    # Cache real data for the full TTL; cache synthetic only briefly so we retry
    # the real API soon once the rate-limit window clears.
    cache_ts = now if source == "open-meteo" else (now - _CACHE_TTL + 120)
    _grid_cache[key] = (cache_ts, response_data)
    # Limit cache size
    if len(_grid_cache) > 50:
        oldest = min(_grid_cache, key=lambda k: _grid_cache[k][0])
        del _grid_cache[oldest]

    return response_data


@router.get("/current", response_model=CurrentWeatherResponse)
async def get_current_weather(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    db: AsyncSession = Depends(get_db),
):
    """Get current weather for a specific location."""
    # DB(PostGIS)未运行时不应 500，直接回退到 Open-Meteo 实时取数
    try:
        service = GeoService(db)
        db_weather = await service.get_weather_near_point(lat, lon)
    except Exception:  # noqa: BLE001
        db_weather = None

    if db_weather is not None:
        location = to_shape(db_weather.location) if db_weather.location else None
        return CurrentWeatherResponse(
            latitude=location.y if location else 0,
            longitude=location.x if location else 0,
            city_name=db_weather.city_name,
            country_code=db_weather.country_code,
            temperature_2m=db_weather.temperature_2m,
            apparent_temperature=db_weather.apparent_temperature,
            relative_humidity_2m=db_weather.relative_humidity_2m,
            precipitation=db_weather.precipitation,
            rain=db_weather.rain,
            snowfall=db_weather.snowfall,
            pressure_msl=db_weather.pressure_msl,
            cloud_cover=db_weather.cloud_cover,
            wind_speed_10m=db_weather.wind_speed_10m,
            wind_direction_10m=db_weather.wind_direction_10m,
            wind_gusts_10m=db_weather.wind_gusts_10m,
            weather_code=db_weather.weather_code,
            observation_time=db_weather.observation_time or datetime.now(timezone.utc),
            source=db_weather.source,
        )

    wd = await openmeteo_client.get_forecast(lat, lon, forecast_hours=0)
    if wd is None:
        # Open-Meteo 整体不可用：用已配置的 OpenWeatherMap One Call / 和风天气实况兜底。
        # source 字段明确标注实际来源，绝不把第二方数据伪装成 Open-Meteo。
        try:
            from app.services import weather_sources
            fallback = await weather_sources.fallback_current(lat, lon)
        except Exception:  # noqa: BLE001 — 兜底失败仍按原有 503 语义
            fallback = None
        if fallback is not None:
            return CurrentWeatherResponse(
                **weather_sources.to_current_payload(fallback, lat, lon)
            )
        raise HTTPException(status_code=503, detail="Unable to fetch weather data")

    return CurrentWeatherResponse(
        latitude=wd.latitude,
        longitude=wd.longitude,
        temperature_2m=wd.temperature_2m,
        apparent_temperature=wd.apparent_temperature,
        relative_humidity_2m=wd.relative_humidity_2m,
        precipitation=wd.precipitation,
        rain=wd.rain,
        snowfall=wd.snowfall,
        pressure_msl=wd.pressure_msl,
        cloud_cover=wd.cloud_cover,
        wind_speed_10m=wd.wind_speed_10m,
        wind_direction_10m=wd.wind_direction_10m,
        wind_gusts_10m=wd.wind_gusts_10m,
        weather_code=wd.weather_code,
        observation_time=wd.observation_time or datetime.now(timezone.utc),
        source="open-meteo",
    )


@router.get("/forecast", response_model=ForecastResponse)
async def get_weather_forecast(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    hours: int = Query(default=24, ge=1, le=168),
):
    """Get weather forecast for a location."""
    wd = await openmeteo_client.get_forecast(lat, lon, forecast_hours=hours)
    if wd is None:
        raise HTTPException(status_code=503, detail="Unable to fetch forecast data")

    return ForecastResponse(
        latitude=wd.latitude,
        longitude=wd.longitude,
        city_name=wd.city_name,
        hourly=wd.hourly,
        daily=wd.daily,
        # hourly.time 为地点本地墙钟（timezone=auto）；前端把本地历算的暗窗对齐到
        # 这些小时上算夜间均云量，需要地点 − 浏览器的时区差
        utc_offset_seconds=wd.utc_offset_seconds,
        generated_at=datetime.now(timezone.utc),
    )


_aq_cache = BoundedLRUCache(256, max_age=86400)   # 坐标键封顶（审查报告 2.20）


async def _om_current(base: str, lat: float, lon: float, variables: str, ttl: float = 600) -> dict:
    # 键与上游 URL 用同一份取整坐标：此前键 round(lat,2)、URL 原始精度，
    # 同格相邻请求会拿到第一次精确坐标的数据（审查报告 2.21）
    lat, lon = round(lat, 2), round(lon, 2)
    key = f"{base}:{lat}:{lon}"
    now = time.time()
    if key in _aq_cache and now - _aq_cache[key][0] < ttl:
        return _aq_cache[key][1]
    url = f"{base}?latitude={lat}&longitude={lon}&current={variables}&timezone=auto"
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(url)
            r.raise_for_status()
            data = r.json()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"current": {}, "units": {}, "error": str(exc)})
    out = {"current": data.get("current", {}), "units": data.get("current_units", {})}
    _aq_cache[key] = (now, out)
    return out


@router.get("/airquality")
async def air_quality(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    """空气质量（Open-Meteo Air Quality,免费）。"""
    return await _om_current(
        "https://air-quality-api.open-meteo.com/v1/air-quality", lat, lon,
        "us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,dust",
    )


@router.get("/marine")
async def marine(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    """海洋环境（浪高/海温/海流/涌浪,Open-Meteo Marine,免费;陆地返回空）。"""
    return await _om_current(
        "https://marine-api.open-meteo.com/v1/marine", lat, lon,
        "wave_height,wave_direction,wave_period,sea_surface_temperature,"
        "ocean_current_velocity,ocean_current_direction,swell_wave_height,swell_wave_period",
    )


_marine_grid_cache = BoundedLRUCache(256, max_age=900)


@router.get("/land-mask")
async def land_mask_bitmap(request: Request):
    """0.25° 全球陆地位图（1=陆地），前端粒子流场用它让海流/海浪粒子在海岸线处终止。
    由本地基础数据（Natural Earth 国家面）栅格化而来；格式见 app.services.land_mask。"""
    mask = await asyncio.to_thread(land_mask.load)
    if mask is None:
        raise HTTPException(status_code=503, detail="缺少基础数据「国家边界」，无法生成陆地掩膜；请先在「本地数据」中下载。")
    etag = '"' + hashlib.md5(mask).hexdigest() + '"'
    cache = "public, max-age=86400"
    inm = request.headers.get("if-none-match", "")
    if etag in [t.strip().removeprefix("W/") for t in inm.split(",")]:
        return Response(status_code=304, headers={"ETag": etag, "Cache-Control": cache})
    return Response(
        content=mask, media_type="application/octet-stream",
        headers={"ETag": etag, "Cache-Control": cache, "X-Mask-Width": str(land_mask.WIDTH),
                 "X-Mask-Height": str(land_mask.HEIGHT), "X-Mask-Cell": str(land_mask.CELL)},
    )


@router.get("/marine-grid")
async def marine_grid(bbox: str = Query(description="min_lon,min_lat,max_lon,max_lat"),
                      resolution: float = Query(default=2.0, ge=0.5, le=10.0)):
    """海流网格（Open-Meteo Marine）。结构与风场网格一致（wind_u/wind_v 复用为海流东/北向分量），
    供前端粒子流场动画复用。陆地点返回零向量。缓存 15 分钟。"""
    try:
        parts = [float(x.strip()) for x in bbox.split(",")]
        if len(parts) != 4:
            raise ValueError
        min_lon, min_lat, max_lon, max_lat = parts
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid bbox") from None
    min_lon = max(-180, min(min_lon, 180)); max_lon = max(-180, min(max_lon, 180))
    min_lat = max(-90, min(min_lat, 90)); max_lat = max(-90, min(max_lat, 90))
    min_lon, min_lat, max_lon, max_lat = _snap_bbox(min_lon, min_lat, max_lon, max_lat)
    key = _grid_key(min_lon, min_lat, max_lon, max_lat)
    now = time.time()
    if key in _marine_grid_cache and now - _marine_grid_cache[key][0] < 900:
        return _marine_grid_cache[key][1]

    COLS, ROWS = 12, 12
    lon_step = (max_lon - min_lon) / max(COLS - 1, 1)
    lat_step = (max_lat - min_lat) / max(ROWS - 1, 1)
    lons = [round(min_lon + i * lon_step, 4) for i in range(COLS)]
    lats = [round(min_lat + j * lat_step, 4) for j in range(ROWS)]
    all_lats = [la for la in lats for _ in lons]
    all_lons = [lo for _ in lats for lo in lons]
    params = {
        "latitude": ",".join(str(v) for v in all_lats),
        "longitude": ",".join(str(v) for v in all_lons),
        "current": "ocean_current_velocity,ocean_current_direction,wave_height,wave_direction",
        "timezone": "UTC",
    }
    try:
        resp = await openmeteo_client.client.get("https://marine-api.open-meteo.com/v1/marine", params=params, timeout=30)
        resp.raise_for_status()
        arr = resp.json()
    except Exception as exc:  # noqa: BLE001
        return {"bbox": [min_lon, min_lat, max_lon, max_lat], "cols": COLS, "rows": ROWS,
                "points": [], "ranges": {"wind_speed": [0, 1]}, "error": str(exc)}
    if isinstance(arr, dict):
        arr = [arr]
    pts = []; smax = 0.0; wmax = 0.0
    for i, res in enumerate(arr):
        la = all_lats[i] if i < len(all_lats) else None
        lo = all_lons[i] if i < len(all_lons) else None
        cur = res.get("current", {}) if isinstance(res, dict) else {}
        pt = {"lat": la, "lon": lo, "wind_u": 0.0, "wind_v": 0.0, "wind_speed": 0.0,
              "wave_u": 0.0, "wave_v": 0.0, "wave_height": 0.0}
        vel = cur.get("ocean_current_velocity"); dr = cur.get("ocean_current_direction")
        if vel is not None and dr is not None and la is not None:
            rad = math.radians(dr)
            pt["wind_u"] = vel * math.sin(rad); pt["wind_v"] = vel * math.cos(rad); pt["wind_speed"] = vel
            smax = max(smax, vel)
        wh = cur.get("wave_height"); wd = cur.get("wave_direction")
        if wh is not None and wd is not None and la is not None:
            # 波向为来向，+180 转为传播方向（单位方向向量，高度另存供着色）
            wr = math.radians(wd + 180.0)
            pt["wave_u"] = math.sin(wr); pt["wave_v"] = math.cos(wr); pt["wave_height"] = wh
            wmax = max(wmax, wh)
        pts.append(pt)
    out = {"bbox": [min_lon, min_lat, max_lon, max_lat], "cols": COLS, "rows": ROWS,
           "points": pts, "ranges": {"wind_speed": [0, max(smax, 0.5)], "wave_height": [0, max(wmax, 0.5)]}}
    _marine_grid_cache[key] = (now, out)
    return out


_tide_cache: dict[str, tuple[float, object]] = {}
_NOAA_MDAPI = "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=waterlevels"
_NOAA_DATA = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"


@router.get("/tide-stations")
async def tide_stations():
    """NOAA CO-OPS 潮汐验潮站点（GeoJSON 点，含站号）。美国及其领地，缓存 24 小时。"""
    key = "tides:stations"; now = time.time()
    hit = _tide_cache.get(key)
    if hit and now - hit[0] < 86400:
        return hit[1]
    try:
        async with httpx.AsyncClient(timeout=25, headers={"User-Agent": "GGIP/1.0"}) as c:
            r = await c.get(_NOAA_MDAPI)
            r.raise_for_status()
            data = r.json()
    except (httpx.HTTPError, ValueError):
        return {"type": "FeatureCollection", "features": []}
    feats = []
    for s in data.get("stations", []):
        lat, lon = s.get("lat"), s.get("lng")
        if lat is None or lon is None:
            continue
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"id": s.get("id"), "name": s.get("name"), "state": s.get("state"),
                           "greatlakes": s.get("greatlakes")},
        })
    out = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "NOAA CO-OPS"}}
    _tide_cache[key] = (now, out)
    return out


@router.get("/tide")
async def tide(station: str = Query(..., max_length=20)):
    """某验潮站的实时水位 + 未来 48h 高低潮预报（NOAA CO-OPS）。"""
    common = "&units=metric&time_zone=gmt&format=json&application=GGIP"
    out: dict = {"station": station, "latest": None, "predictions": []}
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as c:
        try:
            r = await c.get(f"{_NOAA_DATA}?date=latest&station={station}&product=water_level&datum=MLLW{common}")
            j = r.json()
            d = (j.get("data") or [{}])[0]
            out["latest"] = {"t": d.get("t"), "v": d.get("v"), "name": (j.get("metadata") or {}).get("name")}
        except (httpx.HTTPError, ValueError, IndexError):
            pass
        try:
            r = await c.get(f"{_NOAA_DATA}?date=today&range=48&station={station}"
                            f"&product=predictions&datum=MLLW&interval=hilo{common}")
            j = r.json()
            out["predictions"] = [{"t": p.get("t"), "v": p.get("v"), "type": p.get("type")}
                                  for p in (j.get("predictions") or [])][:8]
        except (httpx.HTTPError, ValueError):
            pass
    return out


@router.get("/layers", response_model=list[WeatherLayerInfo])
async def get_weather_layers():
    """Get available weather visualization layers."""
    return [
        WeatherLayerInfo(
            id="weather-temperature", name="Temperature", description="2m air temperature heatmap",
            unit="°C", colormap="thermal", min_value=-30, max_value=50,
        ),
        WeatherLayerInfo(
            id="weather-wind", name="Wind", description="Wind particle animation (10m)",
            unit="km/h", colormap="viridis", min_value=0, max_value=150,
        ),
        WeatherLayerInfo(
            id="weather-precipitation", name="Precipitation", description="Precipitation radar",
            unit="mm", colormap="blues", min_value=0, max_value=100,
        ),
        WeatherLayerInfo(
            id="weather-clouds", name="Cloud Cover", description="Cloud cover overlay",
            unit="%", colormap="greys", min_value=0, max_value=100,
        ),
        WeatherLayerInfo(
            id="weather-pressure", name="Pressure", description="Sea level pressure",
            unit="hPa", colormap="coolwarm", min_value=950, max_value=1050,
        ),
    ]


# ── 位置详情（右栏 WeatherView 聚合）─────────────────────────────────────────
# 一次给齐：气象扩展(露点/UV/能见度/CAPE/降水概率/日出日落/昼长) + 水文(GloFAS
# 河流流量与预报) + 地形地质(高程 + Macrostrat 多层地质单元)。各块独立降级：
# 单块失败置 null，不影响其它块，调用方按区块渲染。

_wxloc_cache = BoundedLRUCache(256, max_age=900)


@router.get("/location-detail")
async def location_detail(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    key = f"wxloc:{round(lat, 2)}:{round(lon, 2)}"
    now = time.time()
    hit = _wxloc_cache.get(key)
    if hit and now - hit[0] < 900:      # 15 分钟：各块上游均为小时级更新节奏
        return hit[1]

    out: dict = {"weather_extra": None, "hydrology": None, "terrain": None}

    def _om_hour_index(times: list[str], utc_offset_seconds: int = 0) -> int:
        """hourly 数组从当日 00:00（**当地墙钟**，timezone=auto）开始——把当前时刻
        平移 utc_offset_seconds 后再与本地墙钟字符串对齐，取不早于当前时刻的
        第一个时步。（审查报告 2.12：此前把本地墙钟当 UTC，东经点位取到
        数小时前的时步）"""
        now_ms = time.time() + utc_offset_seconds
        for i, t in enumerate(times):
            try:
                import datetime as _dt
                dt = _dt.datetime.strptime(t, "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc)
                if dt.timestamp() >= now_ms - 3600:
                    return i
            except ValueError:
                continue
        return max(0, len(times) - 1)

    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
        # ── 气象扩展 ──
        try:
            r = await client.get("https://api.open-meteo.com/v1/forecast", params={
                "latitude": lat, "longitude": lon,
                "hourly": "dew_point_2m,uv_index,visibility,cape,precipitation_probability",
                "daily": "sunrise,sunset,daylight_duration,precipitation_sum,"
                         "wind_speed_10m_max,temperature_2m_max,temperature_2m_min",
                "forecast_days": 2, "timezone": "auto",
            })
            r.raise_for_status()
            d = r.json()
            hourly = d.get("hourly", {}) or {}
            daily = d.get("daily", {}) or {}
            times = hourly.get("time") or []
            # Open-Meteo 的 hourly.time 是当地墙钟（timezone=auto）；用响应里的
            # utc_offset_seconds 校正当前时刻再对齐（审查报告 2.12）
            i = _om_hour_index(times, int(d.get("utc_offset_seconds") or 0)) if times else 0
            pick = lambda k: (hourly.get(k) or [None] * (i + 1))[i]   # noqa: E731
            out["weather_extra"] = {
                "dew_point": pick("dew_point_2m"),
                "uv_index": pick("uv_index"),
                "visibility": pick("visibility"),
                "cape": pick("cape"),
                "precipitation_probability": pick("precipitation_probability"),
                "sunrise": (daily.get("sunrise") or [None])[0],
                "sunset": (daily.get("sunset") or [None])[0],
                "daylight_hours": (lambda v: round(v / 3600, 1) if v is not None else None)((daily.get("daylight_duration") or [None])[0]),
                "today_precip_sum": (daily.get("precipitation_sum") or [None])[0],
                "today_wind_max": (daily.get("wind_speed_10m_max") or [None])[0],
                "today_tmax": (daily.get("temperature_2m_max") or [None])[0],
                "today_tmin": (daily.get("temperature_2m_min") or [None])[0],
            }
        except Exception:  # noqa: BLE001
            pass

        # ── 水文：GloFAS 河流流量（过去3天 + 预报5天）──
        try:
            r = await client.get("https://flood-api.open-meteo.com/v1/flood", params={
                "latitude": lat, "longitude": lon,
                "daily": "river_discharge,river_discharge_max,river_discharge_mean",
                "past_days": 3, "forecast_days": 5,
            })
            r.raise_for_status()
            d = r.json()
            daily = d.get("daily", {}) or {}
            series = [v for v in (daily.get("river_discharge") or []) if v is not None]
            fcst_max = max([v for v in (daily.get("river_discharge_max") or [])[3:] if v is not None], default=None)
            out["hydrology"] = {
                "available": bool(series),
                "time": daily.get("time") or [],
                "discharge": daily.get("river_discharge") or [],
                "discharge_max": daily.get("river_discharge_max") or [],
                "discharge_mean": daily.get("river_discharge_mean") or [],
                "current": series[-1] if series else None,
                "past_mean": (lambda p: round(sum(p) / len(p), 3) if p else None)([v for v in (daily.get("river_discharge_mean") or [])[0:3] if v is not None]),
                "forecast_max": fcst_max,
                "unit": "m³/s",
            }
        except Exception:  # noqa: BLE001
            pass

        # ── 地形地质（高程 + Macrostrat 最多 3 层单元）──
        try:
            r = await client.get(f"https://api.open-meteo.com/v1/elevation?latitude={lat}&longitude={lon}")
            ev = r.json().get("elevation", [])
            elevation = ev[0] if ev else None
        except Exception:  # noqa: BLE001
            elevation = None
        units = []
        try:
            r = await client.get(f"https://macrostrat.org/api/v2/geologic_units/map?lat={lat}&lng={lon}")
            data = (r.json().get("success", {}) or {}).get("data", []) or []
            # 最多 8 层：Macrostrat map 单元本身按地表→深部堆叠返回，且自带
            # 标准地质配色（color）——足够前端画分层柱
            for u in data[:8]:
                units.append({
                    "name": u.get("name") or u.get("strat_name") or "—",
                    "lithology": u.get("lith") or "—",
                    "period": (u.get("b_int_name") or "") + ((" – " + u.get("t_int_name")) if u.get("t_int_name") and u.get("t_int_name") != u.get("b_int_name") else ""),
                    "age_bottom": u.get("b_age"), "age_top": u.get("t_age"),
                    "color": u.get("color"),
                    "comments": (u.get("descrip") or u.get("comments") or "")[:200],
                })
        except Exception:  # noqa: BLE001
            pass
        if elevation is not None or units:
            out["terrain"] = {"elevation": elevation, "units": units}

    _wxloc_cache[key] = (now, out)
    return out


# ── 光污染（NASA Black Marble 夜光点位估算）──────────────────────────────────
# World Atlas 风格口径：z8 瓦片（~1km/px）点周围 5×5 像素亮度中位数（p50），
# 阈值按实测标定（太平洋 6 / 美国乡村 25 / 鹿特丹城区 216 / 大城市核心 255 饱和）。
# Black Marble 为 2016 年度合成且经调色映射，等级为估算口径而非精确辐射值。
# 30 天缓存（年度合成产品）。PIL 缺失或上游失败 → available=false 静默降级。

_LP_CACHE_TTL = 30 * 86400
_lp_cache = BoundedLRUCache(256, max_age=_LP_CACHE_TTL)

_LP_CLASSES: list[tuple[int, str, str]] = [
    (10, "原始暗夜", "≈B1–2"),
    (40, "乡村暗区", "≈B3–4"),
    (120, "县域辉光", "≈B4–5"),
    (200, "城市近郊辉光", "≈B6–7"),
    (256, "城市核心亮区", "≈B8–9"),
]


def _lp_classify(lum: int) -> tuple[str, str]:
    for cap, label, bortle in _LP_CLASSES:
        if lum < cap:
            return label, bortle
    return _LP_CLASSES[-1][1], _LP_CLASSES[-1][2]


@router.get("/light-pollution")
async def light_pollution(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    """点位光污染等级（NASA Black Marble 2016 夜光估算，免费免密钥）。"""
    key = f"lp:{round(lat, 2)}:{round(lon, 2)}"
    now = time.time()
    hit = _lp_cache.get(key)
    if hit and now - hit[0] < _LP_CACHE_TTL:
        return hit[1]

    try:
        import io as _io

        from PIL import Image  # 延迟导入：PIL 缺失时静默降级

        n = 2 ** 8
        x = int((lon + 180) / 360 * n)
        y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
        url = ("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/"
               f"default/2016-01-01/GoogleMapsCompatible_Level8/8/{y}/{x}.png")
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as c:
            r = await c.get(url)
            r.raise_for_status()
        img = Image.open(_io.BytesIO(r.content)).convert("L")
        fx = (lon + 180) / 360 * n - x
        fy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - y
        ix, iy = int(fx * 256), int(fy * 256)
        vals = []
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                xx = min(255, max(0, ix + dx))
                yy = min(255, max(0, iy + dy))
                vals.append(img.getpixel((xx, yy)))
        vals.sort()
        lum = vals[len(vals) // 2]
        label, bortle = _lp_classify(lum)
        out = {"available": True, "luminance": lum, "class": label, "bortle": bortle,
               "note": "Black Marble 2016 夜光估算（调色口径），非现场测量"}
    except Exception as exc:  # noqa: BLE001
        out = {"available": False,
               "note": f"夜光数据暂不可用（{type(exc).__name__}）。可在图层面板开启「夜光/光污染」叠加层查看区域分布"}

    _lp_cache[key] = (now, out)
    return out
