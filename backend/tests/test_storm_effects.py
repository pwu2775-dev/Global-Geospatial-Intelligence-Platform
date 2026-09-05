"""风暴影响推演纯计算层——物理量级断言测试。

对照公开气象学数据锚点断言：
- Saffir-Simpson 五级分类的公开风速边界（NHC 标准，节换算 km/h）
- 简化风廓线在特征半径处的自洽性
- NHC 公开风暴潮典型量级表
- 移动不对称/降水的定性物理关系
"""

from __future__ import annotations

import pytest

from app.services import storm_effects as se


# ── Saffir-Simpson 分级 ──────────────────────────────────────────────────────

@pytest.mark.parametrize(("wind_kmh", "expected"), [
    (0, 0), (62.9, 0), (63.0, 1), (100.0, 1),
    (118.9, 1), (119.0, 2), (153.9, 2), (154.0, 3),
    (177.9, 3), (178.0, 4), (208.9, 4), (209.0, 5), (300.0, 5),
])
def test_saffir_simpson_category_boundaries(wind_kmh, expected):
    assert se.saffir_simpson_category(wind_kmh) == expected


# ── 简化风廓线 ────────────────────────────────────────────────────────────────

def test_wind_speed_at_center_is_near_zero():
    """台风眼正中心 r=0 接近静风。"""
    v = se.wind_speed_at_radius(150.0, 40.0, 0.0)
    assert v == pytest.approx(0.0)


def test_wind_speed_at_rmw_equals_max_wind():
    """在最大风速半径处，风速应约等于中心最大风速。"""
    v = se.wind_speed_at_radius(150.0, 40.0, 40.0)
    assert v == pytest.approx(150.0, rel=1e-6)


def test_wind_speed_decreases_beyond_rmw():
    """超出最大风速半径后，风速应随距离单调递减，且明显小于中心最大风速。"""
    v_near = se.wind_speed_at_radius(150.0, 40.0, 50.0)
    v_far = se.wind_speed_at_radius(150.0, 40.0, 200.0)
    assert v_near < 150.0
    assert v_far < v_near


def test_wind_speed_rejects_nonpositive_params():
    with pytest.raises(ValueError):
        se.wind_speed_at_radius(0.0, 40.0, 10.0)
    with pytest.raises(ValueError):
        se.wind_speed_at_radius(150.0, 0.0, 10.0)


# ── 风圈半径反解 ──────────────────────────────────────────────────────────────

def test_wind_radius_monotonic_with_lower_threshold():
    """阈值越低（34kt < 50kt < 64kt 的风速），对应半径越大。"""
    r34 = se.wind_radius_km(180.0, 40.0, se.WIND_THRESHOLDS_KMH["34kt"])
    r50 = se.wind_radius_km(180.0, 40.0, se.WIND_THRESHOLDS_KMH["50kt"])
    r64 = se.wind_radius_km(180.0, 40.0, se.WIND_THRESHOLDS_KMH["64kt"])
    assert r64 < r50 < r34


def test_wind_radius_at_max_wind_threshold_equals_rmw():
    r = se.wind_radius_km(150.0, 40.0, 150.0)
    assert r == pytest.approx(40.0, rel=1e-6)


def test_wind_radius_clamps_when_threshold_exceeds_max_wind():
    """阈值比中心最大风速还高时没有意义，钳制在最大风速半径。"""
    r = se.wind_radius_km(100.0, 30.0, 150.0)
    assert r == pytest.approx(30.0)


def test_wind_radius_rejects_nonpositive_threshold():
    with pytest.raises(ValueError):
        se.wind_radius_km(150.0, 40.0, 0.0)


def test_wind_radius_roundtrips_with_wind_speed_at_radius():
    """反解半径代回正向公式应还原阈值（往返一致性）。"""
    r = se.wind_radius_km(180.0, 45.0, 93.0)
    v = se.wind_speed_at_radius(180.0, 45.0, r)
    assert v == pytest.approx(93.0, rel=1e-6)


# ── 风暴潮 ────────────────────────────────────────────────────────────────────

def test_storm_surge_increases_with_category():
    ranges = [se.storm_surge_m(c) for c in range(6)]
    lows = [r[0] for r in ranges]
    highs = [r[1] for r in ranges]
    assert lows == sorted(lows)
    assert highs == sorted(highs)
    for lo, hi in ranges:
        assert lo <= hi


def test_storm_surge_rejects_unknown_category():
    with pytest.raises(ValueError):
        se.storm_surge_m(-1)
    with pytest.raises(ValueError):
        se.storm_surge_m(6)


# ── 移动不对称修正 ────────────────────────────────────────────────────────────

def test_asymmetric_factor_is_unity_when_stationary():
    """静止台风（forward_speed=0）任何方向因子都恒为 1.0。"""
    for bearing in (0.0, 45.0, 90.0, 180.0, 270.0):
        f = se.asymmetric_wind_factor(bearing, 90.0, 0.0)
        assert f == pytest.approx(1.0)


def test_asymmetric_factor_enhances_front_right_quadrant():
    """移动方向的右前方象限（顺时针 0~90°）应增强，且随移动速度增大。"""
    f_slow = se.asymmetric_wind_factor(120.0, 90.0, 10.0)
    f_fast = se.asymmetric_wind_factor(120.0, 90.0, 30.0)
    assert f_slow > 1.0
    assert f_fast > f_slow


def test_asymmetric_factor_weakens_rear_quadrant():
    """正后方（移动方向 + 180°附近）因子应 <= 1.0。"""
    f = se.asymmetric_wind_factor(270.0, 90.0, 25.0)
    assert f <= 1.0


def test_asymmetric_factor_bounded():
    for bearing in range(0, 360, 15):
        f = se.asymmetric_wind_factor(float(bearing), 90.0, 60.0)
        assert 0.7 <= f <= 1.4


# ── 降水估算 ══════════════════════════════════════════════════════════════════

def test_precipitation_increases_with_category():
    values = [se.precipitation_estimate_mm(c, 20.0) for c in range(6)]
    assert values == sorted(values)
    assert values[0] < values[-1]


def test_precipitation_increases_as_storm_slows():
    """移动越慢，同一地点累积降水越多——真实现象（如哈维飓风滞留降水）。"""
    fast = se.precipitation_estimate_mm(3, 40.0)
    slow = se.precipitation_estimate_mm(3, 5.0)
    assert slow > fast


def test_precipitation_positive_for_all_categories():
    for c in range(6):
        assert se.precipitation_estimate_mm(c, 15.0) > 0
