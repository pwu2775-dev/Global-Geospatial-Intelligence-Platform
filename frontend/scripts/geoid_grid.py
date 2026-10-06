"""把 EGM96 大地水准面起伏网格（PROJ 发布的 us_nga_egm96_15.tif）压缩成前端用的二进制。

用法：python geoid_grid.py <us_nga_egm96_15.tif> <out.i16>
来源：https://cdn.proj.org/us_nga_egm96_15.tif（0.25° 点栅格，1440x721，第 0 行 = 北纬 90°，第 0 列 = 西经 180°，单位米）
输出：0.5° 点栅格 720x361，int16 小端，单位 0.1 m，第 0 行北纬 90°、第 0 列西经 180°（经度不含 180° 重复列）。
用途：Terrarium 地形是海拔（相对大地水准面），Cesium 地球与 3D Tiles（如 PLATEAU）用椭球高，
     两者相差的就是起伏 N（东京约 +37 m），不换算建筑会悬空。椭球高 = 海拔 + N。
"""
import sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
a = np.array(Image.open(src), dtype=np.float32)
assert a.shape == (721, 1440), a.shape
b = a[::2, ::2]                       # 0.5°：361 x 720
assert b.shape == (361, 720)
dm = np.round(b * 10).astype("<i2")
dm.tofile(out)
print("wrote", out, dm.shape, "range m", float(b.min()), float(b.max()))
