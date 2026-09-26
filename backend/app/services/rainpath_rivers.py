"""雨滴流路的沿途河名匹配（纯函数）：Overpass 命名水系 → 沿流向最近匹配、合并连续同名。"""

from __future__ import annotations

import math


def seg_dist_m(p, a, b) -> float:
    """点 p 到线段 ab 的近似距离（米，局部等距投影）。坐标均为 (lon, lat)。"""
    k = math.cos(math.radians(p[1]))
    ax, ay = (a[0] - p[0]) * k * 111320, (a[1] - p[1]) * 110540
    bx, by = (b[0] - p[0]) * k * 111320, (b[1] - p[1]) * 110540
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0.0 if L == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / L))
    return math.hypot(ax + t * dx, ay + t * dy)


def river_name(tags: dict) -> str | None:
    return tags.get("name:zh") or tags.get("name") or tags.get("name:en")


def haversine_km(a, b) -> float:
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dl = math.radians(b[0] - a[0])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(h))


def match_rivers(samples: list[list[float]], ways: list[dict], max_dist_m: float = 120.0) -> list[dict]:
    """samples：沿流向的采样点 [[lon,lat],…]；ways：Overpass way（含 geometry 与 tags）。
    每个采样点取最近的命名水系，连续同名合并，返回 [{name, kind, first_index, last_index}]。"""
    prepared = []
    for w in ways:
        tags = w.get("tags") or {}
        name = river_name(tags)
        geom = [(g["lon"], g["lat"]) for g in w.get("geometry", [])]
        if name and len(geom) >= 2:
            prepared.append((name, tags.get("waterway", ""), geom))
    out: list[dict] = []
    for i, p in enumerate(samples):
        best, best_d = None, max_dist_m
        for name, kind, geom in prepared:
            for a, b in zip(geom, geom[1:]):
                d = seg_dist_m(p, a, b)
                if d < best_d:
                    best, best_d = (name, kind), d
        if best is None:
            continue
        if out and out[-1]["name"] == best[0]:
            out[-1]["last_index"] = i
        else:
            out.append({"name": best[0], "kind": best[1], "first_index": i, "last_index": i})
    return out


def _in_ring(p, ring) -> bool:
    x, y = p
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def water_kind(tags: dict) -> str:
    w = tags.get("water", "")
    return {"reservoir": "reservoir", "pond": "pond", "lake": "lake", "river": "river_area", "canal": "canal"}.get(w, "lake")


def match_waters(samples: list[list[float]], ways: list[dict], max_dist_m: float = 60.0) -> list[dict]:
    """沿途的命名湖泊/水库/池塘（natural=water 的闭合 way）：采样点在面内或距边 ≤max_dist_m 视为流经。
    返回 [{name, kind, first_index, last_index}]（按首次出现排序）。大型多边形关系（relation）不在其中。"""
    found: dict[str, dict] = {}
    for w in ways:
        tags = w.get("tags") or {}
        name = river_name(tags)
        geom = [(g["lon"], g["lat"]) for g in w.get("geometry", [])]
        if not name or len(geom) < 4 or geom[0] != geom[-1]:
            continue
        hits = []
        for i, p in enumerate(samples):
            if _in_ring(p, geom) or any(seg_dist_m(p, a, b) <= max_dist_m for a, b in zip(geom, geom[1:])):
                hits.append(i)
        if hits and name not in found:
            found[name] = {"name": name, "kind": water_kind(tags), "first_index": hits[0], "last_index": hits[-1]}
    return sorted(found.values(), key=lambda r: r["first_index"])
