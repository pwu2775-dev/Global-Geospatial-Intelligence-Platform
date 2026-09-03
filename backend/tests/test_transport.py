"""transport 端点的纯逻辑测试：OVapi GTFS-RT protobuf 解码器与 PortWatch 归一化。

protobuf 夹具按 OVapi 实际部署的 2014 版字段号手工构造
（FeedEntity.vehicle=4，官方 proto 见 gtfs.ovapi.nl/nl/gtfs-realtime.proto）。
"""

from __future__ import annotations

import struct

from app.api.v1.transport import (
    _bikeshare_network_feature,
    _bikeshare_station_feature,
    _decode_ovapi_vehicles,
    _extract_tms_sensor_values,
    _join_chokepoint_daily,
)


def varint(value: int) -> bytes:
    out = b""
    while True:
        b = value & 0x7F
        value >>= 7
        out += bytes([b | (0x80 if value else 0)])
        if not value:
            return out


def ld(field: int, payload: bytes) -> bytes:
    """length-delimited 字段。"""
    return varint((field << 3) | 2) + varint(len(payload)) + payload


def f32(field: int, value: float) -> bytes:
    return varint((field << 3) | 5) + struct.pack("<f", value)


def vi(field: int, value: int) -> bytes:
    return varint((field << 3) | 0) + varint(value)


def _vehicle(lat: float, lon: float, operator: str = "GVB:21:26883",
             vehicle_type: str = "2413", bearing: float = 96.0) -> bytes:
    trip = ld(1003, ld(1, operator.encode()))                       # OVapiTripDescriptor 扩展
    descriptor = ld(1003, ld(2, vehicle_type.encode()))             # OVapiVehicleDescriptor 扩展
    position = f32(1, lat) + f32(2, lon) + f32(4, bearing)
    vp = ld(1, trip) + ld(2, position) + vi(5, 1788026416) + ld(8, descriptor)
    return ld(1, b"entity-1") + ld(4, vp)                           # FeedEntity{ id=1, vehicle=4 }


def test_decodes_vehicle_position_with_operator_and_type():
    feed = ld(1, b"\x08\x01")                               # FeedHeader{version=1} 简化占位
    feed += ld(2, _vehicle(52.12612, 4.90789))

    out = _decode_ovapi_vehicles(feed)

    assert len(out) == 1
    rec = out[0]
    assert rec["lat"] == 52.12612
    assert rec["lon"] == 4.90789
    assert rec["operator"] == "GVB"
    assert rec["vehicle_type"] == "2413"
    assert rec["bearing"] == 96
    assert rec["timestamp"] == 1788026416


def test_skips_corrupt_truncated_tail():
    good = ld(2, _vehicle(51.5, 5.4))
    # 截断的实体：长度声明 10 字节但只有 4 字节——解析应保留前面的好实体而非整体抛错
    truncated = varint((2 << 3) | 2) + varint(10) + b"\x08\x01\x02"

    out = _decode_ovapi_vehicles(good + truncated)

    assert len(out) == 1


def test_ignores_unknown_top_level_fields():
    payload = vi(9, 7) + ld(2, _vehicle(-31.95, 115.86)) + b"\xff" * 0
    out = _decode_ovapi_vehicles(payload)
    assert len(out) == 1
    assert out[0]["lon"] == 115.86


# ── 咽喉要道日度数据 join ─────────────────────────────────────────────────────

def _daily_row(portid: str, name: str, n_total, capacity,
               n_container=None, n_tanker=None) -> dict:
    """Daily_Chokepoints_Data 层的行：geometry 为 null，指标全在 properties。"""
    return {"type": "Feature", "geometry": None, "properties": {
        "portid": portid, "portname": name,
        "n_total": n_total, "n_container": n_container,
        "n_tanker": n_tanker, "capacity": capacity,
    }}


def _station_row(portid: str, lon: float, lat: float) -> dict:
    """PortWatch_chokepoints_database 层的行：Point 坐标。"""
    return {"type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"portid": portid, "lat": lat, "lon": lon}}


def test_join_chokepoint_daily_computes_utilization():
    daily = [
        _daily_row("chokepoint1", "Suez Canal", 150, 100, n_container=30, n_tanker=12),
        _daily_row("chokepoint2", "Panama Canal", 50, 200),
    ]
    stations = [
        _station_row("chokepoint1", 32.4369, 30.5933),
        _station_row("chokepoint2", -79.7672, 9.1205),
    ]

    out = _join_chokepoint_daily(daily, stations)

    assert len(out) == 2
    suez = next(r for r in out if r["portid"] == "chokepoint1")
    assert suez["name"] == "Suez Canal"
    assert suez["lon"] == 32.4369 and suez["lat"] == 30.5933
    assert suez["n_total"] == 150 and suez["n_container"] == 30 and suez["n_tanker"] == 12
    assert suez["capacity"] == 100
    assert suez["utilization"] == 1.5      # 拥堵：过船量超过基准通行能力，允许 >1
    panama = next(r for r in out if r["portid"] == "chokepoint2")
    assert panama["utilization"] == 0.25


def test_join_chokepoint_daily_drops_rows_without_coordinates():
    daily = [
        _daily_row("chokepoint1", "Suez Canal", 37, 1057863),
        _daily_row("chokepoint99", "Ghost Chokepoint", 5, 10),   # 主表缺坐标
        _daily_row("chokepoint2", "Panama Canal", 50, 200),
    ]
    stations = [
        _station_row("chokepoint1", 32.4369, 30.5933),
        # Panama：几何不是 Point（损坏行）→ 同样视为缺坐标
        {"type": "Feature", "geometry": None, "properties": {"portid": "chokepoint2"}},
    ]

    out = _join_chokepoint_daily(daily, stations)

    assert [r["portid"] for r in out] == ["chokepoint1"]


def test_join_chokepoint_daily_zero_capacity_yields_none_utilization():
    daily = [_daily_row("chokepoint1", "Suez Canal", 37, 0)]
    out = _join_chokepoint_daily(daily, [_station_row("chokepoint1", 32.4, 30.6)])
    assert out[0]["utilization"] is None
    assert out[0]["n_total"] == 37


# ── Digitraffic TMS 传感器提取 ────────────────────────────────────────────────

def _sensor(sid: int, name: str, unit: str | None, value):
    return {"id": sid, "name": name, "unit": unit, "value": value}


def test_extract_tms_matches_by_name_not_id():
    svs = [
        # 用与上游不同的 id 值，确保按 name 匹配
        _sensor(99901, "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA1", "km/h", 95.0),
        _sensor(99902, "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA2", "km/h", 101.0),
        _sensor(99903, "OHITUKSET_5MIN_LIUKUVA_SUUNTA1", "kpl/h", 192.0),
        _sensor(99904, "OHITUKSET_5MIN_LIUKUVA_SUUNTA2", "kpl/h", 144.0),
        # 固定窗口/车道级指标：存在但不应被提取
        _sensor(99905, "KESKINOPEUS_60MIN_KIINTEA_SUUNTA1", "km/h", 93.0),
        _sensor(99906, "LIUKUVA_NOPEUS_KAISTA_1", "km/h", 93.0),
    ]

    assert _extract_tms_sensor_values(svs) == {
        "speed1": 95.0, "speed2": 101.0, "flow1": 192.0, "flow2": 144.0,
    }


def test_extract_tms_skips_enum_and_unit_masked_sensors():
    svs = [
        # *** 单位的是自由流枚举量，LTil/MTil 开头的是路面/天气状态枚举量
        _sensor(1, "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA1_VVAPAAS1", "***", 90.0),
        _sensor(2, "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA1", "km/h", 80.0),
        _sensor(3, "LTil_LUMITILA_1", None, 5.0),
        _sensor(4, "MTil_KELI_1", None, 1.0),
    ]

    assert _extract_tms_sensor_values(svs) == {
        "speed1": 80.0, "speed2": None, "flow1": None, "flow2": None,
    }


def test_extract_tms_missing_direction2_and_empty():
    only_dir1 = [
        _sensor(11, "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA1", "km/h", 60.0),
        _sensor(12, "OHITUKSET_5MIN_LIUKUVA_SUUNTA1", "kpl/h", 300.0),
    ]
    out = _extract_tms_sensor_values(only_dir1)
    assert out["speed1"] == 60.0 and out["speed2"] is None
    assert out["flow1"] == 300.0 and out["flow2"] is None

    # 单方向测站/传感器离线都属正常，方向缺失不报错
    assert _extract_tms_sensor_values([]) == {
        "speed1": None, "speed2": None, "flow1": None, "flow2": None}
    assert _extract_tms_sensor_values(None) == {
        "speed1": None, "speed2": None, "flow1": None, "flow2": None}


# ── 共享单车（CityBikes 聚合） ─────────────────────────────────────────────────

def test_bikeshare_network_feature_normalizes_location_and_company():
    network = {
        "id": "abu-dhabi-careem-bike", "name": "Abu Dhabi Careem BIKE",
        "location": {"latitude": 24.4866, "longitude": 54.3728, "city": "Abu Dhabi", "country": "AE"},
        "company": ["Careem"],
    }
    feat = _bikeshare_network_feature(network)
    assert feat["geometry"] == {"type": "Point", "coordinates": [54.3728, 24.4866]}
    assert feat["properties"]["id"] == "abu-dhabi-careem-bike"
    assert feat["properties"]["city"] == "Abu Dhabi"
    assert feat["properties"]["company"] == "Careem"


def test_bikeshare_network_feature_rejects_missing_coordinates():
    assert _bikeshare_network_feature({"id": "x", "location": {}}) is None


def test_bikeshare_station_feature_computes_ratio():
    feat = _bikeshare_station_feature({
        "id": "s1", "name": "AUH - ADIA HQ", "latitude": 24.486, "longitude": 54.35,
        "free_bikes": 3, "empty_slots": 7,
    })
    assert feat["geometry"]["coordinates"] == [54.35, 24.486]
    assert feat["properties"]["free_bikes"] == 3
    assert feat["properties"]["empty_slots"] == 7
    assert feat["properties"]["ratio"] == 0.3


def test_bikeshare_station_feature_handles_unknown_capacity():
    feat = _bikeshare_station_feature({
        "id": "s2", "name": "Virtual dock", "latitude": 1.0, "longitude": 2.0,
        "free_bikes": None, "empty_slots": None,
    })
    assert feat["properties"]["ratio"] is None
    assert feat["properties"]["free_bikes"] is None


def test_bikeshare_station_feature_rejects_missing_coordinates():
    assert _bikeshare_station_feature({"id": "s3", "free_bikes": 1}) is None
