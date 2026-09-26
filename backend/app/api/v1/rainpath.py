"""雨滴流向：DEM 最陡下降追踪 + 沿途河名/湖库/行政区。算法与限制见 app/services/rainpath.py。

  GET  /terrain/rain-path          一次性返回路径
  GET  /terrain/rain-path/stream   NDJSON 流：progress（阶段/步数/已流长度/当前高程/部分路径）→ result → progress… → context
  POST /terrain/rain-path/context  仅取沿途水体与行政区
"""

from __future__ import annotations

import asyncio
import json
import time
from collections import OrderedDict
from typing import Awaitable, Callable

import httpx
from fastapi import APIRouter, Body, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.api.v1._errors import client_error, upstream_error
from app.services import rainpath as rp
from app.services import rainpath_rivers as rv
from app.services.terrarium import TERRARIUM_URL, decode_terrarium

router = APIRouter(prefix="/terrain", tags=["terrain"])

_TILES: "OrderedDict[tuple[int,int,int], object]" = OrderedDict()  # (z,x,y) → ndarray | False
_TILE_CAP = 400
_CTX_CACHE: dict[str, tuple[float, dict]] = {}
CHUNK = 250
TIME_BUDGET_S = 25

Emit = Callable[[dict], None]


async def _get_tile(client: httpx.AsyncClient, z: int, x: int, y: int):
    key = (z, x, y)
    if key in _TILES:
        _TILES.move_to_end(key)
        return _TILES[key]
    n = 2 ** z
    if not (0 <= x < n and 0 <= y < n):
        val: object = False
    else:
        r = None
        for attempt in range(3):
            try:
                r = await client.get(TERRARIUM_URL.format(z=z, x=x, y=y))
                break
            except httpx.TransportError:
                if attempt == 2:
                    raise
                await asyncio.sleep(0.5)
        if r.status_code == 404:
            val = False
        else:
            r.raise_for_status()
            val = decode_terrarium(r.content)
    _TILES[key] = val
    while len(_TILES) > _TILE_CAP:
        _TILES.popitem(last=False)
    return val


COAST_RADIUS_M = 5000
_COAST_CACHE: dict[tuple[float, float], bool] = {}


async def _coast_near(lon: float, lat: float) -> bool | None:
    """终点 5 km 内是否有 OSM 海岸线（natural=coastline）。True/False；查询失败返回 None（未核实）。"""
    key = (round(lon, 2), round(lat, 2))
    if key in _COAST_CACHE:
        return _COAST_CACHE[key]
    q = f'[out:json][timeout:20];way["natural"="coastline"](around:{COAST_RADIUS_M},{lat:.5f},{lon:.5f});out ids 1;'
    try:
        data = await _overpass(q)
    except Exception:  # noqa: BLE001
        return None
    near = bool(data.get("elements"))
    _COAST_CACHE[key] = near
    return near


class TraceFailure(Exception):
    def __init__(self, message: str, client: bool = False):
        super().__init__(message)
        self.client = client


async def _run_trace(lon: float, lat: float, z: int, emit: Emit | None = None) -> dict:
    """追踪并返回结果 dict；emit 收到 progress 事件。失败抛 TraceFailure。"""
    t0 = time.time()
    px, py = rp.lonlat_to_pixel(lon, lat, z)
    tiles: dict = {}
    fetched = 0
    try:
        async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
            tx, ty = px // 256, py // 256
            tiles[(tx, ty)] = await _get_tile(client, z, tx, ty)
            if tiles[(tx, ty)] is False:
                raise TraceFailure("该位置没有 DEM 数据", client=True)
            start_e = float(tiles[(tx, ty)][py % 256, px % 256])
            st = rp.TraceState(path=[(px, py, start_e)])
            st.visited.add((px, py))
            if emit:
                emit({"type": "progress", "stage": "trace", "steps": 1, "tiles": len(tiles), "km": 0.0,
                      "elev": round(start_e, 1), "start_elev": round(start_e, 1)})
            while st.stop is None and fetched < 120 and time.time() - t0 < TIME_BUDGET_S:
                try:
                    rp.trace(tiles, z, st, chunk=CHUNK)
                except rp.NeedTile as need:
                    keys = [(need.key[0] + dx, need.key[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
                    keys = [k for k in keys if k not in tiles]
                    got = await asyncio.gather(*[_get_tile(client, z, k[0], k[1]) for k in keys])
                    for k, g in zip(keys, got):
                        tiles[k] = g
                    fetched += len(keys)
                if emit:
                    part = rp.summarize(st, z)
                    emit({"type": "progress", "stage": "trace", "steps": part["steps"], "tiles": len(tiles),
                          "km": part["length_km"], "elev": part["end_elev_m"], "start_elev": round(start_e, 1),
                          "coords": part["coords"]})
            if st.stop is None:
                st.stop = "max_steps"
            if st.stop == "sea":
                # DEM 的 ≤0 m 不等于海（三角洲/低地/DEM 噪声常有大片负值），用 OSM 海岸线核实
                if emit:
                    emit({"type": "progress", "stage": "trace", "steps": len(st.path), "tiles": len(tiles),
                          "km": rp.summarize(st, z)["length_km"], "elev": round(st.path[-1][2], 1),
                          "start_elev": round(start_e, 1), "text": "核实海岸线"})
                elon, elat = rp.pixel_to_lonlat(st.path[-1][0], st.path[-1][1], z)
                near = await _coast_near(elon, elat)
                st.stop = "sea" if near is True else "lowland" if near is False else "sea_unverified"
    except TraceFailure:
        raise
    except (httpx.HTTPError, ValueError) as exc:
        raise TraceFailure(f"DEM 瓦片获取失败: {exc!r}") from exc
    out = rp.summarize(st, z)
    out.update({
        "start": {"lon": lon, "lat": lat, "elev_m": round(start_e, 1)},
        "stop_text": rp.STOP_TEXT.get(st.stop, st.stop),
        "dem": {"source": "AWS Terrain Tiles (Mapzen Terrarium)", "zoom": z, "tiles": len(tiles)},
        "caveat": "DEM 自然地形推算，不含城区管网/水渠/大坝，仅作示意，不可用于排水或防洪判断",
    })
    return out


@router.get("/rain-path")
async def rain_path(lon: float = Query(..., ge=-180, le=180), lat: float = Query(..., ge=-85, le=85),
                    z: int = Query(12, ge=10, le=13)):
    """一滴雨落在 (lon,lat)，沿 DEM 最陡下降方向流到哪里。"""
    try:
        return await _run_trace(lon, lat, z)
    except TraceFailure as f:
        return client_error({"error": str(f)}) if f.client else upstream_error({"error": str(f)})


class CtxBody(BaseModel):
    coords: list[list[float]] = Field(..., min_length=2, max_length=1200)


_OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
             "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]


async def _overpass(query: str) -> dict:
    last: Exception | None = None
    for url in _OVERPASS:
        try:
            async with httpx.AsyncClient(timeout=45) as client:
                r = await client.post(url, data={"data": query}, headers={"User-Agent": "GGIP/1.0"})
                r.raise_for_status()
                return r.json()
        except (httpx.HTTPError, ValueError) as exc:
            last = exc
    raise last or httpx.HTTPError("Overpass 无可用镜像")


async def _admin_at(client: httpx.AsyncClient, lon: float, lat: float) -> str | None:
    r = await client.get("https://nominatim.openstreetmap.org/reverse",
                         params={"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 10, "accept-language": "zh"},
                         headers={"User-Agent": "GGIP/1.0 (rainpath)"})
    r.raise_for_status()
    a = (r.json() or {}).get("address") or {}
    seen: list[str] = []
    for k in ("country", "state", "county", "city", "municipality"):
        v = a.get(k)
        if v and v not in seen:
            seen.append(v)
    return " · ".join(seen) or None


async def _run_context(coords: list[list[float]], emit: Emit | None = None) -> dict:
    """沿途水体（命名河流/溪/运河 + 命名湖/水库/池塘）与行政区。"""
    n = len(coords)
    idx = sorted({round(i * (n - 1) / 59) for i in range(60)}) if n > 60 else list(range(n))
    samples = [[coords[i][0], coords[i][1]] for i in idx]
    key = f"{n}:{samples[0]}:{samples[-1]}"
    hit = _CTX_CACHE.get(key)
    if hit and time.time() - hit[0] < 3600:
        return hit[1]
    poly = ",".join(f"{s[1]:.5f},{s[0]:.5f}" for s in samples)
    q = ('[out:json][timeout:40];('
         f'way["waterway"~"^(river|stream|canal)$"]["name"](around:150,{poly});'
         f'way["natural"="water"]["name"](around:80,{poly});'
         ');out tags geom;')
    result: dict = {"rivers": [], "waters": [], "admin": [], "notes": []}
    ev = emit or (lambda _e: None)

    async def do_water() -> None:
        ev({"type": "progress", "stage": "rivers", "text": "查询沿途河流与湖库（OSM/Overpass）"})
        try:
            data = await _overpass(q)
            ways = [e for e in data.get("elements", []) if e.get("type") == "way"][:500]
            cum = [0.0]
            for a, b in zip(coords, coords[1:]):
                cum.append(cum[-1] + rv.haversine_km(a, b))

            def with_km(rows: list[dict]) -> list[dict]:
                for r in rows:
                    r["from_km"] = round(cum[idx[r["first_index"]]], 1)
                    r["to_km"] = round(cum[idx[r["last_index"]]], 1)
                    del r["first_index"], r["last_index"]
                return rows

            result["rivers"] = with_km(rv.match_rivers(samples, ways))
            result["waters"] = with_km(rv.match_waters(samples, ways))
        except Exception as exc:  # noqa: BLE001
            result["notes"].append(f"河名/湖库查询失败（Overpass）: {exc!r}")
        ev({"type": "progress", "stage": "rivers", "done": True})

    async def do_admin() -> None:
        pick = sorted({0, n - 1} | {round(i * (n - 1) / 4) for i in range(5)})
        try:
            admin: list[dict] = []
            async with httpx.AsyncClient(timeout=15) as client:
                for j, i in enumerate(pick):
                    ev({"type": "progress", "stage": "admin", "done_n": j, "total": len(pick),
                        "text": f"反查行政区 {j + 1}/{len(pick)}"})
                    name = await _admin_at(client, coords[i][0], coords[i][1])
                    if name and (not admin or admin[-1]["name"] != name):
                        admin.append({"name": name, "lon": coords[i][0], "lat": coords[i][1]})
                    await asyncio.sleep(1.0)  # Nominatim 使用政策：≤1 次/秒
            result["admin"] = admin
        except Exception as exc:  # noqa: BLE001
            result["notes"].append(f"行政区反查失败（Nominatim）: {exc!r}")
        ev({"type": "progress", "stage": "admin", "done": True, "done_n": len(pick), "total": len(pick)})

    await asyncio.gather(do_water(), do_admin())
    result["attribution"] = "河名/湖库 © OpenStreetMap contributors (ODbL)；行政区 Nominatim"
    result["caveat"] = "水体按 120 m（湖库 60 m）内最近的命名要素推断；OSM 覆盖不全时会缺失或误配；大型湖泊(多边形关系)未纳入"
    if result["rivers"] or result["waters"] or result["admin"]:
        _CTX_CACHE[key] = (time.time(), result)
    return result


@router.post("/rain-path/context")
async def rain_path_context(body: CtxBody = Body(...)):
    """沿途河名/湖库（OSM 命名水系）与行政区（Nominatim，最多 7 个采样点）。"""
    return await _run_context(body.coords)


def _line(obj: dict) -> bytes:
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


@router.get("/rain-path/stream")
async def rain_path_stream(lon: float = Query(..., ge=-180, le=180), lat: float = Query(..., ge=-85, le=85),
                           z: int = Query(12, ge=10, le=13)):
    """NDJSON 事件流：每行一个 JSON。type = progress | result | context | error。"""
    async def gen():
        q: asyncio.Queue = asyncio.Queue()
        emit = q.put_nowait

        async def pump(coro: Awaitable[dict], kind: str):
            """边跑任务边把队列里的进度事件吐出去，最后吐结果；结果以 (event, payload) 形式给出。"""
            task = asyncio.ensure_future(coro)
            while not task.done() or not q.empty():
                try:
                    yield ("event", await asyncio.wait_for(q.get(), timeout=0.2))
                except asyncio.TimeoutError:
                    continue
            yield ("done", {"type": kind, **task.result()})

        yield _line({"type": "progress", "stage": "dem", "text": "获取 DEM 高程瓦片"})
        result: dict | None = None
        try:
            async for tag, payload in pump(_run_trace(lon, lat, z, emit), "result"):
                yield _line(payload)
                if tag == "done":
                    result = payload
        except TraceFailure as f:
            yield _line({"type": "error", "error": str(f)})
            return
        except Exception as exc:  # noqa: BLE001
            yield _line({"type": "error", "error": f"追踪失败: {exc!r}"})
            return
        if result:
            try:
                async for _tag, payload in pump(_run_context(result["coords"], emit), "context"):
                    yield _line(payload)
            except Exception as exc:  # noqa: BLE001
                yield _line({"type": "context", "rivers": [], "waters": [], "admin": [],
                             "notes": [f"沿途水体/行政区获取失败: {exc!r}"]})

    return StreamingResponse(gen(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
