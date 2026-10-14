import httpx
import pytest
from app.services import production_unido as service


@pytest.fixture(autouse=True)
def clear_cache():
    service._catalog_cache.clear()


@pytest.fixture
def upstream(monkeypatch):
    calls = []
    async def request(method, path, payload=None):
        calls.append((method, path, payload))
        if method == "GET":
            return {"id": 9001, "name": "IIP", "dat_ins": "17 Sep 2026", "countries": [{"iso3": "USA", "c": "840"}],
                    "variables": [{"c": "53", "base_year": "2020"}], "activities": [{"c": "C"}], "periods": ["2026 M06", "2026 M07", "2026 Q2", "2025"]}
        return {"data": [{"p": "2026 M06", "a": "C", "v": 0}], "ym": [], "am": []}
    monkeypatch.setattr(service, "_request", request)
    return calls


async def test_dynamic_id_iso_mapping_frequency_gaps_and_zero(upstream):
    result = await service.series("USA")
    assert upstream[-1][2]["datasetId"] == 9001
    assert upstream[-1][2]["countryCode"] == "840"
    assert result["time"] == ["2026 M06", "2026 M07"]
    assert result["values"] == [0, None]
    assert result["base_year"] == "2020" and result["seasonally_adjusted"] is True


async def test_country_activity_validation(upstream):
    with pytest.raises(ValueError):
        await service.series("CHN")
    with pytest.raises(ValueError):
        await service.series("USA", activity="fake")


async def test_blocked_upstream_no_fallback(monkeypatch):
    async def blocked(*args):
        raise httpx.ConnectError("blocked")
    monkeypatch.setattr(service, "_request", blocked)
    result = await service.series("USA")
    assert result["status"] == "unavailable" and result["values"] == []


async def test_duplicate_rows_are_unavailable(monkeypatch, upstream):
    original = service._request
    async def duplicate(method, path, payload=None):
        raw = await original(method, path, payload)
        if method == "POST":
            raw["data"] *= 2
        return raw
    monkeypatch.setattr(service, "_request", duplicate)
    result = await service.series("USA")
    assert result["status"] == "unavailable" and result["values"] == [None, None]


async def test_cip_preserves_raw_ratios_and_annual_periods(monkeypatch):
    calls = []
    async def request(method, path, payload=None):
        calls.append((path, payload))
        if method == "GET":
            return {"id": 987, "countries": [{"iso3": "USA", "c": "840"}],
                    "variables": [{"c": "MVAsh"}], "activities": [], "periods": ["2023", "2024"]}
        return {"data": [{"p": "2024", "c": "MVAsh", "v": 0.0966650533159627}]}
    monkeypatch.setattr(service, "_request", request)
    result = await service.series("USA", "CIP", "MVAsh")
    assert result["frequency"] == "annual"
    assert result["values"] == [None, 0.0966650533159627]
    assert calls[-1][1]["variableCodes"] == ["MVAsh"]
    assert result["seasonally_adjusted"] is None


async def test_null_rows_are_missing_not_failed(monkeypatch, upstream):
    original = service._request
    async def nulls(method, path, payload=None):
        raw = await original(method, path, payload)
        if method == "POST":
            raw["data"][0]["v"] = None
        return raw
    monkeypatch.setattr(service, "_request", nulls)
    result = await service.series("USA")
    assert result["status"] == "missing" and result["values"] == [None, None]


def test_invalid_month_rejected():
    with pytest.raises(ValueError):
        service._period_key("2026 M13")
