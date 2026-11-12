"""下载 USGS Astrogeology 的全球镶嵌图（公有领域），缩成等距圆柱投影、经度居中的 2048×1024 JPEG，
供太阳系工作区的卫星 / 矮行星近景球使用。

来源：https://astrogeology.usgs.gov/（USGS 行星地质科学中心 / PDS 影像节点，镜像在 asc-pds-services S3）。
用法：backend/.venv/Scripts/python.exe backend/scripts/build_moon_textures.py [名称 ...]
输出：frontend/public/solar/textures/moons/<名称>.jpg 与 manifest.json（目录 id → 文件、来源、说明）
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
BASE = "https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/"
OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "solar" / "textures" / "moons"
CACHE = Path(__file__).resolve().parent / ".moon_cache"
W, H = 2048, 1024

# 目录 id → (文件名前缀, USGS 文件, 说明)
TARGETS = {
    "io": (501, "Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif", "伽利略 SSI + 旅行者 全球彩色镶嵌 1 km"),
    "europa": (502, "Europa_Voyager_GalileoSSI_global_mosaic_500m.tif", "旅行者 + 伽利略 全球镶嵌 500 m"),
    "ganymede": (503, "Ganymede_Voyager_GalileoSSI_global_mosaic_1km.tif", "旅行者 + 伽利略 全球镶嵌 1 km"),
    "callisto": (504, "Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif", "旅行者 + 伽利略 全球镶嵌 1 km"),
    "enceladus": (602, "Enceladus_Cassini_ISS_Global_Mosaic_100m_HPF.tif", "卡西尼 ISS 全球镶嵌 100 m（高通滤波，对比增强）"),
    "tethys": (603, "Tethys_Cassini_mosaic_global_293m.tif", "卡西尼 ISS 全球镶嵌 293 m"),
    "dione": (604, "Dione_Cassini_Voyager_mosaic_global_154m.tif", "卡西尼 + 旅行者 全球镶嵌 154 m"),
    "rhea": (605, "Rhea_Cassini_Voyager_mosaic_global_417m.tif", "卡西尼 + 旅行者 全球镶嵌 417 m"),
    "titan": (606, "Titan_ISS_P19658_Mosaic_Global_4km.tif", "卡西尼 ISS 全球镶嵌 4 km（红外波段，透过大气）"),
    "iapetus": (608, "Iapetus_Cassini_Voyager_mosaic_global_783m.tif", "卡西尼 + 旅行者 全球镶嵌 783 m"),
    "triton": (801, "Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif", "旅行者 2 号 彩色镶嵌 600 m"),
    "charon": (901, "Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif", "新视野号 全球镶嵌 300 m"),
    "pluto": (999, "Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif", "新视野号 全球镶嵌 300 m"),
    "ceres": (2000001, "Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif", "黎明号 FC 全球镶嵌 20 ppd"),
}


def download(name: str, fname: str) -> Path:
    CACHE.mkdir(exist_ok=True)
    path = CACHE / fname
    if path.exists() and path.stat().st_size > 0:
        return path
    with httpx.stream("GET", BASE + fname, timeout=600, follow_redirects=True, headers={"User-Agent": "GGIP/1.0 personal-project texture fetch"}) as r:
        r.raise_for_status()
        with open(path, "wb") as fh:
            for chunk in r.iter_bytes(1 << 20):
                fh.write(chunk)
    return path


def center_longitude(fname: str) -> float:
    """读镶嵌图 .lbl 里的 CenterLongitude（图像中心对应的经度）：180 表示 0–360 域的整幅图，0° 经线在图像边缘。
    “PositiveWest” 只是经度标注方向，图像仍是东在右，所以不需要翻转。"""
    try:
        text = httpx.get(BASE + fname.rsplit(".", 1)[0] + ".lbl", timeout=60, follow_redirects=True).text
    except httpx.HTTPError:
        return 0.0
    for line in text.splitlines():
        if "CenterLongitude" in line and "=" in line:
            try:
                return float(line.split("=")[1].strip())
            except ValueError:
                pass
    return 0.0


def to_equirect(path: Path, fname: str) -> Image.Image:
    img = Image.open(path)
    center = center_longitude(fname)
    mode = img.mode
    if mode in ("I;16", "I;16B", "I", "F"):
        arr = np.asarray(img, dtype=np.float32)
        lo, hi = np.percentile(arr[arr > 0], [1, 99]) if (arr > 0).any() else (0, 1)
        img = Image.fromarray(np.clip((arr - lo) / max(1e-6, hi - lo) * 255, 0, 255).astype("uint8"))
    elif mode == "P":
        img = img.convert("RGB")
    elif mode == "RGBA":
        img = img.convert("RGB")
    elif mode not in ("L", "RGB"):
        img = img.convert("RGB")
    w, h = img.size
    # 纬度覆盖不足 180°（高宽比 < 0.5）时上下补黑
    if h < w * 0.49:
        canvas = Image.new(img.mode, (w, w // 2), 0)
        canvas.paste(img, (0, (w // 2 - h) // 2))
        img = canvas
    img = img.resize((W, H), Image.LANCZOS)
    img = fill_gaps(img)
    # 图像中心是 180° 经线：滚动半幅，使 0° 经线在图像中心（Cesium 椭球 u=0.5 为 0° 经度）
    if abs(center - 180.0) < 1.0:
        arr = np.asarray(img)
        img = Image.fromarray(np.roll(arr, W // 2, axis=1))
    return img.convert("RGB")


def fill_gaps(img: Image.Image) -> Image.Image:
    """全球镶嵌里未覆盖的区域是纯黑（如冥卫一、海卫一的极区）：贴到球上会变成黑块，用有效像素的平均色填平。"""
    arr = np.asarray(img.convert("RGB")).astype(np.float32)
    dark = arr.max(axis=2) < 6
    if dark.mean() < 0.01:
        return img.convert("RGB")
    mean = arr[~dark].mean(axis=0) if (~dark).any() else np.array([128, 128, 128], dtype=np.float32)
    # 只填「成片」的黑区：先按行 / 列是否整段黑判断，避免把暗特征（如陨坑阴影）也抹掉
    rows = dark.mean(axis=1) > 0.6
    out = arr.copy()
    out[rows] = mean
    # 其余黑点（零散缺口）用 0 → 平均色渐变
    out[dark & ~rows[:, None]] = out[dark & ~rows[:, None]] * 0 + mean
    return Image.fromarray(out.astype("uint8"))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    manifest = {}
    mpath = OUT / "manifest.json"
    if mpath.exists():
        manifest = json.loads(mpath.read_text(encoding="utf-8"))
    for name, (cid, fname, note) in TARGETS.items():
        if only and name not in only:
            continue
        try:
            src = download(name, fname)
            to_equirect(src, fname).save(OUT / f"{name}.jpg", quality=88, optimize=True)
            manifest[str(cid)] = {"file": f"{name}.jpg", "source": "USGS Astrogeology / NASA PDS", "note": note, "mosaic": fname}
            print("ok", name, (OUT / f"{name}.jpg").stat().st_size // 1024, "KB")
        except Exception as exc:  # noqa: BLE001
            print("FAIL", name, exc)
    mpath.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
