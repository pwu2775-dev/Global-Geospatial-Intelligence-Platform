"""画面清晰度/颗粒感指标：同一区域内的平均梯度与拉普拉斯标准差（越大 = 高频能量越多）。

用法：python sharpness.py <截图路径>... [--box x0,y0,x1,y1]    （默认框 150,250,450,450，针对 800x712 截图的陆地区域）
注意：各截图尺寸必须一致才可比（0.8 缩放的截图与原尺寸不能混比）。

实测发现（2026-10-07，6544 km 视角）：低层级瓦片被放大时，高频能量反而最高——"颗粒感"是放大伪影而不是细节：
  globe.maximumScreenSpaceError=2（第 2–3 级）→ 12.9 / 49.7；1（第 3–4 级）→ 9.3 / 34.2；0.5（第 4–5 级）→ 7.3 / 24.3。
关掉调色对照没有变好（13.7 / 53.2），说明不是调色造成的。
"""

import sys

import numpy as np
from PIL import Image


def metrics(path, box=(150, 250, 450, 450)):
    a = np.asarray(Image.open(path).convert("L")).astype(float)
    x0, y0, x1, y1 = box
    c = a[y0:y1, x0:x1]
    grad = (np.abs(np.diff(c, axis=1)).mean() + np.abs(np.diff(c, axis=0)).mean()) / 2
    lap = c[1:-1, 1:-1] * 4 - c[:-2, 1:-1] - c[2:, 1:-1] - c[1:-1, :-2] - c[1:-1, 2:]
    return round(float(grad), 2), round(float(lap.std()), 2)


if __name__ == "__main__":
    args = sys.argv[1:]
    box = (150, 250, 450, 450)
    if "--box" in args:
        i = args.index("--box")
        box = tuple(int(v) for v in args[i + 1].split(","))
        del args[i:i + 2]
    for p in args:
        print(p, "grad, lapstd =", metrics(p, box))
