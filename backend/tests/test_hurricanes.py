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
