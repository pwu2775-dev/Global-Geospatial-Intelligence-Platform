"""电力运行数据聚合端点测试（网络已 mock）。"""

from __future__ import annotations

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import power
from app.services.key_store import key_store


def _response(payload: object, status: int = 200) -> httpx.Response:
    return httpx.Response(status, json=payload, request=httpx.Request("GET", "https://example.test"))


@pytest.fixture(autouse=True)
def clear_power_cache():
    power._cache.clear()
    yield
    power._cache.clear()


async def test_us_regions_returns_curated_list_with_coords():
    result = await power.us_regions()
    assert result["regions"][0] == {"id": "CISO", "name": "加州 ISO", "lon": -121.18, "lat": 38.68}
    assert len(result["regions"]) == 40
    assert all(isinstance(r["lon"], float) and isinstance(r["lat"], float) for r in result["regions"])


async def test_us_power_rejects_unknown_ba():
    with pytest.raises(HTTPException) as exc:
        await power.us_power(ba="ZZZZ")
    assert exc.value.status_code == 404


async def test_us_power_reports_disabled_when_key_not_configured(monkeypatch):
    monkeypatch.setattr(key_store, "is_configured", lambda source_id: False)
    result = await power.us_power(ba="CISO")
    assert result["enabled"] is False
    assert "EIA_API_KEY" in result["note"]


async def test_us_power_combines_demand_and_latest_fuel_mix(monkeypatch):
    monkeypatch.setattr(key_store, "is_configured", lambda source_id: True)
    monkeypatch.setattr(key_store, "active_value", lambda source_id, field="api_key": "test-key")

    async def fake_get(self, url, params=None, **kw):
        if "region-data" in url:
            return _response({"response": {"data": [
                {"value": "35687", "period": "2026-09-13T06"},
            ]}})
        assert "fuel-type-data" in url
        # 混入上一小时的行，验证只保留最新 period 的燃料构成
        return _response({"response": {"data": [
            {"period": "2026-09-13T06", "fueltype": "NG", "type-name": "Natural Gas", "value": "17380"},
            {"period": "2026-09-13T06", "fueltype": "WND", "type-name": "Wind", "value": "6008"},
            {"period": "2026-09-13T05", "fueltype": "NG", "type-name": "Natural Gas", "value": "20000"},
        ]}})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await power.us_power(ba="ciso")  # 小写也应被接受

    assert result["enabled"] is True
    assert result["ba"] == "CISO"
    assert result["demand"] == {"value": 35687.0, "period": "2026-09-13T06", "unit": "MWh"}
    assert result["generation"] == [
        {"fuel": "NG", "name": "Natural Gas", "value": 17380.0},
        {"fuel": "WND", "name": "Wind", "value": 6008.0},
    ]


async def test_us_power_uses_cache_on_second_call(monkeypatch):
    monkeypatch.setattr(key_store, "is_configured", lambda source_id: True)
    monkeypatch.setattr(key_store, "active_value", lambda source_id, field="api_key": "test-key")
    calls = 0

    async def fake_get(self, url, params=None, **kw):
        nonlocal calls
        calls += 1
        if "region-data" in url:
            return _response({"response": {"data": [{"value": "1", "period": "p"}]}})
        return _response({"response": {"data": []}})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    await power.us_power(ba="CISO")
    await power.us_power(ba="CISO")
    assert calls == 2  # 一次 us_power 调用内部并发两个端点；第二次调用应命中缓存不再发请求


async def test_uk_power_combines_intensity_and_generation(monkeypatch):
    async def fake_get(self, url, **kw):
        if url.endswith("/intensity"):
            return _response({"data": [{
                "from": "2026-09-13T07:00Z", "to": "2026-09-13T07:30Z",
                "intensity": {"forecast": 186, "actual": 172, "index": "high"},
            }]})
        assert url.endswith("/generation")
        return _response({"data": {"generationmix": [{"fuel": "gas", "perc": 36.1}]}})

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await power.uk_power()

    assert result["enabled"] is True
    assert result["intensity"] == {"forecast": 186, "actual": 172, "index": "high"}
    assert result["generation"] == [{"fuel": "gas", "perc": 36.1}]


async def test_uk_power_reports_upstream_failure(monkeypatch):
    async def fake_get(self, url, **kw):
        raise httpx.ConnectError("UK Carbon Intensity unavailable")

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await power.uk_power()
    assert result["enabled"] is False


async def test_zones_directory_compacts_and_sorts(monkeypatch):
    async def fake_get(self, url, **kw):
        return _response({
            "GB": {"zoneName": "United Kingdom", "zoneKey": "GB", "countryCode": "GB", "subZoneKeys": []},
            "AF": {"zoneName": "Afghanistan", "zoneKey": "AF", "countryCode": "AF", "subZoneKeys": []},
        })

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await power.zones_directory()

    assert result["enabled"] is True
    assert result["zones"] == [
        {"zoneKey": "AF", "zoneName": "Afghanistan", "countryCode": "AF"},
        {"zoneKey": "GB", "zoneName": "United Kingdom", "countryCode": "GB"},
    ]


async def test_zones_directory_reports_upstream_failure(monkeypatch):
    async def fake_get(self, url, **kw):
        raise httpx.ConnectError("Electricity Maps unavailable")

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    result = await power.zones_directory()
    assert result["enabled"] is False
    assert result["zones"] == []
