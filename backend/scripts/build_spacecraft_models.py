"""生成太阳系工作区缺少官方 3D 资源的航天器示意模型（glTF 2.0 二进制 .glb）。

NASA 3D Resources 只收录了部分任务（旅行者、朱诺、帕克、先驱者、韦布、OSIRIS-REx 等，
这些直接使用官方模型）。新视野号、Psyche、露西号、JUICE、欧罗巴快船、贝皮可伦坡号、
太阳轨道器没有公开模型，这里按公开资料中的主要构型与尺寸（米）用基本几何体拼出示意模型：
本体、太阳翼、高增益天线、RTG、磁强计臂、遮阳罩。它们是「构型示意」，不是工程外形。

用法：backend/.venv/Scripts/python.exe backend/scripts/build_spacecraft_models.py
输出：frontend/public/solar/models/<name>.glb（Y 轴向上，单位米）
"""
from __future__ import annotations

import json
import math
import struct
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "solar" / "models"

# 金属度刻意压低：深空里没有可反射的环境，高金属度材质在背光面会整片发黑看不见。
MATERIALS = {
    "gold": {"baseColorFactor": [0.9, 0.66, 0.27, 1], "metallicFactor": 0.25, "roughnessFactor": 0.5},
    "silver": {"baseColorFactor": [0.8, 0.82, 0.85, 1], "metallicFactor": 0.2, "roughnessFactor": 0.45},
    "white": {"baseColorFactor": [0.92, 0.92, 0.9, 1], "metallicFactor": 0.0, "roughnessFactor": 0.65},
    "panel": {"baseColorFactor": [0.12, 0.17, 0.36, 1], "metallicFactor": 0.15, "roughnessFactor": 0.35},
    "frame": {"baseColorFactor": [0.5, 0.52, 0.56, 1], "metallicFactor": 0.2, "roughnessFactor": 0.5},
    "black": {"baseColorFactor": [0.12, 0.12, 0.13, 1], "metallicFactor": 0.0, "roughnessFactor": 0.75},
}


class Mesh:
    def __init__(self) -> None:
        self.parts: dict[str, tuple[list[float], list[float], list[int]]] = {}

    def _part(self, mat: str):
        return self.parts.setdefault(mat, ([], [], []))

    def tri(self, mat: str, a, b, c) -> None:
        pos, nor, idx = self._part(mat)
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        length = math.sqrt(sum(x * x for x in n)) or 1
        n = [x / length for x in n]
        base = len(pos) // 3
        for p in (a, b, c):
            pos.extend(p)
            nor.extend(n)
        idx.extend([base, base + 1, base + 2])

    def quad(self, mat, a, b, c, d) -> None:
        self.tri(mat, a, b, c)
        self.tri(mat, a, c, d)

    def box(self, mat, center, size, rot=None) -> None:
        cx, cy, cz = center
        sx, sy, sz = (s / 2 for s in size)
        corners = [[cx + x * sx, cy + y * sy, cz + z * sz] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        if rot:
            corners = [rot_point(p, center, rot) for p in corners]
        c = corners  # 索引：x*4 + y*2 + z
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        for f in faces:
            self.quad(mat, *(c[i] for i in f))

    def cylinder(self, mat, center, radius, length, axis="y", segments=20, cap=True) -> None:
        pts = []
        for k in range(segments):
            a = 2 * math.pi * k / segments
            pts.append((radius * math.cos(a), radius * math.sin(a)))
        def place(u, v, w):
            if axis == "y":
                return [center[0] + u, center[1] + w, center[2] + v]
            if axis == "x":
                return [center[0] + w, center[1] + u, center[2] + v]
            return [center[0] + u, center[1] + v, center[2] + w]
        h = length / 2
        for k in range(segments):
            (u0, v0), (u1, v1) = pts[k], pts[(k + 1) % segments]
            self.quad(mat, place(u0, v0, -h), place(u1, v1, -h), place(u1, v1, h), place(u0, v0, h))
            if cap:
                self.tri(mat, place(0, 0, h), place(u0, v0, h), place(u1, v1, h))
                self.tri(mat, place(0, 0, -h), place(u1, v1, -h), place(u0, v0, -h))

    def dish(self, mat, center, radius, depth, axis="y", rings=6, segments=28) -> None:
        """抛物面天线，开口朝 +axis；双面各画一遍，背面用同一材质。"""
        def place(r, a):
            u, v, w = r * math.cos(a), r * math.sin(a), depth * (r / radius) ** 2
            if axis == "y":
                return [center[0] + u, center[1] + w, center[2] + v]
            if axis == "-x":
                return [center[0] - w, center[1] + u, center[2] + v]
            if axis == "x":
                return [center[0] + w, center[1] + u, center[2] + v]
            return [center[0] + u, center[1] + v, center[2] + w]
        for i in range(rings):
            r0, r1 = radius * i / rings, radius * (i + 1) / rings
            for k in range(segments):
                a0, a1 = 2 * math.pi * k / segments, 2 * math.pi * (k + 1) / segments
                p = [place(r0, a0), place(r1, a0), place(r1, a1), place(r0, a1)]
                self.quad(mat, *p)
                self.quad(mat, p[3], p[2], p[1], p[0])

    def disc(self, mat, center, radius, thickness, axis="x", segments=36) -> None:
        self.cylinder(mat, center, radius, thickness, axis=axis, segments=segments)

    def wing(self, mat, root, direction, count, panel_w, panel_h, gap=0.12, cross=False) -> None:
        """沿 ±x 伸展的一排太阳板；cross=True 时中间一块上下再各加一块，构成十字形。"""
        sgn = 1 if direction > 0 else -1
        self.box("frame", [root[0] + sgn * 0.6, root[1], root[2]], [1.2, 0.12, 0.12])
        start = root[0] + sgn * 1.2
        for k in range(count):
            cx = start + sgn * (k * (panel_w + gap) + panel_w / 2)
            self.box(mat, [cx, root[1], root[2]], [panel_w, 0.06, panel_h])
            if cross and k == count // 2:
                for side in (-1, 1):
                    self.box(mat, [cx, root[1], root[2] + side * (panel_h + gap)], [panel_w, 0.06, panel_h])


def rot_point(p, c, rot):
    ax, ang = rot
    x, y, z = p[0] - c[0], p[1] - c[1], p[2] - c[2]
    ca, sa = math.cos(ang), math.sin(ang)
    if ax == "y":
        x, z = x * ca + z * sa, -x * sa + z * ca
    elif ax == "z":
        x, y = x * ca - y * sa, x * sa + y * ca
    else:
        y, z = y * ca - z * sa, y * sa + z * ca
    return [x + c[0], y + c[1], z + c[2]]


def write_glb(mesh: Mesh, path: Path, name: str) -> None:
    mats = list(mesh.parts)
    gltf = {"asset": {"version": "2.0", "generator": "GGIP build_spacecraft_models.py", "extras": {"note": f"{name} 构型示意模型，非工程外形"}},
            "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": name}],
            "materials": [{"name": m, "pbrMetallicRoughness": MATERIALS[m], "doubleSided": True} for m in mats],
            "meshes": [{"name": name, "primitives": []}], "accessors": [], "bufferViews": [], "buffers": []}
    blob = bytearray()
    for mi, mat in enumerate(mats):
        pos, nor, idx = mesh.parts[mat]
        for data, kind, comp in ((pos, "VEC3", "f"), (nor, "VEC3", "f"), (idx, "SCALAR", "I")):
            while len(blob) % 4:
                blob.append(0)
            offset = len(blob)
            blob.extend(struct.pack(f"<{len(data)}{comp}", *data))
            target = 34963 if comp == "I" else 34962
            gltf["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(blob) - offset, "target": target})
            acc = {"bufferView": len(gltf["bufferViews"]) - 1, "componentType": 5125 if comp == "I" else 5126,
                   "count": len(data) // (3 if kind == "VEC3" else 1), "type": kind}
            if data is pos:
                acc["min"] = [min(pos[i::3]) for i in range(3)]
                acc["max"] = [max(pos[i::3]) for i in range(3)]
            gltf["accessors"].append(acc)
        a = len(gltf["accessors"])
        gltf["meshes"][0]["primitives"].append({"attributes": {"POSITION": a - 3, "NORMAL": a - 2}, "indices": a - 1, "material": mi})
    gltf["buffers"].append({"byteLength": len(blob)})
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    while len(blob) % 4:
        blob.append(0)
    total = 12 + 8 + len(js) + 8 + len(blob)
    with path.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(blob), 0x004E4942)); f.write(blob)


def new_horizons() -> Mesh:
    m = Mesh()
    # 三角形本体约 2.1 × 2.7 × 0.7 m，用两块盒体近似；顶部 2.1 m 高增益天线；侧伸 RTG。
    m.box("gold", [0, 0, 0], [2.1, 0.7, 1.6])
    m.box("gold", [0, 0, 1.15], [1.2, 0.7, 0.8])
    m.cylinder("frame", [0, 0.55, 0], 0.18, 0.4, axis="y")
    m.dish("white", [0, 0.75, 0], 1.05, 0.32, axis="y")
    m.box("frame", [1.4, -0.05, -0.4], [0.8, 0.1, 0.1])
    m.cylinder("black", [2.15, -0.05, -0.4], 0.22, 1.1, axis="x", segments=12)
    for k in range(6):
        m.box("black", [1.7 + k * 0.18, -0.05, -0.4], [0.02, 0.62, 0.62])
    m.box("silver", [-0.7, 0.2, 0.75], [0.35, 0.3, 0.35])
    return m


def psyche() -> Mesh:
    m = Mesh()
    m.box("gold", [0, 0, 0], [2.4, 2.2, 3.0])
    m.dish("white", [0, 1.15, -0.5], 1.0, 0.3, axis="y")
    m.cylinder("silver", [0, -1.4, 0.6], 0.3, 0.6, axis="y")
    for side in (-1, 1):
        m.wing("panel", [side * 1.2, 0, 0], side, 5, 2.0, 2.3, cross=True)
    m.box("frame", [0, 1.6, 1.0], [0.08, 2.0, 0.08])
    return m


def lucy() -> Mesh:
    m = Mesh()
    m.box("gold", [0, 0, 0], [2.0, 2.0, 3.0])
    m.dish("white", [0, 1.05, 0.3], 1.0, 0.3, axis="y")
    m.box("silver", [0, -0.6, 1.8], [0.9, 0.9, 0.6])
    for side in (-1, 1):
        m.box("frame", [side * 2.1, 0, 0], [2.2, 0.1, 0.1])
        m.disc("panel", [side * 6.8, 0, 0], 3.65, 0.06, axis="y", segments=48)
        m.cylinder("frame", [side * 6.8, 0.06, 0], 0.25, 0.1, axis="y")
    return m


def juice() -> Mesh:
    m = Mesh()
    m.box("gold", [0, 0, 0], [2.7, 2.3, 4.1])
    m.dish("white", [0, 1.15, 0.6], 1.25, 0.35, axis="y")
    for side in (-1, 1):
        m.wing("panel", [side * 1.35, 0.3, -0.6], side, 5, 2.2, 2.5, cross=True)
    m.box("frame", [0, -0.6, -6.9], [0.06, 0.06, 10.6])
    m.box("frame", [0, -0.6, 6.0], [0.05, 0.05, 8.0])
    return m


def europa_clipper() -> Mesh:
    m = Mesh()
    m.cylinder("gold", [0, 0, 0], 0.8, 3.0, axis="y", segments=24)
    m.box("silver", [0, 1.9, 0], [1.6, 0.8, 1.6])
    m.dish("white", [0, 2.35, 0], 1.5, 0.42, axis="y")
    for side in (-1, 1):
        m.wing("panel", [side * 0.8, -0.4, 0], side, 5, 2.4, 4.1)
    m.box("frame", [0, -0.5, -4.5], [0.06, 0.06, 8.5])
    return m


def bepicolombo() -> Mesh:
    m = Mesh()
    # 巡航构型：MTM（电推进舱，长太阳翼）+ MPO（散热板、单翼）+ MMO（八棱柱）+ 遮阳罩。
    m.box("silver", [0, 0, 0], [3.4, 1.8, 2.6])
    for side in (-1, 1):
        m.wing("panel", [side * 1.7, 0, 0], side, 5, 2.6, 2.2)
    m.box("gold", [0, 2.1, 0], [3.0, 2.4, 2.4])
    m.box("white", [-1.55, 2.1, 0], [0.08, 2.4, 2.4])
    m.wing("panel", [1.5, 2.1, 0], 1, 3, 2.4, 1.6)
    m.cylinder("frame", [0, 3.9, 0], 0.9, 1.2, axis="y", segments=8)
    m.cylinder("gold", [0, 4.9, 0], 1.1, 0.8, axis="y", segments=8)
    m.dish("white", [0, 3.0, 1.6], 0.5, 0.15, axis="z")
    return m


def solar_orbiter() -> Mesh:
    m = Mesh()
    m.box("gold", [0, 0, 0], [2.5, 2.5, 3.0])
    m.box("black", [0, 0, 1.75], [3.1, 2.4, 0.3])
    for side in (-1, 1):
        m.wing("panel", [side * 1.25, 0, -0.2], side, 3, 2.1, 1.2)
    m.box("frame", [0, 1.2, -3.5], [0.06, 0.06, 4.4])
    m.dish("white", [-0.6, 1.4, -0.6], 0.55, 0.16, axis="y")
    return m


MODELS = {
    "new_horizons": ("新视野号", new_horizons),
    "psyche": ("Psyche", psyche),
    "lucy": ("露西号", lucy),
    "juice": ("JUICE", juice),
    "europa_clipper": ("欧罗巴快船", europa_clipper),
    "bepicolombo": ("贝皮可伦坡号", bepicolombo),
    "solar_orbiter": ("太阳轨道器", solar_orbiter),
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for key, (name, build) in MODELS.items():
        target = OUT / f"{key}.glb"
        write_glb(build(), target, name)
        print(target.name, target.stat().st_size)


if __name__ == "__main__":
    main()
