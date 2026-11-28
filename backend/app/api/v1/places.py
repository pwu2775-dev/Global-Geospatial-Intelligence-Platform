"""Places search and geocoding API endpoints."""

from __future__ import annotations

import asyncio
import csv
import io
import json
import time
import math
from pathlib import Path

import httpx
from geoalchemy2.shape import to_shape
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.geo import (
    InfrastructureResponse,
    POIResponse,
    PlaceSearchResult,
    ReverseGeocodeResult,
)
from app.services.geo_service import GeoService
from app.services.nominatim import nominatim_client, ohm_nominatim_client
from app.services import geosearch
from app.paths import CACHE_DIR

router = APIRouter(prefix="/places", tags=["places"])

# 数据集磁盘缓存：NGA WPI / OurAirports 都是月/周级更新的准静态数据，且上游
# 在部分网络下间歇性不可达——成功构建后落盘，进程重启（含 uvicorn --reload）
# 直接读盘，不再依赖当次下载成功。
_CACHE_DIR = CACHE_DIR


def _disk_save(name: str, body: bytes) -> None:
    try:
        _CACHE_DIR.mkdir(parents=True, exist_ok=True)
        (_CACHE_DIR / name).write_bytes(body)
    except OSError:
        pass    # 磁盘不可写只影响下次冷启动，不阻塞当前请求


def _disk_load(name: str) -> bytes | None:
    try:
        return (_CACHE_DIR / name).read_bytes()
    except OSError:
        return None


async def _download_with_retry(url: str, attempts: int = 3) -> bytes:
    # 项目既定做法：外部拉取带重试。全部失败抛最后一次异常。
    last_exc: Exception | None = None
    for attempt in range(attempts):
        try:
            async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
                r = await client.get(url)
            r.raise_for_status()
            return r.content
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            if attempt < attempts - 1:
                await asyncio.sleep(1.5 * (attempt + 1))
    assert last_exc is not None
    raise last_exc

# ── OurAirports global dataset (~80k airports + runways) ─────────────────────
# Public-domain data, refreshed weekly. Built into a GeoJSON FeatureCollection once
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


_nav_cache: dict = {"ts": 0, "items": None, "retrieved_at": None, "stale": False}
_nav_lock = asyncio.Lock()


def _parse_navaids(text: str) -> list[dict]:
    items = []
    for row in csv.DictReader(io.StringIO(text)):
        lat, lon = _f(row.get("latitude_deg")), _f(row.get("longitude_deg"))
        if lat is None or lon is None or not math.isfinite(lat) or not math.isfinite(lon) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        frequency = _f(row.get("frequency_khz"))
        if frequency is not None and not math.isfinite(frequency):
            frequency = None
        magvar = _f(row.get("magnetic_variation_deg"))
        if magvar is not None and not math.isfinite(magvar):
            magvar = None

        def _norm_mag(v: str | None) -> str | None:
            # 磁差用 W/E 后缀（如 "18.282W"），上游把负号编码成 W 后缀，这里保留原样供展示
            return (v or "").strip() or None

        items.append({"id": row.get("id"), "ident": row.get("ident"), "name": row.get("name"),
                      "type": row.get("type"), "latitude": lat, "longitude": lon,
                      "country": row.get("iso_country"), "airport": row.get("associated_airport"),
                      "frequency_khz": frequency, "dme_channel": row.get("dme_channel") or None,
                      "elevation_ft": _f(row.get("elevation_ft")),
                      "magnetic_variation_deg": magvar,
                      "power": _norm_mag(row.get("power"))})
    return items


async def _ensure_navaids() -> dict:
    """确保导航设施缓存就绪，返回缓存 dict（含 items/retrieved_at/stale）。"""
    async with _nav_lock:
        if _nav_cache["items"] is None or time.time() - _nav_cache["ts"] > 86400:
            try:
                raw = await _download_with_retry(f"{_OURAIRPORTS}/navaids.csv")
                parsed = _parse_navaids(raw.decode("utf-8-sig"))
                if not parsed:
                    raise ValueError("导航设施数据格式异常")
                saved = {"items": parsed, "retrieved_at": time.time()}
                _disk_save("ourairports-navaids.json", json.dumps(saved).encode())
                _nav_cache.update(saved, ts=time.time(), stale=False)
            except (httpx.HTTPError, ValueError):
                disk = _disk_load("ourairports-navaids.json")
                if _nav_cache["items"] is None and disk:
                    # 磁盘缓存可能损坏（截断/形状不对）——回退分支里再抛就是裸 500
                    #（审查报告 3.3a），解析失败按无缓存处理，让上面的 502 兜底生效
                    try:
                        payload = json.loads(disk)
                    except (OSError, ValueError):
                        payload = None
                    if isinstance(payload, dict) and isinstance(payload.get("items"), list):
                        _nav_cache.update(payload)
                if _nav_cache["items"] is None:
                    raise HTTPException(502, "OurAirports 导航设施暂不可用") from None
                _nav_cache.update(ts=time.time() - 86400 + 300, stale=True)
        return _nav_cache


@router.get("/navaids")
async def navaids(q: str = Query("", max_length=100), country: str = Query("", max_length=2),
                  airport: str = Query("", max_length=8), limit: int = Query(50, ge=1, le=100),
                  offset: int = Query(0, ge=0, le=100000)):
    cache = await _ensure_navaids()
    query = q.strip().casefold()
    rows = [r for r in cache["items"]
            if (not country or r["country"] == country.upper())
            and (not airport or r["airport"] == airport.upper())
            and (not query or query in " ".join(str(r.get(k) or "") for k in ("ident", "name", "type", "airport")).casefold())]
    return {"items": rows[offset:offset+limit], "total": len(rows), "offset": offset,
            "retrieved_at": cache["retrieved_at"], "stale": cache["stale"],
            "source": "OurAirports · Public Domain", "note": "导航设施参考资料，频率单位 kHz；非运行状态或航行通告，不能用作实际导航。"}


@router.get("/navaids.geojson")
async def navaids_geojson():
    """全球航空导航设施（VOR/DME/NDB/TACAN 等）GeoJSON 图层数据，
    供前端 NavaidsLayer 作为 URL source 加载。约 1.1 万个地面导航台/信标。"""
    cache = await _ensure_navaids()
    features = []
    for r in cache["items"]:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [r["longitude"], r["latitude"]]},
            "properties": {
                "ident": r["ident"], "name": r["name"], "type": r["type"],
                "frequency_khz": r["frequency_khz"], "dme_channel": r.get("dme_channel"),
                "elevation_ft": r.get("elevation_ft"),
                "magnetic_variation_deg": r.get("magnetic_variation_deg"),
                "power": r.get("power"), "country": r["country"], "airport": r.get("airport"),
            },
        })
    return {"type": "FeatureCollection", "features": features,
            "meta": {"count": len(features), "source": "OurAirports · Public Domain",
                     "note": "导航参考数据，非运行状态或航行通告，不能用作实际导航。"}}


@router.get("/waypoints.geojson")
async def waypoints_geojson():
    """美国航路航点（FAA CIFP）GeoJSON 图层数据。

    数据需先在「本地数据 → 基础数据」下载 FAA CIFP 航点数据集（约 9 MB），
    下载后服务端解析 ARINC 424 FAACIFP18 生成约 3.2 万个航点。未下载时返回
    404 + 说明，绝不自动触发大文件下载，也不伪装成「0 航点」。
    """
    from app.services.local_data import local_file_or_none
    path = local_file_or_none("cifp-waypoints")
    if path is None:
        return JSONResponse(
            {"error": "waypoints not downloaded",
             "note": "未下载 FAA CIFP 航点数据集。请在「本地数据 → 基础数据」下载「美国航路航点（FAA CIFP）」。",
             "type": "FeatureCollection", "features": []},
            status_code=404,
        )
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return JSONResponse({"error": "waypoints data unreadable", "type": "FeatureCollection", "features": []},
                            status_code=502)
    return data


async def _build_airports() -> None:
    """Download + parse OurAirports CSV → cached GeoJSON + runway index."""
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            ar, rr = await asyncio.gather(
                client.get(f"{_OURAIRPORTS}/airports.csv"),
                client.get(f"{_OURAIRPORTS}/runways.csv"),
            )
        ar.raise_for_status()
        rr.raise_for_status()
    except (httpx.HTTPError, ValueError):
        # 上游失败：回退上次成功构建的磁盘缓存（若从未成功过/缓存损坏则仍抛错 → 502 标红）。
        # 回退分支里的 json.loads/取键异常没人接——必须在这里消化（审查报告 3.3a）
        disk = _disk_load("ourairports.json")
        payload = None
        if disk is not None:
            try:
                payload = json.loads(disk)
            except (OSError, ValueError):
                payload = None
        if not (isinstance(payload, dict) and isinstance(payload.get("major"), str)
                and isinstance(payload.get("full"), str) and isinstance(payload.get("runways"), dict)):
            raise
        _ap_cache["major"] = payload["major"].encode("utf-8")
        _ap_cache["full"] = payload["full"].encode("utf-8")
        _ap_cache["runways"] = payload["runways"]
        _ap_cache["runway_schema"] = payload.get("runway_schema", 1)
        _ap_cache["ts"] = time.time()
        return

    # runways indexed by airport ident
    from app.services.airport_runways import parse_runway
    runways: dict[str, list] = {}
    for row in csv.DictReader(io.StringIO(rr.text)):
        ap = row.get("airport_ident") or ""
        if not ap:
            continue
        runways.setdefault(ap, []).append(parse_runway(row))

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
    _ap_cache["runway_schema"] = 2
    _ap_cache["ts"] = time.time()
    try:
        _disk_save("ourairports.json", json.dumps({
            "major": json.loads(_ap_cache["major"]),
            "full": json.loads(_ap_cache["full"]),
            "runways": _ap_cache["runways"],
            "runway_schema": 2,
        }, separators=(",", ":")).encode("utf-8"))
    except (OSError, ValueError, TypeError, KeyError):
        pass    # 落盘失败不阻塞当前响应


async def _ensure_airports():
    if _ap_cache["full"] is None or time.time() - float(_ap_cache["ts"]) > _AP_TTL:
        async with _ap_lock:
            if _ap_cache["full"] is None or time.time() - float(_ap_cache["ts"]) > _AP_TTL:
                await _build_airports()


@router.get("/airports")
async def get_airports(tier: str = Query(default="full", pattern="^(major|full)$")):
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
    """Runway geometry: endpoints, true headings, elevations/thresholds in ft, surface and closure."""
    try:
        await _ensure_airports()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"airport data unavailable: {e}") from e
    runways = _ap_cache["runways"] or {}
    return {"ident": ident, "runways": runways.get(ident, []), "schema_version": _ap_cache.get("runway_schema", 1),
            "source": "OurAirports", "note": "缺失端点或真航向的跑道不能用于地面出发；旧缓存需要成功刷新后补齐几何。"}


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
    try:
        raw = await _download_with_retry(_WPI_URL)
    except (httpx.HTTPError, ValueError) as exc:
        cached = _disk_load("wpi-ports.geojson")
        if cached is None:
            raise RuntimeError(f"NGA WPI 下载失败（已重试3次）: {exc}") from exc
        # 磁盘缓存存的是构建后的 FeatureCollection，直接复用，无需再解析 CSV
        _port_cache["body"] = cached
        _port_cache["ts"] = time.time()
        return
    text = raw.decode("utf-8-sig", errors="replace")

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

    encoded = json.dumps({"type": "FeatureCollection", "features": feats},
                         separators=(",", ":")).encode("utf-8")
    _port_cache["body"] = encoded
    _port_cache["ts"] = time.time()
    _disk_save("wpi-ports.geojson", encoded)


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

    try:
        results = await nominatim_client.search(
            q, limit=limit, language=language, viewbox=box, bounded=bounded and box is not None
        )
    except Exception:  # noqa: BLE001
        # 服务层现在失败会抛出（供 geosearch 聚合层标 failed，审查 2.35）；
        # 本单源端点保持既有行为：失败返回空列表
        results = []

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
            is_disaster=bool(r.hazard_tags),
            hazard_tags=r.hazard_tags,
        )
        for r in results
    ]


@router.get("/search-historical", response_model=list[PlaceSearchResult])
async def search_historical(
    q: str = Query(min_length=1, description="历史地名，如 Constantinople、长安"),
    limit: int = Query(default=10, ge=1, le=30),
    language: str = Query(default="en", description="Accept-Language 链"),
    viewbox: str | None = Query(None, description="min_lon,min_lat,max_lon,max_lat"),
    bounded: bool = Query(False, description="硬限定到 viewbox"),
):
    """历史空间检索：查 OpenHistoricalMap 的 Nominatim。结果带有效期 period（start_date – end_date），
    前端据此把地图年份跳到该要素存在的年代。"""
    box: tuple[float, float, float, float] | None = None
    if viewbox:
        parts = viewbox.split(",")
        if len(parts) == 4:
            try:
                box = tuple(float(p) for p in parts)  # type: ignore[assignment]
            except ValueError:
                box = None
    try:
        results = await ohm_nominatim_client.search(
            q, limit=limit, language=language, viewbox=box, bounded=bounded and box is not None
        )
    except Exception:  # noqa: BLE001
        results = []  # 同 /search：单源端点失败保持返回空列表
    return [
        PlaceSearchResult(
            display_name=r.display_name, lat=r.lat, lon=r.lon,
            category=f"{r.category}/{r.type}" if r.category and r.type else None,
            place_type=r.type, importance=r.importance, bbox=r.bbox, period=r.period,
        )
        for r in results
    ]


@router.get("/search-all")
async def search_all(
    q: str = Query(min_length=1, description="地名或地址"),
    limit: int = Query(default=10, ge=1, le=30),
    language: str = Query(default="zh", description="Accept-Language 链，如 zh-CN,zh,en"),
    viewbox: str | None = Query(None, description="min_lon,min_lat,max_lon,max_lat"),
    bounded: bool = Query(False, description="硬限定到 viewbox"),
    sources: str | None = Query(
        None,
        description="逗号分隔的搜索源：nominatim,photon,geonames,opencage；缺省=全部已配置源",
    ),
):
    """多源地名聚合搜索：并发查 Nominatim / Photon / GeoNames / OpenCage，
    归一化去重后统一返回；每条结果带 source 标记，各源状态与诚实口径随响应返回。"""
    box: tuple[float, float, float, float] | None = None
    if viewbox:
        parts = viewbox.split(",")
        if len(parts) == 4:
            try:
                box = tuple(float(p) for p in parts)  # type: ignore[assignment]
            except ValueError:
                box = None
    wanted = tuple(s.strip() for s in (sources or "").split(",") if s.strip()) if sources else None
    return await geosearch.search_all(q, limit, language, box, bounded, wanted)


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
