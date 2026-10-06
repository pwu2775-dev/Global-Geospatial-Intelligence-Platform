"""把等距柱状投影的 Radiance .hdr 全景图转成 Cesium 天空盒用的 6 张立方体面图（sRGB JPEG）。

用法：python hdri_to_cubemap.py <in.hdr> <out_dir> [face_size=2048] [exposure=auto] [--stats] [--stars]

--stars：把点状星星检测出来另存 stars.json（前端画成锐利的点图元），面图里抹掉星点只留银河弥散光。
原因：全景图 6000px 宽约 16.7px/度，屏幕约 33px/度，直接当贴图星星会被放大成模糊的斑。

面的方向约定（核对自 @cesium/engine 源码，见 docs）：Cesium 的 loadCubeMap 以 flipY:true 读入图片，
即标准 OpenGL 立方体贴图约定（+X 面：s=-z、t=-y …）再上下翻转一次。约定不对的话面与面之间会有接缝。
只依赖 numpy + Pillow。
"""
import sys, os
import numpy as np
from PIL import Image


def read_hdr(path):
    with open(path, "rb") as f:
        data = f.read()
    # 头部到空行为止，下一行是分辨率 "-Y H +X W"
    pos = data.index(b"\n\n") + 2
    eol = data.index(b"\n", pos)
    parts = data[pos:eol].split()
    assert parts[0] == b"-Y" and parts[2] == b"+X", parts
    h, w = int(parts[1]), int(parts[3])
    pos = eol + 1
    img = np.empty((h, w, 4), dtype=np.uint8)
    buf = memoryview(data)
    for y in range(h):
        # 新式 RLE：2 2 hi lo，然后 4 个通道各自游程编码
        assert buf[pos] == 2 and buf[pos + 1] == 2, f"仅支持新式 RLE（行 {y}）"
        assert (buf[pos + 2] << 8 | buf[pos + 3]) == w
        pos += 4
        for c in range(4):
            x = 0
            row = img[y, :, c]
            while x < w:
                n = buf[pos]
                pos += 1
                if n > 128:
                    n -= 128
                    row[x:x + n] = buf[pos]
                    pos += 1
                else:
                    row[x:x + n] = np.frombuffer(buf[pos:pos + n], dtype=np.uint8)
                    pos += n
                x += n
    e = img[..., 3].astype(np.int32)
    scale = np.where(e == 0, 0.0, np.ldexp(1.0, e - 136)).astype(np.float32)
    return img[..., :3].astype(np.float32) * scale[..., None]


def face_dirs(face, n):
    # Cesium 约定：图片第 v 行（自上而下）对应 OpenGL t = 1 - v
    s = (np.arange(n) + 0.5) / n
    sc = 2 * s[None, :] - 1                     # 列 -> s
    tc = 2 * (1 - s[:, None]) - 1               # 行 -> t（翻转）
    sc, tc = np.broadcast_arrays(sc, tc)
    one = np.ones_like(sc)
    return {
        "px": (one, -tc, -sc),
        "nx": (-one, -tc, sc),
        "py": (sc, one, tc),
        "ny": (sc, -one, -tc),
        "pz": (sc, -tc, one),
        "nz": (-sc, -tc, -one),
    }[face]


def sample_equirect(hdr, dx, dy, dz):
    h, w, _ = hdr.shape
    lon = np.arctan2(dy, dx)
    lat = np.arcsin(dz / np.sqrt(dx * dx + dy * dy + dz * dz))
    u = (lon / (2 * np.pi) + 0.5) * w - 0.5
    v = (0.5 - lat / np.pi) * h - 0.5
    x0 = np.floor(u).astype(np.int64); y0 = np.floor(v).astype(np.int64)
    fx = (u - x0)[..., None]; fy = (v - y0)[..., None]
    x1 = (x0 + 1) % w; x0 %= w                  # 经度环绕
    y0c = np.clip(y0, 0, h - 1); y1c = np.clip(y0 + 1, 0, h - 1)
    top = hdr[y0c, x0] * (1 - fx) + hdr[y0c, x1] * fx
    bot = hdr[y1c, x0] * (1 - fx) + hdr[y1c, x1] * fx
    return top * (1 - fy) + bot * fy


def to_srgb(lin):
    lin = np.clip(lin, 0, 1)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def box_blur(a, r):
    """(2r+1)^2 方框平均，积分图实现，边缘复制填充。"""
    p = np.pad(a, r, mode="edge").astype(np.float64)
    s = p.cumsum(0).cumsum(1)
    s = np.pad(s, ((1, 0), (1, 0)))
    k = 2 * r + 1
    h, w = a.shape
    return ((s[k:k + h, k:k + w] - s[:h, k:k + w] - s[k:k + h, :w] + s[:h, :w]) / (k * k)).astype(np.float32)


def extract_stars(hdr, max_stars, out_json):
    """检测点状星星：亮度高于局部背景、且是 3x3 邻域最大值的像素。
    输出 [lon, lat, flux, r, g, b]（度、相对亮度、0..1 颜色）；坐标与 sample_equirect 的映射一致，
    即方向 = (cos lat cos lon, cos lat sin lon, sin lat)。返回去掉星点后的图（只剩银河弥散光）。"""
    import json
    lum = hdr.mean(axis=2)
    bg = box_blur(lum, 7)
    excess = lum - bg
    h, w = lum.shape
    pad = np.pad(lum, 1, mode="edge")
    is_max = np.ones_like(lum, dtype=bool)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy or dx:
                is_max &= lum >= pad[1 + dy:1 + dy + h, 1 + dx:1 + dx + w]
    cand = is_max & (excess > 0.02)
    ys, xs = np.nonzero(cand)
    # 3x3 内的超出背景量之和作为亮度（像素中心采样不稳定）
    epad = np.pad(np.maximum(excess, 0), 1)
    flux = sum(epad[ys + 1 + dy, xs + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1))
    order = np.argsort(-flux)[:max_stars]
    ys, xs, flux = ys[order], xs[order], flux[order]
    lon = ((xs + 0.5) / w - 0.5) * 360.0
    lat = 90.0 - (ys + 0.5) / h * 180.0
    rgb = hdr[ys, xs]
    rgb = rgb / np.maximum(rgb.max(axis=1, keepdims=True), 1e-6)
    stars = np.column_stack([lon, lat, flux / flux.max(), rgb])
    with open(out_json, "w") as f:
        json.dump([[round(float(v), 4) for v in s] for s in stars], f, separators=(",", ":"))
    print("stars", len(stars), "flux 范围", float(flux.min()), float(flux.max()))
    # 抹掉星点：被检测的星及其 3x3 邻域、以及所有明显高于背景的像素，用局部背景替换
    mask = excess > 0.02
    m = np.zeros_like(mask)
    m[ys, xs] = True
    m = np.pad(m, 2)
    grown = np.zeros_like(mask)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            grown |= m[2 + dy:2 + dy + h, 2 + dx:2 + dx + w]
    mask |= grown
    # 归一化卷积：只用未被抹掉的像素估计局部背景（直接用含星的模糊图填补，银河里会留下颗粒暗点）
    keep = (~mask).astype(np.float32)
    wsum = box_blur(keep, 6)
    glow = hdr.copy()
    for c in range(3):
        fill = box_blur(hdr[..., c] * keep, 6) / np.maximum(wsum, 1e-3)
        ch = glow[..., c]
        ch[mask] = fill[mask]
    # 再整体轻柔一次，去掉残余的微小星点噪声，银河只需要弥散光
    for c in range(3):
        glow[..., c] = box_blur(glow[..., c], 1)
    return glow


def main():
    src, out = sys.argv[1], sys.argv[2]
    size = int(sys.argv[3]) if len(sys.argv) > 3 and not sys.argv[3].startswith("--") else 2048
    exp_arg = sys.argv[4] if len(sys.argv) > 4 and not sys.argv[4].startswith("--") else "auto"
    hdr = read_hdr(src)
    lum = hdr.mean(axis=2)
    pct = np.percentile(lum, [50, 90, 99, 99.9, 99.99])
    print("尺寸", hdr.shape, "亮度分位(50/90/99/99.9/99.99%)", np.round(pct, 5), "max", float(lum.max()))
    if "--stats" in sys.argv:
        return
    # 自动曝光：让 99.9% 分位的亮度映射到 ~0.85，背景保持暗、亮星不过曝成一片
    exposure = 0.85 / max(pct[3], 1e-6) if exp_arg == "auto" else float(exp_arg)
    print("exposure", exposure)
    os.makedirs(out, exist_ok=True)
    if "--stars" in sys.argv:
        # 点状星星单独输出（前端画成锐利的点），天空盒只保留银河弥散光
        hdr = extract_stars(hdr, 24000, os.path.join(out, "stars.json"))
    for face in ["px", "nx", "py", "ny", "pz", "nz"]:
        dx, dy, dz = face_dirs(face, size)
        rgb = to_srgb(sample_equirect(hdr, dx, dy, dz) * exposure)
        Image.fromarray((rgb * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f"{face}.jpg"), quality=90)
        print("wrote", face)


if __name__ == "__main__":
    main()
