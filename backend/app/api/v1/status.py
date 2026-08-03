"""Service status — live latency/health of external data sources used by the app."""

from __future__ import annotations

import asyncio
import time

import httpx
from fastapi import APIRouter

from app.config import settings
from app.services.aisstream import ais_service

router = APIRouter(prefix="/status", tags=["status"])

_cache: dict[str, tuple[float, object]] = {}
_TTL = 20

# (name, category, url, method)
def _services() -> list[tuple[str, str, str, str]]:
    svc = [
        ("Open-Meteo 气象", "weather", "https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&current=temperature_2m", "GET"),
        ("RainViewer 雷达", "weather", "https://api.rainviewer.com/public/weather-maps.json", "GET"),
        ("GDACS 灾害/台风", "hazard", "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP", "GET"),
        ("USGS 地震", "geo", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_day.geojson", "GET"),
        ("Smithsonian 火山", "geo", "https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application/json&count=1", "GET"),
        ("adsb.lol 军机", "military", "https://api.adsb.lol/v2/mil", "GET"),
        ("OpenSky 航班", "aircraft", "https://opensky-network.org/api/states/all?lamin=0&lamax=1&lomin=0&lomax=1", "GET"),
        ("TeleGeography 海缆", "infra", "https://www.submarinecablemap.com/api/v3/cable/cable-geo.json", "HEAD"),
        ("NASA GIBS 卫星", "imagery", "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml", "HEAD"),
        ("Nominatim 搜索", "search", "https://nominatim.openstreetmap.org/search?q=test&format=json&limit=1", "GET"),
        ("CARTO 底图", "basemap", "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json", "GET"),
    ]
    if settings.maptiler_api_key:
        svc.append(("MapTiler 地形/影像", "basemap", f"https://api.maptiler.com/maps/hybrid/style.json?key={settings.maptiler_api_key}", "GET"))
    return svc


async def _probe(client: httpx.AsyncClient, name: str, cat: str, url: str, method: str) -> dict:
    t0 = time.perf_counter()
    try:
        async with client.stream(method, url, headers={"User-Agent": "GGIP/1.0"}) as r:
            ms = round((time.perf_counter() - t0) * 1000)
            ok = r.status_code < 400
            status = "up" if ok else "down"
            if ok and ms > 1500:
                status = "slow"
            return {"name": name, "category": cat, "status": status, "http": r.status_code, "latency_ms": ms}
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
        results = await asyncio.gather(*[_probe(client, *s) for s in _services()])

    # 内部服务
    internal = [
        {"name": "AIS 数据流 (AISStream)", "category": "internal",
         "status": "up" if ais_service.connected else "down", "http": None, "latency_ms": None},
    ]

    payload = {
        "services": list(results) + internal,
        "summary": {
            "up": sum(1 for r in list(results) + internal if r["status"] == "up"),
            "slow": sum(1 for r in results if r["status"] == "slow"),
            "down": sum(1 for r in list(results) + internal if r["status"] == "down"),
            "total": len(results) + len(internal),
        },
        "checked_at": now,
    }
    _cache["s"] = (now, payload)
    return payload
