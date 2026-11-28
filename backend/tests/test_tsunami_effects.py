"""海啸传播推演纯计算层——物理量级断言测试。

对照公开地震学/海洋学数据锚点断言：
- Abe (1979/1981) 海啸震标度概念量级
- 浅水波速公式在开阔大洋深度的数值
- 爬高经验关系的三个历史锚点校准
- 衰减函数的物理直觉（跨洋距离仍保留可观爬高）
"""

from __future__ import annotations

import math

import pytest

from app.services import tsunami_effects as te


# ── 常量校验 ─────────────────────────────────────────────────────────────────

def test_default_ocean_depth_is_reasonable():
    """开阔大洋深度量级应为几千米。"""
    assert 3000 < te.DEFAULT_OCEAN_DEPTH_M <= 5000


def test_arrival_time_hours_contains_expected_steps():
    """到达时间等值线应覆盖半小时到八小时的常用分析步长。"""
    assert te.ARRIVAL_TIME_HOURS == (0.5, 1.0, 2.0, 4.0, 8.0)


# ── 浅水波速 ══════════════════════════════════════════════════════════════

def test_open_ocean_speed_matches_jetliner_mps():
    """深度 4000 m（开阔大洋典型深度）→ v≈198 m/s ≈713 km/h。
    '海啸在大洋中以喷气客机速度传播'是广泛引用的科普事实，v 应落在 190~210 m/s。"""
    v = te.shallow_water_speed_ms(4000)
    assert 190 < v < 210, f"开阔大洋波速 {v:.1f} m/s 超出喷气客机速度合理区间 [190, 210]"


def test_open_ocean_speed_matches_kmh():
    """4000m 水深对应约 713 km/h。"""
    v_kmh = te.shallow_water_speed_ms(4000) * 3.6
    assert 700 < v_kmh < 730, f"{v_kmh:.1f} km/h 偏离引用常识"


def test_shallow_water_slower_than_deep():
    """50 m 近岸浅水的波速应显著低于 4000 m 大洋深度。"""
    v_50 = te.shallow_water_speed_ms(50)
    v_4000 = te.shallow_water_speed_ms(4000)
    assert 20 < v_50 < 25, f"50m 水深波速 {v_50:.1f} m/s 应在 ~22 m/s 附近"
    # 更浅水速度明显更小（单调性）
    v_100 = te.shallow_water_speed_ms(100)
    assert v_100 > v_50


def test_speed_monotonically_increases_with_depth():
    """深度越大波速越快（物理基本常识）。
    采样一组递增深度验证严格单调。"""
    depths = [10, 50, 100, 500, 1000, 2000, 4000, 6000]
    speeds = [te.shallow_water_speed_ms(d) for d in depths]
    assert speeds == sorted(speeds)
    for i in range(len(depths) - 1):
        assert speeds[i] < speeds[i + 1]


def test_shallow_water_speed_rejects_non_positive_depth():
    """depth_m <= 0 必须抛 ValueError。"""
    with pytest.raises(ValueError):
        te.shallow_water_speed_ms(0)
    with pytest.raises(ValueError):
        te.shallow_water_speed_ms(-100)


# ── 到达时间等值线半径 ═══════════════════════════════════════════════════════

def test_arrival_time_radius_positive():
    """给定正参数，返回的半径必为正数。"""
    r = te.arrival_time_radius_km(4000, 1.0)
    assert r > 0


def test_arrival_time_radius_monotonic_in_hours():
    """同样水深下，时间越长半径越大。"""
    radii = [te.arrival_time_radius_km(4000, h) for h in te.ARRIVAL_TIME_HOURS]
    assert radii == sorted(radii, reverse=False)
    for i in range(len(radii) - 1):
        assert radii[i] < radii[i + 1]


def test_arrival_time_radius_monotonic_in_depth():
    """同样时间内，更深的水导致更快的波速和更大的半径。"""
    r_shallow = te.arrival_time_radius_km(1000, 2.0)
    r_deep = te.arrival_time_radius_km(4000, 2.0)
    assert r_deep > r_shallow * 1.5  # sqrt(4) = 2倍，至少1.5倍


def test_arrival_time_anchor_openocean_2h():
    """开阔大洋 (4000m) 传播 2 小时应达到约 1426 km。"""
    r = te.arrival_time_radius_km(4000, 2.0)
    expected = te.shallow_water_speed_ms(4000) * 2.0 * 3.6
    assert abs(r - expected) < 0.01


# ── 海啸震级估算 ═══════════════════════════════════════════════════════════

def test_undersea_shallow_m9_gt_mt_between_75_and_9():
    """M9.0 浅源海底地震（如东日本大地震 depth~30km）→ Mt 应在 7.5~9.0。
    Abe 简化公式：Mt = Mw - 0.5 = 8.5。"""
    mt = te.tsunami_magnitude_estimate(9.0, 30.0, True)
    assert 7.5 < mt < 9.0, f"Mt={mt:.2f} 不在 [7.5, 9.0] 区间"


def test_undersea_shallow_m90_specific_value():
    """M9.0 shallow → Mt = 8.5（精确值来自 Mt = Mw - 0.5）。"""
    mt = te.tsunami_magnitude_estimate(9.0, 30.0, True)
    assert abs(mt - 8.5) < 0.01


def test_inland_earthquake_gets_zero_mtsunami_magnitude():
    """内陆地震基本不产生显著海啸——这是地震学常识。
    Mt 应该为 0。"""
    mt = te.tsunami_magnitude_estimate(9.0, 20.0, False)
    assert mt == 0.0


def test_deep_source_attenuates_tsunami_magnitude():
    """深源地震较少引发大海啸；相同 Mw 下，深源的 Mt 明显更低。
    M8.0 depth=300km → Mt = max(0, 7.5 - (300-100)/50) = max(0, 7.5 - 4.0) = 3.5
    而 M8.0 浅源 (depth=20km) → Mt = 7.5"""
    mt_deep = te.tsunami_magnitude_estimate(8.0, 300.0, True)
    mt_shallow = te.tsunami_magnitude_estimate(8.0, 20.0, True)
    assert mt_shallow > mt_deep
    assert abs(mt_deep - 3.5) < 0.01  # 精确值
    assert abs(mt_shallow - 7.5) < 0.01


def test_extreme_deep_source_reduces_mt_significantly():
    """深度 550km 时：base_mt=9.0-0.5=8.5，衰减因子=(550-100)/50=9.0，
    8.5-9.0=-0.5 → max(0,...)=0，Mw 9.0 也会被压到 0。"""
    mt = te.tsunami_magnitude_estimate(9.0, 550.0, True)
    assert mt == 0.0


def test_medium_undersea_m75_gives_small_magnitude():
    """M7.5 浅源海底地震 Mt=7.0，会产生可感知的局部海啸。"""
    mt = te.tsunami_magnitude_estimate(7.5, 15.0, True)
    assert abs(mt - 7.0) < 0.01
    assert mt > 0


# ── 近场爬高估算 ═══════════════════════════════════════════════════════════

def test_nearfield_runup_mt_zero_returns_zero():
    """无海啸时爬高为 0。"""
    assert te.nearfield_runup_m(0.0) == 0.0
    assert te.nearfield_runup_m(-1.0) == 0.0


def test_nearfield_runup_mt_75_within_range():
    """Mt=7.5 对应 M7.5 左右海底地震的近场爬高约 1~3 米。
    本模型拟合值为 ~1.95 m。"""
    ru = te.nearfield_runup_m(7.5)
    assert 1.0 < ru < 4.0, f"Mt=7.5 爬高 {ru:.2f}m 不在 [1, 4] m 范围"


def test_nearfield_runup_mt_90_within_range():
    """Mt=9.0 量级的近场最大爬高参考值应在 15~35 m。
    2004 印度洋地震亚齐地区实测 30+ 米；2011 东日本也出现过类似量级。
    **注意**：这是近场局部最大值参考，不是沿岸普遍水位。"""
    ru = te.nearfield_runup_m(9.0)
    assert 15.0 < ru < 35.0, f"Mt=9.0 爬高 {ru:.2f}m 不在 [15, 35] m 范围"


def test_nearfield_runup_monotonically_increasing():
    """震级越大爬高越大——单调递增。"""
    values = [te.nearfield_runup_m(m) for m in [0.0, 5.0, 6.0, 7.0, 7.5, 8.0, 9.0, 9.5]]
    assert values == sorted(values)
    assert len(set(v for v in values if v > 0)) == len(values) - 1  # 排除 Mt<=0 的全 0


def test_nearfield_runup_mt_85_dJapan_scale():
    """Mt≈8.5 (~2011 东日本) 爬高应在 8~20 m 左右的粗略代表值。
    多数沿岸地点 10~20m，个别地形聚焦处可达 40m。这里是近场最大值近似。"""
    ru = te.nearfield_runup_m(8.5)
    assert 5.0 < ru < 25.0, f"Mt=8.5 爬高 {ru:.2f}m 估计偏差过大"


# ── 传播衰减 ═══════════════════════════════════════════════════════════════

def test_distance_zero_preserves_runup():
    """distance_km=0 时应等于近场爬高本身。"""
    r0 = te.runup_at_distance_m(20.0, 0)
    assert r0 == 20.0


def test_distance_5000_preserves_meaningful_ratio():
    """5000km 跨洋距离时不应衰减到接近 0——这与史实矛盾（智利海啸传夏威夷仍造成 3 米左右破坏）。
    根据衰减公式 /sqrt(1+5000/500)=1/sqrt(11)≈0.30，远场约为近场的 30%。"""
    near = te.nearfield_runup_m(8.5)  # ~10-12m
    far = te.runup_at_distance_m(near, 5000)
    ratio = far / near
    assert 0.25 < ratio < 0.40, f"5000km 残比 {ratio:.3f} 应有 ~30%"
    assert far > 0.5, f"跨洋后爬高 {far:.2f}m 过低，与史实矛盾"


def test_distance_monotonically_decreasing():
    """距离越远爬高越低——单调递减。"""
    distances = [0, 100, 500, 1000, 2000, 5000, 10000]
    runups = [te.runup_at_distance_m(20.0, d) for d in distances]
    assert runups == sorted(runups, reverse=True)  # 递减


def test_caucasian_comparison_vs_seismic_decay():
    """海啸衰减比地震动慢得多——地球物理直觉。
    地震动随距离通常按距离^(-2)~^(-3)快速衰减，海啸仅按 sqrt(distance)。"""
    tsunami_at_far = te.runup_at_distance_m(20.0, 5000) / 20.0  # ~0.30
    # 假设地震动按距离平方根倒数衰减（保守），5000km 几乎为零
    seismic_approx = 1.0 / math.sqrt(1 + 5000 / 10.0)  # ~0.045
    assert tsunami_at_far > seismic_approx * 5  # 海啸残存远大于地震动（实测约 6.7 倍）


# ── 海岸预警等级 ═══════════════════════════════════════════════════════════

def test_warning_level_none():
    assert te.warning_level(0.0) == "无明显威胁"
    assert te.warning_level(0.2) == "无明显威胁"
    assert te.warning_level(0.29) == "无明显威胁"


def test_warning_level_advisory():
    level = te.warning_level(0.3)
    assert "注意" in level and "Advisory" in level
    level = te.warning_level(0.8)
    assert "注意" in level
    level = te.warning_level(0.99)
    assert "远离海滩" in level


def test_warning_level_watch():
    level = te.warning_level(1.0)
    assert "Watch" in level and "撤离" in level
    level = te.warning_level(2.5)
    assert "低洼" in level or "Watch" in level


def test_warning_level_warning():
    level = te.warning_level(3.0)
    assert "Warning" in level and "立即撤离" in level
    level = te.warning_level(10.0)
    assert "立即撤离" in level


def test_warning_boundaries_exact():
    """临界点的边界行为。"""
    assert te.warning_level(0.299) != te.warning_level(0.301)
    assert te.warning_level(0.999) != te.warning_level(1.001)
    assert te.warning_level(2.999) != te.warning_level(3.001)


# ── 海啸参考库 ═════════════════════════════════════════════════════════════

def test_catalog_has_entries():
    """至少有 6 条历史记录。"""
    assert len(te.TSUNAMI_CATALOG) >= 6


def test_catalog_entries_wellformed():
    for entry in te.TSUNAMI_CATALOG:
        assert "id" in entry
        assert "name" in entry
        assert "country" in entry
        assert "year" in entry
        assert "source"
        assert entry["id"], "每个条目必须有 id"
        assert entry["name"], "必须有名称"


def test_catalog_essential_events_covered():
    """关键历史事件都应在参考库中。"""
    ids = {e["id"] for e in te.TSUNAMI_CATALOG}
    assert "2004-indocean" in ids
    assert "2011-japan" in ids
    assert "1960-chile" in ids
    assert "1755-lisbon" in ids


def test_catalog_2018_palu_note_mentions_landslide():
    """帕卢海啸作为特例，note 中应说明其为滑坡诱发型（本模型未覆盖）。"""
    palu = next(e for e in te.TSUNAMI_CATALOG if e["id"] == "2018-palu")
    assert "滑坡" in palu["note"] or "slide" in palu["note"].lower() or "非纯地震" in palu["note"]


def test_catalog_no_duplicate_ids():
    ids = [e["id"] for e in te.TSUNAMI_CATALOG]
    assert len(ids) == len(set(ids))


# ── 免责声明 ═══════════════════════════════════════════════════════════════

def test_disclaimer_mentions_no_real_bathymetry():
    """免责声明必须提及不含真实海底地形数据。"""
    assert "不含真实海底地形" in te.DISCLAIMER or "不含真实海底" in te.DISCLAIMER


def test_disclaimer_says_not_warning_product():
    """免责声明必须明确声明这不是海啸预警产品。"""
    assert "不是海啸预警产品" in te.DISCLAIMER


# ── GRAVITY constant ═══════════════════════════════════════════════════════

def test_gravity_constant_close_to_standard():
    """重力加速度应接近标准值 9.81。"""
    assert abs(te.GRAVITY - 9.81) < 0.001


def test_watch_tier_wording_distinct_from_warning():
    """1–3m 档用「海啸警戒（Watch）」，3m+ 档用「海啸警报（Warning）」——两档措辞区分（审查 2.37）。"""
    watch = te.warning_level(1.5)
    warning = te.warning_level(5.0)
    assert "Watch" in watch and "警戒" in watch
    assert "警报" not in watch          # 旧文案 1–3m 档也写「海啸警报」
    assert "Warning" in warning and "警报" in warning


def test_tier_names_match_frontend_labels():
    """四档中文名与前端 tsunamiPanelUi 的 无明显威胁/注意/警戒/警报 一致，导出与 MCP 输出不和面板打架。"""
    assert te.warning_level(0.1) == "无明显威胁"
    assert te.warning_level(0.5).startswith("海啸注意（Advisory）")
    assert te.warning_level(2.0).startswith("海啸警戒（Watch）")
    assert te.warning_level(4.0).startswith("海啸警报（Warning）")
