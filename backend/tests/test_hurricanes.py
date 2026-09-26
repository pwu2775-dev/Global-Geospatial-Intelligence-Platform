"""活跃气旋 ArcGIS 转换的纯逻辑测试。"""

from __future__ import annotations

from app.api.v1.osint import _tc_category
from app.services.hurricanes import _label_from_valid, build, query_url


def _pt(lon, lat, **p):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": p}


def _layers():
    adv = 1789998000000  # 2026-09-21T13:00Z
    return {
        1: {"features": [
            _pt(140, 30, STORMNAME="Dujuan", STORMID="wp242026", DTG=1789900000000, INTENSITY=60, STORMTYPE="TS"),
            _pt(141, 32, STORMNAME="Dujuan", STORMID="wp242026", DTG=1789990000000, INTENSITY=70, STORMTYPE="Hurricane"),
            _pt(-129, 14, STORMNAME="Odalys", STORMID="ep2", DTG=1789980000000, INTENSITY=0, STORMTYPE=" "),
        ]},
        0: {"features": [
            _pt(147, 37.5, STORMNAME="Dujuan", VALIDTIME="22/0000", MAXWIND=70, ADVDATE=adv),
            _pt(160, 41, STORMNAME="Dujuan", VALIDTIME="23/0000", MAXWIND=45, ADVDATE=adv),
        ]},
        2: {"features": [{"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[141, 32], [147, 37.5]]},
                          "properties": {"STORMNAME": "Dujuan"}}]},
        3: {"features": [{"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[140, 30], [141, 32]]},
                          "properties": {"STORMNAME": "Dujuan"}}]},
        4: {"features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[1, 1], [2, 1], [2, 2], [1, 1]]]},
                          "properties": {"STORMNAME": "Dujuan"}}]},
    }


def test_build_converts_knots_and_picks_latest_as_center():
    fc, storms = build(_layers(), _tc_category)
    centers = [f for f in fc["features"] if f["properties"]["kind"] == "center"]
    assert {c["properties"]["name"] for c in centers} == {"Dujuan", "Odalys"}
    d = next(c for c in centers if c["properties"]["name"] == "Dujuan")
    assert d["properties"]["windspeed"] == 130          # 70 kt -> 130 km/h(最新观测点)
    assert d["geometry"]["coordinates"] == [141, 32]
    assert d["properties"]["stormstatus"] == "飓风"
    assert fc["count"] == 2


def test_missing_intensity_is_none_not_zero():
    _, storms = build(_layers(), _tc_category)
    od = next(s for s in storms if s["name"] == "Odalys")
    assert od["windspeed"] is None
    assert od["maxwind"] == 0
    assert od["category"] == "TC"


def test_kinds_and_forecast_flags():
    fc, _ = build(_layers(), _tc_category)
    kinds = [(f["properties"]["kind"], f["properties"].get("forecast")) for f in fc["features"]]
    assert ("cone", None) in kinds
    assert ("track", 0) in kinds and ("track", 1) in kinds
    assert kinds.count(("point", 1)) == 2 and kinds.count(("point", 0)) == 3
    for f in fc["features"]:
        assert f["properties"]["name"]


def test_profile_and_sorting_by_peak():
    _, storms = build(_layers(), _tc_category)
    assert storms[0]["name"] == "Dujuan"
    assert storms[0]["profile"] == [111, 130, 130, 83]   # 观测 60/70kt + 预报 70/45kt
    assert storms[0]["maxwind"] == 130


def test_valid_time_label_and_month_rollover():
    adv = 1790000000000  # 2026-09-21
    assert _label_from_valid("22/0000", adv) == "09-22 00:00"
    assert _label_from_valid("02/1800", 1790800000000) == "10-02 18:00"   # 09-30 发布 -> 跨月
    assert _label_from_valid("bad", adv) is None


def test_empty_layers_give_no_storms():
    fc, storms = build({}, _tc_category)
    assert storms == [] and fc["features"] == []


def test_query_url_uses_geojson_wgs84():
    u = query_url(4)
    assert "/4/query" in u and "outSR=4326" in u and "f=geojson" in u


# ── 详情面板扩充信息（2026-09-26） ────────────────────────────────────────────

from app.services.hurricanes import _dir_zh, _dist_km  # noqa: E402

H = 3600_000
T0 = 1790000000000  # 观测起点（任意基准）


def _rich_layers():
    obs = [
        # 每 6 小时一个观测点，向正北移动，风速 30→100 kt（24h 内 +50 kt：快速增强）
        _pt(140, 10.0, STORMNAME="Rex", STORMID="wp012026", STORMNUM=1, BASIN="WP", DTG=T0 + 0 * H, INTENSITY=30, MSLP=1004, STORMTYPE="TD"),
        _pt(140, 10.5, STORMNAME="Rex", STORMID="wp012026", STORMNUM=1, BASIN="WP", DTG=T0 + 6 * H, INTENSITY=40, MSLP=998, STORMTYPE="TS"),
        _pt(140, 11.0, STORMNAME="Rex", STORMID="wp012026", STORMNUM=1, BASIN="WP", DTG=T0 + 12 * H, INTENSITY=55, MSLP=990, STORMTYPE="TS"),
        _pt(140, 11.5, STORMNAME="Rex", STORMID="wp012026", STORMNUM=1, BASIN="WP", DTG=T0 + 18 * H, INTENSITY=75, MSLP=975, STORMTYPE="TY"),
        _pt(140, 12.0, STORMNAME="Rex", STORMID="wp012026", STORMNUM=1, BASIN="WP", DTG=T0 + 24 * H, INTENSITY=100, MSLP=955, STORMTYPE="TY"),
    ]
    adv = T0 + 24 * H
    fc = [
        _pt(140, 12.0, STORMNAME="Rex", MAXWIND=100, TAU=0, VALIDTIME="", ADVDATE=adv, FCSTPRD=72, BASIN="WP"),
        _pt(140, 14.0, STORMNAME="Rex", MAXWIND=115, TAU=24, VALIDTIME="", ADVDATE=adv, FCSTPRD=72, BASIN="WP"),
        _pt(141, 17.0, STORMNAME="Rex", MAXWIND=90, TAU=48, VALIDTIME="", ADVDATE=adv, FCSTPRD=72, BASIN="WP"),
    ]
    return {1: {"features": obs}, 0: {"features": fc}}


def _rex():
    _, storms = build(_rich_layers(), _tc_category)
    return storms[0]


def test_helpers_distance_and_compass():
    assert 110 < _dist_km(140, 0, 140, 1) < 112
    assert _dir_zh(0) == "北" and _dir_zh(90) == "东" and _dir_zh(225) == "西南" and _dir_zh(350) == "北"
    assert _dir_zh(292.5) == "西北西" and _dir_zh(22.5) == "北北东"


def test_storm_carries_basin_number_pressure_and_track_length():
    s = _rex()
    assert s["basin"] == "WP" and s["basin_zh"] == "西北太平洋" and s["storm_num"] == 1
    assert s["pressure_hpa"] == 955
    assert s["obs_points"] == 5
    assert 220 < s["distance_km"] < 225           # 4 段 × 0.5° 纬度 ≈ 222 km
    assert s["first_seen"].startswith("2026-") and s["last_seen"] > s["first_seen"]
    assert s["age_days"] == 1.0


def test_pressure_zero_means_missing():
    layers = _rich_layers()
    for f in layers[1]["features"]:
        f["properties"]["MSLP"] = 0
    _, storms = build(layers, _tc_category)
    assert storms[0]["pressure_hpa"] is None


def test_movement_is_derived_from_last_two_fixes_and_labelled_as_derived():
    m = _rex()["move"]
    assert m["source"] == "derived"
    assert m["dir_zh"] == "北" and abs(m["dir_deg"] - 0) < 1
    assert 9 < m["speed_kmh"] < 10                   # 55.6 km / 6 h
    # 只有一个观测点 → 无法推算
    layers = _rich_layers()
    layers[1]["features"] = layers[1]["features"][:1]
    assert build(layers, _tc_category)[1][0]["move"] is None


def test_intensity_change_24h_and_rapid_intensification_flag():
    s = _rex()
    assert s["change_24h_kmh"] == round(100 * 1.852) - round(30 * 1.852)     # 185 - 56
    assert s["rapid_intensification"] is True
    layers = _rich_layers()
    layers[1]["features"][-1]["properties"]["INTENSITY"] = 45                # 24h 仅 +15 kt
    assert build(layers, _tc_category)[1][0]["rapid_intensification"] is False


def test_peaks_observed_and_forecast():
    s = _rex()
    assert s["peak_observed"]["wind_kmh"] == round(100 * 1.852)
    assert s["peak_forecast"]["wind_kmh"] == round(115 * 1.852) and s["peak_forecast"]["tau"] == 24


def test_forecast_table_sorted_by_tau_with_category_and_position():
    fc = _rex()["forecast"]
    assert [p["tau"] for p in fc] == [0, 24, 48]
    assert fc[1]["lat"] == 14.0 and fc[1]["wind_kmh"] == round(115 * 1.852)
    assert fc[1]["category"] and fc[1]["catname"]
    assert _rex()["forecast_hours"] == 72 and _rex()["advisory_time"].startswith("2026-")


def test_storm_without_forecast_has_empty_forecast_and_none_peaks():
    layers = _rich_layers()
    layers[0] = {"features": []}
    s = build(layers, _tc_category)[1][0]
    assert s["forecast"] == [] and s["peak_forecast"] is None and s["forecast_hours"] is None


def test_basin_case_is_normalised_and_hurricane_digit_suffix_translated():
    layers = _rich_layers()
    for f in layers[1]["features"]:
        f["properties"]["BASIN"] = "wp"
        f["properties"]["STORMTYPE"] = "Hurricane5"
    s = build(layers, _tc_category)[1][0]
    assert s["basin"] == "WP" and s["basin_zh"] == "西北太平洋"
    assert s["status"] == "飓风"
