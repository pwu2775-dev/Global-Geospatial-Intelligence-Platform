"""AWS Terrarium DEM 瓦片工具（纯函数，不联网）。

瓦片 URL：https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
像素编码：elevation_m = R*256 + G + B/256 - 32768，瓦片 256×256，Web Mercator 切分。
"""

from __future__ import annotations

import io
import math

import numpy as np
from PIL import Image

TILE_SIZE = 256
TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

BBox = tuple[float, float, float, float]  # (west, south, east, north)


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[float, float]:
    """经纬度 → 小数瓦片坐标 (fx, fy)（Web Mercator，fy 向南增大）。"""
    n = 2 ** z
    fx = (lon + 180) / 360 * n
    lat_clamped = max(-85.05112878, min(85.05112878, lat))
    lat_rad = math.radians(lat_clamped)
    fy = (1 - math.asinh(math.tan(lat_rad)) / math.pi) / 2 * n
    return (fx, fy)


def tiles_for_bbox(bbox: BBox, z: int) -> list[tuple[int, int]]:
    """覆盖 bbox 的所有瓦片 (x, y)，含边界瓦片，按 (y, x) 升序。"""
    west, south, east, north = bbox
    n = 2 ** z
    x0 = math.floor(lonlat_to_tile(west, 0, z)[0])
    x1 = math.floor(lonlat_to_tile(east, 0, z)[0])
    y0 = math.floor(lonlat_to_tile(0, north, z)[1])
    y1 = math.floor(lonlat_to_tile(0, south, z)[1])
    x0 = max(0, min(n - 1, x0))
    x1 = max(0, min(n - 1, x1))
    y0 = max(0, min(n - 1, y0))
    y1 = max(0, min(n - 1, y1))
    tiles = []
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            tiles.append((x, y))
    tiles.sort(key=lambda t: (t[1], t[0]))
    return tiles


def pick_zoom(bbox: BBox, cols: int) -> int:
    """选一个缩放级别，使一个格（bbox 东西宽 / cols）约对应 1~2 个 DEM 像素，范围限制在 [8, 13]。"""
    west, south, east, north = bbox
    cell_deg = (east - west) / cols
    z = math.ceil(math.log2(360 / (256 * cell_deg)))
    return max(8, min(13, z))


def decode_terrarium(png_bytes: bytes, tile_size: int = TILE_SIZE) -> np.ndarray:
    """解码 Terrarium 瓦片（PNG/WebP）→ (tile_size, tile_size) float32 海拔（米）。AWS 是 256，Mapterhorn 是 512。"""
    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    if img.size != (tile_size, tile_size):
        raise ValueError(f"Expected {tile_size}x{tile_size} tile, got {img.size[0]}x{img.size[1]}")
    arr = np.array(img, dtype=np.uint8)
    R = arr[:, :, 0].astype(np.float32)
    G = arr[:, :, 1].astype(np.float32)
    B = arr[:, :, 2].astype(np.float32)
    h = R * 256 + G + B / 256 - 32768
    return h.astype(np.float32)


def sample_elevation(
    tiles: dict[tuple[int, int], np.ndarray], z: int, bbox: BBox, cols: int, rows: int,
) -> np.ndarray:
    """在 bbox 的 rows×cols 格心处对拼接后的瓦片做双线性采样 → (rows, cols) float32。

    行优先，row 0 = 最北，col 0 = 最西；缺失的瓦片区域返回 NaN（不静默填 0）。
    """
    west, south, east, north = bbox
    result = np.full((rows, cols), np.nan, dtype=np.float32)
    world_size = 256 * (2 ** z)

    for r in range(rows):
        lat = north - (r + 0.5) / rows * (north - south)
        for c in range(cols):
            lon = west + (c + 0.5) / cols * (east - west)
            fx, fy = lonlat_to_tile(lon, lat, z)
            gx = fx * 256 - 0.5
            gy = fy * 256 - 0.5
            X0 = int(math.floor(gx))
            Y0 = int(math.floor(gy))
            wx = gx - X0
            wy = gy - Y0
            X1 = X0 + 1
            Y1 = Y0 + 1

            # Clamp global pixel coords to [0, world_size - 1]
            X0_c = max(0, min(world_size - 1, X0))
            X1_c = max(0, min(world_size - 1, X1))
            Y0_c = max(0, min(world_size - 1, Y0))
            Y1_c = max(0, min(world_size - 1, Y1))

            # Tile indices for the four corners (clamped)
            def get_val(gx_c, gy_c):
                tx = gx_c // 256
                ty = gy_c // 256
                lx = int(gx_c % 256)
                ly = int(gy_c % 256)
                key = (tx, ty)
                if key not in tiles:
                    return np.nan
                return float(tiles[key][ly, lx])

            v00 = get_val(X0_c, Y0_c)
            v10 = get_val(X1_c, Y0_c)
            v01 = get_val(X0_c, Y1_c)
            v11 = get_val(X1_c, Y1_c)

            if np.isnan(v00) or np.isnan(v10) or np.isnan(v01) or np.isnan(v11):
                result[r, c] = np.nan
            else:
                bottom = v00 * (1 - wx) + v10 * wx
                top = v01 * (1 - wx) + v11 * wx
                result[r, c] = bottom * (1 - wy) + top * wy

    return result
