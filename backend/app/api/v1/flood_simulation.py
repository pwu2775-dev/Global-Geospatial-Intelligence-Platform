"""洪水淹没推演 API：把 app.services.flood_effects 的静态浸水阈值淹没模型，与本平台
已有的批量高程（Open-Meteo）与人口/设施（Overpass OSM）数据链路组合成一次可落图的推演。

设计原则——**高程是核心输入，聚落/设施是增强项**：与核打击推演的降级逻辑不同，
洪水淹没分析的全部内容都由高程网格 + flood_fill 产生，没有高程就没有有意义的结果，
因此批量高程整体失败时用 upstream_error 如实返回 502，而不是静默返回一个
"淹没 0 格"的假结果——那会让读图的人误以为这里安全。而 Overpass 聚落/设施只是
增强细节，失败时只把 sources.population 标为 unavailable，淹没面与面积照常返回。
"""

from __future__ import annotations

import math
import time
from typing import Annotated, Any

from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query

from app.services.flood_effects import (
    DISCLAIMER,
    FLOOD_SCENARIOS,
    build_sample_grid,
    depth_category,
    flood_area_km2,
    flood_cells_to_features,
    flood_fill,
)

from ._errors import client_error, upstream_error
from .osint import _fetch_elevation_batch
from .simulation import _fetch_osm_context, parse_facility, parse_place

router = APIRouter(prefix="/simulation/flood", tags=["simulation"])

_CACHE_TTL = 600.0   #  同参数重复推演 10 分钟内直接复用，主要是省批量高程与 Overpass 配额
# 结果是大型 FeatureCollection（建筑/影响场），单条可达数 MB → 32 条封顶（审查报告 2.36）
_cache = BoundedLRUCache(32, max_age=_CACHE_TTL)

# 固定网格分辨率：25×25 = 625 个采样点，正好落在 _fetch_elevation_batch 按 100
# 分块设计的合理量级内；不开放成参数，避免使用者把网格点数推爆。
_RESOLUTION = 25

_MIN_CONTEXT_RADIUS_KM = 1.0
_MAX_CONTEXT_RADIUS_KM = 20.0


def _nearest_grid_sample(lat: float, lon: float, grid: dict) -> tuple[int, int]:
    """在已采样的网格里找欧氏距离（经纬度平面）最近的一个采样点，返回其 (row, col)。

    网格规模固定 25×25，直接全遍历即可，无需重新发起任何外部请求。
    """
    best_d2 = float("inf")
    best = (0, 0)
    for r in range(len(grid["lats"])):
        dr = grid["lats"][r][0] - lat
        for c in range(len(grid["lats"][r])):
            dc = grid["lons"][r][c] - lon
            d2 = dr * dr + dc * dc
            if d2 < best_d2:
                best_d2 = d2
                best = (r, c)
    return best


# ══ 路由 ═════════════════════════════════════════════════════════════════════

@router.get("/scenarios")
def scenarios() -> dict[str, Any]:
    """洪水情景预设参考库——典型情景（供前端下拉选择），不是真实历史事件目录。"""
    return {"scenarios": FLOOD_SCENARIOS, "count": len(FLOOD_SCENARIOS),
            "disclaimer": DISCLAIMER}


@router.get("/simulate")
async def simulate(
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    rise_m: Annotated[float | None, Query(gt=0, description="水位抬升量(米)")] = None,
    scenario_id: Annotated[str | None, Query(
        description="从 FLOOD_SCENARIOS 选取的情景 id，取其中 rise_m")] = None,
    radius_km: Annotated[float, Query(
        ge=_MIN_CONTEXT_RADIUS_KM, le=_MAX_CONTEXT_RADIUS_KM,
        description="网格覆盖半径(千米)，1~20")] = 8.0,
) -> Any:
    """洪水淹没推演：bathtub 静态阈值模型 + 批量高程 + 人口/设施最近邻影响分级。

    rise_m 与 scenario_id 至少给一个；scenario_id 优先（未识别返回 400）。批量高程
    整体拿不到时如实返回 502（核心输入缺失，不能伪造"淹没 0 格"）；Overpass 聚落/
    设施失败只降级增强项，淹没面照常返回。
    """
    scenario: dict[str, Any] | None = None
    if scenario_id:
        scenario = next((s for s in FLOOD_SCENARIOS if s["id"] == scenario_id), None)
        if scenario is None:
            return client_error({"error": f"未知洪水情景 {scenario_id}", "features": []})
        rise_m = float(scenario["rise_m"])
    elif rise_m is None:
        return client_error({
            "error": "缺少水位抬升量：需提供 rise_m 或 scenario_id", "features": []})
    if rise_m <= 0:
        return client_error({"error": "水位抬升量必须大于 0", "features": []})

    key = f"flood:{lat:.6f}:{lon:.6f}:{rise_m}:{scenario_id or '-'}:{radius_km}"
    now = time.time()
    if key in _cache and now - _cache[key][0] < _CACHE_TTL:
        return _cache[key][1]

    grid = build_sample_grid(lat, lon, radius_km, _RESOLUTION)
    flat_lats = [grid["lats"][r][c] for r in range(_RESOLUTION) for c in range(_RESOLUTION)]
    flat_lons = [grid["lons"][r][c] for r in range(_RESOLUTION) for c in range(_RESOLUTION)]

    elevs = await _fetch_elevation_batch(flat_lats, flat_lons)
    if elevs is None:
        return upstream_error({
            "error": "高程数据获取失败，无法进行淹没分析", "features": []})

    elev_grid: list[list[float | None]] = []
    for r in range(_RESOLUTION):
        row: list[float | None] = []
        for c in range(_RESOLUTION):
            i = r * _RESOLUTION + c
            row.append(elevs[i] if i < len(elevs) else None)
        elev_grid.append(row)

    cr, cc = grid["center_row"], grid["center_col"]
    center_elev = elev_grid[cr][cc]
    base_elevation = float(center_elev) if center_elev is not None else 0.0

    flooded = flood_fill(elev_grid, cr, cc, base_elevation, rise_m)
    features = flood_cells_to_features(grid, flooded)
    area_km2 = flood_area_km2(flooded, grid["cell_km"])

    # 聚落/设施影响：增强项，Overpass 拿不到只标记 unavailable，不阻断返回。
    # 每个人口/设施点只做一次最近邻高程查找，直接复用已采好的网格，不发新请求。
    sources = {"elevation": "ok", "population": "ok"}
    places: list[dict[str, Any]] = []
    facilities: list[dict[str, Any]] = []
    dlat = radius_km / 111.0
    dlon = radius_km / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    try:
        elements = await _fetch_osm_context((lat - dlat, lon - dlon, lat + dlat, lon + dlon))
    except Exception:  # noqa: BLE001
        sources["population"] = "unavailable"
        elements = []
    for el in elements:
        place = parse_place(el)
        if place:
            places.append(place)
            continue
        fac = parse_facility(el)
        if fac:
            facilities.append(fac)

    affected_places: list[dict[str, Any]] = []
    affected_facilities: list[dict[str, Any]] = []
    affected_population = 0
    for p in places:
        r, c = _nearest_grid_sample(p["lat"], p["lon"], grid)
        cell_elev = elev_grid[r][c]
        p_flooded = bool(flooded[r][c])
        if p_flooded:
            affected_population += int(p["population"])
        affected_places.append({
            "name": p["name"],
            "population": int(p["population"]),
            "flooded": p_flooded,
            "depth_category": (depth_category(cell_elev, base_elevation, rise_m)
                               if p_flooded and cell_elev is not None else "未淹没"),
        })
    for f in facilities:
        r, c = _nearest_grid_sample(f["lat"], f["lon"], grid)
        cell_elev = elev_grid[r][c]
        f_flooded = bool(flooded[r][c])
        affected_facilities.append({
            "name": f["name"],
            "category": f["category"],
            "flooded": f_flooded,
            "depth_category": (depth_category(cell_elev, base_elevation, rise_m)
                               if f_flooded and cell_elev is not None else "未淹没"),
        })

    result = {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "flooded_area_km2": round(area_km2, 2),
            "affected_places": affected_places,
            "affected_facilities": affected_facilities,
            "affected_population": affected_population,
        },
        "meta": {
            "center": {"lat": lat, "lon": lon},
            "rise_m": rise_m,
            "scenario": scenario,
            "radius_km": radius_km,
            "base_elevation_m": base_elevation,
            "sources": sources,
            "degraded": any(v != "ok" for v in sources.values()),
            "disclaimer": DISCLAIMER,
        },
    }
    _cache[key] = (now, result)
    return result