"""信源扩展的纯逻辑测试：EONET 归一化 + CCTV 四机构解析器（台湾/新西兰/俄勒冈/密歇根）。"""

from __future__ import annotations

from app.api.v1.osint import (
    _cctv_caltrans, _cctv_hongkong, _cctv_michigan, _cctv_newzealand, _cctv_oregon,
    _cctv_taiwan, _normalize_eonet,
)


# ── EONET ────────────────────────────────────────────────────────────────────

def test_normalize_eonet_point_and_polygon():
    payload = {
        "events": [
            {
                "title": "Wildfire in WA",
                "categories": [{"id": 8, "title": "Wildfires"}],
                "sources": [{"id": " InciWeb", "url": "https://inciweb.wildfire.gov/"}],
                "geometry": [
                    {"date": "2026-08-01T00:00:00Z", "type": "Point", "coordinates": [-120.5, 47.6]},
                    {"date": "2026-08-29T00:00:00Z", "type": "Point", "coordinates": [-120.7, 47.8]},
                ],
            },
            {
                "title": "Iceberg B-15",
                "categories": [{"id": 15, "title": "Sea and Lake Ice"}],
                "geometry": [
                    {"date": "2026-08-20T00:00:00Z", "type": "Polygon",
                     "coordinates": [[ [0.0, 0.0], [2.0, 0.0], [2.0, 2.0], [0.0, 2.0], [0.0, 0.0] ]]},
                ],
            },
            {"title": "no-geometry", "categories": [{"title": "Floods"}], "geometry": []},
        ],
    }
    out = _normalize_eonet(payload)
    assert out["meta"]["count"] == 2
    a, b = out["features"]
    # Point：取最新一个几何
    assert a["geometry"]["coordinates"] == [-120.7, 47.8]
    assert a["properties"]["category_zh"] == "野火"
    assert a["properties"]["link"].startswith("https://")
    # Polygon：取环均值作代表点
    assert b["geometry"]["coordinates"] == [1.0, 1.0]
    assert b["properties"]["category_zh"] == "海/湖冰"


# ── CCTV 解析器 ──────────────────────────────────────────────────────────────

def test_cctv_taiwan():
    cams = [
        {"id": "CCTV-56-0180-079-004", "stakenumber": "台18線79K+760",
         "gisx": 120.778948, "gisy": 23.48937, "html": "https://cctv-ss06.thb.gov.tw:443/T18-79K+760"},
        {"id": "bad", "stakenumber": "x", "gisx": None, "gisy": 23.0, "html": "https://x"},
    ]
    out = _cctv_taiwan(cams)
    assert len(out) == 1
    name, lon, lat, img, source, city = out[0]
    assert img == "https://cctv-ss06.thb.gov.tw:443/T18-79K+760/snapshot"
    assert (lon, lat) == (120.778948, 23.48937)
    assert source == "THB 台湾公路局" and city == "Taiwan"


def test_cctv_newzealand_xml():
    xml = """<response><camera>
        <description>South along Hinds Highway</description><direction>Southbound</direction>
        <highway>SH1</highway><id>714</id><imageUrl>/camera/714.jpg</imageUrl>
        <journey><id>86</id><name>SH1</name><startLatitude>-41.95</startLatitude>
        <startLongitude>174.06</startLongitude></journey>
    </camera><camera><description>no coords</description><imageUrl>/camera/9.jpg</imageUrl></camera></response>"""
    out = _cctv_newzealand(xml)
    assert len(out) == 1
    name, lon, lat, img, source, city = out[0]
    assert img == "https://trafficnz.info/camera/714.jpg"
    assert (lon, lat) == (174.06, -41.95)
    assert "SH1" in name and source == "NZTA 新西兰"


def test_cctv_oregon():
    items = {"features": [
        {"attributes": {"cameraId": 277, "filename": "AstoriaUS101MeglerBrNB_pid392.jpg",
                        "latitude": 46.18785, "longitude": -123.85347,
                        "route": "US101 ", "title": "US101 at Astoria"}},
        {"attributes": {"cameraId": 278}},
    ]}
    out = _cctv_oregon(items)
    assert len(out) == 1
    name, lon, lat, img, source, city = out[0]
    assert img == "https://tripcheck.com/RoadCams/cams/AstoriaUS101MeglerBrNB_pid392.jpg"
    assert name == "US101 at Astoria" and city == "Oregon"


def test_cctv_hongkong_xml():
    xml = """<?xml version="1.0"?><image_list>
    <image><key>H429F</key><url>https://tdcctv.data.one.gov.hk/H429F.JPG</url>
        <latitude>22.2802</latitude><longitude>114.1544</longitude>
        <description>Connaught Rd Central [H429F]</description><district>Central</district></image>
    <image><key>DUP</key><url>https://tdcctv.data.one.gov.hk/DUP.JPG</url>
        <latitude>22.28</latitude><longitude>114.15</longitude>
        <description>Duplicate key first occurrence</description></image>
    <image><key>DUP</key><url>https://tdcctv.data.one.gov.hk/DUP2.JPG</url>
        <latitude>22.28</latitude><longitude>114.15</longitude>
        <description>Duplicate key should be dropped</description></image>
    <image><key>OOB</key><url>https://x/OOB.JPG</url>
        <latitude>39.9</latitude><longitude>116.4</longitude>
        <description>Outside HK bounding box, must be dropped</description></image>
    <image><key>BAD</key><url></url><latitude>22.3</latitude><longitude>114.1</longitude>
        <description>Missing url, must be dropped</description></image>
    </image_list>"""
    out = _cctv_hongkong(xml)
    assert len(out) == 2
    name, lon, lat, img, source, city = out[0]
    assert name == "Connaught Rd Central"  # 末尾 [H429F] 被裁掉
    assert (lon, lat) == (114.1544, 22.2802)
    assert img == "https://tdcctv.data.one.gov.hk/H429F.JPG"
    assert source == "运输署 香港" and city == "Central"


def test_cctv_hongkong_falls_back_to_city_when_no_district():
    xml = """<image_list><image><key>K1</key><url>https://x/k1.jpg</url>
        <latitude>22.33</latitude><longitude>114.16</longitude>
        <description>No district tag</description></image></image_list>"""
    out = _cctv_hongkong(xml)
    assert len(out) == 1
    assert out[0][5] == "Hong Kong"


def test_cctv_caltrans():
    data = {"features": [
        {"attributes": {"OBJECTID": 1, "latitude": 38.58, "longitude": -121.49,
                        "currentImageURL": "https://cwwp2.dot.ca.gov/data/d3/cctv/image/1.jpg",
                        "locationName": "US-50 at Watt Ave", "nearbyPlace": "Sacramento"}},
        {"attributes": {"OBJECTID": 2, "latitude": None, "longitude": -122.0,
                        "currentImageURL": "https://x/2.jpg", "locationName": "Missing lat"}},
        {"attributes": {"OBJECTID": 3, "latitude": 34.0, "longitude": -118.2,
                        "currentImageURL": None, "locationName": "Missing image"}},
    ]}
    out = _cctv_caltrans(data)
    assert len(out) == 1
    name, lon, lat, img, source, city = out[0]
    assert name == "US-50 at Watt Ave"
    assert (lon, lat) == (-121.49, 38.58)
    assert img == "https://cwwp2.dot.ca.gov/data/d3/cctv/image/1.jpg"
    assert source == "Caltrans 加州" and city == "Sacramento"


def test_cctv_caltrans_falls_back_to_county_when_no_nearby_place():
    data = {"features": [
        {"attributes": {"OBJECTID": 9, "latitude": 41.0, "longitude": -122.0,
                        "currentImageURL": "https://x/9.jpg", "locationName": "SR-96",
                        "county": "Siskiyou"}},
    ]}
    out = _cctv_caltrans(data)
    assert out[0][5] == "Siskiyou"


def test_cctv_michigan():
    cams = [{
        "route": "11 Mile", "location": " @ Mound NB",
        "county": 'Wayne County <a href="/MiDrive/map?cameras=true&lat=42.491304&lon=-83.04479&zoom=15&id=1129"target="_blank">Go to</a>',
        "image": '<img alt="t" id="1129Img" src="https://micamerasimages.net/thumbs/cam.flv.jpg?item=1">',
    }]
    out = _cctv_michigan(cams)
    assert len(out) == 1
    name, lon, lat, img, source, city = out[0]
    assert (lon, lat) == (-83.04479, 42.491304)
    assert "11 Mile" in name and "Mound" in name
    assert img.endswith(".jpg?item=1") and source == "MiDrive 密歇根"
