"""把月球 LOLA、火星 MOLA 的数值高程写成统一的 float32 网格。

晕渲图和彩色图没有米数，不能反推高程，因此不读取 Trek / USGS 的
LOLA、MOLA 图片图层。

网格约定：北在上、行优先、小端 float32，单位米。
第 0 列的西边是西经 180°，第 0 行的北边是北纬 90°。
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

LOLA_DN_OFFSET = 20_000
LOLA_METERS_PER_DN = 0.5
LOLA_RADIUS_M = 1_737_400.0
MOLA_RADIUS_M = 3_396_000.0
TERRAIN_STEMS = {
    "moon": "moon_lola_16ppd",
    "mars": "mars_mola_16ppd",
}
MOLA_URL = (
    "https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/"
    "mgsl_300x/meg016/megt90n000eb.img"
)


def terrain_files(body: str) -> tuple[Path, Path]:
    """返回 (float32 网格, json 边车)。未知天体抛 KeyError。"""
    from app.services.local_data import LOCAL_DATA_DIR
    base = LOCAL_DATA_DIR / "solar" / "terrain" / TERRAIN_STEMS[body]
    return base.with_suffix(".f32"), base.with_suffix(".json")


def lola_uint16_to_meters(dn: np.ndarray) -> np.ndarray:
    """SVS 无符号半米高程：相对 1737.4 km 球面的米。"""
    return (dn.astype(np.float32) - np.float32(LOLA_DN_OFFSET)) * np.float32(LOLA_METERS_PER_DN)


def shift_longitude_origin_to_west_180(grid: np.ndarray) -> np.ndarray:
    """把西边为 0°、东边为 360° 的网格改成西边为 -180°。"""
    width = grid.shape[1]
    if width % 2:
        raise ValueError(f"经度列数必须是偶数，当前 {width}")
    mid = width // 2
    return np.concatenate((grid[:, mid:], grid[:, :mid]), axis=1)


def write_elevation_grid(path: Path, meters: np.ndarray, meta: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    grid = np.ascontiguousarray(meters, dtype="<f4")
    path.write_bytes(grid.tobytes())
    finite = grid[np.isfinite(grid)]
    sidecar = {
        **meta,
        "width": int(grid.shape[1]),
        "height": int(grid.shape[0]),
        "dtype": "float32",
        "endian": "little",
        "layout": "north-up row-major",
        "west_edge_deg": -180.0,
        "north_edge_deg": 90.0,
        "samples_per_degree": 16,
        "min_m": None if finite.size == 0 else round(float(finite.min()), 1),
        "max_m": None if finite.size == 0 else round(float(finite.max()), 1),
        "bytes": path.stat().st_size,
    }
    path.with_suffix(".json").write_text(json.dumps(sidecar, ensure_ascii=False, indent=2), encoding="utf-8")


def convert_lola_uint_tiff(source: Path, output: Path) -> dict:
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(source) as image:
        if image.size != (5760, 2880) or image.mode != "I;16":
            raise ValueError(f"不是 SVS ldem_16_uint：{image.size} {image.mode}")
        dn = np.asarray(image, dtype=np.uint16)
    meters = lola_uint16_to_meters(dn)
    write_elevation_grid(output, meters, {
        "body": "moon",
        "radius_m": LOLA_RADIUS_M,
        "vertical_datum": "meters above the 1737.4 km reference sphere",
        "source_name": "NASA SVS CGI Moon Kit / LOLA ldem_16_uint.tif",
        "source_url": "https://svs.gsfc.nasa.gov/4720",
        "source_file": str(source),
    })
    return json.loads(output.with_suffix(".json").read_text(encoding="utf-8"))


def convert_mola_megdr(source: Path, output: Path) -> dict:
    raw = np.fromfile(source, dtype=">i2")
    if raw.size != 5760 * 2880:
        raise ValueError(f"MOLA 16 点/度地形应有 {5760 * 2880} 个样本，实际 {raw.size}")
    grid = shift_longitude_origin_to_west_180(raw.reshape(2880, 5760))
    meters = grid.astype(np.float32)
    write_elevation_grid(output, meters, {
        "body": "mars",
        "radius_m": MOLA_RADIUS_M,
        "vertical_datum": "meters above the MOLA areoid (GMM3 degree 50), not the 3396.19 km sphere",
        "source_name": "MGS MOLA MEGDR topography megt90n000eb",
        "source_url": MOLA_URL,
        "source_file": str(source),
        "published_range_m": [-8177, 21171],
    })
    return json.loads(output.with_suffix(".json").read_text(encoding="utf-8"))
