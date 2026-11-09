"""MET Norway Sunrise 3.0 官方日月事件：GeoJSON 解析、故障隔离、合规与缓存。

全部用注入的假上游，不触网。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import astro_sources as astro


@pytest.fixture(autouse=True)
def _clear_cache():
    astro._cache.clear()
    yield
    astro._cache.clear()


def _sun_payload(**over):
    props = {
        "body": "Sun",
        "sunrise": {"time": "2026-11-09T06:33+08:00", "azimuth": 107.81},
        "sunset": {"time": "2026-11-09T17:44+08:00", "azimuth": 252.05},
        "solarnoon": {"time": "2026-11-09T12:09+08:00", "disc_centre_elevation": 50.98, "visible": True},
        "solarmidnight": {"time": "2026-11-09T00:09+08:00", "disc_centre_elevation": -84.53, "visible": False},
    }
    props.update(over)
    return {"type": "Feature", "properties": props,
            "copyright": "MET Norway", "licenseURL": "https://creativecommons.org/licenses/by/4.0/"}


def _moon_payload(**over):
    props = {
        "body": "Moon",
        "moonrise": {"time": "2026-11-09T06:21+08:00", "azimuth": 111.9},
        "moonset": {"time": "2026-11-09T17:29+08:00", "azimuth": 246.12},
        "high_moon": {"time": "2026-11-09T11:57+08:00", "disc_centre_elevation": 46.08, "visible": True},
        "low_moon": {"time": "2026-11-10T00:21+08:00", "disc_centre_elevation": -89.2, "visible": False},
        "moonphase": 353.03,
    }
    props.update(over)
    return {"type": "Feature", "properties": props}


def _install(monkeypatch, *, sun=None, moon=None, sun_error=None, moon_error=None):
    calls: list[tuple[str, dict, dict]] = []

    async def fake_get_json(url, *, params=None, headers=None):
        calls.append((url, params or {}, headers or {}))
        if url.endswith("/sun"):
            if sun_error:
                raise sun_error
            return sun if sun is not None else _sun_payload()
        if url.endswith("/moon"):
            if moon_error:
                raise moon_error
            return moon if moon is not None else _moon_payload()
        raise AssertionError(f"意外上游：{url}")

    monkeypatch.setattr(astro, "_get_json", fake_get_json)
    return calls


async def test_fetch_astronomy_normalizes_sun_and_moon(monkeypatch):
    calls = _install(monkeypatch)
    d = await astro.fetch_astronomy(22.17364, 113.61465, date="2026-11-09", offset="+08:00")
    assert d["status"] == "ok" and d["note"] == ""
    assert d["sun"]["sunrise"]["time"] == "2026-11-09T06:33+08:00"
    assert d["sun"]["sunrise"]["azimuth"] == 107.81
    assert d["sun"]["solarnoon"]["elevation"] == 50.98
    assert d["sun"]["solarmidnight"]["visible"] is False
    assert d["moon"]["moonrise"]["azimuth"] == 111.9
    assert d["moon"]["high_moon"]["elevation"] == 46.08
    assert d["moon"]["phase_deg"] == 353.03 and d["moon"]["phase_name"] == "新月"
    assert "MET Norway" in d["attribution"] and d["license_url"].startswith("https://")
    # 合规：可识别 UA + 坐标截断 4 位 + 日期/偏移透传
    for url, params, headers in calls:
        ua = headers.get("User-Agent", "")
        assert ua.startswith("GGIP/") and "https://" in ua
        assert "@" not in ua and ";" not in ua
        assert params["lat"] == "22.1736" and params["lon"] == "113.6146"
        assert params["date"] == "2026-11-09" and params["offset"] == "+08:00"
    assert any(u.endswith("/sun") for u, _, _ in calls)
    assert any(u.endswith("/moon") for u, _, _ in calls)


async def test_one_side_failure_yields_partial(monkeypatch):
    _install(monkeypatch, moon_error=httpx.ConnectError("boom"))
    d = await astro.fetch_astronomy(22.17, 113.61, date="2026-11-09", offset="+08:00")
    assert d["status"] == "partial" and d["sun"] is not None and d["moon"] is None
    assert "另一侧仍为官方数据" in d["note"]


async def test_both_sides_fail_returns_error_shape(monkeypatch):
    _install(monkeypatch, sun_error=httpx.ConnectError("a"), moon_error=httpx.ConnectError("b"))
    d = await astro.fetch_astronomy(22.17, 113.61, date="2026-11-09", offset="+08:00")
    assert d["status"] == "error" and d["sun"] is None and d["moon"] is None
    assert "本地天文历算" in d["notes"][0]


async def test_polar_day_null_events_do_not_crash(monkeypatch):
    _install(monkeypatch,
             sun=_sun_payload(sunrise=None, sunset=None),
             moon=_moon_payload(moonrise=None, moonset=None, high_moon=None, low_moon=None))
    d = await astro.fetch_astronomy(78.2, 15.6, date="2026-06-01", offset="+02:00")
    assert d["status"] == "ok"
    assert d["sun"]["sunrise"] is None and d["moon"]["moonrise"] is None
    assert d["moon"]["phase_name"] == "新月"


async def test_cache_avoids_repeating_identical_requests(monkeypatch):
    calls = _install(monkeypatch)
    a = await astro.fetch_astronomy(22.17, 113.61, date="2026-11-09", offset="+08:00")
    b = await astro.fetch_astronomy(22.17, 113.61, date="2026-11-09", offset="+08:00")
    assert a is b and len(calls) == 2
    # 不同日期属于不同请求，不受缓存影响
    await astro.fetch_astronomy(22.17, 113.61, date="2026-11-10", offset="+08:00")
    assert len(calls) == 4


@pytest.mark.parametrize("deg,expected", [
    (0, "新月"), (45, "娥眉月"), (90, "上弦月"), (135, "盈凸月"),
    (180, "满月"), (225, "亏凸月"), (270, "下弦月"), (315, "残月"), (353, "新月"),
])
def test_phase_name_maps_all_eight_phases(deg, expected):
    assert astro._phase_name(float(deg)) == expected


def test_phase_name_missing_returns_none():
    assert astro._phase_name(None) is None


def test_event_rejects_empty_or_malformed():
    assert astro._event(None) is None and astro._event({}) is None
    e = astro._event({"time": "2026-11-09T06:33+08:00", "azimuth": "107.8",
                      "disc_centre_elevation": "50.9", "visible": True})
    assert e == {"time": "2026-11-09T06:33+08:00", "azimuth": 107.8,
                 "elevation": 50.9, "visible": True}
