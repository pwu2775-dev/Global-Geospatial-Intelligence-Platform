"""多源天气实况聚合：归一化、缺密钥降级、单源故障隔离与兜底映射。

全部用注入的假上游，不触网、不依赖真实 API key。
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import format_datetime

import httpx
import pytest

from app.services import weather_sources as ws
from app.services.openmeteo import WeatherData


@pytest.fixture(autouse=True)
def _clear_cache():
    ws._cache.clear()
    ws._met_gate.clear()
    yield
    ws._cache.clear()
    ws._met_gate.clear()


def _om_reading(temp: float = 20.0) -> WeatherData:
    return WeatherData(
        latitude=22.17, longitude=113.61,
        temperature_2m=temp, apparent_temperature=temp + 1,
        relative_humidity_2m=70, precipitation=0.0, pressure_msl=1012,
        wind_speed_10m=18.0,                 # Open-Meteo 默认 km/h → 5 m/s
        wind_direction_10m=90, weather_code=2,
        observation_time=datetime(2026, 11, 9, 1, 0, tzinfo=timezone.utc),
    )


def _owm_payload(temp: float = 21.0) -> dict:
    return {"current": {
        "dt": 1762650000, "temp": temp, "feels_like": temp + 2,
        "humidity": 65, "wind_speed": 4.5, "wind_deg": 120,
        "pressure": 1010, "rain": {"1h": 0.2},
        "weather": [{"description": "多云"}],
    }}


def _qw_payload(temp: float = 22.0) -> dict:
    return {"code": "200", "now": {
        "obsTime": "2026-11-09T08:55+08:00", "temp": str(temp), "feelsLike": str(temp + 1),
        "icon": "101", "text": "多云", "wind360": "135", "windDir": "东南风",
        "windScale": "2", "windSpeed": "10.8",       # km/h → 3 m/s
        "humidity": "68", "precip": "0.0", "pressure": "1011",
    }}


def _met_payload(temp: float = 23.0) -> dict:
    """MET Norway Locationforecast 2.0 compact 的最小可用响应。"""
    return {"properties": {
        "meta": {"updated_at": "2026-11-08T18:00:00Z"},
        "timeseries": [{
            "time": "2026-11-08T19:00:00Z",
            "data": {
                "instant": {"details": {
                    "air_temperature": temp, "relative_humidity": 78.3,
                    "wind_speed": 13.3,             # MET 原生 m/s，不再换算
                    "wind_from_direction": 19.3,
                    "air_pressure_at_sea_level": 1022.5,
                    "cloud_area_fraction": 60.0,
                }},
                "next_1_hours": {
                    "summary": {"symbol_code": "partlycloudy_night"},
                    "details": {"precipitation_amount": 0.0},
                },
            },
        }],
    }}


def _install(monkeypatch, *, owm_key="owm-key", qw_key="qw-key", qw_host="abc.re.qweatherapi.com",
             om_temp=20.0, owm_temp=21.0, qw_temp=22.0, met_temp=23.0,
             owm_error=None, qw_error=None, met_error=None,
             qw_code="200", met_expires=None, met_payload=None):
    """替换所有上游读取；返回 MET Norway 的调用记录供 UA/缓存断言。"""
    met_calls: list[tuple[str, dict, dict]] = []

    async def fake_get_json(url, *, params=None, headers=None):
        if "openweathermap" in url:
            if owm_error:
                raise owm_error
            return _owm_payload(owm_temp)
        if "qweather" in url or "/v7/weather/now" in url:
            if qw_error:
                raise qw_error
            payload = _qw_payload(qw_temp)
            payload["code"] = qw_code
            return payload
        raise AssertionError(f"意外上游：{url}")

    async def fake_get_json_with_headers(url, *, params=None, headers=None):
        if "api.met.no" in url:
            met_calls.append((url, params or {}, headers or {}))
            if met_error:
                raise met_error
            resp_headers = httpx.Headers({"expires": met_expires} if met_expires else {})
            return (met_payload if met_payload is not None else _met_payload(met_temp)), resp_headers
        data = await fake_get_json(url, params=params, headers=headers)
        return data, httpx.Headers()

    async def fake_om(lat, lon, forecast_hours=24, city_name=None, country_code=None):
        return _om_reading(om_temp)

    monkeypatch.setattr(ws, "_get_json", fake_get_json)
    monkeypatch.setattr(ws, "_get_json_with_headers", fake_get_json_with_headers)
    monkeypatch.setattr(ws.openmeteo_client, "get_forecast", fake_om)
    monkeypatch.setattr(
        ws.key_store, "active_value",
        lambda source_id, field="api_key": {
            ("openweather", "api_key"): owm_key,
            ("qweather", "api_key"): qw_key,
            ("qweather", "api_host"): qw_host,
        }.get((source_id, field), ""),
    )
    return met_calls


async def test_compare_returns_four_normalized_sources(monkeypatch):
    _install(monkeypatch)
    out = await ws.compare(22.17364, 113.61465)
    assert out["ok_count"] == 4
    assert out["temp_spread_c"] == 3.0
    by_id = {r["id"]: r for r in out["sources"]}
    assert by_id["open-meteo"]["temp_c"] == 20.0
    assert by_id["openweather"]["temp_c"] == 21.0
    assert by_id["qweather"]["temp_c"] == 22.0
    assert by_id["met-norway"]["temp_c"] == 23.0
    # 单位换算：Open-Meteo/和风 km/h → m/s，OWM metric 与 MET 原生即 m/s
    assert by_id["open-meteo"]["wind_speed_ms"] == 5.0
    assert by_id["openweather"]["wind_speed_ms"] == 4.5
    assert by_id["qweather"]["wind_speed_ms"] == 3.0
    assert by_id["met-norway"]["wind_speed_ms"] == 13.3
    assert by_id["met-norway"]["pressure_hpa"] == 1022.5
    assert by_id["met-norway"]["wind_dir_deg"] == 19.3
    assert by_id["met-norway"]["precip_mm"] == 0.0
    assert by_id["met-norway"]["condition"] == "多云"      # symbol_code → 中文
    assert by_id["met-norway"]["observed_at"] == "2026-11-08T19:00:00Z"
    assert by_id["met-norway"]["capabilities"]["requires_key"] is False
    assert by_id["qweather"]["wind_dir_deg"] == 135
    assert by_id["qweather"]["condition"] == "多云"
    assert by_id["openweather"]["attribution"].startswith("Weather data provided by OpenWeather")
    assert by_id["qweather"]["attribution"].startswith("天气数据")
    assert "MET Norway" in by_id["met-norway"]["attribution"]
    assert any("MET Norway" in n for n in out["notes"])


async def test_compare_works_without_any_key(monkeypatch):
    _install(monkeypatch, owm_key="", qw_key="")
    out = await ws.compare(22.17, 113.61)
    # MET Norway 免密钥，零配置时仍有两家可用（Open-Meteo + MET）
    assert out["ok_count"] == 2
    by_id = {r["id"]: r for r in out["sources"]}
    assert by_id["openweather"]["status"] == "missing_key"
    assert by_id["qweather"]["status"] == "missing_key"
    assert by_id["openweather"]["temp_c"] is None
    assert by_id["met-norway"]["status"] == "ok"
    assert out["temp_spread_c"] == 3.0


async def test_single_upstream_failure_is_isolated(monkeypatch):
    _install(monkeypatch, owm_error=httpx.ConnectError("boom"))
    out = await ws.compare(22.17, 113.61)
    assert out["ok_count"] == 3
    by_id = {r["id"]: r for r in out["sources"]}
    assert by_id["openweather"]["status"] == "error"
    assert "ConnectError" in by_id["openweather"]["note"]
    assert by_id["open-meteo"]["temp_c"] == 20.0
    assert by_id["qweather"]["temp_c"] == 22.0
    assert by_id["met-norway"]["temp_c"] == 23.0


async def test_met_norway_failure_is_isolated(monkeypatch):
    _install(monkeypatch, met_error=httpx.ConnectError("met down"))
    out = await ws.compare(22.17, 113.61)
    assert out["ok_count"] == 3
    by_id = {r["id"]: r for r in out["sources"]}
    assert by_id["met-norway"]["status"] == "error"
    assert "ConnectError" in by_id["met-norway"]["note"]


async def test_met_norway_missing_timeseries_is_error(monkeypatch):
    _install(monkeypatch, met_payload={"properties": {"timeseries": []}})
    r = await ws._read_met_norway(22.17, 113.61)
    assert r.status == "error"
    assert "timeseries" in r.note
    assert r.temp_c is None


async def test_met_norway_uses_identifying_ua_and_truncated_coords(monkeypatch):
    met_calls = _install(monkeypatch)
    await ws._read_met_norway(22.17364, 113.61465)
    assert len(met_calls) == 1
    url, params, headers = met_calls[0]
    assert "locationforecast/2.0/compact" in url
    ua = headers.get("User-Agent", "")
    assert ua.startswith("GGIP/") and "https://" in ua
    # 实测含邮箱 / contact: / 分号的 UA 会被上游 WAF 403
    assert "@" not in ua and "contact:" not in ua and ";" not in ua
    assert params["lat"] == "22.1736" and params["lon"] == "113.6146"


async def test_met_norway_respects_expires_gate(monkeypatch):
    future = format_datetime(datetime.now(timezone.utc) + timedelta(minutes=30), usegmt=True)
    met_calls = _install(monkeypatch, met_expires=future)
    first = await ws._read_met_norway(22.17, 113.61)
    assert first.status == "ok" and len(met_calls) == 1
    assert "met-norway:22.17:113.61" in ws._met_gate
    ws._cache.clear()  # 模拟项目侧 10 分钟缓存过期
    second = await ws._read_met_norway(22.17, 113.61)
    assert len(met_calls) == 1                     # 未到 Expires，绝不重打上游
    assert second.temp_c == first.temp_c and second.condition == "多云"
    assert "Expires" in second.note


def test_met_revalidate_at_parses_http_date_and_rejects_garbage():
    future = format_datetime(datetime.now(timezone.utc) + timedelta(minutes=20), usegmt=True)
    assert ws._met_revalidate_at(httpx.Headers({"expires": future})) > 0
    assert ws._met_revalidate_at(httpx.Headers({"expires": "not-a-date"})) is None
    assert ws._met_revalidate_at(httpx.Headers()) is None


def test_met_symbol_maps_known_codes():
    assert ws._met_symbol({"data": {"next_1_hours": {"summary": {"symbol_code": "clearsky_day"}}}}) == "晴"
    assert ws._met_symbol({"data": {"next_6_hours": {"summary": {"symbol_code": "lightrain_night"}}}}) == "小雨"
    assert ws._met_symbol({"data": {}}) is None


async def test_qweather_error_code_and_host_sanitizing(monkeypatch):
    _install(monkeypatch, qw_code="402", qw_host="https://abc.re.qweatherapi.com/foo")
    assert ws._qweather_host() == "abc.re.qweatherapi.com"
    out = await ws.compare(22.17, 113.61)
    by_id = {r["id"]: r for r in out["sources"]}
    assert by_id["qweather"]["status"] == "error"
    assert "402" in by_id["qweather"]["note"]


async def test_qweather_jwt_credential_uses_bearer():
    jwt = "eyJhbGciOiJFZERTQSJ9.eyJpc3MiOiJRMTIzIn0.signature"
    assert ws._qweather_headers(jwt) == {"Authorization": f"Bearer {jwt}"}
    assert ws._qweather_headers("abcd1234") == {"X-QW-Api-Key": "abcd1234"}


async def test_fallback_current_prefers_openweather(monkeypatch):
    _install(monkeypatch)
    r = await ws.fallback_current(22.17, 113.61)
    assert r is not None and r.id == "openweather"
    payload = ws.to_current_payload(r, 22.17, 113.61)
    assert payload["temperature_2m"] == 21.0
    assert payload["wind_speed_10m"] == pytest.approx(4.5 * 3.6)  # 项目用 km/h
    assert payload["weather_code"] == 2                            # 多云
    assert "兜底" in payload["source"]
    assert payload["cloud_cover"] is None and payload["rain"] is None  # 不补 0


async def test_fallback_skips_to_qweather_when_owm_unavailable(monkeypatch):
    _install(monkeypatch, owm_key="")
    r = await ws.fallback_current(22.17, 113.61)
    assert r is not None and r.id == "qweather"
    assert ws.to_current_payload(r, 22.17, 113.61)["wind_speed_10m"] == pytest.approx(10.8)


async def test_fallback_uses_met_norway_without_any_key(monkeypatch):
    _install(monkeypatch, owm_key="", qw_key="")
    r = await ws.fallback_current(22.17, 113.61)
    assert r is not None and r.id == "met-norway"
    payload = ws.to_current_payload(r, 22.17, 113.61)
    assert payload["temperature_2m"] == 23.0
    assert payload["wind_speed_10m"] == pytest.approx(13.3 * 3.6)
    assert payload["weather_code"] == 2                            # 多云
    assert payload["apparent_temperature"] is None                 # 上游没给体感温度，不补 0
    assert r.feels_like_c is None


async def test_fallback_returns_none_when_all_sources_fail(monkeypatch):
    _install(monkeypatch)
    async def all_fail(source, lat, lon):
        return {"id": source, "status": "error", "note": "upstream down"}
    monkeypatch.setattr(ws, "_safe_read", all_fail)
    assert await ws.fallback_current(22.17, 113.61) is None


def test_condition_to_wmo_unknown_returns_none():
    assert ws.condition_to_wmo(None) is None
    assert ws.condition_to_wmo("未知现象") is None
    assert ws.condition_to_wmo("雷阵雨") == 95
    assert ws.condition_to_wmo("晴") == 0


def test_num_treats_blank_as_missing():
    assert ws._num("") is None
    assert ws._num(None) is None
    assert ws._num("abc") is None
    assert ws._num("12.5") == 12.5
