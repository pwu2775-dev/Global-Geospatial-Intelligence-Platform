"""CCTV 新增四源(NSW/安大略/DriveBC/卡尔加里)解析器的纯逻辑测试。"""

from __future__ import annotations

from app.api.v1.osint import _cctv_calgary, _cctv_drivebc, _cctv_nsw, _cctv_ontario


def test_nsw_geojson():
    data = {"features": [
        {"geometry": {"coordinates": [151.1, -34.0]},
         "properties": {"title": "5 Ways", "href": "https://webcams.transport.nsw.gov.au/a.jpeg"}},
        {"geometry": {"coordinates": [151.2, -33.9]}, "properties": {"title": "无图"}},
        {"geometry": {"coordinates": []}, "properties": {"href": "x"}},
    ]}
    out = _cctv_nsw(data)
    assert out == [("5 Ways", 151.1, -34.0, "https://webcams.transport.nsw.gov.au/a.jpeg",
                    "Live Traffic NSW 澳洲", "New South Wales")]


def test_ontario_takes_first_enabled_view_only():
    cams = [
        {"Roadway": "QEW", "Location": "West of Thompson", "Latitude": 42.9, "Longitude": -78.9,
         "Views": [{"Status": "Disabled", "Url": "https://511on.ca/map/Cctv/1"},
                   {"Status": "Enabled", "Url": "https://511on.ca/map/Cctv/2"},
                   {"Status": "Enabled", "Url": "https://511on.ca/map/Cctv/3"}]},
        {"Roadway": "401", "Latitude": 43.0, "Longitude": -79.0, "Views": []},
        {"Roadway": "402", "Latitude": None, "Longitude": -79.0,
         "Views": [{"Status": "Enabled", "Url": "u"}]},
    ]
    out = _cctv_ontario(cams)
    assert len(out) == 1
    assert out[0][0] == "QEW West of Thompson"
    assert out[0][3] == "https://511on.ca/map/Cctv/2"
    assert out[0][1:3] == (-78.9, 42.9)


def test_drivebc_skips_off_and_stale_and_builds_absolute_url():
    base = {"location": {"coordinates": [-119.4, 51.7]},
            "links": {"imageDisplay": "/images/874.jpg?t=1"}, "name": "Wire Cache", "region_name": "Northern"}
    cams = [
        {**base, "is_on": True, "marked_stale": False},
        {**base, "is_on": False, "marked_stale": False},
        {**base, "is_on": True, "marked_stale": True},
        {**base, "is_on": True, "marked_stale": False, "links": {}},
    ]
    out = _cctv_drivebc(cams)
    assert out == [("Wire Cache", -119.4, 51.7, "https://www.drivebc.ca/images/874.jpg?t=1",
                    "DriveBC 加拿大", "Northern")]


def test_drivebc_prefers_name_override():
    cam = {"location": {"coordinates": [-119.4, 51.7]}, "links": {"imageDisplay": "/i.jpg"},
           "is_on": True, "name": "old", "name_override": "new"}
    assert _cctv_drivebc([cam])[0][0] == "new"


def test_calgary_upgrades_http_to_https():
    rows = [
        {"camera_url": {"url": "http://trafficcam.calgary.ca/loc86.jpg"},
         "camera_location": "Stoney Trail / Deerfoot Trail SE",
         "point": {"coordinates": [-113.97, 50.90]}},
        {"camera_url": {}, "point": {"coordinates": [-114, 51]}},
    ]
    out = _cctv_calgary(rows)
    assert out == [("Stoney Trail / Deerfoot Trail SE", -113.97, 50.9,
                    "https://trafficcam.calgary.ca/loc86.jpg", "Open Calgary 加拿大", "Calgary")]
