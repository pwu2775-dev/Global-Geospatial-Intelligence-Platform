"""地震烈度推演纯计算层测试。

断言的是**物理量级的正确性**，对照公开出版的地震学经验关系锚点：
- 震中烈度-震级关系 I0 ≈ 1.5·M - 1.0（M5→6.5 / M6→8.0 / M7→9.5 / M8→11.0，±0.5 容差）；
- 对数距离衰减的单调性、深度效应与 0~12 钳制；
- 烈度圈半径的解析反解必须与正向衰减公式往返一致；
- 建筑破坏五档比例合计为 1、随烈度单调恶化、VI 度以下无倒塌。
这些关系都是量级近似（不同区域地震目录给出的烈度差异可达 ±1 度），
因此统一用区间断言（lo < x < hi），不用精确相等。
"""

from __future__ import annotations

import pytest

from app.services import earthquake_effects as eq


# ── 免责声明 ──────────────────────────────────────────────────────────────────

def test_disclaimer_states_required_limitations():
    """免责声明必须写明模型性质与用途边界，API 层原样透出给用户。"""
    assert "公开出版的地震学经验关系" in eq.DISCLAIMER
    assert "不是地震预测" in eq.DISCLAIMER
    assert "不是精确工程计算" in eq.DISCLAIMER


# ── 震中烈度锚点 ──────────────────────────────────────────────────────────────

@pytest.mark.parametrize(("magnitude", "expected"), [
    # 公开文献广泛引用的量级关系 I0 = 1.5M - 1.0，depth=0、震中距=0 时精确取得 I0
    (5.0, 6.5),
    (6.0, 8.0),
    (7.0, 9.5),
    (8.0, 11.0),
])
def test_epicentral_intensity_matches_published_magnitude_relation(magnitude, expected):
    i0 = eq.intensity_at_distance(magnitude, 0.0, 0.0)
    assert expected - 0.5 <= i0 <= expected + 0.5


def test_m7_epicentral_intensity_near_ix():
    """M7.0 震中烈度应落在 IX 度附近（8.5~10.5）。"""
    assert 8.5 < eq.intensity_at_distance(7.0, 0.0, 0.0) < 10.5


def test_intensity_decreases_monotonically_with_distance():
    """同一震级/深度下，震中距越远烈度严格越低（取未触及 0 钳制的距离段）。"""
    vals = [eq.intensity_at_distance(7.0, 10.0, d) for d in (0.0, 10.0, 25.0, 50.0, 100.0, 150.0)]
    assert all(a > b for a, b in zip(vals, vals[1:]))


def test_deeper_focus_gives_lower_intensity_at_same_epicentral_distance():
    """震源越深，同一震中距处的斜距越长，烈度必然越低。"""
    assert eq.intensity_at_distance(7.0, 30.0, 20.0) < eq.intensity_at_distance(7.0, 10.0, 20.0)


def test_far_field_intensity_floors_at_zero_not_negative():
    """极远距离烈度趋近 0，下限钳制、绝不出现负烈度。"""
    for dist in (500.0, 1000.0, 5000.0):
        i = eq.intensity_at_distance(6.0, 10.0, dist)
        assert i >= 0.0
    assert eq.intensity_at_distance(6.0, 10.0, 1000.0) == 0.0


def test_intensity_capped_at_scale_maximum():
    """上限钳制在中国烈度表最高 XII 度（M9.0 名义 I0=12.5 → 12.0）。"""
    assert eq.intensity_at_distance(9.0, 0.0, 0.0) == 12.0


@pytest.mark.parametrize("magnitude", [0.0, -1.0, -7.8])
def test_non_positive_magnitude_rejected(magnitude):
    """震级为 0 或负数没有物理意义，必须显式报错而不是算出一个数。"""
    with pytest.raises(ValueError):
        eq.intensity_at_distance(magnitude, 10.0, 20.0)


def test_negative_depth_rejected():
    with pytest.raises(ValueError):
        eq.intensity_at_distance(7.0, -5.0, 20.0)


# ── 烈度圈半径（解析反解）──────────────────────────────────────────────────────

def test_intensity_radius_roundtrip_full_ladder():
    """反解出的半径代回正向衰减公式必须还原阈值烈度（解析解，非数值迭代）。"""
    for threshold in (6.0, 7.0, 8.0, 9.0, 10.0):
        r = eq.intensity_radius_km(8.0, 0.0, threshold)
        assert r > 0
        assert eq.intensity_at_distance(8.0, 0.0, r) == pytest.approx(threshold, abs=1e-9)


@pytest.mark.parametrize("threshold", [6.0, 7.0])
def test_intensity_radius_roundtrip_with_depth(threshold):
    """带深度时反解的是震中距（斜距换算后），仍须与正向公式往返一致。"""
    r = eq.intensity_radius_km(7.0, 10.0, threshold)
    assert r > 0
    assert eq.intensity_at_distance(7.0, 10.0, r) == pytest.approx(threshold, abs=1e-9)


def test_intensity_radius_shrinks_with_threshold():
    """烈度阈值越高，等震圈半径严格越小（M8.5 可覆盖 VI~XI 全梯度）。"""
    radii = [eq.intensity_radius_km(8.5, 0.0, t) for t in eq.INTENSITY_LEVELS]
    assert all(r > 0 for r in radii)
    assert all(a > b for a, b in zip(radii, radii[1:]))


def test_threshold_at_or_above_epicentral_intensity_returns_zero():
    """震中烈度都达不到的阈值，圈半径必须为 0 而不是负数或 NaN。"""
    assert eq.intensity_radius_km(4.0, 0.0, 6.0) == 0.0     # I0=5.0 < VI
    assert eq.intensity_radius_km(6.0, 0.0, 8.0) == 0.0     # I0=8.0 == 阈值 → 0


def test_deep_focus_high_intensity_ring_vanishes():
    """深震一致性：M9.0 震源深 30km 时，斜距下限已超过 XI 度圈半径，
    地表不可能出现 XI 度；但 VI 度圈仍然存在，且与正向衰减结果自洽。"""
    assert eq.intensity_radius_km(9.0, 30.0, 11.0) == 0.0
    assert eq.intensity_radius_km(9.0, 30.0, 6.0) > 0.0
    assert eq.intensity_at_distance(9.0, 30.0, 0.0) < 11.0


def test_intensity_levels_and_labels_exported():
    assert eq.INTENSITY_LEVELS == (6.0, 7.0, 8.0, 9.0, 10.0, 11.0)
    for threshold in eq.INTENSITY_LEVELS:
        label = eq.INTENSITY_LABEL[int(threshold)]
        assert label and "度" in label


# ── 建筑易损性（分段线性插值）─────────────────────────────────────────────────

@pytest.mark.parametrize("intensity", [0.0, 3.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 9.0,
                                       10.0, 10.5, 11.0, 12.0, 13.0])
def test_damage_ratios_sum_to_one(intensity):
    d = eq.building_damage_ratio(intensity)
    assert set(d) == {"none", "slight", "moderate", "severe", "collapse"}
    assert sum(d.values()) == pytest.approx(1.0)
    assert all(v >= 0.0 for v in d.values())


def test_severe_plus_collapse_share_is_monotonic_in_intensity():
    """烈度越高，严重破坏+倒塌占比单调不减（物理必然，插值不得破坏单调性）。"""
    xs = [x * 0.5 for x in range(0, 25)]   # 0 ~ 12
    shares = [eq.building_damage_ratio(x)["severe"] + eq.building_damage_ratio(x)["collapse"]
              for x in xs]
    assert all(a <= b + 1e-12 for a, b in zip(shares, shares[1:]))


@pytest.mark.parametrize("intensity", [0.0, 2.0, 4.0, 5.5, 5.99])
def test_no_collapse_below_vi(intensity):
    """VI 度以下按中国烈度表无房屋倒塌，倒塌比例必须为 0。"""
    assert eq.building_damage_ratio(intensity)["collapse"] == 0.0


def test_vi_leaves_most_buildings_intact():
    """VI 度"少数房屋轻微损坏"——绝大多数建筑应完好。"""
    d = eq.building_damage_ratio(6.0)
    assert d["none"] > 0.8
    assert d["slight"] > d["moderate"] >= d["severe"] == d["collapse"] == 0.0


def test_xi_collapse_share_is_significant():
    """XI 度"建筑普遍毁坏"——倒塌比例必须显著（>0.3），且严重+倒塌占大头。"""
    d = eq.building_damage_ratio(11.0)
    assert d["collapse"] > 0.3
    assert d["severe"] + d["collapse"] > 0.7


def test_damage_ratio_rejects_non_finite_intensity():
    with pytest.raises(ValueError):
        eq.building_damage_ratio(float("nan"))


# ── 场地条件说明 ──────────────────────────────────────────────────────────────

def test_site_condition_note_lowland():
    note = eq.site_condition_note(10.0)
    assert "场地放大" in note and "Vs30" in note


def test_site_condition_note_midland():
    assert eq.site_condition_note(200.0) == "震中地形起伏适中"


def test_site_condition_note_highland():
    note = eq.site_condition_note(2500.0)
    assert "山地" in note and "滑坡" in note


# ── 人员伤亡估算 ──────────────────────────────────────────────────────────────

def _place(name: str, population: int, distance_km: float, kind: str = "city") -> dict:
    return {"name": name, "population": population, "distance_km": distance_km, "kind": kind}


def test_casualties_empty_places_returns_zeros():
    r = eq.estimate_earthquake_casualties([], 7.0, 10.0)
    assert r["exposed_population"] == 0
    assert r["fatalities"] == 0
    assert r["injuries"] == 0
    assert r["by_place"] == []


def test_casualties_totals_never_exceed_population():
    places = [_place("近震城市", 1_000_000, 5.0),
              _place("县城", 50_000, 40.0, "town"),
              _place("远郊村", 1_000, 200.0, "village")]
    total = sum(p["population"] for p in places)
    r = eq.estimate_earthquake_casualties(places, 7.8, 12.0)
    assert r["fatalities"] >= 0
    assert r["fatalities"] + r["injuries"] <= total
    assert r["exposed_population"] <= total
    assert r["injuries"] >= r["fatalities"]   # 震害统计中受伤人数通常数倍于死亡


def test_larger_magnitude_yields_more_fatalities_for_same_places():
    places = [_place("城市", 1_000_000, 10.0), _place("县城", 80_000, 30.0, "town")]
    f7 = eq.estimate_earthquake_casualties(places, 7.0, 10.0)["fatalities"]
    f8 = eq.estimate_earthquake_casualties(places, 8.0, 10.0)["fatalities"]
    assert f7 > 0
    assert f8 > f7


def test_by_place_sorted_by_distance_with_required_fields():
    places = [_place("远镇", 1_000, 60.0, "town"), _place("近市", 500_000, 8.0)]
    r = eq.estimate_earthquake_casualties(places, 7.5, 10.0)
    assert [p["name"] for p in r["by_place"]] == ["近市", "远镇"]
    for entry in r["by_place"]:
        assert set(entry) == {"name", "intensity", "damage", "fatalities", "injuries"}
        assert entry["intensity"] == pytest.approx(round(entry["intensity"], 1))
        assert sum(entry["damage"].values()) == pytest.approx(1.0)
        assert isinstance(entry["fatalities"], int) and isinstance(entry["injuries"], int)


def test_exposed_population_counts_only_felt_shaking():
    """暴露人口=有感（烈度>0）聚落的人口合计；烈度钳到 0 的远端聚落
    仍出现在 by_place 清单里，但不应计入暴露人口。"""
    places = [_place("近市", 200_000, 20.0), _place("特远城", 5_000_000, 800.0)]
    r = eq.estimate_earthquake_casualties(places, 6.0, 10.0)
    assert r["exposed_population"] == 200_000
    assert len(r["by_place"]) == 2
    far = r["by_place"][1]
    assert far["name"] == "特远城"
    assert far["intensity"] == 0.0
    assert far["fatalities"] == 0 and far["injuries"] == 0


def test_casualties_reject_invalid_magnitude():
    with pytest.raises(ValueError):
        eq.estimate_earthquake_casualties([_place("市", 1000, 10.0)], 0.0, 10.0)


# ── 历史地震参考库 ────────────────────────────────────────────────────────────

def test_earthquake_catalog_schema_and_plausibility():
    assert 8 <= len(eq.EARTHQUAKE_CATALOG) <= 10
    required = {"id", "name", "country", "year", "magnitude", "depth_km", "note", "source"}
    ids: set[str] = set()
    for entry in eq.EARTHQUAKE_CATALOG:
        assert required <= set(entry), f"{entry.get('id')} 缺字段"
        assert entry["id"] not in ids, "id 必须唯一"
        ids.add(entry["id"])
        assert 5.0 < entry["magnitude"] < 9.5
        assert 0.0 < entry["depth_km"] <= 700.0
        assert isinstance(entry["year"], int)
        assert entry["note"] and entry["source"]


def test_earthquake_catalog_contains_landmark_events():
    """任务基准事件必须在库：唐山 1976、汶川 2008、东日本 2011。"""
    ids = {e["id"] for e in eq.EARTHQUAKE_CATALOG}
    assert {"tangshan-1976", "wenchuan-2008", "tohoku-2011"} <= ids
    tangshan = next(e for e in eq.EARTHQUAKE_CATALOG if e["id"] == "tangshan-1976")
    assert tangshan["magnitude"] == pytest.approx(7.8, abs=0.3)
    tohoku = next(e for e in eq.EARTHQUAKE_CATALOG if e["id"] == "tohoku-2011")
    assert tohoku["magnitude"] == pytest.approx(9.0, abs=0.2)
