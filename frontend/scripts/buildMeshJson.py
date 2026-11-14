"""
把网格精简后输出成目录页用的 {points, tris, lines} JSON（坐标 = 原单位 × scale 取整）。支持两种输入：

  3MF 里的某个对象：python scripts/buildMeshJson.py <模型.3mf> <对象文件如 3D/Objects/object_2.model> <对象 id> <输出.json> [选项]
  GLB（合并所有网格，不带节点变换时）：python scripts/buildMeshJson.py <模型.glb> glb - <输出.json> [选项]
  选项：[--cell 1.5] [--angle 35] [--min-part 0.02] [--max-lines 9000] [--scale 10] [--source "来源说明"]
（需要 numpy）

--cell        聚类网格边长（毫米）：越大面越少
--angle       棱线二面角阈值（度）；--min-part 去掉小于最大尺寸该比例的悬空小零件的棱线
"""
import json
import re
import sys
import zipfile

import numpy as np


def opt(name, default):
    flag = f"--{name}"
    return type(default)(sys.argv[sys.argv.index(flag) + 1]) if flag in sys.argv else default


def load_glb(path):
    """读 GLB 里所有网格（POSITION + 索引），合并成一个三角网；不处理节点变换（本项目的导出没有）。"""
    import struct
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    off = 20 + n + 8
    blob = b[off:]
    def acc(i):
        a = j["accessors"][i]; bv = j["bufferViews"][a["bufferView"]]
        dt = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]]
        comps = {"SCALAR": 1, "VEC3": 3}[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(blob, dtype=dt, count=a["count"] * comps, offset=start).reshape(-1, comps)
    vs, ts, tg, base = [], [], [], 0
    for m in j["meshes"]:
        for p in m["primitives"]:
            pos = acc(p["attributes"]["POSITION"]).astype(np.float64)
            idx = acc(p["indices"]).reshape(-1, 3).astype(np.int64)
            vs.append(pos); ts.append(idx + base); base += len(pos)
            tg.append(np.full(len(pos), 1 if "damage" in m.get("name", "").lower() else 0))
    return np.concatenate(vs), np.concatenate(ts), np.concatenate(tg)


def main():
    path, member, oid, out = sys.argv[1:5]
    cell, angle, min_part, max_lines, scale = opt("cell", 1.5), opt("angle", 35.0), opt("min-part", 0.02), opt("max-lines", 9000), opt("scale", 10)
    source = opt("source", f"{path}:{member}#{oid}")
    if member == "glb":
        v, t, tags = load_glb(path)
    else:
        text = zipfile.ZipFile(path).read(member).decode()
        body = next(b for i, b in re.findall(r'<object id="(\d+)"[^>]*>(.*?)</object>', text, re.S) if i == oid)
        v = np.array(re.findall(r'<vertex x="([-\d.e+]+)" y="([-\d.e+]+)" z="([-\d.e+]+)"', body), dtype=np.float64)
        t = np.array(re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', body), dtype=np.int64)
        tags = np.zeros(len(v), dtype=int)
    print(f"原始 {len(v)} 点 / {len(t)} 面，范围 {np.round(v.min(0), 1)} ~ {np.round(v.max(0), 1)}")

    # 顶点聚类：同一网格里的顶点合并成它们的平均位置
    key = np.floor(v / cell).astype(np.int64)
    uniq, inverse = np.unique(key, axis=0, return_inverse=True)
    inverse = inverse.reshape(-1)
    sums = np.zeros((len(uniq), 3)); cnt = np.zeros(len(uniq))
    np.add.at(sums, inverse, v); np.add.at(cnt, inverse, 1)
    pts = sums / cnt[:, None]
    tag_c = np.zeros(len(uniq)); np.add.at(tag_c, inverse, tags); tag_c = tag_c / cnt  # 簇内「受损内部」顶点占比
    tri = inverse[t]
    ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    tri = tri[ok]
    used = np.unique(tri)
    remap = -np.ones(len(pts), dtype=np.int64); remap[used] = np.arange(len(used))
    pts, tri, tag_c = pts[used], remap[tri], tag_c[used]
    print(f"聚类后 {len(pts)} 点 / {len(tri)} 面")

    # 棱线：相邻面法线夹角 ≥ angle 的边，或只有一个面的边界边
    a, b, c = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    n = np.cross(b - a, c - a); ln = np.linalg.norm(n, axis=1); ln[ln == 0] = 1; n = n / ln[:, None]
    edges = {}
    for f, (i, j, k) in enumerate(tri):
        for p, q in ((i, j), (j, k), (k, i)):
            e = (p, q) if p < q else (q, p)
            edges.setdefault(e, []).append(f)
    cos_lim = np.cos(np.radians(angle))
    cos_dmg = np.cos(np.radians(12))  # 受损内部的零件棱角更细碎，用更小的角度阈值
    def is_crease(e, fs):
        if len(fs) == 1 or len(fs) > 2:
            return True
        lim = cos_dmg if (tag_c[e[0]] > 0.5 and tag_c[e[1]] > 0.5) else cos_lim
        return abs(float(np.dot(n[fs[0]], n[fs[1]]))) < lim
    keep = [e for e, fs in edges.items() if is_crease(e, fs)]
    # 去悬空小零件
    parent = {}
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for p, q in keep:
        parent.setdefault(p, p); parent.setdefault(q, q)
        parent[find(p)] = find(q)
    boxes = {}
    for p in parent:
        r = find(p); lo, hi = boxes.get(r, (pts[p].copy(), pts[p].copy()))
        boxes[r] = (np.minimum(lo, pts[p]), np.maximum(hi, pts[p]))
    extent = float((pts.max(0) - pts.min(0)).max())
    lines = []
    for p, q in keep:
        lo, hi = boxes[find(p)]
        if np.linalg.norm(hi - lo) >= min_part * extent or (tag_c[p] > 0.5 and tag_c[q] > 0.5):
            lines.append((p, q, float(np.linalg.norm(pts[p] - pts[q]))))
    lines.sort(key=lambda e: -e[2])
    # 受损内部的线单独留（最多 2500 条），其余按长度取前 max_lines 条
    dmg_lines = [e for e in lines if tag_c[e[0]] > 0.5 and tag_c[e[1]] > 0.5][:2500]
    lines = [e for e in lines if not (tag_c[e[0]] > 0.5 and tag_c[e[1]] > 0.5)][:max_lines] + dmg_lines
    print(f"棱线 {len(keep)} → 保留 {len(lines)}")
    dmg = [(p, q) for p, q, _ in lines if tag_c[p] > 0.5 and tag_c[q] > 0.5]
    dset = set(dmg)
    out_obj = {
        "source": source, "scale": scale,
        "points": np.round(pts * scale).astype(int).reshape(-1).tolist(),
        "tris": tri.reshape(-1).tolist(),
        "lines": [x for p, q, _ in lines if (p, q) not in dset for x in (int(p), int(q))],
    }
    if dmg:
        out_obj["damage"] = [x for p, q in dmg for x in (int(p), int(q))]
        print(f"受损内部线 {len(dmg)} 条")
    json.dump(out_obj, open(out, "w"), separators=(",", ":"))
    print("输出", out)


main()
