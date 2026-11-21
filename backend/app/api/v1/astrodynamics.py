"""天体动力学接口：猪排图、单条转移轨道、真实任务表、航天器飞掠能量分析。"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone

import httpx
import numpy as np
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import client_error, upstream_error
from app.services import astrodynamics as ad

router = APIRouter(prefix="/space/solar-system/dynamics", tags=["space"])

_MEM: dict[tuple, dict] = {}
_RANGE = (datetime(1950, 1, 1, tzinfo=timezone.utc), datetime(2050, 12, 31, tzinfo=timezone.utc))


def _utc(t: datetime) -> datetime:
    return t.replace(tzinfo=timezone.utc) if t.tzinfo is None else t.astimezone(timezone.utc)


@router.get("/porkchop")
def porkchop(
    origin: int = Query(399), target: int = Query(499),
    dep_start: datetime = Query(...), dep_end: datetime = Query(...),
    tof_min: float | None = Query(None, ge=10, le=12000), tof_max: float | None = Query(None, ge=20, le=15000),
    n: int = Query(120, ge=20, le=200),
):
    dep_start, dep_end = _utc(dep_start), _utc(dep_end)
    if dep_start < _RANGE[0] or dep_end > _RANGE[1]:
        return client_error({"error": "出发日期须在 1950–2050 之间"})
    if (dep_end - dep_start).days > 3 * 365:
        return client_error({"error": "出发日期范围不能超过 3 年"})
    lo, hi = ad.DEFAULT_TOF.get(target, (100, 500))
    tmin, tmax = tof_min or lo, tof_max or hi
    if tmax <= tmin:
        return client_error({"error": "飞行时间上限须大于下限"})
    key = (origin, target, dep_start.date().isoformat(), dep_end.date().isoformat(), tmin, tmax, n)
    if key in _MEM:
        return _MEM[key]
    try:
        out = ad.porkchop(origin, target, dep_start, dep_end, tmin, tmax, n)
    except ValueError as exc:
        return client_error({"error": str(exc)})
    if len(_MEM) > 24:
        _MEM.pop(next(iter(_MEM)))
    _MEM[key] = out
    return out


@router.get("/transfer")
def transfer(origin: int = Query(399), target: int = Query(499), dep: datetime = Query(...), arr: datetime = Query(...)):
    try:
        return ad.transfer(origin, target, _utc(dep), _utc(arr))
    except ValueError as exc:
        return client_error({"error": str(exc)})


@router.get("/missions")
def missions():
    return {"missions": ad.missions(), "note": "只录入可核实的发射与到达（入轨/着陆/飞掠）日期；图上的 C3 是按这两天用直接转移算的，不是官方值。"}


_HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"


async def _refine(client: httpx.AsyncClient, craft_id: int, ev: dict, step_days: float, sem: asyncio.Semaphore) -> dict | None:
    half = max(2.0, step_days * 1.2)
    params = {"format": "json", "COMMAND": f"'{craft_id}'", "EPHEM_TYPE": "'VECTORS'", "REF_PLANE": "'FRAME'",
              "TIME_TYPE": "'UT'", "VEC_TABLE": "'2'", **ad.horizons_window(ev["planet"], ev["t_ms"], half)}
    async with sem:
        try:
            r = await client.get(_HORIZONS, params=params)
            r.raise_for_status()
            text = r.json().get("result", "")
        except (httpx.HTTPError, ValueError):
            return None
    return ad.encounter_geometry(ad.parse_horizons_states(text), ev["planet"])


@router.get("/flybys/{craft_id}")
async def flybys(craft_id: int):
    cached = ad.cache_read(f"flybys_{craft_id}", 7 * 86400)
    if cached:
        return cached
    from app.api.v1.solar_system import _JPL_HEADERS, spacecraft_route
    try:
        route = await spacecraft_route(craft_id)
    except HTTPException as exc:
        if exc.status_code == 404:
            return client_error({"error": "该航天器没有完整航线数据"}, 404)
        return upstream_error({"error": f"航线暂不可用：{exc.detail}"})
    pts = np.array(route["points_au"], dtype=float) * ad.AU_KM
    t_ms = route["t0_ms"] + np.arange(len(pts)) * route["step_ms"]
    series = ad.energy_series(t_ms, pts)
    try:
        planet_pos = {pid: (await asyncio.to_thread(ad.planet_states, pid, t_ms))[0] for pid in ad.PLANETS}
    except HTTPException as exc:
        return upstream_error({"error": str(exc.detail)}, exc.status_code)
    events = ad.detect_encounters(t_ms, pts, series["vel"], planet_pos)
    # 发射时离开地球那一刻也是「最接近地球」，不算飞掠
    events = [e for e in events if not (e["planet"] == 399 and e["t_ms"] - t_ms[0] < 30 * 86_400_000)]
    sem = asyncio.Semaphore(3)
    async with httpx.AsyncClient(timeout=40, follow_redirects=True, headers=_JPL_HEADERS) as client:
        geoms = await asyncio.gather(*(_refine(client, craft_id, e, route["step_ms"] / 86_400_000, sem) for e in events))
    now_ms = datetime.now(timezone.utc).timestamp() * 1000
    out_events = []
    for e, g in zip(events, geoms):
        kind = ("orbit" if g["captured"] else "flyby") if g else e["kind"]     # 细采样的 v∞ 优先于粗判
        out_events.append({
            "planet": e["planet"], "planet_name": ad.PLANETS[e["planet"]][0], "kind": kind, "t_ms": g["closest_ms"] if g else e["t_ms"],
            "predicted": e["t_ms"] > now_ms, "geometry": g, **ad.flyby_deltas(e, t_ms, series, planet_pos, pts),
        })
    stride = max(1, len(pts) // 800)
    idx = np.arange(0, len(pts), stride)
    escape = ad.escape_time(t_ms, series["energy"])
    result = {
        "id": craft_id, "launch": route["launch"], "step_days": round(route["step_ms"] / 86_400_000, 2),
        "series": {"t_ms": [int(t_ms[i]) for i in idx], "r_au": [round(float(series["r"][i] / ad.AU_KM), 4) for i in idx],
                   "v": [round(float(series["v"][i]), 3) for i in idx], "v_esc": [round(float(series["v_esc"][i]), 3) for i in idx],
                   "energy": [round(float(series["energy"][i]), 2) for i in idx]},
        "events": out_events, "escape_ms": escape, "now_ms": int(now_ms),
        "note": "日心速度由 Horizons 等间隔航线差分得到（飞掠附近被平滑）；能量 ε = v²/2 − μ☉/r（km²/s²），ε > 0 即已逃逸太阳系。"
                "飞掠几何来自以行星为中心的细采样（Horizons）；当前时刻之后为计划预测。",
    }
    ad.cache_write(f"flybys_{craft_id}", result)
    return result
