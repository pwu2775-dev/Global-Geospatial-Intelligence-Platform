"""FAA CIFP 航路航点解析器测试（ARINC 424 FAACIFP18）。"""

from __future__ import annotations

import pytest

from app.services import cifp_waypoints as cw


# 合成一条合法的 EA 航点记录（132 列固定宽度，基于真实样本的字段布局）
def _ea(ident: str, lat_hemi: str, lat_digits: str, lon_hemi: str, lon_digits: str,
        name: str = "") -> str:
    line = [" "] * 132
    line[0] = "S"
    line[4:6] = "EA"
    # ident 5 字符右对齐到 [13:18]
    ident_padded = ident.ljust(5)
    line[13:18] = ident_padded
    line[32] = lat_hemi
    line[33:41] = lat_digits.ljust(8)
    line[41] = lon_hemi
    line[42:51] = lon_digits.ljust(9)
    if name:
        line[98:123] = name.ljust(25)
    return "".join(line)


def test_parse_waypoint_line_extracts_ident_and_coords():
    # 纬度 N58204742 = 58°20'47.42"N；经度 W134305671 = 134°30'56.71"W
    line = _ea("ADDAR", "N", "58204742", "W", "134305671", "ADDAR")
    w = cw.parse_waypoint_line(line)
    assert w is not None
    assert w["ident"] == "ADDAR"
    assert w["name"] == "ADDAR"
    assert w["latitude"] == pytest.approx(58.346506, abs=1e-4)
    assert w["longitude"] == pytest.approx(-134.515753, abs=1e-4)


def test_parse_waypoint_line_south_and_east_hemispheres():
    # 南纬 + 东经：S + 东经 E 应为正经度
    line = _ea("WPTXX", "S", "10000000", "E", "010000000", "WPTXX")
    w = cw.parse_waypoint_line(line)
    assert w is not None
    assert w["latitude"] == pytest.approx(-10.0, abs=1e-4)
    assert w["longitude"] == pytest.approx(10.0, abs=1e-4)


def test_parse_waypoint_line_preserves_military_suffix_in_name():
    line = _ea("AGMIV", "N", "61452207", "W", "166052619", "AGMIV-MIL")
    w = cw.parse_waypoint_line(line)
    assert w is not None
    assert w["ident"] == "AGMIV"
    assert w["name"] == "AGMIV-MIL"


def test_parse_waypoint_line_ignores_non_ea_records():
    # 记录类型不是 EA（比如 PA procedure），应返回 None
    line = [" "] * 132
    line[0] = "S"
    line[4:6] = "PA"
    line[13:18] = "WPTXX"
    assert cw.parse_waypoint_line("".join(line)) is None

    # 非 S 记录（如 header HDR）
    line2 = [" "] * 132
    line2[0] = "H"
    assert cw.parse_waypoint_line("".join(line2)) is None


def test_parse_waypoint_line_invalid_coord_returns_none():
    # 坐标方向字母非法
    line = _ea("BAD", "X", "58204742", "W", "134305671")
    assert cw.parse_waypoint_line(line) is None


def test_build_geojson_meta_and_features():
    waypoints = [
        {"ident": "ADDAR", "name": "ADDAR", "latitude": 58.3465, "longitude": -134.5158},
        {"ident": "AGMIV", "name": "AGMIV-MIL", "latitude": 61.7561, "longitude": -166.0877},
    ]
    fc = cw.build_waypoints_geojson(waypoints)
    assert fc["type"] == "FeatureCollection"
    assert fc["meta"]["count"] == 2
    assert "FAA CIFP" in fc["meta"]["source"]
    assert fc["features"][0]["geometry"]["coordinates"] == [-134.5158, 58.3465]
    assert fc["features"][0]["properties"]["ident"] == "ADDAR"


def test_extract_waypoints_from_zip():
    import io
    import zipfile
    content = _ea("ADDAR", "N", "58204742", "W", "134305671") + "\n"
    # 造一个含 FAACIFP18 的 zip
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("FAACIFP18", content)
    wps = cw.extract_waypoints_from_zip(buf.getvalue())
    assert len(wps) == 1
    assert wps[0]["ident"] == "ADDAR"