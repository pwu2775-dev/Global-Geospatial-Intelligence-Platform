"""时区区划图层：偏移量现算 + /osint/timezones 路由。"""

from __future__ import annotations

from app.api.v1 import osint

from starlette.requests import Request


def _req() -> Request:
    return Request({"type": "http", "method": "GET", "headers": [], "query_string": b""})


def test_tz_offset_seconds_known_zone():
    # Asia/Shanghai 没有夏令时，偏移量恒为 +8h，不随日期变化——适合做稳定断言
    assert osint._tz_offset_seconds("Asia/Shanghai") == 8 * 3600


def test_tz_offset_seconds_invalid_zone_returns_none():
    assert osint._tz_offset_seconds("Not/A_Real_Zone") is None


def test_tz_offset_seconds_none_input_returns_none():
    assert osint._tz_offset_seconds(None) is None


async def test_timezone_boundaries_route_enriches_offset(monkeypatch):
    async def fake_cached_get_multi(key, urls, ttl):
        assert key == "tz-boundaries-raw"
        return {"type": "FeatureCollection", "features": [
            {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[0, 0]]]},
             "properties": {"tzid": "Asia/Shanghai"}},
            {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[1, 1]]]},
             "properties": {"tzid": "Not/A_Real_Zone"}},
        ]}

    monkeypatch.setattr(osint, "_cached_get_multi", fake_cached_get_multi)

    result = await osint.timezone_boundaries(_req())

    assert len(result["features"]) == 2
    shanghai = next(f for f in result["features"] if f["properties"]["tzid"] == "Asia/Shanghai")
    assert shanghai["properties"]["utc_offset_seconds"] == 8 * 3600
    bad = next(f for f in result["features"] if f["properties"]["tzid"] == "Not/A_Real_Zone")
    assert bad["properties"]["utc_offset_seconds"] is None
    assert result["meta"]["count"] == 2


async def test_timezone_boundaries_route_returns_502_on_upstream_failure(monkeypatch):
    async def fail(key, urls, ttl):
        raise RuntimeError("all mirrors failed")

    monkeypatch.setattr(osint, "_cached_get_multi", fail)

    result = await osint.timezone_boundaries(_req())
    assert result.status_code == 502
