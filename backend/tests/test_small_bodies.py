import numpy as np

from app.services.small_bodies import classify_tno


def test_classify_tno():
    a = np.array([39.59, 67.93, 43.06, 44.05, 543.7, 47.7, 20.0])
    e = np.array([0.252, 0.438, 0.194, 0.036, 0.86, 0.1, 0.3])
    # 冥王星 冥族；阋神星 离散盘；妊神星、阿罗科斯 经典带；赛德娜 独立；2:1；半人马 其他
    assert classify_tno(a, e).tolist() == [0, 3, 2, 2, 4, 1, 5]
