"""共享单车路由测试(网络列表/单网络站点),网络请求全部 mock。"""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.api.v1 import transport
from app.api.v1.transport import bikeshare_networks, bikeshare_stations


@pytest.fixture(autouse=True)
def clear_bikeshare_cache():
    transport._cache.clear()
    transport._bikeshare_inflight.clear()
    yield
    transport._cache.clear()
    transport._bikeshare_inflight.clear()


def sample_networks() -> dict:
    return {"networks": [
        {"id": "abu-dhabi-careem-bike", "name": "Abu Dhabi Careem BIKE",
         "location": {"latitude": 24.4866, "longitude": 54.3728, "city": "Abu Dhabi", "country": "AE"},
         "company": ["Careem"]},
        {"id": "no-coords", "name": "缺坐标的网络(应被丢弃)", "location": {}},
    ]}


def sample_station_detail() -> dict:
    return {"network": {"name": "Abu Dhabi Careem BIKE", "stations": [
        {"id": "s1", "name": "AUH - ADIA HQ", "latitude": 24.486, "longitude": 54.35,
         "free_bikes": 3, "empty_slots": 7},
    ]}}


async def test_networks_route_normalizes_and_drops_invalid(monkeypatch):
    async def fake_fetch(path: str) -> dict:
        assert path == ""
        return sample_networks()

    monkeypatch.setattr(transport, "_fetch_citybikes", fake_fetch)
    result = await bikeshare_networks()

    assert result["meta"]["count"] == 1
    assert result["features"][0]["properties"]["id"] == "abu-dhabi-careem-bike"


async def test_networks_route_returns_502_when_upstream_unavailable(monkeypatch):
    async def fail(_path: str) -> dict:
        raise httpx.ConnectError("citybik.es unavailable")

    monkeypatch.setattr(transport, "_fetch_citybikes", fail)
    result = await bikeshare_networks()
    assert result.status_code == 502


async def test_stations_route_rejects_malformed_network_id():
    result = await bikeshare_stations(network="../etc/passwd")
    assert result.status_code == 400


async def test_stations_route_fetches_single_network(monkeypatch):
    async def fake_fetch(path: str) -> dict:
        assert path == "/abu-dhabi-careem-bike"
        return sample_station_detail()

    monkeypatch.setattr(transport, "_fetch_citybikes", fake_fetch)
    result = await bikeshare_stations(network="abu-dhabi-careem-bike")

    assert result["meta"]["network"] == "abu-dhabi-careem-bike"
    assert result["meta"]["network_name"] == "Abu Dhabi Careem BIKE"
    assert result["features"][0]["properties"]["free_bikes"] == 3


async def test_stations_route_single_flight(monkeypatch):
    calls = 0

    async def slow(path: str) -> dict:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return sample_station_detail()

    monkeypatch.setattr(transport, "_fetch_citybikes", slow)
    results = await asyncio.gather(*[
        bikeshare_stations(network="abu-dhabi-careem-bike") for _ in range(3)
    ])
    assert calls == 1
    assert all(r["features"] for r in results)


@pytest.mark.parametrize("first_request_fails", [False, True])
async def test_stations_route_refreshes_after_expiry_or_failure(monkeypatch, first_request_fails):
    calls = 0

    async def fetch(_path):
        nonlocal calls
        calls += 1
        if first_request_fails and calls == 1:
            raise httpx.ConnectError("CityBikes unavailable")
        payload = sample_station_detail()
        payload["network"]["stations"][0]["free_bikes"] = calls
        return payload

    monkeypatch.setattr(transport, "_fetch_citybikes", fetch)
    network = "abu-dhabi-careem-bike"
    first = await bikeshare_stations(network=network)
    if first_request_fails:
        assert first.status_code == 502
    else:
        assert first["features"][0]["properties"]["free_bikes"] == 1
        transport._cache[f"tr:bike:stations:{network}"] = (0, first)

    second = await bikeshare_stations(network=network)

    assert calls == 2
    assert second["features"][0]["properties"]["free_bikes"] == 2
