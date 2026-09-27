"""雨滴流向的"沿河道下游追踪"（纯函数，不联网；数据由异步驱动按格子补给）。

背景：DEM（约 30 m）看不见平原河网里的河道，雨滴一落到河涌就会被 D8 甩到岸上。
成熟的做法（USGS River Runner / NLDI Flowtools、Global River Runner 等）都是：
  ① 落点顺 DEM 下坡，碰到河网就"吸附"上去；② 之后沿河网的下游连接一路走，而不是继续用 DEM。
这里的河网来自 OSM（waterway=river/stream/canal/tidal_channel）：OSM 约定水道按下游方向绘制，
所以"沿 way 的点序前进，到末端再接上共享该节点的下一条 way"就是顺流而下。

数据组织：
  · 世界按 CELL_DEG 度的格子分块加载（Overpass 一次取一格）。任何需要"这个位置附近有没有河"的判断，
    如果对应格子还没加载，就抛 NeedCell，由驱动去取数据后再重试（状态原子，可恢复）。
  · 汇流点：支流末端节点位于干流中部时，从该节点起沿干流方向继续；多个候选时按水道等级 > 同名 > 剩余长度取一条
    （分汊三角洲里真实水流会分流，这里只走一条主线）。
  · OSM 里常见的 ≤25 m 断点（末端没有共享节点）用"就近吸附"续接。
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

CELL_DEG = 0.25
HASH_DEG = 0.005
KIND_RANK = {"river": 3, "canal": 2, "tidal_channel": 2, "stream": 1}
GAP_SNAP_M = 25.0


class NeedCell(Exception):
    def __init__(self, cell: tuple[int, int]):
        super().__init__(cell)
        self.cell = cell


def cell_of(lon: float, lat: float) -> tuple[int, int]:
    return (math.floor(lon / CELL_DEG), math.floor(lat / CELL_DEG))


def cell_bbox(cell: tuple[int, int]) -> tuple[float, float, float, float]:
    """(south, west, north, east)"""
    return (cell[1] * CELL_DEG, cell[0] * CELL_DEG, (cell[1] + 1) * CELL_DEG, (cell[0] + 1) * CELL_DEG)


def _dist_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    k = math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot((lon2 - lon1) * k * 111320.0, (lat2 - lat1) * 110540.0)


def _project(p, a, b) -> tuple[float, float, float, float]:
    """点 p 到线段 ab：返回 (t, lon, lat, 距离 m)。"""
    k = math.cos(math.radians(p[1]))
    ax, ay = (a[0] - p[0]) * k * 111320.0, (a[1] - p[1]) * 110540.0
    bx, by = (b[0] - p[0]) * k * 111320.0, (b[1] - p[1]) * 110540.0
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0.0 if L == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / L))
    return t, a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), math.hypot(ax + t * dx, ay + t * dy)


@dataclass
class Way:
    id: int
    name: str | None
    kind: str
    nodes: list[int]
    pts: list[tuple[float, float]]  # (lon, lat)


@dataclass
class Snap:
    way_id: int
    i: int          # 落在 pts[i]→pts[i+1] 这一段
    lon: float
    lat: float
    dist_m: float


def parse_way(e: dict) -> Way | None:
    tags = e.get("tags") or {}
    geom = e.get("geometry") or []
    nodes = e.get("nodes") or []
    kind = tags.get("waterway", "")
    if kind not in KIND_RANK or len(geom) < 2 or len(nodes) != len(geom) or any(g is None for g in geom):
        return None
    name = tags.get("name:zh") or tags.get("name") or tags.get("name:en")
    return Way(e["id"], name, kind, list(nodes), [(g["lon"], g["lat"]) for g in geom])


class RiverNet:
    def __init__(self) -> None:
        self.ways: dict[int, Way] = {}
        self.by_node: dict[int, list[tuple[int, int]]] = {}
        self.loaded: set[tuple[int, int]] = set()
        self._hash: dict[tuple[int, int], list[tuple[int, int]]] = {}
        self._coast: dict[tuple[int, int], list[tuple[tuple[float, float], tuple[float, float]]]] = {}
        self._coast_ids: set[int] = set()

    # ── 数据装载 ──
    def add_ways(self, elements: list[dict], cell: tuple[int, int] | None = None) -> int:
        n = 0
        for e in elements:
            if e.get("type", "way") != "way":
                continue
            if (e.get("tags") or {}).get("natural") == "coastline":
                self._add_coast(e)
                continue
            if e["id"] in self.ways:
                continue
            w = parse_way(e)
            if not w:
                continue
            self.ways[w.id] = w
            for idx, nid in enumerate(w.nodes):
                self.by_node.setdefault(nid, []).append((w.id, idx))
            for i in range(len(w.pts) - 1):
                (x0, y0), (x1, y1) = w.pts[i], w.pts[i + 1]
                for hx in range(math.floor(min(x0, x1) / HASH_DEG), math.floor(max(x0, x1) / HASH_DEG) + 1):
                    for hy in range(math.floor(min(y0, y1) / HASH_DEG), math.floor(max(y0, y1) / HASH_DEG) + 1):
                        self._hash.setdefault((hx, hy), []).append((w.id, i))
            n += 1
        if cell is not None:
            self.loaded.add(cell)
        return n

    def _add_coast(self, e: dict) -> None:
        if e["id"] in self._coast_ids:
            return
        self._coast_ids.add(e["id"])
        pts = [(g["lon"], g["lat"]) for g in (e.get("geometry") or []) if g]
        for a, b in zip(pts, pts[1:]):
            for hx in range(math.floor(min(a[0], b[0]) / HASH_DEG), math.floor(max(a[0], b[0]) / HASH_DEG) + 1):
                for hy in range(math.floor(min(a[1], b[1]) / HASH_DEG), math.floor(max(a[1], b[1]) / HASH_DEG) + 1):
                    self._coast.setdefault((hx, hy), []).append((a, b))

    def near_coast(self, lon: float, lat: float, max_m: float) -> bool:
        """(lon,lat) 到 OSM 海岸线（natural=coastline）是否 ≤max_m；所需格子未加载则抛 NeedCell。"""
        self.require_area(lon, lat, max_m)
        r = max(1, math.ceil(max_m / (HASH_DEG * 110540.0)))
        hx0, hy0 = math.floor(lon / HASH_DEG), math.floor(lat / HASH_DEG)
        for hx in range(hx0 - r, hx0 + r + 1):
            for hy in range(hy0 - r, hy0 + r + 1):
                for a, b in self._coast.get((hx, hy), ()):
                    if _project((lon, lat), a, b)[3] <= max_m:
                        return True
        return False

    def require_area(self, lon: float, lat: float, radius_m: float) -> None:
        """要查 (lon,lat) 周围 radius_m 内的河道之前，覆盖到的格子都得已加载，否则抛 NeedCell。"""
        dlat = radius_m / 110540.0
        dlon = radius_m / (111320.0 * max(0.2, math.cos(math.radians(lat))))
        for cx in range(math.floor((lon - dlon) / CELL_DEG), math.floor((lon + dlon) / CELL_DEG) + 1):
            for cy in range(math.floor((lat - dlat) / CELL_DEG), math.floor((lat + dlat) / CELL_DEG) + 1):
                if (cx, cy) not in self.loaded:
                    raise NeedCell((cx, cy))

    # ── 吸附 ──
    def snap(self, lon: float, lat: float, max_m: float, exclude: set[int] | None = None) -> Snap | None:
        self.require_area(lon, lat, max_m)
        r = max(1, math.ceil(max_m / (HASH_DEG * 110540.0)))
        hx0, hy0 = math.floor(lon / HASH_DEG), math.floor(lat / HASH_DEG)
        best: Snap | None = None
        seen: set[tuple[int, int]] = set()
        for hx in range(hx0 - r, hx0 + r + 1):
            for hy in range(hy0 - r, hy0 + r + 1):
                for wid, i in self._hash.get((hx, hy), ()):
                    if (wid, i) in seen or (exclude and wid in exclude):
                        continue
                    seen.add((wid, i))
                    w = self.ways[wid]
                    _t, px, py, d = _project((lon, lat), w.pts[i], w.pts[i + 1])
                    if d <= max_m and (best is None or d < best.dist_m):
                        best = Snap(wid, i, px, py, d)
        return best


@dataclass
class RiverWalker:
    """从吸附点起顺流而下；run() 可能抛 NeedCell，补数据后再次调用即可续走。"""
    net: RiverNet
    start: Snap
    coords: list[tuple[float, float]] = field(default_factory=list)
    steps: list[dict] = field(default_factory=list)   # 依次经过的水道：{way_id, name, kind, from_idx}
    visited: set[int] = field(default_factory=set)
    status: str | None = None                          # end | coast | loop | max_km | max_hops
    coast_m: float | None = None                       # 走到距海岸线这么近就认为已到河口，停下
    max_km: float = 1500.0
    max_hops: int = 800
    _way: int | None = None
    _idx: int = 0        # 下一个要追加的点在 way.pts 里的下标
    _km: float = 0.0

    def __post_init__(self) -> None:
        self.coords = [(self.start.lon, self.start.lat)]
        self._enter(self.start.way_id, self.start.i + 1)

    def _enter(self, way_id: int, idx: int) -> None:
        w = self.net.ways[way_id]
        self._way = way_id
        self._idx = idx
        self.visited.add(way_id)
        self.steps.append({"way_id": way_id, "name": w.name, "kind": w.kind, "from_idx": len(self.coords) - 1})

    def _pick(self, node: int, cur: Way) -> tuple[int, int] | None:
        cands = []
        for wid, idx in self.net.by_node.get(node, ()):
            w = self.net.ways[wid]
            if wid in self.visited or idx >= len(w.nodes) - 1:
                continue
            remain = len(w.pts) - idx
            cands.append((KIND_RANK[w.kind], 1 if (w.name and w.name == cur.name) else 0, remain, wid, idx))
        if not cands:
            return None
        cands.sort(reverse=True)
        return cands[0][3], cands[0][4]

    def run(self) -> None:
        while self.status is None:
            w = self.net.ways[self._way]
            # 沿当前水道走到末端
            while self._idx < len(w.pts):
                p = w.pts[self._idx]
                hit_coast = self.coast_m is not None and self.net.near_coast(p[0], p[1], self.coast_m)  # 可能抛 NeedCell，此时尚未改动状态
                last = self.coords[-1]
                self._km += _dist_m(last[0], last[1], p[0], p[1]) / 1000.0
                self.coords.append(p)
                self._idx += 1
                if hit_coast:
                    self.status = "coast"
                    return
            if self._km >= self.max_km:
                self.status = "max_km"
                return
            if len(self.steps) >= self.max_hops:
                self.status = "max_hops"
                return
            end_lon, end_lat = w.pts[-1]
            # 要判断"末端有没有下游"，末端周围的格子必须已加载
            self.net.require_area(end_lon, end_lat, 60.0)
            nxt = self._pick(w.nodes[-1], w)
            if nxt is not None:
                self._enter(nxt[0], nxt[1] + 1)
                continue
            gap = self.net.snap(end_lon, end_lat, GAP_SNAP_M, exclude=self.visited)
            if gap is not None:
                self.coords.append((gap.lon, gap.lat))
                self._enter(gap.way_id, gap.i + 1)
                continue
            self.status = "end"
            return
