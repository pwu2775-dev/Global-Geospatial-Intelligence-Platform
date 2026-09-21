"""城市热环境分析——后端输入拼装（设计见 docs/urban-thermal-analysis-design.md §四）。

本模块只负责把真实上游数据（Esri 10 m 土地利用、OSM、Open-Meteo、AWS Terrarium DEM）
整理成前端模型的输入格网，不含任何温度模型。数据诚实性约束：
  - 土地利用 / 气象不可用 → 抛 InputsUnavailable（API 层转 503），不给替代数据；
  - OSM / 海温 / DEM 不可用 → 对应因子置零，并在 sources 与 notes 里如实标注。

格网约定：行优先，row 0 = 最北，col 0 = 最西。
纯函数（grid_spec / landcover_fractions / 光栅化 / large_water_fields 等）可独立单测。
"""

from __future__ import annotations

import asyncio
import io
import math
from datetime import date as date_cls
from datetime import timedelta

import httpx
import numpy as np
from PIL import Image
from scipy import ndimage
from shapely import contains_xy
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union

from app.services import terrarium

ESRI_LC_URL = (
    "https://ic.imagery1.arcgis.com/arcgis/rest/services/"
    "Sentinel2_10m_LandCover/ImageServer/exportImage"
)
OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
MARINE_URL = "https://marine-api.open-meteo.com/v1/marine"
UA = {"User-Agent": "GGIP/1.0"}

KM_PER_DEG = 111.32
SUB = 4  # 每格 4×4 土地利用子格
CTX_SIZE = 96  # 上下文粗栅格边长
LARGE_WATER_KM2 = 5.0
COAST_KM = 3.0
WIDE_RIVER_M = 100.0
DEFAULT_WIDTH_M = {"river": 60.0, "canal": 20.0}
NEAR_NONE_KM = 999.0  # 域内无大水体时的距离占位（配合 water_kind_nearest=0）

# Esri Sentinel-2 10 m 类别 → 因子
_LC_WATER, _LC_TREE, _LC_FLOODED, _LC_CROP = 1, 2, 4, 5
_LC_BUILT, _LC_BARE, _LC_GRASS = 7, 8, 11
_LC_MISSING = (0, 9, 10)  # 无数据 / 雪 / 云

BBox = tuple[float, float, float, float]


class InputsUnavailable(Exception):
    """关键输入（土地利用 / 气象）不可用；API 层转 503。"""


# ── 格网几何 ───────────────────────────────────────────────────────────


def _bbox_from_center(lat: float, lon: float, half_w_km: float, half_h_km: float) -> BBox:
    dlat = half_h_km / KM_PER_DEG
    dlon = half_w_km / (KM_PER_DEG * max(math.cos(math.radians(lat)), 0.01))
    return (
        round(lon - dlon, 6), round(max(lat - dlat, -90.0), 6),
        round(lon + dlon, 6), round(min(lat + dlat, 90.0), 6),
    )


def _bbox_around(lat: float, lon: float, half_km: float) -> BBox:
    return _bbox_from_center(lat, lon, half_km, half_km)


def bbox_size_km(bbox: BBox) -> tuple[float, float]:
    """(东西宽, 南北高) km；东西宽取中纬度处。"""
    w, s, e, n = bbox
    mid = math.radians((s + n) / 2)
    return (e - w) * KM_PER_DEG * math.cos(mid), (n - s) * KM_PER_DEG


def grid_spec(lat: float, lon: float, radius_km: float) -> dict:
    """cell_m = max(250, 50R)，cols = rows = ceil(2000R / cell_m)（≤ 40）。"""
    cell_m = max(250.0, 50.0 * radius_km)
    n = math.ceil(2000.0 * radius_km / cell_m)
    return {
        "cols": n, "rows": n, "cell_m": cell_m,
        "bbox": list(_bbox_around(lat, lon, radius_km)), "center": [lon, lat],
    }


def bbox_grid_spec(bbox: BBox) -> dict:
    """手动选区格网：cell_m = max(250, 最长边/40)，cols/rows 分别按东西/南北向取整（可不同，≤ 40）。"""
    w, s, e, n = bbox
    width_km, height_km = bbox_size_km(bbox)
    cell_m = max(250.0, max(width_km, height_km) * 1000.0 / 40.0)
    return {
        "cols": min(math.ceil(width_km * 1000.0 / cell_m - 1e-9), 40),
        "rows": min(math.ceil(height_km * 1000.0 / cell_m - 1e-9), 40),
        "cell_m": cell_m, "bbox": [round(v, 6) for v in bbox],
        "center": [round((w + e) / 2, 6), round((s + n) / 2, 6)],
    }


def context_bbox(lat: float, lon: float, radius_km: float) -> BBox:
    """上下文范围：分析范围外扩 max(10 km, 0.5R)。"""
    return _bbox_around(lat, lon, radius_km + max(10.0, 0.5 * radius_km))


def context_bbox_for_bbox(bbox: BBox) -> BBox:
    """手动选区的上下文范围：外扩 max(10 km, 0.5·R_eq)，R_eq = 最长边/2。"""
    w, s, e, n = bbox
    width_km, height_km = bbox_size_km(bbox)
    margin = max(10.0, 0.5 * (max(width_km, height_km) / 2.0))
    return _bbox_from_center(
        (s + n) / 2, (w + e) / 2, width_km / 2 + margin, height_km / 2 + margin)


# ── 土地利用 ───────────────────────────────────────────────────────────


def parse_landcover_tiff(data: bytes) -> np.ndarray:
    """Esri exportImage(format=tiff, U8) → (H, W) uint8 类别栅格，row 0 = 北。"""
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception as exc:  # noqa: BLE001 — Pillow 抛多种异常，统一转 ValueError
        raise ValueError(f"土地利用栅格无法解析: {exc}") from exc
    if img.mode not in ("L", "P"):
        raise ValueError(f"土地利用栅格模式异常: {img.mode}")
    return np.array(img.convert("L"), dtype=np.uint8)


def _block_mean(mask: np.ndarray, rows: int, cols: int, sub: int = SUB) -> np.ndarray:
    return mask.reshape(rows, sub, cols, sub).astype(np.float64).mean(axis=(1, 3))


def landcover_fractions(
    class_grid: np.ndarray, cols: int, rows: int, water_kind_px: np.ndarray | None = None,
) -> dict[str, np.ndarray]:
    """每格取其 4×4 子格的类别比例，返回 (rows, cols) 的比例场。

    键：impervious / tree / grass_crop / bare / water（总水面），以及
    water_sea / water_lake（水面按 water_kind_px 拆分：1=海，其余=湖/池塘）。
    9/10（雪/云）及 0（无数据）视为缺测，按该格其余类别比例填充；整格缺测则用域内比例。
    逐格 impervious+tree+grass_crop+bare+water = 1。
    """
    if class_grid.shape != (rows * SUB, cols * SUB):
        raise ValueError(f"类别栅格形状 {class_grid.shape} 与格网 {rows}x{cols}×{SUB} 不符")
    g = class_grid
    valid = ~np.isin(g, _LC_MISSING)
    if not valid.any():
        raise ValueError("土地利用栅格全部缺测")
    tree_m = (g == _LC_TREE) | (g == _LC_FLOODED)
    masks = {
        "impervious": g == _LC_BUILT,
        "tree": tree_m,
        "grass_crop": (g == _LC_CROP) | (g == _LC_GRASS),
        "bare": g == _LC_BARE,
        "water": g == _LC_WATER,
    }
    if water_kind_px is not None:
        masks["water_sea"] = (g == _LC_WATER) & (water_kind_px == 1)
    # 未归类的类别值（如 3/6）既非缺测也无对应因子：并入缺测，避免比例和 < 1
    known = np.zeros_like(valid)
    for k in ("impervious", "tree", "grass_crop", "bare", "water"):
        known |= masks[k]
    valid = valid & known

    vcnt = _block_mean(valid, rows, cols)  # 有效子格比例
    dom = {k: (masks[k] & valid).sum() / valid.sum() for k in masks}
    out: dict[str, np.ndarray] = {}
    for k, m in masks.items():
        cell = _block_mean(m & valid, rows, cols)
        with np.errstate(divide="ignore", invalid="ignore"):
            frac = np.where(vcnt > 0, cell / vcnt, dom[k])
        out[k] = frac
    if water_kind_px is None:
        out["water_sea"] = np.zeros((rows, cols))
    out["water_lake"] = np.clip(out["water"] - out["water_sea"], 0.0, 1.0)
    return out


# ── 几何光栅化 ─────────────────────────────────────────────────────────


def _cell_index(lon: np.ndarray, lat: np.ndarray, bbox: BBox, cols: int, rows: int):
    w, s, e, n = bbox
    c = np.floor((lon - w) / (e - w) * cols).astype(int)
    r = np.floor((n - lat) / (n - s) * rows).astype(int)
    ok = (c >= 0) & (c < cols) & (r >= 0) & (r < rows)
    return r, c, ok


def _line_samples(coords: list[tuple[float, float]], step_m: float, lat0: float):
    """沿折线按 step_m 间隔取样，返回 (lon, lat, 每点代表长度 m)。"""
    if len(coords) < 2:
        return np.empty(0), np.empty(0), 0.0
    # 度 → 米：经向按局部纬度 cos 折算，纬向 1°=111.32 km
    xs = np.array([p[0] for p in coords])
    ys = np.array([p[1] for p in coords])
    dx = np.diff(xs) * math.cos(math.radians(lat0)) * KM_PER_DEG * 1000.0
    dy = np.diff(ys) * KM_PER_DEG * 1000.0
    seg = np.hypot(dx, dy)
    length_m = float(seg.sum())
    if length_m <= 0:
        return np.empty(0), np.empty(0), 0.0
    n = max(2, int(math.ceil(length_m / step_m)))
    t = (np.arange(n) + 0.5) / n * length_m
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    lon = np.interp(t, cum, xs)
    lat = np.interp(t, cum, ys)
    return lon, lat, length_m / n


def rasterize_lines(
    lines: list[list[tuple[float, float]]], bbox: BBox, cols: int, rows: int,
    widths_m: list[float] | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """折线（(lon, lat) 序列）光栅化到格网。

    返回 (length_m, area_m2)：每格内折线总长度（m）与 Σ(宽度×长度)（m²，无宽度时为 0）。
    """
    w, s, e, n = bbox
    lat0 = (s + n) / 2
    cell_h = (n - s) * KM_PER_DEG * 1000.0 / rows
    cell_w = (e - w) * math.cos(math.radians(lat0)) * KM_PER_DEG * 1000.0 / cols
    step = max(min(cell_h, cell_w) / 4.0, 5.0)
    length = np.zeros((rows, cols))
    area = np.zeros((rows, cols))
    for i, coords in enumerate(lines):
        lon, lat, per = _line_samples(coords, step, lat0)
        if lon.size == 0:
            continue
        r, c, ok = _cell_index(lon, lat, bbox, cols, rows)
        np.add.at(length, (r[ok], c[ok]), per)
        if widths_m is not None:
            np.add.at(area, (r[ok], c[ok]), per * widths_m[i])
    return length, area


def rasterize_polygons(
    polygons: list[Polygon], bbox: BBox, cols: int, rows: int, sub: int = SUB,
) -> np.ndarray:
    """面要素光栅化：每格 sub×sub 子格中心点落入面内的比例（0..1）。"""
    w, s, e, n = bbox
    hit = np.zeros((rows * sub, cols * sub), dtype=bool)
    xs = w + (np.arange(cols * sub) + 0.5) / (cols * sub) * (e - w)
    ys = n - (np.arange(rows * sub) + 0.5) / (rows * sub) * (n - s)
    for poly in polygons:
        if poly.is_empty:
            continue
        minx, miny, maxx, maxy = poly.bounds
        c0 = max(int(np.searchsorted(xs, minx, side="left")), 0)
        c1 = min(int(np.searchsorted(xs, maxx, side="right")), cols * sub)
        # ys 递减：翻转后查
        r0 = max(int(np.searchsorted(-ys, -maxy, side="left")), 0)
        r1 = min(int(np.searchsorted(-ys, -miny, side="right")), rows * sub)
        if c0 >= c1 or r0 >= r1:
            continue
        gx, gy = np.meshgrid(xs[c0:c1], ys[r0:r1])
        hit[r0:r1, c0:c1] |= contains_xy(poly, gx, gy)
    return _block_mean(hit, rows, cols, sub)


def mask_from_lines(
    lines: list[list[tuple[float, float]]], bbox: BBox, size: int,
) -> np.ndarray:
    """折线 → size×size 布尔栅格（有线经过的像元）。用于海岸线距离场。"""
    length, _ = rasterize_lines(lines, bbox, size, size)
    return length > 0


# ── 大水体 / 距离场 ────────────────────────────────────────────────────


def large_water_fields(
    water_mask: np.ndarray, coast_mask: np.ndarray | None, ctx_bbox: BBox,
    min_area_km2: float = LARGE_WATER_KM2, coast_km: float = COAST_KM,
) -> dict[str, np.ndarray | float | bool]:
    """上下文栅格（(H, W) 布尔水面，row 0 = 北）→ 大水体判定与距离/方位场。

    连通域面积 ≥ min_area_km2 为大水体；其到海岸线（coast_mask 像元）最近距离
    ≤ coast_km（含相连）判为海(1)，否则湖(2)。coast_mask 为 None（海岸线缺失）时一律为湖。
    返回：kind (H,W int8：0 无/1 海/2 湖)、dist_km、bearing_deg（指向最近大水体，0=北顺时针）、
    kind_nearest (H,W int8，最近大水体像元的类别)、px_dx_km / px_dy_km。
    """
    h, w = water_mask.shape
    west, south, east, north = ctx_bbox
    lat_mid = (south + north) / 2
    dx_km = (east - west) * KM_PER_DEG * math.cos(math.radians(lat_mid)) / w
    dy_km = (north - south) * KM_PER_DEG / h
    labels, ncomp = ndimage.label(water_mask, structure=np.ones((3, 3), dtype=int))
    kind = np.zeros((h, w), dtype=np.int8)
    if ncomp:
        areas = ndimage.sum(water_mask, labels, index=np.arange(1, ncomp + 1)) * dx_km * dy_km
        if coast_mask is not None and coast_mask.any():
            dcoast = ndimage.distance_transform_edt(~coast_mask, sampling=(dy_km, dx_km))
            near_coast = ndimage.minimum(dcoast, labels, index=np.arange(1, ncomp + 1))
        else:
            near_coast = np.full(ncomp, np.inf)
        for i in range(ncomp):
            if areas[i] < min_area_km2:
                continue
            kind[labels == i + 1] = 1 if near_coast[i] <= coast_km else 2
    large = kind > 0
    if not large.any():
        return {
            "kind": kind, "dist_km": np.full((h, w), NEAR_NONE_KM),
            "bearing_deg": np.zeros((h, w)), "kind_nearest": np.zeros((h, w), dtype=np.int8),
            "px_dx_km": dx_km, "px_dy_km": dy_km, "has_large": False,
        }
    dist, (iy, ix) = ndimage.distance_transform_edt(
        ~large, sampling=(dy_km, dx_km), return_indices=True)
    yy, xx = np.indices((h, w))
    east_km = (ix - xx) * dx_km
    north_km = (yy - iy) * dy_km  # row 越小越靠北
    bearing = np.degrees(np.arctan2(east_km, north_km)) % 360.0
    bearing[large] = 0.0
    return {
        "kind": kind, "dist_km": dist, "bearing_deg": bearing,
        "kind_nearest": kind[iy, ix], "px_dx_km": dx_km, "px_dy_km": dy_km, "has_large": True,
    }


def resample_to_grid(field: np.ndarray, ctx_bbox: BBox, bbox: BBox, cols: int, rows: int):
    """把上下文栅格按格心最近邻取到分析格网 (rows, cols)。"""
    h, w = field.shape
    cw, cs, ce, cn = ctx_bbox
    aw, as_, ae, an = bbox
    lon = aw + (np.arange(cols) + 0.5) / cols * (ae - aw)
    lat = an - (np.arange(rows) + 0.5) / rows * (an - as_)
    ci = np.clip(np.floor((lon - cw) / (ce - cw) * w).astype(int), 0, w - 1)
    ri = np.clip(np.floor((cn - lat) / (cn - cs) * h).astype(int), 0, h - 1)
    return field[np.ix_(ri, ci)]


def subpixel_ctx_index(ctx_bbox: BBox, bbox: BBox, cols: int, rows: int, ctx_size: int):
    """分析格网 (rows*4, cols*4) 子格中心 → 上下文栅格像元索引 (ri, ci)。"""
    cw, cs, ce, cn = ctx_bbox
    aw, as_, ae, an = bbox
    lon = aw + (np.arange(cols * SUB) + 0.5) / (cols * SUB) * (ae - aw)
    lat = an - (np.arange(rows * SUB) + 0.5) / (rows * SUB) * (an - as_)
    ci = np.clip(np.floor((lon - cw) / (ce - cw) * ctx_size).astype(int), 0, ctx_size - 1)
    ri = np.clip(np.floor((cn - lat) / (cn - cs) * ctx_size).astype(int), 0, ctx_size - 1)
    return ri, ci


# ── OSM 解析 ───────────────────────────────────────────────────────────


def _geom(el: dict) -> list[tuple[float, float]]:
    return [(p["lon"], p["lat"]) for p in el.get("geometry") or []]


def _relation_polygons(el: dict) -> list[Polygon]:
    outers, inners = [], []
    for m in el.get("members") or []:
        coords = _geom(m)
        if len(coords) < 2:
            continue
        (outers if m.get("role") != "inner" else inners).append(LineString(coords))
    try:
        outer_polys = list(polygonize(unary_union(outers))) if outers else []
        inner_polys = list(polygonize(unary_union(inners))) if inners else []
    except Exception:  # noqa: BLE001 — 拓扑异常的关系直接丢弃，不影响其余要素
        return []
    if not outer_polys:
        return []
    shape = unary_union(outer_polys)
    if inner_polys:
        shape = shape.difference(unary_union(inner_polys))
    return [g for g in getattr(shape, "geoms", [shape]) if isinstance(g, Polygon)]


def _way_polygon(el: dict) -> Polygon | None:
    coords = _geom(el)
    if len(coords) < 4 or coords[0] != coords[-1]:
        return None
    poly = Polygon(coords)
    return poly if poly.is_valid else poly.buffer(0)


def _parse_width(tag: str | None) -> float | None:
    if not tag:
        return None
    try:
        return float(str(tag).split()[0].replace(",", "."))
    except ValueError:
        return None


def parse_osm(elements: list[dict]) -> dict:
    """Overpass 元素 → 分类几何。

    返回 rivers[(coords, width_m)]、water_polys、coast_lines、industrial_polys、roads(coords)。
    """
    rivers: list[tuple[list, float]] = []
    water_polys: list[Polygon] = []
    coast: list[list] = []
    industrial: list[Polygon] = []
    roads: list[list] = []
    for el in elements:
        tags = el.get("tags") or {}
        typ = el.get("type")
        if typ == "relation":
            polys = _relation_polygons(el)
            if tags.get("natural") == "water":
                water_polys.extend(polys)
            elif tags.get("landuse") == "industrial":
                industrial.extend(polys)
            continue
        if typ != "way":
            continue
        coords = _geom(el)
        if len(coords) < 2:
            continue
        ww = tags.get("waterway")
        if ww in ("river", "canal"):
            width = _parse_width(tags.get("width")) or DEFAULT_WIDTH_M[ww]
            rivers.append((coords, width))
        elif tags.get("natural") == "coastline":
            coast.append(coords)
        elif tags.get("natural") == "water":
            p = _way_polygon(el)
            if p is not None:
                water_polys.append(p)
        elif tags.get("landuse") == "industrial":
            p = _way_polygon(el)
            if p is not None:
                industrial.append(p)
        elif tags.get("highway") in {"motorway", "trunk", "primary", "secondary", "tertiary"}:
            roads.append(coords)
    return {
        "rivers": rivers, "water_polys": water_polys, "coast_lines": coast,
        "industrial_polys": industrial, "roads": roads,
    }


def overpass_query(bbox: BBox, ctx_bbox: BBox) -> str:
    w, s, e, n = bbox
    cw, cs, ce, cn = ctx_bbox
    a = f"({s},{w},{n},{e})"
    c = f"({cs},{cw},{cn},{ce})"
    return (
        "[out:json][timeout:45];("
        f'way["waterway"~"^(river|canal)$"]{a};'
        f'way["natural"="water"]{a};relation["natural"="water"]{a};'
        f'way["landuse"="industrial"]{a};relation["landuse"="industrial"]{a};'
        f'way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]{a};'
        f'way["natural"="coastline"]{c};'
        ");out geom;"
    )


def osm_factors(parsed: dict, bbox: BBox, cols: int, rows: int) -> dict[str, np.ndarray]:
    """OSM 几何 → 格网因子：river_frac / river_corridor / water_poly_frac / industrial / road_density。"""
    w, s, e, n = bbox
    lat0 = (s + n) / 2
    cell_area = (
        (n - s) * KM_PER_DEG * 1000.0 / rows
        * (e - w) * math.cos(math.radians(lat0)) * KM_PER_DEG * 1000.0 / cols
    )
    river_lines = [c for c, _ in parsed["rivers"]]
    widths = [wd for _, wd in parsed["rivers"]]
    _, river_area = rasterize_lines(river_lines, bbox, cols, rows, widths)
    river_frac = np.clip(river_area / cell_area, 0.0, 1.0)
    wide = [c for c, wd in parsed["rivers"] if wd >= WIDE_RIVER_M]
    wide_len, _ = rasterize_lines(wide, bbox, cols, rows)
    corridor = ndimage.binary_dilation(wide_len > 0, structure=np.ones((3, 3), dtype=bool))
    road_len, _ = rasterize_lines(parsed["roads"], bbox, cols, rows)
    density = road_len / (cell_area / 1e6) / 1000.0  # km / km²
    p95 = float(np.percentile(density, 95)) if density.size else 0.0
    ref = p95 if p95 > 0 else float(density.max())
    road_norm = np.clip(density / ref, 0.0, 1.0) if ref > 0 else np.zeros_like(density)
    return {
        "river_frac": river_frac,
        "river_corridor": corridor.astype(float),
        "water_poly_frac": rasterize_polygons(parsed["water_polys"], bbox, cols, rows),
        "industrial": rasterize_polygons(parsed["industrial_polys"], bbox, cols, rows),
        "road_density": road_norm,
    }


# ── 水面合并 ───────────────────────────────────────────────────────────


def merge_water_and_land(
    lc: dict[str, np.ndarray], river_frac: np.ndarray, water_poly_frac: np.ndarray,
) -> dict[str, np.ndarray]:
    """合并土地利用水面与 OSM 河流/水面，保证逐格各类比例之和为 1。

    河流面积先从「湖/池塘」水面里扣（Esri 10 m 已把宽河识别为水），不足部分额外占用陆地；
    OSM 水面多边形比土地利用多出的部分并入湖。陆地各类按 (1−水)/原陆地和 等比缩放。
    """
    sea = lc["water_sea"]
    lake = lc["water_lake"]
    taken = np.minimum(river_frac, lake)
    lake2 = lake - taken
    river = np.minimum(river_frac, 1.0 - sea - lake2)
    total_lc = sea + lake + 0.0
    extra = np.clip(water_poly_frac - total_lc, 0.0, None)
    lake2 = lake2 + np.minimum(extra, np.clip(1.0 - sea - lake2 - river, 0.0, None))
    water = sea + lake2 + river
    land_sum = lc["impervious"] + lc["tree"] + lc["grass_crop"] + lc["bare"]
    target = np.clip(1.0 - water, 0.0, 1.0)
    with np.errstate(divide="ignore", invalid="ignore"):
        scale = np.where(land_sum > 0, target / land_sum, 0.0)
    out = {k: lc[k] * scale for k in ("impervious", "tree", "grass_crop", "bare")}
    out.update(water_sea=sea, water_lake=lake2, water_river=river)
    return out


# ── 气象 ───────────────────────────────────────────────────────────────

_HOURLY = "temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,shortwave_radiation,cloud_cover"


def _today_utc() -> date_cls:
    return date_cls.today()


def resolve_mode(target: date_cls | None) -> tuple[str, date_cls | None]:
    """date 缺省 → forecast(今天)；早于 UTC 今日前一天 → archive；其余走 forecast。"""
    if target is None:
        return "forecast", None
    if target < _today_utc() - timedelta(days=1):
        return "archive", target
    return "forecast", target


def parse_weather(payload: dict, target_date: str | None, mode: str) -> dict:
    """Open-Meteo hourly → 目标日 24 小时 + 滞后均值。target_date=None 取最后一整天（今天）。"""
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    keys = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m",
            "wind_direction_10m", "shortwave_radiation", "cloud_cover"]
    if not times or any(k not in hourly or len(hourly[k]) != len(times) for k in keys):
        raise InputsUnavailable("气象数据缺失或结构异常，无法估算")
    if target_date is None:
        # forecast 且 past_days=3、forecast_days=1：今天即最后 24 项
        last_day = times[-1][:10]
        start = next((i for i, t in enumerate(times) if t.startswith(last_day)), -1)
    else:
        start = next((i for i, t in enumerate(times) if t.startswith(target_date)), -1)
    if start < 0 or start + 24 > len(times):
        raise InputsUnavailable("气象数据未覆盖目标日期，无法估算")
    sl = slice(start, start + 24)
    day = {k: hourly[k][sl] for k in keys}
    if any(v is None for arr in day.values() for v in arr):
        raise InputsUnavailable("目标日气象数据含缺测，无法估算")
    temp = [float(v) for v in day["temperature_2m"]]

    def _mean(a: int, b: int) -> float:
        vals = [v for v in hourly["temperature_2m"][max(a, 0):b] if v is not None]
        return float(np.mean(vals)) if vals else float(np.mean(temp))

    return {
        "time": list(times[sl]),
        "utc_offset_s": int(payload.get("utc_offset_seconds") or 0),
        "mode": mode,
        "temperature_2m": [round(v, 3) for v in temp],
        "humidity": [round(float(v), 3) for v in day["relative_humidity_2m"]],
        "wind_speed": [round(float(v), 3) for v in day["wind_speed_10m"]],
        "wind_dir": [round(float(v), 3) for v in day["wind_direction_10m"]],
        "shortwave": [round(float(v), 3) for v in day["shortwave_radiation"]],
        "cloud": [round(float(v) / 100.0, 3) for v in day["cloud_cover"]],
        "sst": None,
        "air_mean_24h": round(_mean(start - 24, start), 3),
        "air_mean_72h": round(_mean(start - 72, start), 3),
        "_date": times[start][:10],
    }


def parse_sst(payload: dict, date_str: str) -> list[float] | None:
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    vals = hourly.get("sea_surface_temperature") or []
    idx = [i for i, t in enumerate(times) if t.startswith(date_str)]
    if len(idx) != 24 or len(vals) != len(times):
        return None
    out = [vals[i] for i in idx]
    if any(v is None for v in out):
        return None
    return [round(float(v), 3) for v in out]


# ── 网络获取 ───────────────────────────────────────────────────────────


async def fetch_landcover(client: httpx.AsyncClient, bbox: BBox, width: int, height: int):
    r = await client.get(ESRI_LC_URL, params={
        "bbox": ",".join(str(v) for v in bbox), "bboxSR": 4326, "imageSR": 4326,
        "size": f"{width},{height}", "format": "tiff", "pixelType": "U8",
        "interpolation": "RSP_NearestNeighbor", "f": "image",
    }, timeout=60.0)
    r.raise_for_status()
    arr = parse_landcover_tiff(r.content)
    if arr.shape != (height, width):
        raise ValueError(f"土地利用栅格尺寸 {arr.shape} 与请求 {(height, width)} 不符")
    return arr


async def fetch_osm(client: httpx.AsyncClient, bbox: BBox, ctx_bbox: BBox) -> dict | None:
    query = overpass_query(bbox, ctx_bbox)
    for url in OVERPASS_URLS:
        try:
            r = await client.post(url, data={"data": query}, headers=UA, timeout=50.0)
            r.raise_for_status()
            return parse_osm((r.json() or {}).get("elements") or [])
        except (httpx.HTTPError, ValueError):
            continue
    return None


async def fetch_weather(client, lat: float, lon: float, target: date_cls | None, mode: str):
    params: dict = {
        "latitude": lat, "longitude": lon, "hourly": _HOURLY,
        "wind_speed_unit": "ms", "timezone": "auto",
    }
    if mode == "archive":
        assert target is not None
        params["start_date"] = (target - timedelta(days=3)).isoformat()
        params["end_date"] = target.isoformat()
        url = ARCHIVE_URL
    else:
        params["past_days"] = 3
        days_ahead = 0 if target is None else max((target - _today_utc()).days, 0)
        params["forecast_days"] = min(days_ahead + 2, 16) if target is not None else 1
        url = FORECAST_URL
    try:
        r = await client.get(url, params=params, timeout=30.0)
        r.raise_for_status()
        payload = r.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise InputsUnavailable(f"气象数据源不可用（Open-Meteo）: {exc}") from exc
    return parse_weather(payload, target.isoformat() if target else None, mode)


async def fetch_sst(client, lat: float, lon: float, date_str: str) -> list[float] | None:
    try:
        r = await client.get(MARINE_URL, params={
            "latitude": lat, "longitude": lon, "hourly": "sea_surface_temperature",
            "start_date": date_str, "end_date": date_str, "timezone": "auto",
        }, timeout=30.0)
        r.raise_for_status()
        return parse_sst(r.json(), date_str)
    except (httpx.HTTPError, ValueError):
        return None


async def fetch_dem(client, bbox: BBox, cols: int, rows: int) -> np.ndarray | None:
    """Terrarium 海拔 → (rows, cols)；任何瓦片缺失/异常 → None（不静默填 0）。"""
    try:
        z = terrarium.pick_zoom(bbox, cols)
        coords = terrarium.tiles_for_bbox(bbox, z)

        async def one(x: int, y: int):
            r = await client.get(
                terrarium.TERRARIUM_URL.format(z=z, x=x, y=y), timeout=30.0)
            r.raise_for_status()
            return (x, y), terrarium.decode_terrarium(r.content)

        tiles = dict(await asyncio.gather(*(one(x, y) for x, y in coords)))
        elev = terrarium.sample_elevation(tiles, z, bbox, cols, rows)
    except Exception:  # noqa: BLE001 — DEM 是可降级项，任何失败都如实标注
        return None
    if elev.shape != (rows, cols) or not np.isfinite(elev).all():
        return None
    return elev.astype(np.float64)


# ── 总装 ───────────────────────────────────────────────────────────────


def _r3(a: np.ndarray) -> list[float]:
    return np.round(np.asarray(a, dtype=np.float64), 3).ravel().tolist()


def assemble_factors(
    lc_grid: np.ndarray, ctx_grid: np.ndarray, spec: dict, ctx_bb: BBox,
    osm: dict | None, elev: np.ndarray | None,
) -> tuple[dict, dict, dict]:
    """纯计算：把各源栅格/几何合成 factors。返回 (factors, water_info, extra_notes)。"""
    cols, rows = spec["cols"], spec["rows"]
    bbox = tuple(spec["bbox"])
    coast_mask = None
    if osm is not None and osm["coast_lines"]:
        coast_mask = mask_from_lines(osm["coast_lines"], ctx_bb, CTX_SIZE)
    water_ctx = ctx_grid == _LC_WATER
    wf = large_water_fields(water_ctx, coast_mask, ctx_bb)

    ri, ci = subpixel_ctx_index(ctx_bb, bbox, cols, rows, CTX_SIZE)
    kind_px = wf["kind"][np.ix_(ri, ci)]
    lc = landcover_fractions(lc_grid, cols, rows, water_kind_px=kind_px)

    zeros = np.zeros((rows, cols))
    if osm is not None:
        of = osm_factors(osm, bbox, cols, rows)
    else:
        of = {k: zeros for k in
              ("river_frac", "river_corridor", "water_poly_frac", "industrial", "road_density")}
    fr = merge_water_and_land(lc, of["river_frac"], of["water_poly_frac"])
    imp = fr["impervious"]
    imax = float(imp.max())
    pop = imp / imax if imax > 0 else zeros
    factors = {
        "impervious": imp, "tree": fr["tree"], "grass_crop": fr["grass_crop"], "bare": fr["bare"],
        "water_sea": fr["water_sea"], "water_lake": fr["water_lake"],
        "water_river": fr["water_river"],
        "road_density": of["road_density"], "industrial": np.clip(of["industrial"], 0, 1),
        "pop_index": pop,
        "dist_water_km": resample_to_grid(wf["dist_km"], ctx_bb, bbox, cols, rows),
        "bearing_to_water_deg": resample_to_grid(wf["bearing_deg"], ctx_bb, bbox, cols, rows),
        "water_kind_nearest": resample_to_grid(wf["kind_nearest"], ctx_bb, bbox, cols, rows),
        "river_corridor": of["river_corridor"],
        "elev_m": elev if elev is not None else zeros,
    }
    return factors, wf, of


def _sea_point(wf: dict, ctx_bb: BBox, lat: float, lon: float) -> tuple[float, float] | None:
    """离中心最近的海（大水体 kind=1）像元中心，用于取海温。"""
    sea = wf["kind"] == 1
    if not sea.any():
        return None
    h, w = sea.shape
    cw, cs, ce, cn = ctx_bb
    ys, xs = np.nonzero(sea)
    plon = cw + (xs + 0.5) / w * (ce - cw)
    plat = cn - (ys + 0.5) / h * (cn - cs)
    k = int(np.argmin(((plon - lon) * math.cos(math.radians(lat))) ** 2 + (plat - lat) ** 2))
    return float(plat[k]), float(plon[k])


async def build_inputs(
    lat: float, lon: float, radius_km: float, target: date_cls | None,
) -> dict:
    """圆形范围（中心点 + 半径，外接正方形格网）。"""
    return await _build(grid_spec(lat, lon, radius_km), context_bbox(lat, lon, radius_km),
                        lat, lon, target)


async def build_inputs_bbox(bbox: BBox, target: date_cls | None) -> dict:
    """手动选区（cols 与 rows 可不同）。气象取包围盒中心。"""
    spec = bbox_grid_spec(bbox)
    return await _build(spec, context_bbox_for_bbox(bbox),
                        spec["center"][1], spec["center"][0], target)


async def _build(spec: dict, ctx_bb: BBox, lat: float, lon: float,
                 target: date_cls | None) -> dict:
    """拼装 ThermalInputs。土地利用 / 气象不可用抛 InputsUnavailable。"""
    cols, rows = spec["cols"], spec["rows"]
    bbox: BBox = tuple(spec["bbox"])  # type: ignore[assignment]
    mode, tdate = resolve_mode(target)

    async with httpx.AsyncClient() as client:
        results = await asyncio.gather(
            fetch_landcover(client, bbox, cols * SUB, rows * SUB),
            fetch_landcover(client, ctx_bb, CTX_SIZE, CTX_SIZE),
            fetch_weather(client, lat, lon, tdate, mode),
            fetch_osm(client, bbox, ctx_bb),
            fetch_dem(client, bbox, cols, rows),
            return_exceptions=True,
        )
        lc_grid, ctx_grid, meteo, osm, elev = results
        if isinstance(meteo, InputsUnavailable):
            raise meteo
        if isinstance(meteo, BaseException):
            raise InputsUnavailable(f"气象数据获取失败: {meteo}") from meteo
        for r in (lc_grid, ctx_grid):
            if isinstance(r, BaseException):
                raise InputsUnavailable(f"土地利用数据不可用（Esri Sentinel-2 10 m）: {r}") from r
        if isinstance(osm, BaseException):
            osm = None
        if isinstance(elev, BaseException):
            elev = None

        try:
            factors, wf, _ = assemble_factors(lc_grid, ctx_grid, spec, ctx_bb, osm, elev)
        except ValueError as exc:
            raise InputsUnavailable(f"土地利用数据无法使用: {exc}") from exc

        notes = ["人口强度为建成区比例估算"]
        sources = {
            "landcover": "ok", "osm": "ok" if osm is not None else "unavailable",
            "weather": "ok", "sst": "ok", "dem": "ok" if elev is not None else "unavailable",
            "coast": "ok" if osm is not None else "unavailable",
        }
        if osm is None:
            notes.append("OSM 数据不可用：道路、工业、河流与海岸线缺失，人为热项缺失，结果偏保守")
            if wf["has_large"]:
                notes.append("海岸线缺失：无法区分海与湖，大水体一律按湖处理")
                sources["sst"] = "unavailable"
        if elev is None:
            notes.append("DEM 数据不可用：海拔按 0 处理，地形项失效")
        if not wf["has_large"]:
            notes.append("分析范围及周边无大水体（≥5 km²），海陆风/水体调节项不适用")

        sea_pt = _sea_point(wf, ctx_bb, lat, lon) if osm is not None else None
        if sea_pt is not None:
            sst = await fetch_sst(client, sea_pt[0], sea_pt[1], meteo["_date"])
            if sst is None:
                sources["sst"] = "unavailable"
                notes.append("海温数据不可用：海水温退回近 72 小时气温均值")
            meteo["sst"] = sst
    meteo.pop("_date", None)
    notes.append("气象为预报值" if mode == "forecast" else "气象为再分析历史值（Open-Meteo archive）")

    int_keys = ("water_kind_nearest", "river_corridor")
    return {
        "grid": spec,
        "factors": {
            k: (np.rint(v).astype(int).ravel().tolist() if k in int_keys else _r3(v))
            for k, v in factors.items()
        },
        "meteo": meteo,
        "sources": sources,
        "notes": notes,
    }
