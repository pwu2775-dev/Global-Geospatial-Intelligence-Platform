"""雨滴流向追踪：从一点出发沿 DEM 最陡下降方向（D8）一路走到海/内陆盆地。

数据：AWS Terrarium DEM（app/services/terrarium.py 的解码），默认 z12（赤道约 38 m/像素，随纬度变小）。
算法（纯函数，瓦片缺失时用异常让异步驱动去取，不联网）：
  · 每步在 8 邻格里取下降率最大者（对角距离 √2）；
  · 洼地/平地（无更低邻格）：以"最低鞍点"(minimax) 的 Dijkstra 在有限半径内找出最近的更低格并穿过去，
    等价于"填洼溢出"，找不到则判为内陆盆地终止；
  · ≤0 m 且连通面积足够大（≥1200 格（±30 像素窗口内））才判为入海；零星的 ≤0 值（河面/湖面）不停，继续沿低处追下去。
DEM 是 10~40 m 级的自然地形，城区/水渠/人工排水/大坝不体现，结果只能作示意。
"""

from __future__ import annotations

import heapq
from collections import deque
import math
from dataclasses import dataclass, field

import numpy as np

TILE = 256
NEIGHBORS = [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)]
SEA_LEVEL_M = 0.0
PIT_RADIUS_PX = 120
PIT_MAX_POPS = 40000


class NeedTile(Exception):
    def __init__(self, key: tuple[int, int]):
        super().__init__(key)
        self.key = key


class NoData(Exception):
    pass


def lonlat_to_pixel(lon: float, lat: float, z: int, ts: int = 256) -> tuple[int, int]:
    n = ts * (2 ** z)
    lat = max(-85.05112878, min(85.05112878, lat))
    px = (lon + 180) / 360 * n
    py = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return int(px), int(py)


def pixel_to_lonlat(px: float, py: float, z: int, ts: int = 256) -> tuple[float, float]:
    n = ts * (2 ** z)
    lon = px / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * py / n))))
    return lon, lat


def metres_per_pixel(lat: float, z: int, ts: int = 256) -> float:
    return 156543.03392 * math.cos(math.radians(lat)) / (2 ** z) * (256 / ts)


@dataclass
class TraceState:
    path: list[tuple[int, int, float]] = field(default_factory=list)  # (px, py, elev)
    visited: set = field(default_factory=set)
    pits: int = 0
    stop: str | None = None
    ts: int = 256                                      # 瓦片边长（像素），summarize 换算经纬度/米用
    water: dict = field(default_factory=dict)  # (px,py) → True=海(大片≤0 m) / False=小水体(河/湖面)


def _elev(tiles: dict, px: int, py: int) -> float:
    ts = tiles.get("ts", TILE)       # tiles 里可带 "ts" 记录瓦片边长（Mapterhorn 是 512），缺省 256
    key = (px // ts, py // ts)
    t = tiles.get(key)
    if t is None:
        raise NeedTile(key)
    if t is False:  # 取不到的瓦片（404 等）
        raise NoData()
    return float(t[py % ts, px % ts])


def _spill(tiles: dict, z: int, sx: int, sy: int, e0: float) -> list[tuple[int, int]] | None:
    """洼地出口：从 (sx,sy) 出发的最低鞍点 Dijkstra，返回到第一个更低格的路径（不含起点）。"""
    heap: list[tuple[float, int, int, int]] = [(e0, 0, sx, sy)]
    best = {(sx, sy): e0}
    parent: dict[tuple[int, int], tuple[int, int]] = {}
    counter = 0
    pops = 0
    while heap and pops < PIT_MAX_POPS:
        cost, _, x, y = heapq.heappop(heap)
        pops += 1
        if cost > best.get((x, y), math.inf):
            continue
        if (x, y) != (sx, sy) and _elev(tiles, x, y) < e0:
            out = [(x, y)]
            while out[-1] in parent and parent[out[-1]] != (sx, sy):
                out.append(parent[out[-1]])
            out.reverse()
            return out
        for dx, dy in NEIGHBORS:
            nx, ny = x + dx, y + dy
            if abs(nx - sx) > PIT_RADIUS_PX or abs(ny - sy) > PIT_RADIUS_PX:
                continue
            ne = max(cost, _elev(tiles, nx, ny))
            if ne < best.get((nx, ny), math.inf):
                best[(nx, ny)] = ne
                parent[(nx, ny)] = (x, y)
                counter += 1
                heapq.heappush(heap, (ne, counter, nx, ny))
    return None


SEA_REGION_CELLS = 1200
SEA_WINDOW_PX = 30


def _is_sea(tiles: dict, state: TraceState, sx: int, sy: int) -> bool:
    """≤0 m 的连通区够大才算海；河面/湖面/坑洼里的零星 ≤0 值（DEM 水体常量）不算，否则会在河口前误停。"""
    if (sx, sy) in state.water:
        return state.water[(sx, sy)]
    seen = {(sx, sy)}
    stack = deque([(sx, sy)])
    while stack and len(seen) < SEA_REGION_CELLS:
        x, y = stack.popleft()
        for dx, dy in NEIGHBORS:
            n = (x + dx, y + dy)
            if n in seen or abs(n[0] - sx) > SEA_WINDOW_PX or abs(n[1] - sy) > SEA_WINDOW_PX:
                continue
            if _elev(tiles, n[0], n[1]) <= SEA_LEVEL_M:
                seen.add(n)
                stack.append(n)
    sea = len(seen) >= SEA_REGION_CELLS
    if sea:
        for c in seen:
            state.water[c] = True
    else:
        state.water[(sx, sy)] = False  # 只记起点：窗口截断的小区域不能判整片"非海"
    return sea


def trace(tiles: dict, z: int, state: TraceState, max_steps: int = 12000, chunk: int | None = None,
          lowland_m: float | None = None) -> None:
    """推进追踪；缺瓦片抛 NeedTile（状态保持原子，可补瓦片后再调用），结束时设 state.stop。
    chunk：本次最多再走这么多步就先返回（stop 仍为 None），便于上层汇报进度。
    lowland_m：遇到洼地/平地且高程 ≤ 此值时不做鞍点穿越，直接以 lowland_flat 终止
    （平坦低地里 DEM 分不出河道，穿越只会横穿街区；交给 OSM 河网接续）。"""
    if not state.path:
        raise ValueError("state.path 需先放入起点")
    limit = None if chunk is None else len(state.path) + chunk
    while state.stop is None:
        if limit is not None and len(state.path) >= limit:
            return
        if len(state.path) >= max_steps:
            state.stop = "max_steps"
            return
        px, py, e = state.path[-1]
        try:
            if e <= SEA_LEVEL_M and _is_sea(tiles, state, px, py):
                state.stop = "sea"
                return
            best = None
            best_rate = 0.0
            for dx, dy in NEIGHBORS:
                ne = _elev(tiles, px + dx, py + dy)
                rate = (e - ne) / (math.sqrt(2) if dx and dy else 1.0)
                if rate > best_rate:
                    best_rate, best = rate, (px + dx, py + dy, ne)
            if best is not None:
                if (best[0], best[1]) in state.visited:
                    state.stop = "loop"
                    return
                state.visited.add((best[0], best[1]))
                state.path.append(best)
                continue
            if lowland_m is not None and e <= lowland_m:
                state.stop = "lowland_flat"
                return
            spill = _spill(tiles, z, px, py, e)
            if spill is None:
                # 高程已 ≤0 m 又找不到更低的出口：DEM 在河口/近岸的孤立负值坑，视为到达海平面
                state.stop = "sea" if e <= SEA_LEVEL_M else "sink"
                return
            cells = [(x, y, _elev(tiles, x, y)) for x, y in spill]
        except NoData:
            state.stop = "no_data"
            return
        state.pits += 1
        for c in cells:
            state.visited.add((c[0], c[1]))
        state.path.extend(cells)


def summarize(state: TraceState, z: int) -> dict:
    """路径 → 经纬度折线（抽稀）+ 统计。"""
    pts = state.path
    step = max(1, len(pts) // 600)
    keep = pts[::step]
    if keep[-1] is not pts[-1]:
        keep.append(pts[-1])
    coords = []
    for px, py, e in keep:
        lon, lat = pixel_to_lonlat(px + 0.5, py + 0.5, z, state.ts)
        coords.append([round(lon, 6), round(lat, 6), round(e, 1)])
    length = 0.0
    for a, b in zip(pts, pts[1:]):
        lat = pixel_to_lonlat(a[0], a[1], z, state.ts)[1]
        d = math.hypot(b[0] - a[0], b[1] - a[1]) * metres_per_pixel(lat, z, state.ts)
        length += d
    return {
        "coords": coords,
        "length_km": round(length / 1000, 2),
        "start_elev_m": round(pts[0][2], 1),
        "end_elev_m": round(pts[-1][2], 1),
        "drop_m": round(pts[0][2] - pts[-1][2], 1),
        "steps": len(pts),
        "pits_crossed": state.pits,
        "stop": state.stop,
    }


STOP_TEXT = {
    "sea": "到达海平面（≤0 m 的连通区，且 5 km 内有 OSM 海岸线）",
    "sea_unverified": "到达 ≤0 m 的低地（未能用海岸线核实是否已入海，可能仍在内陆）",
    "lowland_flat": "到达平坦低地（DEM 分不出河道），且附近没有可接续的 OSM 河道，无法继续判断下游",
    "timeout": "达到演算时间上限，结果被截断",
    "lowland": "到达 ≤0 m 的低洼平原，但附近 5 km 内没有海岸线——多为三角洲/低地河网，DEM 无法继续判断下游，实际水会经河道入海",
    "sink": "在内陆盆地/洼地中终止（附近约 120 个像素内找不到出口）",
    "max_steps": "达到追踪步数上限，未到终点（长河会被截断）",
    "loop": "遇到平坦区循环，已终止",
    "no_data": "遇到无数据区域，已终止",
}
