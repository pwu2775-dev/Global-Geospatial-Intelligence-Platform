"""导航设施 GeoJSON 图层端点：/places/navaids.geojson 与字段解析。"""

from __future__ import annotations

from app.api.v1 import places


def test_parse_navaids_includes_extended_fields():
    csv_text = (
        "id,ident,name,type,latitude_deg,longitude_deg,frequency_khz,elevation_ft,"
        "iso_country,dme_channel,magnetic_variation_deg,power,associated_airport\n"
        "1,VHHH,Chek Lap Kok,VOR-DME,22.3,113.9,114800,28,HK,071X,1.5,HIGH,VHHH\n"
    )
    rows = places._parse_navaids(csv_text)
    assert len(rows) == 1
    r = rows[0]
    assert r["ident"] == "VHHH"
    assert r["frequency_khz"] == 114800
    assert r["elevation_ft"] == 28
    assert r["magnetic_variation_deg"] == 1.5
    assert r["power"] == "HIGH"
    assert r["dme_channel"] == "071X"
    assert r["airport"] == "VHHH"


def test_parse_navaids_missing_extended_fields_become_none():
    csv_text = (
        "id,ident,name,type,latitude_deg,longitude_deg,frequency_khz,iso_country,associated_airport\n"
        "1,ABC,Beacon,VOR-DME,22,114,113000,CN,ZGSZ\n"
    )
    rows = places._parse_navaids(csv_text)
    r = rows[0]
    assert r["elevation_ft"] is None
    assert r["magnetic_variation_deg"] is None
    assert r["power"] is None
    assert r["dme_channel"] is None


async def test_navaids_geojson_builds_feature_collection(monkeypatch):
    # 预填缓存，绕过真实网络下载（ts 设当前时间避免触发刷新）
    import time
    items = [
        {"id": "1", "ident": "ABC", "name": "Alpha", "type": "VOR-DME",
         "latitude": 22.0, "longitude": 114.0, "country": "CN", "airport": "ZGSZ",
         "frequency_khz": 113000, "dme_channel": "071X",
         "elevation_ft": 20, "magnetic_variation_deg": 1.5, "power": "HIGH"},
        {"id": "2", "ident": "XYZ", "name": "Beta", "type": "NDB",
         "latitude": 23.0, "longitude": 113.0, "country": "CN", "airport": None,
         "frequency_khz": 300, "dme_channel": None,
         "elevation_ft": None, "magnetic_variation_deg": None, "power": "LOW"},
    ]
    monkeypatch.setattr(places, "_nav_cache", {"ts": time.time(), "items": items,
                                               "retrieved_at": time.time(), "stale": False})

    fc = await places.navaids_geojson()

    assert fc["type"] == "FeatureCollection"
    assert fc["meta"]["count"] == 2
    assert len(fc["features"]) == 2
    f0 = fc["features"][0]
    # GeoJSON 坐标序 [lon, lat]
    assert f0["geometry"]["coordinates"] == [114.0, 22.0]
    assert f0["properties"]["ident"] == "ABC"
    assert f0["properties"]["type"] == "VOR-DME"
    assert f0["properties"]["frequency_khz"] == 113000
    # 缺失字段保留 null 而非写 0
    assert fc["features"][1]["properties"]["elevation_ft"] is None
    assert fc["features"][1]["properties"]["dme_channel"] is None