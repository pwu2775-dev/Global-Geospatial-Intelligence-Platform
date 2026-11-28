"""雨滴流向：DEM 最陡下降追踪 + 沿途河名/湖库/行政区。算法与限制见 app/services/rainpath.py。

  GET  /terrain/rain-path          一次性返回路径
  GET  /terrain/rain-path/stream   NDJSON 流：progress（阶段/步数/已流长度/当前高程/部分路径）→ result → progress… → context
  POST /terrain/rain-path/context  仅取沿途水体与行政区
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import math
from dataclasses import replace
import time
from collections import OrderedDict
from collections.abc import AsyncGenerator, Callable
from contextlib import aclosing

import httpx
from anyio import CancelScope
from fastapi import APIRouter, Body, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from starlette.types import Send

from app.api.v1._errors import client_error, upstream_error
from app.services import rainpath as rp
from app.services import rainpath_river as rr
from app.services import rainpath_rivers as rv
from app.services import dem_source
from app.services.dem_source import DemSource
from app.services.terrarium import decode_terrarium

router = APIRouter(prefix="/terrain", tags=["terrain"])

_TILES: "OrderedDict[tuple[str,int,int,int], object]" = OrderedDict()  # (源, z,x,y) → ndarray | False
_TILE_CAP = 400
_CTX_CACHE: "OrderedDict[tuple[bool, bytes], tuple[float, dict, float]]" = OrderedDict()  # (ts, 值, TTL)
_CTX_CAP = 128
_CTX_TTL_OK = 3600        # 完整成功结果缓存 1 小时
_CTX_TTL_FAILED = 60      # 含失败 notes 的部分结果只缓存 1 分钟，上游恢复后尽快重算
                          #（审查报告 3.6）
CHUNK = 250
TIME_BUDGET_S = 25

Emit = Callable[[dict], None]


async def _pick_source(prefer: str, lon: float, lat: float) -> DemSource:
    """高程源：有 Mapterhorn 高精度覆盖就用它，否则 AWS Terrarium（探测失败一律退回 AWS）。"""
    if prefer == "aws":
        return dem_source.AWS
    async with httpx.AsyncClient(headers={"User-Agent": "GGIP/1.0"}) as client:
        return await dem_source.pick_source(client, lon, lat, prefer)


async def _get_tile(client: httpx.AsyncClient, z: int, x: int, y: int, src: DemSource | None = None):
    src = src or dem_source.AWS
    key = (src.name, z, x, y)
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
                r = await client.get(src.url.format(z=z, x=x, y=y))
                break
            except httpx.TransportError:
                if attempt == 2:
                    raise
                await asyncio.sleep(0.5)
        if r.status_code == 404:
            val = False
        else:
            r.raise_for_status()
            val = decode_terrarium(r.content, src.tile_size)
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


# ── 河网（OSM）接续参数 ──
COAST_STOP_M = 300.0          # 河道点距 OSM 海岸线 ≤300 m 即视为已到河口
NET_SNAP_START_M = 150.0     # 落点离河多近就直接当作落在河里
NET_SNAP_DEM_M = 80.0        # DEM 下坡途中碰到河（≤80 m）就吸附上去
NET_RESCUE_M = 500.0         # DEM 在低地走不下去时，向 500 m 内的河抢救吸附
LOWLAND_M = 20.0             # ≤20 m 的洼地/平地不做鞍点穿越（交给河网）
MAX_SWITCH = 10              # DEM ↔ 河道 最多切换次数
TOTAL_BUDGET_S = 150
_NET_MAX_CELLS = 80


async def _load_cell(net: rr.RiverNet, cell: tuple[int, int]) -> None:
    """按 0.25° 格子从 Overpass 取该格所有 river/stream/canal/tidal_channel（含几何与节点号）。"""
    s, w, n, e = rr.cell_bbox(cell)
    q = ('[out:json][timeout:60];('
         f'way["waterway"~"^(river|stream|canal|tidal_channel)$"]({s},{w},{n},{e});'
         f'way["natural"="coastline"]({s},{w},{n},{e});'
         ');out geom;')
    data = await _overpass(q)
    if len(net.loaded) > _NET_MAX_CELLS:  # 简单的内存上限：超了就整体重置
        net.__init__()
    net.add_ways(data.get("elements", []), cell)


def _elev_at(tiles: dict, z: int, lon: float, lat: float) -> float | None:
    ts = tiles.get("ts", 256)
    px, py = rp.lonlat_to_pixel(lon, lat, z, ts)
    t = tiles.get((px // ts, py // ts))
    if t is None or t is False:
        return None
    return float(t[py % ts, px % ts])


def _decimate(pts: list, limit: int) -> list:
    if len(pts) <= limit:
        return pts
    step = max(1, len(pts) // limit)
    out = pts[::step]
    if out[-1] is not pts[-1]:
        out.append(pts[-1])
    return out


async def _trace_with(src: DemSource, lon: float, lat: float, emit: Emit | None = None, extra_notes: list[str] | None = None) -> dict:
    """DEM 下坡 + OSM 河网接续的混合追踪。返回结果 dict；emit 收到 progress 事件。失败抛 TraceFailure。"""
    t0 = time.time()
    z, ts = src.zoom, src.tile_size
    notes: list[str] = list(extra_notes or [])
    net_ok = True
    # 每次追踪独立 RiverNet（审查报告 2.3）：模块级共享网在并发请求下会被
    # _load_cell 的内存上限复位原地清空，另一个请求的 walker 正走在网上会
    # KeyError 裸 500 + 反复 NeedCell 打出 Overpass 请求风暴。数据按格子加载，
    # 共享收益有限，隔离换正确性。
    net = rr.RiverNet()
    tiles: dict = {"ts": ts}       # "ts" 记录瓦片边长，rainpath._elev 据此换算（AWS 256 / Mapterhorn 512）
    fetched = 0
    segs: list[dict] = []        # {"mode": "dem"|"river", "pts": [(lon,lat)], "elev": [..]|None, "names": [..], "pits": n, "steps": n}
    visited_ways: set[int] = set()
    frac_max = 0.0

    def partial_coords(extra: list | None = None) -> list:
        pts = [(x, y, e) for s in segs for (x, y), e in zip(s["pts"], s["elev"] or [0.0] * len(s["pts"]))]
        if extra:
            pts += [(x, y, 0.0) for x, y in extra]
        return [[round(x, 6), round(y, 6), round(e, 1)] for x, y, e in _decimate(pts, 500)]

    def progress(km: float, elev: float | None, start_e: float, steps: int, frac: float, text: str, extra: list | None = None):
        nonlocal frac_max
        if not emit:
            return
        frac_max = max(frac_max, min(0.98, frac))
        emit({"type": "progress", "stage": "trace", "steps": steps, "tiles": len(tiles) - 1, "km": round(km, 2),
              "elev": None if elev is None else round(elev, 1), "start_elev": round(start_e, 1),
              "frac": round(frac_max, 3), "text": text, "coords": partial_coords(extra)})

    async def with_net(fn, on_load=None):
        """在河网上执行 fn；缺格子就去 Overpass 取来再重试。返回 (ok, 值)。取数失败后整次请求不再用河网。"""
        nonlocal net_ok
        if not net_ok:
            return False, None
        for _ in range(60):
            try:
                return True, fn()
            except rr.NeedCell as nc:
                try:
                    await _load_cell(net, nc.cell)
                except Exception as exc:  # noqa: BLE001
                    net_ok = False
                    notes.append(f"OSM 河网获取失败（{exc!r}），已退回纯 DEM 追踪")
                    return False, None
                if on_load:
                    on_load()
        net_ok = False
        return False, None

    def total_km() -> float:
        km = 0.0
        for s in segs:
            for a, b in zip(s["pts"], s["pts"][1:]):
                km += rv.haversine_km(a, b)
        return km

    try:
        async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as client:
            async def need_tile(key):
                nonlocal fetched
                keys = [(key[0] + dx, key[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
                keys = [k for k in keys if k not in tiles]
                got = await asyncio.gather(*[_get_tile(client, z, k[0], k[1], src) for k in keys])
                for k, g in zip(keys, got):
                    tiles[k] = g
                fetched += len(keys)

            px, py = rp.lonlat_to_pixel(lon, lat, z, ts)
            tx, ty = px // ts, py // ts
            tiles[(tx, ty)] = await _get_tile(client, z, tx, ty, src)
            if tiles[(tx, ty)] is False:
                raise TraceFailure("该位置没有 DEM 数据", client=True)
            start_e = float(tiles[(tx, ty)][py % ts, px % ts])
            progress(0.0, start_e, start_e, 1, 0.02, "确定落点", None)

            cur = (lon, lat)
            mode = "dem"
            snap: rr.Snap | None = None
            ok, snap = await with_net(lambda: net.snap(lon, lat, NET_SNAP_START_M))
            if snap is not None:
                mode = "river"
            final_stop: str | None = None
            switches = 0
            steps_total = 0

            while final_stop is None:
                if time.time() - t0 > TOTAL_BUDGET_S or fetched >= src.max_tile_fetch:
                    final_stop = "timeout"
                    break
                switches += 1
                if switches > MAX_SWITCH:
                    final_stop = "loop"
                    break

                if mode == "river":
                    walker = rr.RiverWalker(net, snap, visited=set(visited_ways), coast_m=COAST_STOP_M)
                    walker.visited.add(snap.way_id)

                    def river_progress(w=walker):
                        km = total_km()
                        for a, b in zip(w.coords, w.coords[1:]):
                            km += rv.haversine_km(a, b)
                        name = w.steps[-1]["name"] if w.steps else None
                        progress(km, None, start_e, steps_total + len(w.coords), 1 - math.exp(-km / 80.0),
                                 f"沿河道追踪{('（' + name + '）') if name else ''}", w.coords)

                    ok, _ = await with_net(walker.run, on_load=river_progress)
                    river_progress()
                    if not ok:
                        # 河网中途取不到数据：保留已走的河段，之后按 DEM 接着走
                        walker.status = "end"
                    pts = list(walker.coords)
                    segs.append({"mode": "river", "pts": pts, "elev": None,
                                 "names": [s["name"] for s in walker.steps if s["name"]], "pits": 0, "steps": len(pts)})
                    steps_total += len(pts)
                    visited_ways |= walker.visited
                    cur = pts[-1]
                    if walker.status == "max_km":
                        final_stop = "max_steps"
                        break
                    if walker.status == "coast":
                        final_stop = "sea"   # 河道走到了 OSM 海岸线 ≤300 m 处：河口，不再往下
                        break
                    progress(total_km(), None, start_e, steps_total, 0.9, "核实海岸线")
                    near = await _coast_near(cur[0], cur[1])
                    if near is True:
                        final_stop = "sea"
                        break
                    mode = "dem"
                    continue

                # ── DEM 模式：从 cur 起顺地形下坡；每 20 步看一眼是否碰到河 ──
                px, py = rp.lonlat_to_pixel(cur[0], cur[1], z, ts)
                key = (px // ts, py // ts)
                if key not in tiles:
                    await need_tile(key)
                if tiles.get(key) is False:
                    final_stop = "no_data"
                    break
                e0 = float(tiles[key][py % ts, px % ts])
                st = rp.TraceState(path=[(px, py, e0)], ts=ts)
                st.visited.add((px, py))
                snapped = False
                n_emit = 0
                while st.stop is None and not snapped:
                    if time.time() - t0 > TOTAL_BUDGET_S or fetched >= src.max_tile_fetch:
                        st.stop = "max_steps"
                        break
                    try:
                        # D8 追踪 + 洼地鞍点 Dijkstra 是纯 CPU 循环（富士山 176 处洼地实测会把事件循环占到
                        # 单次请求延迟 ~0.8 s），放到线程里跑，别拖垮同进程的其他接口（如「本地数据」列表）
                        await asyncio.to_thread(rp.trace, tiles, z, st, chunk=20, lowland_m=LOWLAND_M)
                    except rp.NeedTile as need:
                        await need_tile(need.key)
                        continue
                    if st.stop is None and net_ok:
                        h = st.path[-1]
                        hlon, hlat = rp.pixel_to_lonlat(h[0] + 0.5, h[1] + 0.5, z, ts)
                        ok, sn = await with_net(lambda: net.snap(hlon, hlat, NET_SNAP_DEM_M, exclude=visited_ways))
                        if sn is not None:
                            snap, snapped = sn, True
                    n_emit += 1
                    if n_emit % 12 == 0 or st.stop is not None or snapped:
                        s_ = rp.summarize(st, z)
                        head = st.path[-1]
                        f = (start_e - head[2]) / start_e if start_e > 5 else steps_total / 3000
                        progress(total_km() + s_["length_km"], head[2], start_e, steps_total + s_["steps"], f,
                                 "沿地形追踪雨滴", [(c[0], c[1]) for c in s_["coords"]])
                part = rp.summarize(st, z)
                pts = [(c[0], c[1]) for c in part["coords"]]
                segs.append({"mode": "dem", "pts": pts, "elev": [c[2] for c in part["coords"]], "names": [],
                             "pits": st.pits, "steps": part["steps"]})
                steps_total += part["steps"]
                cur = pts[-1]
                if snapped:
                    mode = "river"
                    continue
                stop = st.stop
                if stop == "sea":
                    progress(total_km(), st.path[-1][2], start_e, steps_total, 0.97, "核实海岸线")
                    near = await _coast_near(cur[0], cur[1])
                    if near is True:
                        final_stop = "sea"
                        break
                    stop = "lowland" if near is False else "sea_unverified"
                if stop in ("lowland", "lowland_flat", "sink", "loop", "sea_unverified") and net_ok:
                    ok, sn = await with_net(lambda: net.snap(cur[0], cur[1], NET_RESCUE_M, exclude=visited_ways))
                    if sn is not None:
                        snap, mode = sn, "river"
                        segs.append({"mode": "dem", "pts": [cur, (sn.lon, sn.lat)], "elev": None, "names": [], "pits": 0, "steps": 2})
                        continue
                final_stop = stop
                break

            # ── 给河道段补高程（DEM 采样；河道单调化：水不会往高处流，取沿程累计最小值消除 DEM 噪声）──
            need_keys: set = set()
            for s in segs:
                if s["mode"] == "river" or s["elev"] is None:
                    for x, y in s["pts"]:
                        px_, py_ = rp.lonlat_to_pixel(x, y, z, ts)
                        need_keys.add((px_ // ts, py_ // ts))
            progress(total_km(), None, start_e, steps_total, 0.95, "读取沿程高程")
            missing = [k for k in need_keys if k not in tiles][:200]
            for i in range(0, len(missing), 20):
                got = await asyncio.gather(*[_get_tile(client, z, k[0], k[1], src) for k in missing[i:i + 20]])
                for k, g in zip(missing[i:i + 20], got):
                    tiles[k] = g
    except TraceFailure:
        raise
    except (httpx.HTTPError, ValueError) as exc:
        raise TraceFailure(f"DEM 瓦片获取失败: {exc!r}") from exc

    # ── 组装结果 ──
    coords: list[list[float]] = []
    seg_out: list[dict] = []
    last_e = start_e
    pits = 0
    steps = 0
    for s in segs:
        pts = s["pts"]
        elev = s["elev"]
        if elev is None:
            elev = []
            for x, y in pts:
                v = _elev_at(tiles, z, x, y)
                elev.append(last_e if v is None else v)
            if s["mode"] == "river":
                run = min(last_e, elev[0]) if elev else last_e
                mono = []
                for v in elev:
                    run = min(run, v)
                    mono.append(run)
                elev = mono
        idx = _decimate(list(range(len(pts))), 400)
        start_i = max(0, len(coords) - 1)
        for i in idx:
            c = [round(pts[i][0], 6), round(pts[i][1], 6), round(elev[i], 1)]
            if coords and coords[-1][0] == c[0] and coords[-1][1] == c[1]:
                continue
            coords.append(c)
        if len(coords) - 1 > start_i:
            seg_out.append({"mode": s["mode"], "start": start_i, "end": len(coords) - 1,
                            "names": list(dict.fromkeys(s["names"]))})
        if coords:
            last_e = coords[-1][2]
        pits += s["pits"]
        steps += s["steps"]
    if len(coords) < 2:
        raise TraceFailure("没能追踪出有效路径（落点附近 DEM 无下降方向）", client=True)
    length_km = sum(rv.haversine_km(a, b) for a, b in zip(coords, coords[1:]))
    river_km = sum(sum(rv.haversine_km(coords[i], coords[i + 1]) for i in range(s["start"], s["end"])) for s in seg_out if s["mode"] == "river")
    out = {
        "coords": coords, "segments": seg_out,
        "length_km": round(length_km, 2), "river_km": round(river_km, 2), "dem_km": round(length_km - river_km, 2),
        "start_elev_m": round(coords[0][2], 1), "end_elev_m": round(coords[-1][2], 1),
        "drop_m": round(coords[0][2] - coords[-1][2], 1), "steps": steps, "pits_crossed": pits,
        "stop": final_stop, "stop_text": rp.STOP_TEXT.get(final_stop, final_stop),
        "start": {"lon": lon, "lat": lat, "elev_m": round(start_e, 1)},
        "dem": {"source": src.label, "name": src.name, "zoom": z, "tile_size": ts, "tiles": len(tiles) - 1},
        "river_source": "OpenStreetMap waterway（按 OSM 约定沿下游方向绘制）" if river_km > 0 else None,
        "notes": notes + (["河道段高程取自 DEM 采样，并沿程取累计最小值（水不会往高处流）以消除平原河面的 DEM 噪声，剖面只反映大致落差"] if river_km > 0 else []),
        "caveat": "DEM 自然地形 + OSM 河道推算，不含城区管网/水闸/大坝，仅作示意，不可用于排水或防洪判断",
    }
    return out


async def _run_trace(lon: float, lat: float, z: int | None = None, emit: Emit | None = None, prefer: str = "auto") -> dict:
    """选高程源并追踪：有 Mapterhorn 高精度覆盖就先用它；它失败或走到覆盖边缘（no_data）就退回 AWS 重算并注明。
    显式给了 z（旧参数）则按 AWS 该缩放级别算。"""
    if z is not None:
        return await _trace_with(replace(dem_source.AWS, zoom=z), lon, lat, emit)
    src = await _pick_source(prefer, lon, lat)
    if src.name == "aws":
        return await _trace_with(src, lon, lat, emit)
    try:
        res = await _trace_with(src, lon, lat, emit)
        if res.get("stop") != "no_data":
            return res
        why = "追踪途中走出了高精度覆盖范围"
    except TraceFailure as exc:
        why = f"高精度 DEM 取数失败（{exc}）"
    note = f"{why}，已退回 AWS Terrarium（约 30 m）重新计算"
    if emit:
        emit({"type": "progress", "stage": "dem", "text": "高精度 DEM 不可用，退回 AWS Terrarium"})
    return await _trace_with(dem_source.AWS, lon, lat, emit, [note])


@router.get("/rain-path")
async def rain_path(lon: float = Query(..., ge=-180, le=180), lat: float = Query(..., ge=-85, le=85),
                    z: int | None = Query(None, ge=10, le=13, description="指定则强制用 AWS 该缩放级别（旧参数）"),
                    dem: str = Query("auto", pattern="^(auto|aws)$", description="auto=有 Mapterhorn 高精度覆盖就用它；aws=强制 AWS")):
    """一滴雨落在 (lon,lat)，沿 DEM 最陡下降方向流到哪里。"""
    try:
        return await _run_trace(lon, lat, z, prefer=dem)
    except TraceFailure as f:
        return client_error({"error": str(f)}) if f.client else upstream_error({"error": str(f)})


class CtxBody(BaseModel):
    coords: list[list[float]] = Field(..., min_length=2, max_length=1200)
    sea: bool = False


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


async def _hydrology(coords: list[list[float]], cum: list[float], sea: bool) -> dict:
    """沿途水文特征：GloFAS 河流流量（Open-Meteo Flood API，最近的河网格点，约 5 km）与入海口海表温度（Open-Meteo Marine）。
    河流水温没有免费的全球开放数据，这里不编造。"""
    n = len(coords)
    idx = sorted({0, n // 3, (2 * n) // 3, n - 1})
    pts = [coords[i] for i in idx]
    out: dict = {"discharge": [], "sst": None, "notes": []}
    async with httpx.AsyncClient(timeout=20) as client:
        try:
            r = await client.get("https://flood-api.open-meteo.com/v1/flood", params={
                "latitude": ",".join(f"{p[1]:.4f}" for p in pts), "longitude": ",".join(f"{p[0]:.4f}" for p in pts),
                "daily": "river_discharge,river_discharge_max", "past_days": 3, "forecast_days": 5})
            r.raise_for_status()
            data = r.json()
            data = data if isinstance(data, list) else [data]
            for i, d in zip(idx, data):
                daily = d.get("daily") or {}
                ser = [v for v in (daily.get("river_discharge") or []) if v is not None]
                mx = [v for v in (daily.get("river_discharge_max") or [])[3:] if v is not None]
                if not ser:
                    continue
                out["discharge"].append({
                    "km": round(cum[i], 1), "lon": coords[i][0], "lat": coords[i][1],
                    "grid_lon": d.get("longitude"), "grid_lat": d.get("latitude"),
                    "current": round(ser[min(3, len(ser) - 1)], 2), "past_mean": round(sum(ser[:3]) / max(1, len(ser[:3])), 2),
                    "forecast_max": round(max(mx), 2) if mx else None,
                })
        except Exception as exc:  # noqa: BLE001
            out["notes"].append(f"河流流量（GloFAS）获取失败: {exc!r}")
        if sea:
            try:
                r = await client.get("https://marine-api.open-meteo.com/v1/marine", params={
                    "latitude": coords[-1][1], "longitude": coords[-1][0], "current": "sea_surface_temperature"})
                r.raise_for_status()
                v = (r.json().get("current") or {}).get("sea_surface_temperature")
                if v is not None:
                    out["sst"] = {"value": v, "unit": "°C", "lon": coords[-1][0], "lat": coords[-1][1]}
            except Exception as exc:  # noqa: BLE001
                out["notes"].append(f"入海口海表温度获取失败: {exc!r}")
    out["source"] = "Open-Meteo Flood API（GloFAS v4 再分析/预报，约 5 km 网格，取最近的河网格点）；Open-Meteo Marine"
    out["caveat"] = "流量是最近一个 GloFAS 河网格点的日均值，小溪/支流可能取到附近大河；河流水温无开放的全球数据，未提供"
    return out


async def _run_context(coords: list[list[float]], emit: Emit | None = None, sea: bool = False) -> dict:
    """沿途水体（命名河流/溪/运河 + 命名湖/水库/池塘）与行政区。"""
    # Cumulative distances use the full horizontal path, including unsampled vertices.
    route = json.dumps([point[:2] for point in coords], separators=(",", ":"))
    key = (sea, hashlib.sha256(route.encode()).digest())
    hit = _CTX_CACHE.get(key)
    if hit and time.time() - hit[0] < hit[2]:
        _CTX_CACHE.move_to_end(key)
        return hit[1]

    n = len(coords)
    idx = sorted({round(i * (n - 1) / 59) for i in range(60)}) if n > 60 else list(range(n))
    samples = [[coords[i][0], coords[i][1]] for i in idx]
    poly = ",".join(f"{s[1]:.5f},{s[0]:.5f}" for s in samples)
    q = ('[out:json][timeout:40];('
         f'way["waterway"~"^(river|stream|canal)$"]["name"](around:150,{poly});'
         f'way["natural"="water"]["name"](around:80,{poly});'
         ');out tags geom;')
    result: dict = {"rivers": [], "waters": [], "admin": [], "notes": [], "hydrology": None}
    ev = emit or (lambda _e: None)
    cum_all = [0.0]
    for a_, b_ in zip(coords, coords[1:]):
        cum_all.append(cum_all[-1] + rv.haversine_km(a_, b_))

    async def do_hydro() -> None:
        ev({"type": "progress", "stage": "rivers", "text": "查询河流流量与海温（GloFAS/Open-Meteo）"})
        try:
            result["hydrology"] = await _hydrology(coords, cum_all, sea)
        except Exception as exc:  # noqa: BLE001
            result["notes"].append(f"水文特征获取失败: {exc!r}")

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

    await asyncio.gather(do_water(), do_admin(), do_hydro())
    result["attribution"] = "河名/湖库 © OpenStreetMap contributors (ODbL)；行政区 Nominatim"
    result["caveat"] = "水体按 120 m（湖库 60 m）内最近的命名要素推断；OSM 覆盖不全时会缺失或误配；大型湖泊(多边形关系)未纳入"
    if result["rivers"] or result["waters"] or result["admin"] or result["hydrology"]:
        ttl = _CTX_TTL_FAILED if result["notes"] else _CTX_TTL_OK
        _CTX_CACHE[key] = (time.time(), result, ttl)
        _CTX_CACHE.move_to_end(key)
        if len(_CTX_CACHE) > _CTX_CAP:
            _CTX_CACHE.popitem(last=False)
    return result


@router.post("/rain-path/context")
async def rain_path_context(body: CtxBody = Body(...)):
    """沿途河名/湖库（OSM 命名水系）与行政区（Nominatim，最多 7 个采样点）。"""
    return await _run_context(body.coords, sea=body.sea)


def _line(obj: dict) -> bytes:
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


class _RainPathStreamingResponse(StreamingResponse):
    body_iterator: AsyncGenerator[bytes, None]

    async def stream_response(self, send: Send) -> None:
        # A disconnect can interrupt sending a chunk while the generator is suspended.
        async with aclosing(self.body_iterator):
            await super().stream_response(send)


@router.get("/rain-path/stream")
async def rain_path_stream(lon: float = Query(..., ge=-180, le=180), lat: float = Query(..., ge=-85, le=85),
                           z: int | None = Query(None, ge=10, le=13),
                           dem: str = Query("auto", pattern="^(auto|aws)$")):
    """NDJSON 事件流：每行一个 JSON。type = progress | result | context | error。"""
    async def gen():
        q: asyncio.Queue = asyncio.Queue()
        emit = q.put_nowait

        async def progress(task: asyncio.Task[dict]) -> AsyncGenerator[dict, None]:
            while not task.done() or not q.empty():
                try:
                    yield await asyncio.wait_for(q.get(), timeout=0.2)
                except asyncio.TimeoutError:
                    continue

        yield _line({"type": "progress", "stage": "dem", "text": "获取 DEM 高程瓦片"})
        task = asyncio.create_task(_run_trace(lon, lat, z, emit, dem))
        try:
            try:
                async for payload in progress(task):
                    yield _line(payload)
                result = task.result()
                yield _line({"type": "result", **result})
            except TraceFailure as f:
                yield _line({"type": "error", "error": str(f)})
                return
            except Exception as exc:  # noqa: BLE001
                yield _line({"type": "error", "error": f"追踪失败: {exc!r}"})
                return
            try:
                task = asyncio.create_task(_run_context(result["coords"], emit, result.get("stop") == "sea"))
                async for payload in progress(task):
                    yield _line(payload)
                yield _line({"type": "context", **task.result()})
            except Exception as exc:  # noqa: BLE001
                yield _line({"type": "context", "rivers": [], "waters": [], "admin": [],
                             "notes": [f"沿途水体/行政区获取失败: {exc!r}"]})
        finally:
            if not task.done():
                task.cancel()
            with CancelScope(shield=True):
                await asyncio.gather(task, return_exceptions=True)

    return _RainPathStreamingResponse(gen(), media_type="application/x-ndjson",
                                      headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
