"""重力场：归一化勒让德函数、单项系数合成、SHADR 解析、接口参数校验（离线）。"""
from __future__ import annotations

import math

import numpy as np
import pytest

from app.services import gravity as g


def test_legendre_low_degree_closed_forms():
    lat = np.array([-60.0, 0.0, 30.0, 89.0])
    x = np.sin(np.radians(lat))
    u = np.cos(np.radians(lat))
    P = g.legendre(3, lat)
    assert P[1, 0] == pytest.approx(math.sqrt(3) * x)
    assert P[1, 1] == pytest.approx(math.sqrt(3) * u)
    assert P[2, 0] == pytest.approx(math.sqrt(5) * (3 * x ** 2 - 1) / 2)
    assert P[2, 2] == pytest.approx(math.sqrt(15) / 2 * u ** 2)
    assert P[3, 0] == pytest.approx(math.sqrt(7) * (5 * x ** 3 - 3 * x) / 2)


def test_legendre_normalization_integral():
    """∫ P̄nm² cos²(mλ) dΩ = 4π（m>0 时 cos² 平均 1/2，所以 P̄nm² 的纬向积分为 2·2）。"""
    lat = np.linspace(-89.95, 89.95, 1800)
    P = g.legendre(10, lat)
    w = np.cos(np.radians(lat)) * np.radians(0.1)
    for n, m in [(4, 0), (7, 3), (10, 10)]:
        integral = np.sum(P[n, m] ** 2 * w) * 2 * math.pi * (1 if m == 0 else 0.5)
        assert integral == pytest.approx(4 * math.pi, rel=2e-3)


def test_synthesize_single_coefficient():
    C = np.zeros((4, 4)); S = np.zeros((4, 4))
    C[3, 0] = 2.0
    S[2, 1] = 1.0
    lat = np.array([20.0]); lon = np.array([0.0, 90.0])
    v = g.synthesize(C, S, np.ones(4), lat, lon)
    x = math.sin(math.radians(20)); u = math.cos(math.radians(20))
    p30 = math.sqrt(7) * (5 * x ** 3 - 3 * x) / 2
    p21 = math.sqrt(15) * x * u
    assert v[0, 0] == pytest.approx(2 * p30)
    assert v[0, 1] == pytest.approx(2 * p30 + p21)


def test_parse_sha_stops_at_nmax():
    lines = [
        " 1.7380000000000000e+03, 4.9028001224453001e+03, 6.45e-15, 1200, 1200,    1, 0.0, 0.0",
        "    2,    0,-9.0884339347424299e-05, 0.0, 0, 0",
        "    2,    2, 3.4673096470696298e-05, 9.0791898343722900e-10, 0, 0",
        "    3,    0,-3.1973308084610398e-06, 0.0, 0, 0",
    ]
    R, GM, C, S = g.parse_sha(lines, 2)
    assert R == 1738.0 and GM == pytest.approx(4902.8001224453)
    assert C[2, 0] == pytest.approx(-9.0884339347424299e-05) and S[2, 2] == pytest.approx(9.0791898343722900e-10)
    assert C.shape == (3, 3)


def test_peaks_separation():
    lat = np.array([0.0, 1.0, 2.0]); lon = np.array([0.0, 1.0, 50.0])
    grid = np.array([[1, 9, 0], [8, 2, 7], [0, 0, 0.0]])
    p = g.peaks(grid, lat, lon, 1, count=3, sep_deg=10)
    # 9@(0,1) 入选；8@(1,0) 离它不到 10° 被跳过；7@(1,50) 入选；其余都贴着已选点
    assert [(x["lat"], x["lon"], x["value"]) for x in p] == [(0.0, 1.0, 9.0), (1.0, 50.0, 7.0)]


def test_gravity_endpoint_validation():
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = TestClient(create_app())
    assert c.get("/api/v1/space/solar-system/gravity/venus").status_code == 400
    assert c.get("/api/v1/space/solar-system/gravity/moon?kind=bouguer").status_code == 400
