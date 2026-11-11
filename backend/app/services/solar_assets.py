"""公开行星贴图下载目录，独立于 NASA Eyes 站点资产。

来源与授权：https://www.solarsystemscope.com/textures/ （CC BY 4.0）。
作者对原始影像作了调色，未测绘部分有补绘；只用于天体可视化，不作测绘底图。
"""

TEXTURES = (
    ("mercury", "水星", "mercury.jpg", "2k_mercury.jpg"),
    ("venus", "金星云层", "venus.jpg", "2k_venus_atmosphere.jpg"),
    ("earth", "地球昼面", "earth_day.jpg", "2k_earth_daymap.jpg"),
    ("moon", "月球", "moon.jpg", "2k_moon.jpg"),
    ("mars", "火星", "mars.jpg", "2k_mars.jpg"),
    ("jupiter", "木星", "jupiter.jpg", "2k_jupiter.jpg"),
    ("saturn", "土星", "saturn.jpg", "2k_saturn.jpg"),
    ("saturn-ring", "土星环", "saturn_ring.png", "2k_saturn_ring_alpha.png"),
    ("uranus", "天王星", "uranus.jpg", "2k_uranus.jpg"),
    ("neptune", "海王星", "neptune.jpg", "2k_neptune.jpg"),
)
TEXTURE_BASE_URL = "https://www.solarsystemscope.com/textures/download/"

# NASA Eyes 的公开配置使用六面立方贴图；面顺序为 +X,+Y,-X,-Y,+Z,-Z。
# 保留原图，本地只做投影转换，不复制其应用程序或星历二进制。
EYES_BASE = "https://eyes.nasa.gov/assets/static/"
EYES_MAPS = (
    ("mercury", "水星", 512, "png"), ("venus", "金星", 512, "png"),
    ("earth", "地球", 512, "png"), ("moon", "月球", 512, "png"),
    ("mars", "火星", 512, "png"), ("jupiter", "木星", 512, "jpg"),
    ("saturn", "土星", 512, "png"), ("uranus", "天王星", 256, "png"),
    ("neptune", "海王星", 256, "png"),
    ("earth", "地球高清", 4096, "png"), ("moon", "月球高清", 4096, "png"),
    ("mars", "火星高清", 4096, "png"),
)


def eyes_id(body: str, size: int) -> str:
    return f"solar-eyes-{body}" + ("-hd" if size == 4096 else "")


def eyes_filename(body: str, size: int) -> str:
    return f"nasa_{body}" + ("_hd" if size == 4096 else "") + ".jpg"


def cube_to_equirectangular(faces, width: int):
    """NASA 的六面图按经纬方向双线性采样。分块处理，避免高清转换占用数 GB。"""
    import numpy as np
    from PIL import Image

    if len(faces) != 6 or any(f.size != faces[0].size for f in faces):
        raise ValueError("需要六张同尺寸立方贴图")
    if faces[0].width != faces[0].height or width < 4 or width % 2:
        raise ValueError("源面必须为正方形，输出宽度必须为偶数")
    maps = [np.asarray(f.convert("RGB")) for f in faces]
    size = maps[0].shape[0]
    height = width // 2
    output = np.empty((height, width, 3), dtype=np.uint8)
    lon = (np.arange(width) + 0.5) / width * (2 * np.pi) - np.pi
    for row in range(0, height, 32):
        end = min(row + 32, height)
        lat = np.pi / 2 - (np.arange(row, end) + 0.5) / height * np.pi
        x = np.cos(lat[:, None]) * np.cos(lon)
        y = np.cos(lat[:, None]) * np.sin(lon)
        z = np.broadcast_to(np.sin(lat[:, None]), x.shape)
        major = np.argmax(np.abs(np.stack([x, y, z])), axis=0)
        face = np.where(major == 0, np.where(x >= 0, 0, 2),
                        np.where(major == 1, np.where(y >= 0, 1, 3), np.where(z >= 0, 4, 5)))
        # 每面的横轴、纵轴、法线来自 Eyes 公开的立方投影布局。
        us, vs, ds = (y, -x, -y, x, y, y), (z, z, z, z, -x, x), (x, y, -x, -y, z, -z)
        block = output[row:end]
        for index, data in enumerate(maps):
            mask = face == index
            u = np.clip((us[index][mask] / ds[index][mask] + 1) * size / 2 - 0.5, 0, size - 1)
            v = np.clip((1 - vs[index][mask] / ds[index][mask]) * size / 2 - 0.5, 0, size - 1)
            u0, v0 = u.astype(int), v.astype(int)
            u1, v1 = np.minimum(u0 + 1, size - 1), np.minimum(v0 + 1, size - 1)
            a, b = (u - u0)[:, None], (v - v0)[:, None]
            block[mask] = np.rint((data[v0, u0]*(1-a)+data[v0, u1]*a)*(1-b)
                                  +(data[v1, u0]*(1-a)+data[v1, u1]*a)*b).astype(np.uint8)
    return Image.fromarray(output)


async def download_eyes_texture(dataset_id, target, progress):
    import asyncio
    import hashlib
    import json
    import httpx
    from PIL import Image

    body, _name, size, ext = next(row for row in EYES_MAPS if eyes_id(row[0], row[2]) == dataset_id)
    source_dir = target.parent / "eyes-source" / body / str(size)
    source_dir.mkdir(parents=True, exist_ok=True)
    records, faces = [], []
    progress.update(state="downloading", phase="download", fraction=0, bytes_done=0, error=None)
    async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
        for face in range(6):
            url = f"{EYES_BASE}maps/{body}/color_{size}_{face}.{ext}"
            path = source_dir / f"{face}.{ext}"
            if not path.exists():
                response = await client.get(url, headers={"User-Agent": "GGIP/1.0"})
                response.raise_for_status()
                part = path.with_suffix(path.suffix + ".part")
                part.write_bytes(response.content)
                try:
                    with Image.open(part) as im:
                        if im.size != (size, size):
                            raise ValueError("NASA 贴图尺寸与清单不符")
                        im.verify()
                    part.replace(path)
                finally:
                    part.unlink(missing_ok=True)
            with Image.open(path) as im:
                faces.append(im.convert("RGB"))
            records.append({"url": url, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
            progress.update(fraction=(face+1)/7, message=f"NASA Eyes {body} · {face+1}/6 面")
    progress.update(state="building", phase="build", message="正在转换等距圆柱投影")
    def build():
        image = cube_to_equirectangular(faces, min(8192, size*4))
        part = target.with_suffix(".jpg.part")
        try:
            image.save(part, format="JPEG", quality=95, subsampling=0)
            part.replace(target)
        finally:
            part.unlink(missing_ok=True)
            image.close()
            for face in faces:
                face.close()
        target.with_suffix(".source.json").write_text(json.dumps({
            "credit": "Courtesy NASA/JPL-Caltech", "source": "NASA Eyes on the Solar System",
            "source_faces": records, "source_size": size,
            "transformation": "Cube faces to equirectangular, bilinear resampling; JPEG quality 95",
            "usage": "https://www.nasa.gov/nasa-brand-center/images-and-media/",
        }, indent=2), encoding="utf-8")
    await asyncio.to_thread(build)
    return {"etag": None, "last_modified": None}
