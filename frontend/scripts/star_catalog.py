"""把 HYG 星表（https://github.com/astronexus/HYG-Database ，v4.1，CC BY-SA 4.0）压成前端用的二进制星表。

用法：python star_catalog.py <hygdata_v41.csv> <out.bin> [max_mag=9.5]

格式（小端）：
  头 8 字节：'S' 'T' 'A' 'R' + uint32 恒星数 N
  N 条记录，每条 6 字节，按星等从亮到暗排序（前缀就是"最亮的 k 颗"，前端可分级使用）：
    uint16 ra   = ra / 2π * 65535            （赤经，J2000，弧度映射到 0..65535）
    int16  dec  = dec / (π/2) * 32767         （赤纬）
    uint8  mag  = (mag + 2) * 20              （视星等 -2..10.75）
    uint8  ci   = (B-V + 0.5) * 80            （色指数 -0.5..2.69，缺失按 0.65 取近似太阳色）
不含太阳（id 0）。数据来源见 README 数据源：Hipparcos / Yale Bright Star / Gliese 的合并星表。
"""
import sys, csv, math, struct

src, out = sys.argv[1], sys.argv[2]
max_mag = float(sys.argv[3]) if len(sys.argv) > 3 else 9.5

rows = []
with open(src, newline="", encoding="utf-8") as f:
    for r in csv.DictReader(f):
        if r["id"] == "0":
            continue
        try:
            ra_h, dec_d, mag = float(r["ra"]), float(r["dec"]), float(r["mag"])
        except ValueError:
            continue
        if mag > max_mag or mag < -2:
            continue
        try:
            ci = float(r["ci"])
        except ValueError:
            ci = 0.65
        rows.append((mag, ra_h / 24.0 * 2 * math.pi, math.radians(dec_d), ci))

rows.sort(key=lambda t: t[0])
buf = bytearray(b"STAR" + struct.pack("<I", len(rows)))
clamp = lambda v, lo, hi: max(lo, min(hi, v))
for mag, ra, dec, ci in rows:
    buf += struct.pack(
        "<HhBB",
        int(round(clamp(ra / (2 * math.pi), 0, 1) * 65535)),
        int(round(clamp(dec / (math.pi / 2), -1, 1) * 32767)),
        int(round(clamp((mag + 2) * 20, 0, 255))),
        int(round(clamp((ci + 0.5) * 80, 0, 255))),
    )
with open(out, "wb") as f:
    f.write(buf)
for m in (4, 5, 6, 6.5, 7, 7.5, 8, 9, 9.5):
    print(f"mag<={m}: {sum(1 for r in rows if r[0] <= m)}")
print("wrote", out, len(buf), "bytes,", len(rows), "stars")
