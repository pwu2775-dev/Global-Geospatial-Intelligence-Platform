"""OpenAQ 空气质量服务单元测试（合成 payload，不联网）。

钉住：无 key 短路且**不请求上游**；parse_parameters/locations/latest/sensors 字段映射；
坐标缺失/NaN/Inf → None（不落 (0,0)）、value 缺失 → None（不写 0）；坐标与 iso 都必须为
空时抛 ValueError；坐标越界抛 ValueError；latest 关联 sensor_map 补污染物名/单位；缓存；
上游失败 report_failure 并抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import openaq as svc

PARAMETERS_PAYLOAD = {
    "meta": {"found": 2},
    "results": [
        {"id": 2, "name": "pm25", "units": "µg/m³", "displayName": "PM2.5", "description": None},
        {"id": 7, "name": "no2", "units": "ppm", "displayName": "NO₂", "description": None},
        {"id": 9, "name": "so2", "units": "ppm", "displayName": "SO₂", "description": None},
    ],
}

LOCATIONS_PAYLOAD = {
    "meta": {"found": 2},
    "results": [
        {
            "id": 21, "name": "Beijing US Embassy", "locality": "Beijing",
            "timezone": "Asia/Shanghai",
            "country": {"id": 10, "code": "CN", "name": "China"},
            "provider": {"id": 231, "name": "Beijing US Embassy"},
            "owner": {"id": 4, "name": "Unknown"},
            "isMobile": False, "isMonitor": True,
            "sensors": [{"id": 40, "name": "pm25 µg/m³", "parameter": {"id": 2, "name": "pm25", "units": "µg/m³"}}],
            "coordinates": {"latitude": 39.95, "longitude": 116.47},
        },
        {
            "id": 22, "name": "No Coords Station", "locality": None, "timezone": "UTC",
            "country": {"id": 10, "code": "CN", "name": "China"},
            "provider": None, "isMobile": True, "isMonitor": False,
            "sensors": [],
            "coordinates": {"latitude": None, "longitude": None},
        },
    ],
}

LATEST_PAYLOAD = {
    "meta": {"found": 2},
    "results": [
        {"datetime": {"utc": "2026-10-11T06:00:00Z", "local": "2026-10-11T14:00:00+08:00"},
         "value": 7.0, "coordinates": {"latitude": 51.6, "longitude": -0.1},
         "sensorsId": 12915957, "locationsId": 151},
        {"datetime": {"utc": "2026-10-11T06:00:00Z", "local": "2026-10-11T14:00:00+08:00"},
         "value": None, "coordinates": {"latitude": 51.6, "longitude": -0.1},
         "sensorsId": 234, "locationsId": 151},
    ],
}

SENSORS_PAYLOAD = {
    "meta": {"found": 2},
    "results": [
        {"id": 12915957, "name": "pm25 µg/m³", "parameter": {"id": 2, "name": "pm25", "units": "µg/m³", "displayName": "PM2.5"}},
        {"id": 234, "name": "no2 µg/m³", "parameter": {"id": 5, "name": "no2", "units": "µg/m³", "displayName": "NO₂ mass"}},
    ],
}


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


def _install(monkeypatch, handler, calls=None):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        if calls is not None:
            calls["n"] += 1
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


def _configure(monkeypatch, value="test-key"):
    monkeypatch.setattr(svc.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(svc.key_store, "active_value", lambda sid, field="api_key": value)


# ── 无 key 短路 ─────────────────────────────────────────────────────────────

async def test_parameters_without_key_short_circuits(monkeypatch):
    calls = {"n": 0}
    monkeypatch.setattr(svc.key_store, "is_configured", lambda sid: False)

    def handler(request):
        calls["n"] += 1
        return httpx.Response(200, json={}, request=request)

    _install(monkeypatch, handler, calls)
    out = await svc.parameters()
    assert out == {"enabled": False, "note": svc.OPENAQ_NOTE}
    assert calls["n"] == 0


async def test_locations_without_key_short_circuits(monkeypatch):
    calls = {"n": 0}
    monkeypatch.setattr(svc.key_store, "is_configured", lambda sid: False)

    def handler(request):
        calls["n"] += 1
        return httpx.Response(200, json={}, request=request)

    _install(monkeypatch, handler, calls)
    out = await svc.locations(lat=39.9, lon=116.4)
    assert out == {"enabled": False, "note": svc.OPENAQ_NOTE}
    assert calls["n"] == 0


# ── parse_* 纯函数 ──────────────────────────────────────────────────────────

def test_parse_parameters_maps_fields():
    rows = svc.parse_parameters(PARAMETERS_PAYLOAD)
    assert rows[0] == {"id": 2, "name": "pm25", "units": "µg/m³",
                       "display_name": "PM2.5", "description": None}
    assert rows[1]["name"] == "no2"


def test_parse_parameters_empty():
    assert svc.parse_parameters({}) == []
    assert svc.parse_parameters(None) == []


def test_parse_locations_maps_fields_and_missing_coords_none():
    rows = svc.parse_locations(LOCATIONS_PAYLOAD)
    assert rows[0]["id"] == 21
    assert rows[0]["country_code"] == "CN"
    assert rows[0]["country_name"] == "China"
    assert rows[0]["provider"] == "Beijing US Embassy"
    assert rows[0]["is_mobile"] is False
    assert rows[0]["latitude"] == pytest.approx(39.95)
    assert rows[0]["longitude"] == pytest.approx(116.47)
    assert rows[0]["sensor_count"] == 1
    # 无坐标站点 → None（绝不落 (0,0)）
    assert rows[1]["latitude"] is None
    assert rows[1]["longitude"] is None
    assert rows[1]["provider"] is None
    assert rows[1]["is_mobile"] is True


def test_parse_latest_and_sensors_join():
    measure = svc.parse_latest(LATEST_PAYLOAD)
    assert measure[0]["sensors_id"] == 12915957
    assert measure[0]["value"] == pytest.approx(7.0)
    assert measure[0]["datetime_utc"] == "2026-10-11T06:00:00Z"
    assert measure[1]["value"] is None              # 缺失 → None，不写 0
    sensor_map = svc.parse_sensors(SENSORS_PAYLOAD)
    assert sensor_map[12915957]["name"] == "pm25"
    assert sensor_map[12915957]["units"] == "µg/m³"
    assert sensor_map[234]["parameter_id"] == 5


def test_num_rejects_nan_inf_and_keeps_zero():
    assert svc._num("0") == 0.0                    # 0 是合法值
    assert svc._num("") is None
    assert svc._num("abc") is None
    assert svc._num(float("nan")) is None
    assert svc._num(float("inf")) is None
    assert svc._num(None) is None


def test_measurement_value_maps_sentinel_to_none():
    assert svc._measurement_value(-9999.0) is None          # OpenAQ 无数据填充值 → None
    assert svc._measurement_value("-9999") is None
    assert svc._measurement_value(0.0) == 0.0               # 0 是合法值
    assert svc._measurement_value(-5.5) == pytest.approx(-5.5)  # 温度负数合法，不过滤
    assert svc._measurement_value(None) is None


# ── parameters ──────────────────────────────────────────────────────────────

async def test_parameters_caches_and_uses_header(monkeypatch):
    _configure(monkeypatch, "secret")
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["api_key"] = request.headers.get("X-API-Key")
        return httpx.Response(200, json=PARAMETERS_PAYLOAD, request=request)

    _install(monkeypatch, handler, calls)
    a = await svc.parameters()
    b = await svc.parameters()
    assert calls["n"] == 1
    assert seen["api_key"] == "secret"
    assert a["enabled"] is True
    assert a["count"] == 3
    assert a["parameters"][0]["name"] == "pm25"
    assert b is not a


# ── locations ───────────────────────────────────────────────────────────────

async def test_locations_sends_coordinates_radius_and_caches(monkeypatch):
    _configure(monkeypatch, "k")
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=LOCATIONS_PAYLOAD, request=request)

    _install(monkeypatch, handler, calls)
    a = await svc.locations(lat=39.9, lon=116.4, radius=15000, limit=5)
    await svc.locations(lat=39.9, lon=116.4, radius=15000, limit=5)
    assert calls["n"] == 1
    assert seen["params"]["coordinates"] == "39.9,116.4"
    assert seen["params"]["radius"] == "15000"
    assert seen["params"]["limit"] == "5"
    assert a["enabled"] is True
    assert a["count"] == 2


async def test_locations_uses_iso_when_no_coords(monkeypatch):
    _configure(monkeypatch, "k")
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=LOCATIONS_PAYLOAD, request=request)

    _install(monkeypatch, handler)
    await svc.locations(iso="cn", limit=10)
    assert seen["params"]["iso"] == "CN"
    assert seen["params"]["limit"] == "10"


async def test_locations_requires_coords_or_iso(monkeypatch):
    _configure(monkeypatch, "k")
    with pytest.raises(ValueError):
        await svc.locations()


async def test_locations_rejects_out_of_range(monkeypatch):
    _configure(monkeypatch, "k")
    with pytest.raises(ValueError):
        await svc.locations(lat=999, lon=0)


# ── location_latest ─────────────────────────────────────────────────────────

async def test_location_latest_joins_sensor_units_and_caches(monkeypatch):
    _configure(monkeypatch, "k")
    calls = {"n": 0}
    paths: list = []

    def handler(request):
        paths.append(request.url.path)
        if request.url.path.endswith("/latest"):
            return httpx.Response(200, json=LATEST_PAYLOAD, request=request)
        if request.url.path.endswith("/sensors"):
            return httpx.Response(200, json=SENSORS_PAYLOAD, request=request)
        raise AssertionError(f"未预期 GET {request.url}")

    _install(monkeypatch, handler, calls)
    a = await svc.location_latest(151, limit=5)
    await svc.location_latest(151, limit=5)
    assert calls["n"] == 2                       # latest + sensors 两次请求，二次命中缓存
    assert a["enabled"] is True
    assert a["location_id"] == 151
    assert a["count"] == 2
    pmp = a["measurements"][0]
    assert pmp["parameter"] == "pm25"            # 已用 sensor_map 补上污染物名
    assert pmp["units"] == "µg/m³"
    assert pmp["value"] == pytest.approx(7.0)
    no2 = a["measurements"][1]
    assert no2["parameter"] == "no2"
    assert no2["value"] is None                  # 缺失 → None，不写 0


async def test_location_latest_bad_id_raises(monkeypatch):
    _configure(monkeypatch, "k")
    with pytest.raises(ValueError):
        await svc.location_latest("abc")          # type: ignore[arg-type]


# ── 失败路径 ────────────────────────────────────────────────────────────────

async def test_failure_reports_and_raises(monkeypatch):
    _configure(monkeypatch, "k")
    failures: list = []
    monkeypatch.setattr(
        svc.key_store, "report_failure",
        lambda sid, detail="": (failures.append((sid, detail)), False)[1],
    )

    def handler(request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await svc.parameters()
    assert failures and failures[0][0] == "openaq"


async def test_401_reports_and_raises(monkeypatch):
    """无效 key 返回 401 —— 同样 report_failure 并抛异常，不吞掉。"""
    _configure(monkeypatch, "bad-key")
    failures: list = []
    monkeypatch.setattr(
        svc.key_store, "report_failure",
        lambda sid, detail="": (failures.append(sid), False)[1],
    )

    def handler(request):
        return httpx.Response(401, json={"detail": "Invalid credentials"}, request=request)

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await svc.parameters()
    assert failures == ["openaq"]