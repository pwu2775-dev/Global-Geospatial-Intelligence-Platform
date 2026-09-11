"""危险场适配器测试：输入保持与各灾害推演实际返回的 Feature 形状一致。"""

from __future__ import annotations

import pytest

from app.services.hazard_field import (
    DISCLAIMER_SUFFIX,
    HAZARD_KINDS,
    HazardZone,
    advisory,
    earliest_arrival,
    line_crossings,
    point_severity,
    zones_from_features,
)


def _square(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> dict:
    return {
        "type": "Polygon",
        "coordinates": [
            [
                [min_lon, min_lat], [max_lon, min_lat], [max_lon, max_lat],
                [min_lon, max_lat], [min_lon, min_lat],
            ]
        ],
    }


def _feature(effect: str, properties: dict | None = None, geometry: dict | None = None) -> dict:
    return {
        "type": "Feature",
        "geometry": geometry or _square(0, 0, 10, 10),
        "properties": {"effect": effect, **(properties or {})},
    }


def test_nuclear_effects_follow_the_existing_discrete_effect_bands():
    """核推演输出的是离散档位，适配器不能把这些已有档位重新插值。"""
    features = [
        _feature("fireball", {"label": "火球 — 范围内一切物质汽化"}),
        _feature("crater", {"label": "弹坑 — 表观深度约 30 m"}),
        *[_feature("overpressure", {"psi": psi}) for psi in (1, 3, 5, 10, 20)],
        *[_feature("thermal", {"degree": degree}) for degree in (1, 2, 3)],
        *[_feature("radiation", {"rem": rem}) for rem in (100, 500)],
        *[_feature("fallout", {"dose_rate": dose}) for dose in (10, 30, 100, 300, 1000)],
    ]

    zones = zones_from_features("nuclear", features)

    assert len(zones) == len(features)
    assert [zone.severity for zone in zones] == [
        "lethal", "lethal", "light", "light", "moderate", "severe", "lethal",
        "light", "moderate", "severe", "severe", "lethal",
        "light", "moderate", "severe", "lethal", "lethal",
    ]
    assert all(zone.arrival_s == 0.0 for zone in zones[:12])
    assert all(zone.arrival_s is None for zone in zones[12:])
    assert zones[6].label == "20 psi 冲击波环"


def test_each_non_nuclear_hazard_uses_its_actual_feature_fields():
    cases = [
        ("earthquake", _feature("intensity", {"level": 6}), "light", 0.0),
        ("flood", _feature("flood"), "severe", None),
        ("tsunami", _feature("tsunami-arrival", {"hours": 0.5}), "severe", 1800.0),
        ("wildfire", _feature("wildfire", {"hours": 3}), "severe", 10800.0),
        ("storm", _feature("wind-radius", {"threshold": "34kt"}), "light", 0.0),
    ]

    for kind, feature, severity, arrival_s in cases:
        zones = zones_from_features(kind, [feature])
        assert len(zones) == 1
        assert zones[0].severity == severity
        assert zones[0].arrival_s == arrival_s
        assert zones[0].source_effect == feature["properties"]["effect"]


def test_earthquake_and_storm_boundaries_use_their_existing_scales():
    earthquake = zones_from_features(
        "earthquake", [_feature("intensity", {"level": level}) for level in range(6, 12)]
    )
    storm = zones_from_features(
        "storm", [_feature("wind-radius", {"threshold": band}) for band in ("34kt", "50kt", "64kt")],
    )

    assert [zone.severity for zone in earthquake] == [
        "light", "light", "moderate", "severe", "lethal", "lethal"
    ]
    assert [zone.severity for zone in storm] == ["light", "moderate", "severe"]


def test_fallout_only_has_an_arrival_when_the_upstream_feature_supplies_wind_speed():
    """真实核推演目前没有把风速放进 Feature；缺数据必须如实保留为未知。"""
    no_wind, with_wind = zones_from_features("nuclear", [
        _feature("fallout", {"dose_rate": 100, "length_km": 36}),
        _feature("fallout", {"dose_rate": 100, "length_km": 36, "wind_kmh": 72}),
    ])

    assert no_wind.arrival_s is None
    assert with_wind.arrival_s == pytest.approx(1800.0)


def test_unknown_effect_and_non_polygon_are_skipped_without_hiding_recognized_zones():
    zones = zones_from_features("flood", [
        _feature("not-yet-supported"),
        _feature("flood", geometry={"type": "Point", "coordinates": [1, 2]}),
        _feature("flood"),
    ])

    assert len(zones) == 1
    assert zones[0].source_effect == "flood"


@pytest.mark.parametrize("kind", ["volcano", "", "Nuclear"])
def test_invalid_kind_is_rejected_with_the_supported_values(kind: str):
    with pytest.raises(ValueError, match="nuclear"):
        zones_from_features(kind, [])
    with pytest.raises(ValueError, match="storm"):
        advisory(kind)


def test_point_severity_chooses_the_most_severe_overlapping_zone():
    light = HazardZone(_square(0, 0, 10, 10), "light", "轻微危险", 0.0, "test")
    severe = HazardZone(_square(1, 1, 9, 9), "severe", "严重危险", 0.0, "test")

    severity, zone = point_severity([light, severe], 5, 5)

    assert severity == "severe"
    assert zone == severe


def test_point_severity_excludes_polygon_holes():
    geometry = {
        "type": "Polygon",
        "coordinates": [
            [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
            [[3, 3], [7, 3], [7, 7], [3, 7], [3, 3]],
        ],
    }
    zone = HazardZone(geometry, "severe", "带安全孔洞的危险区", None, "test")

    assert point_severity([zone], 2, 2) == ("severe", zone)
    assert point_severity([zone], 5, 5) == (None, None)
    assert point_severity([zone], 12, 5) == (None, None)


def test_line_crossings_detects_boundary_crossing_even_when_both_endpoints_are_outside():
    zone = HazardZone(_square(0, 0, 10, 10), "moderate", "穿越区", None, "test")

    assert line_crossings([zone], [[-1, 5], [11, 5]]) == [zone]


def test_line_crossings_deduplicates_and_sorts_by_descending_severity():
    light = HazardZone(_square(0, 0, 10, 10), "light", "轻微区", None, "test")
    lethal = HazardZone(_square(2, 2, 8, 8), "lethal", "致命区", None, "test")

    crossings = line_crossings([light, lethal, light], [[-1, 5], [11, 5]])

    assert crossings == [lethal, light]


def test_earliest_arrival_keeps_zero_and_ignores_zones_without_a_time_window():
    unknown = HazardZone(_square(0, 0, 10, 10), "severe", "未知", None, "test")
    delayed = HazardZone(_square(0, 0, 10, 10), "severe", "延迟", 120.0, "test")
    instant = HazardZone(_square(0, 0, 10, 10), "lethal", "瞬时", 0.0, "test")

    assert earliest_arrival([unknown, delayed, instant], 5, 5) == 0.0
    assert earliest_arrival([unknown], 5, 5) is None
    assert earliest_arrival([delayed], 20, 20) is None


def test_advisories_cover_all_supported_kinds_and_disclaimer_mentions_official_sources():
    assert set(HAZARD_KINDS) == {"nuclear", "earthquake", "flood", "tsunami", "wildfire", "storm"}
    assert "掩蔽" in advisory("nuclear")
    assert "开阔地" in advisory("earthquake")
    assert "高处" in advisory("flood")
    assert "垂直疏散" in advisory("tsunami")
    assert "下风" in advisory("wildfire")
    assert "就地避险" in advisory("storm")
    assert "官方发布" in DISCLAIMER_SUFFIX
