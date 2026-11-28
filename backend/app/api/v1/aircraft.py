"""Aircraft (ADS-B) API endpoints."""

from __future__ import annotations

import asyncio
import math
import time
from datetime import datetime, timedelta, timezone

import httpx
from geoalchemy2.shape import to_shape
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1._errors import upstream_error
from app.core.bounded_cache import BoundedLRUCache
from app.core.database import get_db
from app.models.aircraft import AircraftPosition
from app.schemas.aircraft import (
    AircraftPositionResponse,
    AircraftStatsResponse,
)
from app.services.geo_service import GeoService
from app.services.key_store import key_store

router = APIRouter(prefix="/aircraft", tags=["aircraft"])

# Cache of OpenSky aircraft metadata (registration/model/operator), keyed by icao24.
# icao24 是用户输入 → 必须封顶（审查报告 2.9）；条目是小 JSON，256 条。
_META_TTL = 86400  # 1 day
_meta_cache = BoundedLRUCache(256, max_age=_META_TTL)

# Per-tile cache on a fixed 5° global grid → tiles are reused across viewports
# and polls, so we make far fewer upstream requests (avoids rate-limiting).
_tile_cache: dict[str, tuple[float, list]] = {}
_TILE_TTL = 25
_adsb_sem = asyncio.Semaphore(6)
_ADSB_HOSTS = ("https://api.airplanes.live", "https://api.adsb.lol")

# adsbdb.com 注册/机型/照片等静态档案：按 icao24 缓存 7 天（数据几乎不变）
_ADSBDB_TTL = 7 * 86400
_adsbdb_cache = BoundedLRUCache(256, max_age=_ADSBDB_TTL)

# OpenSky 机场到/离港航班（昨日 UTC 整天窗口）：按机场缓存 10 分钟
# 单条是完整到/离港列表，可达数百 KB → 只留 64 条
_FLIGHTS_TTL = 600
_flights_cache = BoundedLRUCache(64, max_age=_FLIGHTS_TTL)
# OAuth2 client_credentials token：缓存至过期前 60s（value=(过期时刻, token)）
_opensky_token: dict[str, tuple[float, str]] = {}
_OPENSKY_TOKEN_URL = (
    "https://auth.opensky-network.org/auth/realms/opensky-network"
    "/protocol/openid-connect/token"
)
_OPENSKY_API = "https://opensky-network.org/api"


def _adsb_to_response(a: dict) -> AircraftPositionResponse | None:
    lat, lon = a.get("lat"), a.get("lon")
    if lat is None or lon is None:
        return None
    altb = a.get("alt_baro")
    on_ground = (altb == "ground")
    alt_m = None
    if not on_ground and isinstance(altb, (int, float)):
        alt_m = float(altb) * 0.3048   # ft → m
    gs = a.get("gs")
    vel = float(gs) * 0.514444 if isinstance(gs, (int, float)) else None  # kn → m/s
    vr = a.get("baro_rate")
    vrate = float(vr) * 0.00508 if isinstance(vr, (int, float)) else None  # ft/min → m/s
    return AircraftPositionResponse(
        icao24=(a.get("hex") or "").lower(),
        callsign=(a.get("flight") or "").strip() or None,
        origin_country=None,
        longitude=lon, latitude=lat,
        altitude=alt_m, velocity=vel,
        heading=a.get("track"),
        vertical_rate=vrate, on_ground=on_ground,
        squawk=a.get("squawk"),
        time_position=None, last_contact=None, source="adsb.lol",
    )


async def _fetch_tile(client, clat: float, clon: float) -> list:
    """One 250nm tile centered on a fixed-grid point, cached for reuse."""
    key = f"{clat:.1f},{clon:.1f}"
    now = time.time()
    cached = _tile_cache.get(key)
    if cached and now - cached[0] < _TILE_TTL:
        return cached[1]
    async with _adsb_sem:
        cached = _tile_cache.get(key)
        if cached and now - cached[0] < _TILE_TTL:
            return cached[1]
        for host in _ADSB_HOSTS:
            try:
                r = await client.get(f"{host}/v2/point/{clat:.4f}/{clon:.4f}/250",
                                     headers={"User-Agent": "GGIP/1.0"})
                r.raise_for_status()
                ac = r.json().get("ac", []) or []
                _tile_cache[key] = (now, ac)
                return ac
            except Exception:
                continue
    _tile_cache[key] = (now, [])
    return []


async def _fetch_adsb_region(min_lon, min_lat, max_lon, max_lat) -> list:
    """Dense real-time aircraft for a bbox via community ADS-B (airplanes.live /
    adsb.lol). Tiles onto a fixed 5° grid; cached tiles are used instantly and
    only a small budget of NEW tiles is fetched per request, so panning/zoom is
    fast and aircraft never blank out (cache fills progressively). Never None."""
    GRID = 5.0
    i0, i1 = math.floor(min_lon / GRID), math.floor(max_lon / GRID)
    j0, j1 = math.floor(min_lat / GRID), math.floor(max_lat / GRID)
    cells = [(j * GRID + GRID / 2, i * GRID + GRID / 2)
             for j in range(j0, j1 + 1) for i in range(i0, i1 + 1)]

    now = time.time()
    cached: list[list] = []
    uncached: list[tuple[float, float]] = []
    for (la, lo) in cells:
        c = _tile_cache.get(f"{la:.1f},{lo:.1f}")
        if c and now - c[0] < _TILE_TTL:
            cached.append(c[1])
        else:
            uncached.append((la, lo))

    # 限制每次新拉取的瓦片数：视野越大,新拉取越少,靠缓存逐步填充
    budget = 18 if len(cells) <= 60 else (8 if len(cells) <= 200 else 0)
    to_fetch = uncached[:budget]
    chunks = list(cached)
    if to_fetch:
        async with httpx.AsyncClient(timeout=10) as client:
            chunks += await asyncio.gather(*[_fetch_tile(client, la, lo) for la, lo in to_fetch])

    seen: dict[str, AircraftPositionResponse] = {}
    for ac in chunks:
        for a in ac:
            hexid = a.get("hex")
            if not hexid or hexid in seen:
                continue
            lat, lon = a.get("lat"), a.get("lon")
            if lat is None or lon is None:
                continue
            if not (min_lat <= lat <= max_lat and min_lon <= lon <= max_lon):
                continue
            obj = _adsb_to_response(a)
            if obj:
                seen[hexid] = obj
    # prune tile cache
    if len(_tile_cache) > 400:
        now = time.time()
        for k in [k for k, v in _tile_cache.items() if now - v[0] > _TILE_TTL]:
            _tile_cache.pop(k, None)
    # 不在这里截断——把完整匹配集交给调用方，让它既能截断又能知道
    # 截断前有多少条，从而向前端披露"这不是全部"（避免密集空域看起来完整）。
    return list(seen.values())


def _location_xy(location) -> tuple[float, float]:
    """Safely extract (longitude, latitude) from a geoalchemy2 geometry."""
    if location is None:
        return 0.0, 0.0
    try:
        point = to_shape(location)
        return point.x, point.y
    except Exception:
        return 0.0, 0.0


def _to_response(p: AircraftPosition) -> AircraftPositionResponse:
    lon, lat = _location_xy(p.location)
    return AircraftPositionResponse(
        icao24=p.icao24,
        callsign=p.callsign,
        origin_country=p.origin_country,
        longitude=lon,
        latitude=lat,
        altitude=p.altitude,
        velocity=p.velocity,
        heading=p.heading,
        vertical_rate=p.vertical_rate,
        on_ground=p.on_ground,
        squawk=p.squawk,
        time_position=p.time_position,
        last_contact=p.last_contact,
        source=p.source,
    )


@router.get("/live", response_model=list[AircraftPositionResponse])
async def get_live_aircraft(
    response: Response,
    bbox: str | None = Query(
        default=None,
        description="Bounding box: min_lon,min_lat,max_lon,max_lat",
    ),
    country: str | None = Query(default=None),
    limit: int = Query(default=1000, ge=1, le=10000),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """Get live aircraft positions. Optionally filter by bounding box.

    Sets X-Total-Matched / X-Truncated response headers (not the JSON body,
    to avoid a breaking shape change) so the client can tell a dense-airspace
    view apart from "this is genuinely everything" — silently truncating a
    packed bbox to `limit` with no signal would look complete when it isn't.
    """
    service = GeoService(db)

    if bbox:
        try:
            parts = [float(x.strip()) for x in bbox.split(",")]
            if len(parts) != 4:
                raise ValueError("bbox must have exactly 4 values")
            min_lon, min_lat, max_lon, max_lat = parts
        except ValueError as e:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid bbox format: {e}. Use: min_lon,min_lat,max_lon,max_lat",
            ) from e
    else:
        min_lon, min_lat, max_lon, max_lat = -180, -90, 180, 90

    # Any bbox view → community ADS-B (dense, good Asia/China coverage). Always
    # use it (even if momentarily sparse) — the global OpenSky DB is empty over
    # much of Asia and would make aircraft vanish.
    if bbox:
        matched = await _fetch_adsb_region(min_lon, min_lat, max_lon, max_lat)
        response.headers["X-Total-Matched"] = str(len(matched))
        response.headers["X-Truncated"] = "true" if len(matched) > limit else "false"
        return matched[:limit]

    # No bbox (rare) → global DB (OpenSky-backed)
    positions = await service.get_aircraft_in_bbox(
        min_lon=min_lon,
        min_lat=min_lat,
        max_lon=max_lon,
        max_lat=max_lat,
        limit=limit,
        offset=offset,
    )

    return [_to_response(p) for p in positions]


@router.get("/stats", response_model=AircraftStatsResponse)
async def get_aircraft_stats(
    db: AsyncSession = Depends(get_db),
):
    """Get current aircraft statistics."""
    service = GeoService(db)
    stats = await service.get_aircraft_stats()
    return AircraftStatsResponse(**stats)


@router.get("/replay/bounds")
async def get_replay_bounds():
    """历史轨迹回放：时间轴可拖拽的范围，取自内存录制器当前实际持有的窗口
    （约 45 分钟滚动窗口，后端重启或长期无航班时可能为空）。"""
    from app.services.track_recorder import track_recorder
    bounds = track_recorder.get_time_bounds()
    if bounds is None:
        return {"available": False}
    start_ts, end_ts = bounds
    return {"available": True, "start_ts": start_ts, "end_ts": end_ts}


@router.get("/replay/snapshot")
async def get_replay_snapshot(
    at: float = Query(..., description="Unix 秒级时间戳"),
    tolerance: float = Query(30.0, ge=1, le=300, description="每架飞机允许的最大数据陈旧秒数"),
):
    """历史轨迹回放：重建某一历史时刻全部航班的位置快照（取自内存录制器，
    不查数据库）。每架飞机独立取"不晚于该时刻的最近一点"，超出 tolerance
    仍无合适点的飞机不会出现在结果里——避免早已远离该时刻的飞机被渲染成
    悬停不动的"幽灵"。"""
    from app.services.track_recorder import track_recorder
    aircraft = track_recorder.snapshot_at(at, tolerance)
    return {"at": at, "count": len(aircraft), "aircraft": aircraft}


def _yesterday_utc_window(now: datetime | None = None) -> tuple[int, int]:
    """昨日 UTC 整天的 [begin, end) epoch 秒（OpenSky 要求查询间隔 ≤ 2 天）。"""
    day0 = (now or datetime.now(timezone.utc)).replace(
        hour=0, minute=0, second=0, microsecond=0)
    begin = day0 - timedelta(days=1)
    return int(begin.timestamp()), int(day0.timestamp())


async def _get_opensky_token(client: httpx.AsyncClient) -> str:
    """OAuth2 client_credentials 获取访问令牌，缓存至过期前 60 秒；
    Client ID/Secret 额度耗尽或失效时自动轮换到下一组重试。"""
    hit = _opensky_token.get("token")
    if hit and time.time() < hit[0]:
        return hit[1]
    pool_size = len(key_store.user_keys("opensky_oauth")) or 1
    r = None
    for _ in range(pool_size):
        values, _origin = key_store.get_active("opensky_oauth")
        r = await client.post(_OPENSKY_TOKEN_URL, data={
            "grant_type": "client_credentials",
            "client_id": (values or {}).get("client_id", ""),
            "client_secret": (values or {}).get("client_secret", ""),
        })
        if r.status_code not in (401, 403, 429):
            break
        if not key_store.report_failure("opensky_oauth", f"HTTP {r.status_code}"):
            break
    r.raise_for_status()
    body = r.json()
    token = body["access_token"]
    expires_in = int(body.get("expires_in") or 1800)
    _opensky_token["token"] = (time.time() + expires_in - 60, token)
    return token


@router.get("/{icao24}/adsbdb")
async def get_aircraft_adsbdb(icao24: str):
    """Enrichment: registration / type / owner / photo from adsbdb.com (7-day cache).

    详情面板增强数据源：任何失败都返回 {"found": false}（200），
    不走 502 —— 增强信息缺失不应让详情面板整体报错。
    """
    icao = icao24.lower().strip()
    now = time.time()
    hit = _adsbdb_cache.get(icao)
    if hit and now - hit[0] < _ADSBDB_TTL:
        return hit[1]

    try:
        async with httpx.AsyncClient(timeout=10, headers={"User-Agent": "GGIP/1.0"}) as client:
            r = await client.get(f"https://api.adsbdb.com/v0/aircraft/{icao}")
        if r.status_code == 404:
            out = {"found": False}          # 上游明确答复：查无此机
        elif r.status_code == 200:
            resp = r.json().get("response")
            aircraft = resp.get("aircraft") if isinstance(resp, dict) else None
            out = {"found": True, "aircraft": aircraft} if aircraft else {"found": False}
        else:
            out = {"found": False, "note": f"adsbdb 返回 HTTP {r.status_code}"}
    except (httpx.HTTPError, ValueError) as exc:
        return {"found": False, "note": f"adsbdb 暂不可达: {exc}"}   # 瞬态失败不缓存 7 天

    _adsbdb_cache[icao] = (now, out)
    return out


@router.get("/airport-flights")
async def get_airport_flights(
    airport: str = Query(..., min_length=3, max_length=8,
                         description="ICAO 机场四字码，如 VHHH"),
):
    """机场昨日 UTC 整天的到/离港航班（OpenSky API，OAuth2 client_credentials）。

    需在 .env 配置 OPENSKY_CLIENT_ID/SECRET（opensky-network.org/api 免费注册）；
    未配置时返回 enabled=false，前端据此隐藏该面板而不是报错。
    """
    airport = airport.strip().upper()
    now = time.time()
    hit = _flights_cache.get(airport)
    if hit and now - hit[0] < _FLIGHTS_TTL:
        return hit[1]

    if not key_store.is_configured("opensky_oauth"):
        return {
            "enabled": False,
            "note": ("未配置 OPENSKY_CLIENT_ID/SECRET。OpenSky 机场到离港需 OAuth2："
                     "https://opensky-network.org/api 免费注册后填入 .env 或在「密钥」面板手动填写"),
        }

    begin, end = _yesterday_utc_window()
    try:
        async with httpx.AsyncClient(timeout=30, headers={"User-Agent": "GGIP/1.0"}) as client:
            token = await _get_opensky_token(client)
            auth = {"Authorization": f"Bearer {token}"}
            params = {"airport": airport, "begin": begin, "end": end}
            ra, rd = await asyncio.gather(
                client.get(f"{_OPENSKY_API}/flights/arrival", params=params, headers=auth),
                client.get(f"{_OPENSKY_API}/flights/departure", params=params, headers=auth),
            )
            ra.raise_for_status()
            rd.raise_for_status()
            arrivals_raw = ra.json()
            departures_raw = rd.json()
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        return upstream_error({
            "enabled": True, "airport": airport,
            "window": {"begin": begin, "end": end},
            "arrivals": [], "departures": [],
            "meta": {"source": "OpenSky Network", "error": f"OpenSky 暂不可达: {exc}"},
        }, status=502)

    # 双向过滤：arrivals 只留落地为本场的，departures 只留从本场起飞的
    res = {
        "enabled": True,
        "airport": airport,
        "window": {"begin": begin, "end": end},
        "arrivals": [f for f in arrivals_raw or []
                     if (f.get("estArrivalAirport") or "").upper() == airport],
        "departures": [f for f in departures_raw or []
                       if (f.get("estDepartureAirport") or "").upper() == airport],
    }
    _flights_cache[airport] = (now, res)
    return res


@router.get("/{icao24}")
async def get_aircraft_detail(
    icao24: str,
    db: AsyncSession = Depends(get_db),
):
    """Get the latest position of a specific aircraft by ICAO24 address."""
    service = GeoService(db)
    position = await service.get_aircraft_by_icao24(icao24)
    if position is None:
        raise HTTPException(
            status_code=404,
            detail=f"Aircraft {icao24} not found",
        )
    return _to_response(position)


@router.get("/{icao24}/metadata")
async def get_aircraft_metadata(icao24: str):
    """Enrichment: registration, model, operator, owner (via OpenSky metadata, cached)."""
    icao = icao24.lower().strip()
    now = time.time()
    if icao in _meta_cache and now - _meta_cache[icao][0] < _META_TTL:
        return _meta_cache[icao][1]

    data = {
        "icao24": icao, "registration": None, "manufacturer": None,
        "model": None, "operator": None, "owner": None, "type_code": None,
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.get(f"https://opensky-network.org/api/metadata/aircraft/icao/{icao}")
            if r.status_code == 200:
                j = r.json()
                data.update({
                    "registration": j.get("registration") or None,
                    "manufacturer": j.get("manufacturerName") or None,
                    "model":        j.get("model") or None,
                    "operator":     j.get("operator") or j.get("owner") or None,
                    "owner":        j.get("owner") or None,
                    "type_code":    j.get("typecode") or None,
                })
    except Exception:  # noqa: BLE001
        pass  # graceful: return nulls

    _meta_cache[icao] = (now, data)
    return data


@router.get("/{icao24}/track")
async def get_aircraft_track(
    icao24: str,
    db: AsyncSession = Depends(get_db),
):
    """Get recorded flight track for an aircraft.

    Prefers the in-memory recorder (continuous server-side history), falling
    back to DB positions from the last hour.
    """
    from app.services.track_recorder import track_recorder
    rec = track_recorder.get_track(icao24)
    if len(rec) >= 2:
        return {
            "icao24": icao24,
            "callsign": None,
            "coordinates": [[p[0], p[1], p[2]] for p in rec],
            "start_time": datetime.fromtimestamp(rec[0][3], tz=timezone.utc).isoformat(),
            "end_time": datetime.fromtimestamp(rec[-1][3], tz=timezone.utc).isoformat(),
            "num_points": len(rec),
        }

    cutoff = datetime.now(timezone.utc) - timedelta(hours=1)

    stmt = (
        select(AircraftPosition)
        .where(
            AircraftPosition.icao24 == icao24,
            AircraftPosition.last_contact >= cutoff,
        )
        .order_by(AircraftPosition.last_contact.asc())
    )

    result = await db.execute(stmt)
    positions = result.scalars().all()

    if not positions:
        raise HTTPException(
            status_code=404,
            detail=f"No track data found for aircraft {icao24}",
        )

    coordinates: list[list[float]] = []
    for p in positions:
        if p.location is not None:
            try:
                point = to_shape(p.location)
                coordinates.append([point.x, point.y, p.altitude or 0])
            except Exception:
                pass

    return {
        "icao24": icao24,
        "callsign": positions[0].callsign if positions else None,
        "coordinates": coordinates,
        "start_time": positions[0].last_contact.isoformat() if positions and positions[0].last_contact else None,
        "end_time": positions[-1].last_contact.isoformat() if positions and positions[-1].last_contact else None,
        "num_points": len(coordinates),
    }
