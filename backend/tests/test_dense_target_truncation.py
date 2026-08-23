"""密集目标截断披露：船舶服务层 + 航空器接口响应头。

审计关切：航空器/船舶图层依赖 limit 截断，此前截断发生时前端和用户毫无
提示，密集空域/海峡看起来"就是全部数据"。这里验证截断信号确实被计算
并传出去，而不是随口加了字段却没人填对。
"""

from __future__ import annotations

import time

import pytest

from app.services.aisstream import AISService


def _mk_ship(mmsi: int, lat: float, lon: float) -> dict:
    return {
        "mmsi": mmsi, "name": f"SHIP{mmsi}", "latitude": lat, "longitude": lon,
        "sog": 10.0, "cog": 90.0, "heading": 90, "ship_type": 70,
        "type_name": "货船", "ts": time.time(), "trail": [],
    }


class TestGetShipsInBboxTruncation:
    def test_returns_tuple_of_capped_list_and_total_matched(self):
        svc = AISService()
        for i in range(5):
            svc._ships[i] = _mk_ship(i, 10.0, 10.0)

        ships, matched = svc.get_ships_in_bbox(0, 0, 20, 20, limit=3)

        assert len(ships) == 3
        assert matched == 5

    def test_not_truncated_when_matches_fit_within_limit(self):
        svc = AISService()
        for i in range(2):
            svc._ships[i] = _mk_ship(i, 10.0, 10.0)

        ships, matched = svc.get_ships_in_bbox(0, 0, 20, 20, limit=10)

        assert len(ships) == matched == 2

    def test_out_of_bbox_ships_excluded_from_matched_count(self):
        svc = AISService()
        svc._ships[1] = _mk_ship(1, 10.0, 10.0)   # inside
        svc._ships[2] = _mk_ship(2, 80.0, 80.0)   # outside

        ships, matched = svc.get_ships_in_bbox(0, 0, 20, 20, limit=10)

        assert matched == 1
        assert ships[0]["mmsi"] == 1

    def test_stale_ships_excluded_from_matched_count(self):
        svc = AISService()
        stale = _mk_ship(1, 10.0, 10.0)
        stale["ts"] = time.time() - 999999
        svc._ships[1] = stale

        ships, matched = svc.get_ships_in_bbox(0, 0, 20, 20, limit=10)

        assert matched == 0
        assert ships == []


@pytest.mark.asyncio
async def test_ships_live_route_reports_truncated_and_matched(monkeypatch):
    from httpx import ASGITransport, AsyncClient

    from app.services.aisstream import ais_service

    def fake_get_ships_in_bbox(min_lon, min_lat, max_lon, max_lat, limit):
        matched = [{"mmsi": i} for i in range(7)]
        return matched[:limit], len(matched)

    monkeypatch.setattr(ais_service, "get_ships_in_bbox", fake_get_ships_in_bbox)
    monkeypatch.setattr(type(ais_service), "connected", property(lambda self: True))

    from app.main import app

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/api/v1/ships/live", params={"limit": 3})

    body = resp.json()
    assert body["count"] == 3
    assert body["matched"] == 7
    assert body["truncated"] is True


@pytest.mark.asyncio
async def test_ships_live_route_not_truncated_when_all_returned(monkeypatch):
    from httpx import ASGITransport, AsyncClient

    from app.services.aisstream import ais_service

    def fake_get_ships_in_bbox(min_lon, min_lat, max_lon, max_lat, limit):
        matched = [{"mmsi": i} for i in range(2)]
        return matched[:limit], len(matched)

    monkeypatch.setattr(ais_service, "get_ships_in_bbox", fake_get_ships_in_bbox)
    monkeypatch.setattr(type(ais_service), "connected", property(lambda self: True))

    from app.main import app

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/api/v1/ships/live", params={"limit": 10})

    body = resp.json()
    assert body["matched"] == body["count"] == 2
    assert body["truncated"] is False


@pytest.mark.asyncio
async def test_aircraft_live_sets_truncation_headers(monkeypatch):
    from httpx import ASGITransport, AsyncClient

    import app.api.v1.aircraft as aircraft_module

    async def fake_fetch(min_lon, min_lat, max_lon, max_lat):
        return [aircraft_module.AircraftPositionResponse(
            icao24=f"a{i}", callsign=None, origin_country=None,
            longitude=1.0, latitude=1.0, altitude=None, velocity=None,
            heading=None, vertical_rate=None, on_ground=False, squawk=None,
            last_contact=None, source="adsb",
        ) for i in range(5)]

    monkeypatch.setattr(aircraft_module, "_fetch_adsb_region", fake_fetch)

    from app.main import app

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get(
            "/api/v1/aircraft/live",
            params={"bbox": "-10,-10,10,10", "limit": 3},
        )

    assert len(resp.json()) == 3
    assert resp.headers["x-total-matched"] == "5"
    assert resp.headers["x-truncated"] == "true"


@pytest.mark.asyncio
async def test_aircraft_live_not_truncated_header_when_all_fit(monkeypatch):
    from httpx import ASGITransport, AsyncClient

    import app.api.v1.aircraft as aircraft_module

    async def fake_fetch(min_lon, min_lat, max_lon, max_lat):
        return [aircraft_module.AircraftPositionResponse(
            icao24="a1", callsign=None, origin_country=None,
            longitude=1.0, latitude=1.0, altitude=None, velocity=None,
            heading=None, vertical_rate=None, on_ground=False, squawk=None,
            last_contact=None, source="adsb",
        )]

    monkeypatch.setattr(aircraft_module, "_fetch_adsb_region", fake_fetch)

    from app.main import app

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get(
            "/api/v1/aircraft/live",
            params={"bbox": "-10,-10,10,10", "limit": 100},
        )

    assert resp.headers["x-total-matched"] == "1"
    assert resp.headers["x-truncated"] == "false"
