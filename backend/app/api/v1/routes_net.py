"""Route networks — global airline routes (OpenFlights) + major shipping lanes."""

from __future__ import annotations

import asyncio
import json
import math
import os
from pathlib import Path

import httpx
from fastapi import APIRouter
from app.api.v1._errors import client_error, upstream_error

router = APIRouter(prefix="/routes", tags=["routes"])

_DATA_DIR = Path(__file__).resolve().parents[2] / "data"
_AIR_CACHE = _DATA_DIR / "airline_routes.geojson"

_OF_AIRPORTS = "https://raw.githubusercontent.com/jpatokal/openflights/master/data/airports.dat"
_OF_ROUTES = "https://raw.githubusercontent.com/jpatokal/openflights/master/data/routes.dat"

_air_mem: dict | None = None
_air_lock = asyncio.Lock()


def _gc_points(lon1, lat1, lon2, lat2, n):
    """Great-circle slerp between two points → list of [lon,lat] (n+1 pts)."""
    p1, l1, p2, l2 = map(math.radians, (lat1, lon1, lat2, lon2))
    d = 2 * math.asin(math.sqrt(
        math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin((l2 - l1) / 2) ** 2))
    if d == 0:
        return [[lon1, lat1], [lon2, lat2]]
    out = []
    for i in range(n + 1):
        f = i / n
        A = math.sin((1 - f) * d) / math.sin(d)
        B = math.sin(f * d) / math.sin(d)
        x = A * math.cos(p1) * math.cos(l1) + B * math.cos(p2) * math.cos(l2)
        y = A * math.cos(p1) * math.sin(l1) + B * math.cos(p2) * math.sin(l2)
        z = A * math.sin(p1) + B * math.sin(p2)
        lat = math.atan2(z, math.sqrt(x * x + y * y))
        lon = math.atan2(y, x)
        out.append([math.degrees(lon), math.degrees(lat)])
    return out


def _split_antimeridian(pts):
    """Split a polyline into sub-paths wherever it crosses ±180° longitude."""
    segs, cur = [], [pts[0]]
    for i in range(1, len(pts)):
        if abs(pts[i][0] - pts[i - 1][0]) > 180:
            segs.append(cur)
            cur = [pts[i]]
        else:
            cur.append(pts[i])
    segs.append(cur)
    return [s for s in segs if len(s) >= 2]


async def _build_airline_routes() -> dict:
    """Download OpenFlights, build a GeoJSON of unique great-circle routes."""
    async with httpx.AsyncClient(timeout=40) as client:
        ap_txt = (await client.get(_OF_AIRPORTS)).text
        rt_txt = (await client.get(_OF_ROUTES)).text

    # IATA → (lon, lat)
    coords: dict[str, tuple[float, float]] = {}
    for line in ap_txt.splitlines():
        parts = line.split(",")
        if len(parts) < 8:
            continue
        iata = parts[4].strip('"')
        try:
            lat = float(parts[6]); lon = float(parts[7])
        except ValueError:
            continue
        if iata and iata != "\\N":
            coords[iata] = (lon, lat)

    seen: set[tuple[str, str]] = set()
    features: list[dict] = []
    for line in rt_txt.splitlines():
        parts = line.split(",")
        if len(parts) < 5:
            continue
        src, dst = parts[2], parts[4]
        if src not in coords or dst not in coords:
            continue
        key = (src, dst) if src < dst else (dst, src)
        if key in seen:
            continue
        seen.add(key)
        (lon1, lat1), (lon2, lat2) = coords[src], coords[dst]
        dist = math.hypot(lon2 - lon1, lat2 - lat1)
        n = max(2, min(16, int(dist / 6) + 2))
        pts = _gc_points(lon1, lat1, lon2, lat2, n)
        for seg in _split_antimeridian(pts):
            features.append({
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": seg},
                "properties": {"src": src, "dst": dst},
            })

    return {"type": "FeatureCollection", "features": features}


@router.get("/airline")
async def get_airline_routes():
    """Global airline route network as great-circle GeoJSON (cached to disk)."""
    global _air_mem
    if _air_mem is not None:
        return _air_mem
    async with _air_lock:
        if _air_mem is not None:
            return _air_mem
        # Disk cache
        if _AIR_CACHE.exists():
            try:
                _air_mem = json.loads(_AIR_CACHE.read_text(encoding="utf-8"))
                return _air_mem
            except Exception:
                pass
        try:
            data = await _build_airline_routes()
        except Exception as exc:  # noqa: BLE001
            return upstream_error({"type": "FeatureCollection", "features": [], "error": str(exc)})
        _air_mem = data
        try:
            os.makedirs(_DATA_DIR, exist_ok=True)
            _AIR_CACHE.write_text(json.dumps(data), encoding="utf-8")
        except Exception:
            pass
        return data


# ── 主要海运航线（人工整理的主干走廊，经主要海峡/运河）──────────────────────────
_SHIPPING_CORRIDORS: list[list[list[float]]] = [
    # 东亚 — 马六甲 — 苏伊士 — 欧洲（亚欧主干）
    [[121.5, 31.2], [114.2, 22.3], [110, 14], [104, 3], [100.3, 1.3], [95, 6], [80, 6],
     [68, 12], [56, 12.5], [43.5, 12.6], [33, 28], [32.3, 31.2], [25, 34], [14, 37], [5, 38], [-5.6, 36], [-9, 38], [2, 51]],
    # 跨太平洋（东亚 — 北美西岸）
    [[121.5, 31.2], [129, 35], [140, 35.5], [160, 40], [-170, 45], [-140, 47], [-122.4, 37.8]],
    # 跨大西洋（北美东岸 — 欧洲）
    [[-74, 40.6], [-60, 43], [-40, 47], [-20, 49], [-9, 51], [2, 51]],
    # 东亚 — 北美（经巴拿马运河 — 美东）
    [[121.5, 31.2], [140, 20], [-150, 10], [-110, 8], [-79.5, 9], [-79.9, 9.3], [-75, 12], [-74, 25], [-74, 40.6]],
    # 波斯湾 — 东亚（能源航线）
    [[50.6, 26], [56.3, 26.6], [60, 24], [68, 16], [80, 6], [95, 6], [100.3, 1.3], [104, 3], [114.2, 22.3], [121.5, 31.2]],
    # 欧洲 — 南美东岸
    [[-9, 38], [-20, 20], [-30, 0], [-38, -13], [-43, -23]],
    # 好望角航线（亚洲 — 欧洲备选，绕非洲）
    [[80, 6], [60, 0], [40, -20], [20, -35], [18.4, -34], [0, -33], [-9, 38]],
    # 澳洲 — 东亚
    [[151.2, -33.9], [145, -20], [130, -5], [120, 2], [114.2, 22.3], [121.5, 31.2]],
]


@router.get("/shipping")
async def get_shipping_lanes():
    """Major shipping corridors (principal lanes through key straits/canals)."""
    feats = [{
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": c},
        "properties": {},
    } for c in _SHIPPING_CORRIDORS]
    return {"type": "FeatureCollection", "features": feats}
