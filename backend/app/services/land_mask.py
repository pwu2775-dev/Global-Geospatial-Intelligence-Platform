"""陆地掩膜：把 Natural Earth 国家面栅格化成 0.25° 全球位图，供前端粒子流场（海流/海浪）避开陆地。

背景：海流/海浪网格只有 12×12=144 个点（点距约 2.7°），陆地点填零向量，近岸格子里一半海一半陆，
双线性插值会在陆地上算出非零流速，于是线条窜到婆罗洲、新几内亚的陆地上。网格太粗没法靠它自己判陆海，
需要一张独立的、精度高一个量级的陆地掩膜。

格式：WIDTH×HEIGHT 位，按行主序、每字节高位在前（np.packbits 默认），第 0 行是北纬 90°、第 0 列是经度 -180°，
1 = 陆地。0.25° 约 28 km，足以让粒子在海岸线处终止；比它小的岛屿会漏掉（不会误把海当陆）。
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable

import numpy as np
from PIL import Image, ImageDraw

from app.services import local_data

CELL = 0.25
WIDTH = int(360 / CELL)    # 1440
HEIGHT = int(180 / CELL)   # 720
SOURCE = "ne_50m_admin_0_countries.geojson"

# 路径 → (mtime_ns, size, bytes)；基础数据被重新下载/替换后自动失效
_cache: dict[str, tuple[int, int, bytes]] = {}


def _ring_px(ring: Iterable[Iterable[float]]) -> list[tuple[float, float]]:
    return [((p[0] + 180.0) / CELL, (90.0 - p[1]) / CELL) for p in ring]


def rasterize(geometries: Iterable[dict[str, Any] | None]) -> bytes:
    """Polygon/MultiPolygon 列表 → 位图字节。外环置陆、内环（湖/内海）置水；其他几何类型忽略。"""
    img = Image.new("L", (WIDTH, HEIGHT), 0)
    draw = ImageDraw.Draw(img)
    for g in geometries:
        if not g:
            continue
        if g.get("type") == "Polygon":
            polys = [g.get("coordinates") or []]
        elif g.get("type") == "MultiPolygon":
            polys = g.get("coordinates") or []
        else:
            continue
        for rings in polys:
            for i, ring in enumerate(rings):
                if len(ring) >= 3:
                    draw.polygon(_ring_px(ring), fill=255 if i == 0 else 0)
    return np.packbits(np.asarray(img) > 0).tobytes()


def build_from_geojson(path: Path) -> bytes:
    data = json.loads(path.read_text(encoding="utf-8"))
    return rasterize(f.get("geometry") for f in data.get("features", []))


def load() -> bytes | None:
    """读取并缓存掩膜；基础数据文件不存在返回 None。同步、较重（约 1 秒），调用方应放进线程。"""
    path = local_data.LOCAL_DATA_DIR / SOURCE
    try:
        st = path.stat()
    except OSError:
        return None
    key = str(path)
    hit = _cache.get(key)
    if hit and hit[0] == st.st_mtime_ns and hit[1] == st.st_size:
        return hit[2]
    mask = build_from_geojson(path)
    _cache[key] = (st.st_mtime_ns, st.st_size, mask)
    return mask
