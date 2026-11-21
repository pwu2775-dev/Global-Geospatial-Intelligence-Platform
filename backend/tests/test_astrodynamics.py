"""天体动力学：兰伯特（教科书算例）、Hohmann、猪排图与转移（需本地 DE440，缺失则跳过）、飞掠几何与识别。"""
from __future__ import annotations

import math
from datetime import datetime, timezone

import numpy as np
import pytest

from app.services import astrodynamics as ad

UTC = timezone.utc


def test_lambert_vallado_example_7_5():
    v1, v2 = ad.lambert(np.array([[15945.34, 0, 0]]), np.array([[12214.83899, 10249.46731, 0]]),
                        np.array([76 * 60.0]), 398600.4418, np.array([[0, 0, 1.0]]))
    assert v1[0] == pytest.approx([2.058913, 2.915965, 0], abs=1e-5)
    assert v2[0] == pytest.approx([-3.451565, 0.910315, 0], abs=1e-5)


def test_lambert_hohmann_earth_mars_tof():
    """共面圆轨道 1 AU → 1.524 AU、转移角略小于 180°：飞行时间取 Hohmann 的 ~259 天，解出的出发速度应接近 Hohmann 的 32.7 km/s。"""
    r1, r2 = ad.AU_KM, 1.524 * ad.AU_KM
    a = (r1 + r2) / 2
    tof = math.pi * math.sqrt(a ** 3 / ad.MU_SUN)
    assert tof / ad.DAY == pytest.approx(259, abs=1)
    th = math.radians(179.0)
    v1, _ = ad.lambert(np.array([[r1, 0, 0]]), np.array([[r2 * math.cos(th), r2 * math.sin(th), 0]]),
                       np.array([tof]), ad.MU_SUN, np.array([[0, 0, 1.0]]))
    vh = math.sqrt(ad.MU_SUN / r1) * math.sqrt(2 * r2 / (r1 + r2))
    assert np.linalg.norm(v1[0]) == pytest.approx(vh, rel=0.02)


def test_lambert_long_way_when_retrograde_relative_to_normal():
    """角动量参考方向取反 → 走长弧（另一个解）。"""
    r1 = np.array([[1.0e8, 0, 0]])
    r2 = np.array([[0, 1.2e8, 0]])
    tof = np.array([200 * ad.DAY])
    va, _ = ad.lambert(r1, r2, tof, ad.MU_SUN, np.array([[0, 0, 1.0]]))
    vb, _ = ad.lambert(r1, r2, tof, ad.MU_SUN, np.array([[0, 0, -1.0]]))
    assert np.cross(r1[0], va[0])[2] > 0 and np.cross(r1[0], vb[0])[2] < 0


def test_synodic_period_earth_mars():
    assert ad.synodic_days(399, 499) == pytest.approx(780, abs=5)


def test_encounter_geometry_hyperbola():
    """合成双曲线：近拱点 r_p、v∞ 已知 → 解析近拱点、v∞、偏转角与 2·v∞·sin(δ/2)。"""
    mu = ad.PLANETS[599][2]
    rp, vinf = 700000.0, 8.0
    e = 1 + rp * vinf ** 2 / mu
    vp = math.sqrt(vinf ** 2 + 2 * mu / rp)
    states = []
    for k, nu in enumerate(np.linspace(-1.5, 1.5, 7)):
        p = rp * (1 + e)
        r = p / (1 + e * math.cos(nu))
        pos = np.array([r * math.cos(nu), r * math.sin(nu), 0])
        vr = math.sqrt(mu / p) * e * math.sin(nu)
        vt = math.sqrt(mu / p) * (1 + e * math.cos(nu))
        vel = np.array([vr * math.cos(nu) - vt * math.sin(nu), vr * math.sin(nu) + vt * math.cos(nu), 0])
        states.append((2450000.0 + k * 0.01, pos, vel))
    g = ad.encounter_geometry(states, 599)
    assert g["r_min_km"] == pytest.approx(rp, rel=1e-6)
    assert g["vinf"] == pytest.approx(vinf, rel=1e-6)
    defl = 2 * math.asin(1 / e)
    assert g["deflection_deg"] == pytest.approx(math.degrees(defl), abs=0.1)
    assert g["dv_assist"] == pytest.approx(2 * vinf * math.sin(defl / 2), rel=1e-3)
    assert not g["captured"] and vp > vinf


def test_escape_time_requires_staying_positive():
    t = np.arange(6) * 1000
    assert ad.escape_time(t, np.array([-5, -1, 2, 3, 4, 5.0])) == 2000
    assert ad.escape_time(t, np.array([-5, 1, -1, 3, -4, -5.0])) is None


def test_parse_horizons_states():
    text = ("$$SOE\n2444064.500000000 = A.D. 1979-Jul-09 00:00:00.0000 TDB \n"
            " X = 1.0E+05 Y =-2.0E+05 Z = 3.0E+04\n VX= 1.0E+01 VY=-2.0E+00 VZ= 5.0E-01\n"
            "2444064.510000000 = A.D. 1979-Jul-09 00:14:24.0000 TDB \n"
            " X = 1.1E+05 Y =-2.1E+05 Z = 3.1E+04\n VX= 1.1E+01 VY=-2.1E+00 VZ= 5.1E-01\n$$EOE")
    s = ad.parse_horizons_states(text)
    assert len(s) == 2 and s[0][1][1] == -2.0e5 and s[1][2][0] == 11.0


def _have_de440() -> bool:
    from app.services.ephemeris import ephemeris_file
    return ephemeris_file() is not None


@pytest.mark.skipif(not _have_de440(), reason="本地无 DE440")
def test_porkchop_2020_mars_window_and_perseverance():
    r = ad.porkchop(399, 499, datetime(2020, 1, 1, tzinfo=UTC), datetime(2021, 1, 1, tzinfo=UTC), 100, 500, 80)
    best = r["best_c3"]
    dep = datetime.fromtimestamp(best["dep_ms"] / 1000, tz=UTC)
    assert datetime(2020, 6, 15, tzinfo=UTC) < dep < datetime(2020, 8, 31, tzinfo=UTC)
    assert 11 < best["c3"] < 17
    tr = ad.transfer(399, 499, datetime(2020, 7, 30, tzinfo=UTC), datetime(2021, 2, 18, tzinfo=UTC))
    assert 13 < tr["c3"] < 16 and len(tr["points_au"]) == 160


def test_porkchop_endpoint_validation():
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = TestClient(create_app())
    r = c.get("/api/v1/space/solar-system/dynamics/porkchop?origin=399&target=399&dep_start=2020-01-01&dep_end=2021-01-01")
    assert r.status_code == 400
    r = c.get("/api/v1/space/solar-system/dynamics/porkchop?dep_start=2020-01-01&dep_end=2025-01-01")
    assert r.status_code == 400
    m = c.get("/api/v1/space/solar-system/dynamics/missions").json()["missions"]
    assert any(x["name"].startswith("天问一号") and x["site_lat"] > 19 for x in m)
