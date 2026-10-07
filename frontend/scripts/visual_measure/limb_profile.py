"""地球边缘径向亮度剖面（黑盒测量谷歌地球 / 我们自己的画面，二者用同一把尺子）。

用法：python limb_profile.py <截图路径> <圆心x> <圆心y> <地球半径px> [起始半径比例=0.84]
圆心与半径需要手工从截图量出（自动拟合会被星点与界面条干扰，实测不可靠）。
输出 6 个方向（左/左上/上/左下/右/右下）上，从半径比 0.84 到 1.10 的 RGB 均值：
  比例 < 1 是球内，> 1 是球外。谷歌地球远距离的特征：轮廓外立刻是纯黑（值 2-5），
  轮廓内侧约 3% 半径是偏蓝亮边（受光侧约 (163,185,229)）。
"""

import math
import sys

import numpy as np
from PIL import Image


def profile(a, cx, cy, R, deg, lo=0.80, hi=1.12, n=17):
    th = math.radians(deg)
    out = []
    for f in np.linspace(lo, hi, n):
        vs = []
        for d in (-2, -1, 0, 1, 2):          # 方向上取 5 条射线平均，压低噪声
            t = th + math.radians(d)
            x, y = int(cx + math.cos(t) * R * f), int(cy - math.sin(t) * R * f)
            if 0 <= y < a.shape[0] and 0 <= x < a.shape[1] and y > 60:   # y>60：跳过顶部界面条
                vs.append(a[y, x])
        out.append((round(float(f), 3), tuple(int(v) for v in np.mean(vs, 0)) if vs else None))
    return out


if __name__ == "__main__":
    path, cx, cy, R = sys.argv[1], *map(float, sys.argv[2:5])
    lo = float(sys.argv[5]) if len(sys.argv) > 5 else 0.84
    a = np.asarray(Image.open(path).convert("RGB")).astype(float)
    for name, deg in (("left(lit)", 180), ("upper-left(lit)", 135), ("top", 90), ("lower-left", -135), ("right", 0), ("lower-right(dark)", -45)):
        print(name, " ".join(f"{f}:{c}" for f, c in profile(a, cx, cy, R, deg, lo, 1.10, 15)))
