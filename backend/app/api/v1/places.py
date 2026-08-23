"""Places search and geocoding API endpoints."""

from __future__ import annotations

import asyncio
import csv
import io
import json
import time

import httpx
from geoalchemy2.shape import to_shape
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.geo import (
    InfrastructureResponse,
    POIResponse,
    PlaceSearchResult,
    ReverseGeocodeResult,
)
from app.services.geo_service import GeoService
from app.services.nominatim import nominatim_client

router = APIRouter(prefix="/places", tags=["places"])

# ── OurAirports global dataset (~80k airports + runways) ─────────────────────
# Free CC0 data, refreshed weekly. Built into a GeoJSON FeatureCollection once
# and cached in memory so the frontend can load it as a URL vector/GeoJSON
# source (parsed off the main thread by MapLibre's worker).
_OURAIRPORTS = "https://davidmegginson.github.io/ourairports-data"
_AP_TTL = 7 * 86400  # weekly refresh
_ap_lock = asyncio.Lock()
_ap_cache: dict[str, object] = {"ts": 0.0, "major": None, "full": None, "runways": None}

# 机场分级（缩放分层显示用）：大型 4 / 中型 3 / 小型 2 / 直升机·水上 1
_AP_RANK = {
    "large_airport": 4, "medium_airport": 3, "small_airport": 2,
    "heliport": 1, "seaplane_base": 1,
}


def _f(v: str):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


async def _build_airports() -> None:
    """Download + parse OurAirports CSV → cached GeoJSON + runway index."""
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        ar, rr = await asyncio.gather(
            client.get(f"{_OURAIRPORTS}/airports.csv"),
            client.get(f"{_OURAIRPORTS}/runways.csv"),
        )
    ar.raise_for_status()
    rr.raise_for_status()

    # runways indexed by airport ident
    runways: dict[str, list] = {}
    for row in csv.DictReader(io.StringIO(rr.text)):
        ap = row.get("airport_ident") or ""
        if not ap:
            continue
        runways.setdefault(ap, []).append({
            "le": row.get("le_ident") or "", "he": row.get("he_ident") or "",
            "length_ft": _f(row.get("length_ft")), "width_ft": _f(row.get("width_ft")),
            "surface": (row.get("surface") or "").strip() or None,
            "lighted": row.get("lighted") == "1", "closed": row.get("closed") == "1",
        })

    feats = []
    for row in csv.DictReader(io.StringIO(ar.text)):
        rank = _AP_RANK.get(row.get("type", ""))
        if rank is None:  # skip closed / balloonport
            continue
        lon, lat = _f(row.get("longitude_deg")), _f(row.get("latitude_deg"))
        if lon is None or lat is None:
            continue
        ident = row.get("ident") or ""
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": {
                "ident": ident,
                "name": row.get("name") or ident,
                "type": row.get("type"),
                "rank": rank,
                "iata": (row.get("iata_code") or "").strip() or None,
                "elev_ft": _f(row.get("elevation_ft")),
                "city": (row.get("municipality") or "").strip() or None,
                "country": (row.get("iso_country") or "").strip() or None,
                "sched": row.get("scheduled_service") == "yes",
                "nrwy": len(runways.get(ident, [])),
            },
        })

    # 分级预序列化缓存：major(大/中型,约5千座~1.3MB)秒开;full(全量~19MB)只在放大后加载
    def _dump(fs):
        return json.dumps({"type": "FeatureCollection", "features": fs},
                          separators=(",", ":")).encode("utf-8")
    major = [f for f in feats if f["properties"]["rank"] >= 3]
    _ap_cache["major"] = _dump(major)
    _ap_cache["full"] = _dump(feats)
    _ap_cache["runways"] = runways
    _ap_cache["ts"] = time.time()


async def _ensure_airports():
    if _ap_cache["full"] is None or time.time() - float(_ap_cache["ts"]) > _AP_TTL:
        async with _ap_lock:
            if _ap_cache["full"] is None or time.time() - float(_ap_cache["ts"]) > _AP_TTL:
                await _build_airports()


@router.get("/airports")
async def get_airports(tier: str = Query(default="full", regex="^(major|full)$")):
    """Airports worldwide as GeoJSON (OurAirports). `tier=major` → 仅大/中型(快);
    `tier=full` → 全量约7万座。含 `rank`(4大→1直升机/水上)与跑道数 `nrwy`。周缓存。"""
    try:
        await _ensure_airports()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"airport data unavailable: {e}") from e
    body = _ap_cache["major"] if tier == "major" else _ap_cache["full"]
    return Response(content=body, media_type="application/json",
                    headers={"Cache-Control": "public, max-age=86400"})


@router.get("/airports/{ident}/runways")
async def get_airport_runways(ident: str):
    """Runway details (designators, length/width ft, surface, lighting) for one airport."""
    try:
        await _ensure_airports()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"airport data unavailable: {e}") from e
    runways = _ap_cache["runways"] or {}
    return {"ident": ident, "runways": runways.get(ident, [])}


# ── NGA World Port Index (Pub 150, ~3800 ports) ──────────────────────────────
# Official US gov maritime dataset, public domain. Harbor size → rank for
# zoom-tiered display; rich attributes (depths, max vessel, shelter, type).
_WPI_URL = ("https://msi.nga.mil/api/publications/download"
            "?type=view&key=16920959/SFH00000/UpdatedPub150.csv")
_PORT_TTL = 30 * 86400  # monthly
_port_lock = asyncio.Lock()
_port_cache: dict[str, object] = {"ts": 0.0, "body": None}

# 港湾规模 → 分级（缩放分层显示用）：大 3 / 中 2 / 小 1 / 极小 0
_PORT_RANK = {"L": 3, "M": 2, "S": 1, "V": 0}


def _wpi_field(row: dict, name: str):
    """WPI codes Y/N and sizes as single letters; normalize a few useful ones."""
    v = (row.get(name) or "").strip()
    return v or None


async def _build_ports() -> None:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        r = await client.get(_WPI_URL)
    r.raise_for_status()
    text = r.content.decode("utf-8-sig", errors="replace")

    feats = []
    for row in csv.DictReader(io.StringIO(text)):
        lat, lon = _f(row.get("Latitude")), _f(row.get("Longitude"))
        if lat is None or lon is None:
            continue
        size = (row.get("Harbor Size") or "").strip()
        rank = _PORT_RANK.get(size[:1].upper(), 0) if size else 0
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": {
                "name": (row.get("Main Port Name") or "").strip() or "未命名港口",
                "alt": _wpi_field(row, "Alternate Port Name"),
                "locode": _wpi_field(row, "UN/LOCODE"),
                "country": _wpi_field(row, "Country Code"),
                "region": _wpi_field(row, "Region Name"),
                "water": _wpi_field(row, "World Water Body"),
                "size": size or None, "rank": rank,
                "htype": _wpi_field(row, "Harbor Type"),
                "use": _wpi_field(row, "Harbor Use"),
                "shelter": _wpi_field(row, "Shelter Afforded"),
                "chdep": _f(row.get("Channel Depth (m)")),
                "andep": _f(row.get("Anchorage Depth (m)")),
                "cargodep": _f(row.get("Cargo Pier Depth (m)")),
                "oildep": _f(row.get("Oil Terminal Depth (m)")),
                "maxlen": _f(row.get("Maximum Vessel Length (m)")),
                "maxdraft": _f(row.get("Maximum Vessel Draft (m)")),
            },
        })

    _port_cache["body"] = json.dumps({"type": "FeatureCollection", "features": feats},
                                     separators=(",", ":")).encode("utf-8")
    _port_cache["ts"] = time.time()


async def _ensure_ports():
    if _port_cache["body"] is None or time.time() - float(_port_cache["ts"]) > _PORT_TTL:
        async with _port_lock:
            if _port_cache["body"] is None or time.time() - float(_port_cache["ts"]) > _PORT_TTL:
                await _build_ports()


@router.get("/ports")
async def get_ports():
    """All world ports as a GeoJSON FeatureCollection (NGA World Port Index, Pub 150).

    `rank` (3 large → 0 very small) drives zoom-tiered display; properties carry
    depths, max-vessel limits, harbor type/use/shelter. Cached monthly."""
    try:
        await _ensure_ports()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"port data unavailable: {e}") from e
    return Response(content=_port_cache["body"], media_type="application/json",
                    headers={"Cache-Control": "public, max-age=86400"})


def _location_xy(location) -> tuple[float, float]:
    """Safely extract (longitude, latitude) from a geoalchemy2 geometry."""
    if location is None:
        return 0.0, 0.0
    try:
        point = to_shape(location)
        return point.x, point.y
    except Exception:
        return 0.0, 0.0


@router.get("/search", response_model=list[PlaceSearchResult])
async def search_places(
    q: str = Query(min_length=1, description="Place name or address to search for"),
    limit: int = Query(default=10, ge=1, le=50),
    language: str = Query(
        default="en", description="Accept-Language chain, e.g. 'zh-CN,zh,en'"
    ),
    viewbox: str | None = Query(
        default=None,
        description="min_lon,min_lat,max_lon,max_lat — biases or (with bounded=1) restricts results to this area",
    ),
    bounded: bool = Query(
        default=False, description="Hard-restrict to viewbox (仅当前视图检索) instead of just biasing ranking"
    ),
):
    """Search for a place by name using Nominatim geocoding."""
    box: tuple[float, float, float, float] | None = None
    if viewbox:
        parts = viewbox.split(",")
        if len(parts) == 4:
            try:
                box = tuple(float(p) for p in parts)  # type: ignore[assignment]
            except ValueError:
                box = None

    results = await nominatim_client.search(
        q, limit=limit, language=language, viewbox=box, bounded=bounded and box is not None
    )

    if not results:
        return []

    return [
        PlaceSearchResult(
            display_name=r.display_name,
            lat=r.lat,
            lon=r.lon,
            category=f"{r.category}/{r.type}" if r.category and r.type else None,
            place_type=r.type,
            importance=r.importance,
            bbox=r.bbox,
        )
        for r in results
    ]


@router.get("/reverse", response_model=ReverseGeocodeResult)
async def reverse_geocode(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    language: str = Query(default="en"),
):
    """Reverse geocode: get address from coordinates."""
    result = await nominatim_client.reverse(lat, lon, language=language)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="No address found for these coordinates",
        )

    return ReverseGeocodeResult(
        display_name=result.display_name,
        address=result.address,
        lat=result.lat,
        lon=result.lon,
    )


@router.get("/pois", response_model=list[POIResponse])
async def get_nearby_pois(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius: float = Query(default=10000, ge=100, le=100000),
    category: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
):
    """Get points of interest near a location."""
    service = GeoService(db)
    pois = await service.get_pois_near_point(
        lat=lat, lon=lon, radius_meters=radius, category=category, limit=limit
    )

    return [
        POIResponse(
            id=p.id,
            name=p.name,
            longitude=_location_xy(p.location)[0],
            latitude=_location_xy(p.location)[1],
            category=p.category,
            subcategory=p.subcategory,
            tags=p.tags or {},
            source=p.source,
        )
        for p in pois
    ]


@router.get("/infrastructure/all", response_model=list[InfrastructureResponse])
async def get_all_infrastructure(
    facility_type: str | None = Query(default=None),
    limit: int = Query(default=500, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
):
    """Return all seeded infrastructure facilities (no distance filter)."""
    from sqlalchemy import select
    from app.models.geo import Infrastructure

    stmt = select(Infrastructure)
    if facility_type:
        stmt = stmt.where(Infrastructure.facility_type == facility_type)
    stmt = stmt.limit(limit)
    result = await db.execute(stmt)
    facilities = list(result.scalars().all())

    return [
        InfrastructureResponse(
            id=f.id,
            name=f.name,
            longitude=_location_xy(f.location)[0],
            latitude=_location_xy(f.location)[1],
            facility_type=f.facility_type,
            subtype=f.subtype,
            tags=f.tags or {},
        )
        for f in facilities
    ]


@router.get("/infrastructure", response_model=list[InfrastructureResponse])
async def get_nearby_infrastructure(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius: float = Query(default=50000, ge=100, le=20000000),
    facility_type: str | None = Query(
        default=None,
        description="Filter by facility type (airport, port, power_plant, etc.)",
    ),
    limit: int = Query(default=50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    """Get infrastructure facilities near a location."""
    service = GeoService(db)
    facilities = await service.get_infrastructure_near_point(
        lat=lat,
        lon=lon,
        radius_meters=radius,
        facility_type=facility_type,
        limit=limit,
    )

    return [
        InfrastructureResponse(
            id=f.id,
            name=f.name,
            longitude=_location_xy(f.location)[0],
            latitude=_location_xy(f.location)[1],
            facility_type=f.facility_type,
            subtype=f.subtype,
            tags=f.tags or {},
        )
        for f in facilities
    ]
