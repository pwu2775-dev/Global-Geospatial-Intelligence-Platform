"""Pure-logic tests for app.services.evacuation_effects — no I/O, no mocking."""

from __future__ import annotations

from app.services import evacuation_effects as ee


def _weather(**overrides):
    base = {"temperature_c": 20.0, "humidity": 55.0, "precipitation": 0.0,
            "cloud_cover": 30.0, "wind_speed_kmh": 10.0, "wind_from_deg": 270.0}
    base.update(overrides)
    return base


# ── walking_speed_kmh ─────────────────────────────────────────────────────────

def test_walking_speed_is_base_under_normal_weather():
    speed, note = ee.walking_speed_kmh(_weather())
    assert speed == ee.WALKING_BASE_KMH
    assert "正常" in note


def test_walking_speed_drops_under_heavy_precipitation():
    speed, note = ee.walking_speed_kmh(_weather(precipitation=15.0))
    assert speed < ee.WALKING_BASE_KMH
    assert "降水" in note or "降雪" in note


def test_walking_speed_drops_under_extreme_heat():
    speed, _ = ee.walking_speed_kmh(_weather(temperature_c=38.0))
    assert speed < ee.WALKING_BASE_KMH


def test_walking_speed_drops_under_extreme_cold():
    speed, _ = ee.walking_speed_kmh(_weather(temperature_c=-15.0))
    assert speed < ee.WALKING_BASE_KMH


def test_walking_speed_drops_under_high_wind():
    speed, _ = ee.walking_speed_kmh(_weather(wind_speed_kmh=60.0))
    assert speed < ee.WALKING_BASE_KMH


def test_heavy_precipitation_penalty_is_worse_than_moderate():
    heavy, _ = ee.walking_speed_kmh(_weather(precipitation=15.0))
    moderate, _ = ee.walking_speed_kmh(_weather(precipitation=3.0))
    assert heavy < moderate < ee.WALKING_BASE_KMH


# ── driving_speed_factor ──────────────────────────────────────────────────────

def test_driving_factor_is_full_under_normal_weather():
    factor, note = ee.driving_speed_factor(_weather())
    assert factor == 1.0
    assert "正常" in note


def test_driving_factor_drops_under_heavy_precipitation():
    factor, _ = ee.driving_speed_factor(_weather(precipitation=15.0))
    assert factor < 1.0


# ── classify_profile ───────────────────────────────────────────────────────────

def test_classify_profile_walking_within_threshold():
    assert ee.classify_profile(1.0) == "walking"
    assert ee.classify_profile(ee.WALKING_MAX_KM) == "walking"


def test_classify_profile_driving_beyond_threshold():
    assert ee.classify_profile(ee.WALKING_MAX_KM + 0.01) == "driving"
    assert ee.classify_profile(20.0) == "driving"


# ── population_within_radius ──────────────────────────────────────────────────

def test_population_within_radius_is_zero_with_no_places():
    assert ee.population_within_radius([], 5.0) == 0.0


def test_population_within_radius_captures_full_population_when_place_is_tiny_and_contained():
    # 一个远小于搜索半径、且完全落在搜索圆内的聚落——理应几乎全部人口都算作"域内"
    places = [{"population": 1000, "distance_km": 0.5, "kind": "village"}]
    result = ee.population_within_radius(places, radius_km=10.0)
    assert result == 1000.0


def test_population_within_radius_excludes_a_place_entirely_outside_search_radius():
    places = [{"population": 500_000, "distance_km": 100.0, "kind": "city"}]
    result = ee.population_within_radius(places, radius_km=5.0)
    assert result == 0.0


def test_population_within_radius_sums_multiple_places():
    places = [
        {"population": 1000, "distance_km": 0.5, "kind": "village"},
        {"population": 2000, "distance_km": 1.0, "kind": "village"},
    ]
    result = ee.population_within_radius(places, radius_km=10.0)
    assert result == 3000.0


# ── fallback_eta_seconds (OSRM 不可达时的兜底估计) ────────────────────────────

def test_fallback_eta_is_positive_and_finite():
    eta = ee.fallback_eta_seconds(3.0, "driving", _weather())
    assert eta > 0


def test_fallback_eta_walking_is_slower_than_driving_for_same_distance():
    walk = ee.fallback_eta_seconds(2.0, "walking", _weather())
    drive = ee.fallback_eta_seconds(2.0, "driving", _weather())
    assert walk > drive


def test_fallback_eta_increases_under_bad_weather():
    normal = ee.fallback_eta_seconds(2.0, "walking", _weather())
    bad = ee.fallback_eta_seconds(2.0, "walking", _weather(precipitation=15.0))
    assert bad > normal


# ── adjust_duration_for_weather (OSRM 返回时长按天气修正) ─────────────────────

def test_adjust_duration_unchanged_for_walking_under_normal_weather():
    adjusted, _ = ee.adjust_duration_for_weather(600.0, "walking", _weather())
    assert adjusted == 600.0 * (ee.WALKING_OSRM_DEFAULT_KMH / ee.WALKING_BASE_KMH)


def test_adjust_duration_increases_for_walking_under_bad_weather():
    normal, _ = ee.adjust_duration_for_weather(600.0, "walking", _weather())
    bad, note = ee.adjust_duration_for_weather(600.0, "walking", _weather(precipitation=15.0))
    assert bad > normal
    assert note


def test_adjust_duration_increases_for_driving_under_bad_weather():
    normal, _ = ee.adjust_duration_for_weather(600.0, "driving", _weather())
    bad, _ = ee.adjust_duration_for_weather(600.0, "driving", _weather(precipitation=15.0))
    assert bad > normal
    assert normal == 600.0
