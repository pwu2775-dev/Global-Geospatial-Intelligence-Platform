"""海啸传播推演 API：把 app.services.tsunami_effects 的纯计算层组合成一次可落图的推演——
到达时间圈（GeoJSON 多边形）+ 近场爬高 + 各距离爬高/预警等级估算 + 历史事件参考库。

与地震烈度推演（earthquake_simulation.py）不同，本链条是纯计算：没有高程/聚落等
外部数据源，因此没有降级逻辑（meta.sources 恒为空、meta.degraded 恒为 false）。
600 秒内存缓存照旧保留，与其它推演接口的行为保持一致。
"""

from __future__ import annotations

import time
from typing import Annotated, Any

from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query

from app.services.nuclear_effects import circle_polygon
from app.services.tsunami_effects import (
    ARRIVAL_TIME_HOURS,
    DEFAULT_OCEAN_DEPTH_M,
    DISCLAIMER,
    TSUNAMI_CATALOG,
    arrival_time_radius_km,
    nearfield_runup_m,
    runup_at_distance_m,
    tsunami_magnitude_estimate,
    warning_level,
)

from ._errors import client_error

router = APIRouter(prefix="/simulation/tsunami", tags=["simulation"])

_CACHE_TTL = 600.0   #  同一震源/震级/深度的重复推演 10 分钟内直接复用，与其它推演接口一致
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

# 摘要里给出爬高/预警等级估算的代表性距离(km)——从近场到跨洋传播的锚点
_RUNUP_DISTANCES_KM: tuple[int, ...] = (100, 500, 1000, 2000)

# 参考库事件缺矩震级数据时（如喀拉喀托是火山型海啸特例）的说明文案——
# 本模型只覆盖地震型海啸，前端从参考库选到这类事件时如实返回 200 并说明，
# 而不是 400（id 本身是存在的）或静默给空结果
_NO_MAGNITUDE_NOTE = "该参考事件无地震矩震级（非地震型海啸特例），不在本量级模型适用范围内"
_NO_TSUNAMI_NOTE = "内陆地震/海啸震级过低，未产生显著海啸"


@router.get("/catalog")
def catalog() -> dict[str, Any]:
    """历史海啸参考库——供前端选取一组震级/深度/是否海底的数值，全部为公开发表的目录数据。"""
    return {"tsunamis": TSUNAMI_CATALOG, "count": len(TSUNAMI_CATALOG),
            "disclaimer": DISCLAIMER}


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90, description="震源纬度（海啸源位置）")],
    lon: Annotated[float, Query(ge=-180, le=180, description="震源经度（海啸源位置）")],
    magnitude: Annotated[float | None, Query(
        gt=0, le=10, description="地震矩震级 Mw；给了 tsunami_id 时忽略此参数")] = None,
    depth_km: Annotated[float, Query(
        ge=0, le=700, description="震源深度(km)；给了 tsunami_id 且参考库有值时被其覆盖")] = 20.0,
    is_undersea: Annotated[bool, Query(
        description="是否海底地震；内陆地震不产生显著海啸")] = True,
    tsunami_id: Annotated[str | None, Query(description="历史海啸参考库 id")] = None,
) -> Any:
    """海啸传播推演：到达时间圈（开阔大洋浅水波速）+ 近场爬高 + 各距离爬高/预警等级。

    参数来源二选一：直接给 magnitude（可选 depth_km / is_undersea），或给 tsunami_id
    从公开参考库取全部参数。纯计算、无外部 I/O；Mt<=0（内陆地震/震级过低/非地震型
    特例事件）时按 200 返回空 features 与说明文案，不是错误。
    """
    tsunami: dict[str, Any] | None = None
    if tsunami_id:
        tsunami = next((t for t in TSUNAMI_CATALOG if t["id"] == tsunami_id), None)
        if tsunami is None:
            return client_error({"error": f"未知海啸事件 {tsunami_id}", "features": []})
        # "全部取自参考库"的兜底：参考库个别条目缺字段（里斯本无深度、
        # 喀拉喀托无震级）时，保留调用方显式传入的值（或参数默认值），不强行填 None
        if tsunami.get("magnitude") is not None:
            magnitude = float(tsunami["magnitude"])
        if tsunami.get("depth_km") is not None:
            depth_km = float(tsunami["depth_km"])
        if isinstance(tsunami.get("is_undersea"), bool):
            is_undersea = tsunami["is_undersea"]

    if magnitude is None and tsunami is None:
        return client_error({"error": "必须提供 magnitude 或 tsunami_id", "features": []})

    key = (f"tsu:{lat:.4f}:{lon:.4f}:{magnitude}:{depth_km}:"
           f"{is_undersea}:{tsunami_id or 'custom'}")
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    # 参考库无矩震级的事件（火山型海啸特例）不在模型适用范围内，
    # 统一按"未产生显著海啸"处理（Mt 记 0，不静默当小震算）
    mt = 0.0 if magnitude is None else tsunami_magnitude_estimate(magnitude, depth_km, is_undersea)
    nearfield = nearfield_runup_m(mt)

    features: list[dict[str, Any]] = []
    if mt > 0:
        # 到达时间圈：ARRIVAL_TIME_HOURS 升序即半径升序，这里反序（8h→0.5h）
        # 生成，使 features 顺序 = 绘制顺序"由外向内"，内圈不会盖住外圈，
        # 与核推演/地震烈度推演的要素排布约定一致
        for hours in reversed(ARRIVAL_TIME_HOURS):
            radius = arrival_time_radius_km(DEFAULT_OCEAN_DEPTH_M, hours)
            features.append({
                "type": "Feature",
                "geometry": {"type": "Polygon",
                             "coordinates": [circle_polygon(lat, lon, radius)]},
                "properties": {"effect": "tsunami-arrival", "hours": hours,
                               "radius_km": round(radius, 1),
                               "label": f"预计到达时间 {hours} 小时"},
            })

    # 各距离爬高/预警等级：无论是否产生显著海啸都给出全套——未产生时数值全为
    # 0.0 且等级是"无明显威胁"，让前端两种情况下拿到同一套结构
    runup_estimates: list[dict[str, Any]] = []
    for d in _RUNUP_DISTANCES_KM:
        r = runup_at_distance_m(nearfield, d)
        runup_estimates.append({"distance_km": d, "runup_m": round(r, 2),
                                "warning_level": warning_level(r)})

    if mt > 0:
        note: str | None = None
    elif magnitude is None:
        note = _NO_MAGNITUDE_NOTE
    else:
        note = _NO_TSUNAMI_NOTE

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "nearfield_runup_m": round(nearfield, 2),
            "tsunami_magnitude": round(mt, 2),
            "produces_tsunami": mt > 0,
            "runup_estimates": runup_estimates,
            "note": note,
        },
        "meta": {
            "epicenter": {"lat": lat, "lon": lon},
            "magnitude": magnitude, "depth_km": depth_km, "is_undersea": is_undersea,
            "tsunami": tsunami,
            "assumed_ocean_depth_m": DEFAULT_OCEAN_DEPTH_M,
            "sources": {},
            "degraded": False,
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result
