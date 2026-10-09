"""AWC 航空气象 HTTP 端点单测：stub 掉 service 层，只验端点行为。"""

from __future__ import annotations

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1.aviation import router
from app.services import awc


def _station(sid, cat, lat, lon, vis="6+"):
    return {
        "station": sid, "raw": f"METAR {sid} 091600Z", "observed_at": "2026-10-09T16:00:00.000Z",
        "lat": lat, "lon": lon, "elev_m": 9.0, "temp_c": 27.0, "dewp_c": 19.0,
        "wind_dir": 100, "wind_kt": 9, "gust_kt": None, "visibility": vis,
        "qnh_hpa": 1015.6, "flight_category": cat, "wx": "", "metar_type": "METAR",
        "clouds": [{"cover": "FEW", "base_ft": 4000}],
    }


STATIONS = {
    "VHHH": _station("VHHH", "VFR", 22.309, 113.922),
    "EGLL": _station("EGLL", "IFR", 51.470, -0.461, vis="1/2"),
    "XXXX": _station("XXXX", None, 1.0, 2.0),
}
META = {"fetched_at": 1791561600.0, "stale": False, "count": 3}
SIGMETS = [{
    "icao_id": "WIII", "fir": "WIIF", "fir_name": "WIIF JAKARTA", "series": "05",
    "hazard": "VA", "hazard_zh": "火山灰", "qualifier": "ERUPTION MT KRAKATAU",
    "valid_from": 1791540840, "valid_to": 1791562440, "base_ft": 0, "top_ft": 6000,
    "ring": [[105.55, -6.08], [105.53, -6.47], [105.03, -6.67], [104.80, -5.90], [105.55, -6.08]],
    "raw": "WVID20 WIII 091014",
}]
SIGMET_META = {"fetched_at": 1791561600.0, "stale": False, "count": 1, "expired": 2, "dropped": 1}


@pytest.fixture
def app(monkeypatch):
    async def stations():
        return dict(STATIONS), dict(META)

    async def sig():
        return [dict(s) for s in SIGMETS], dict(SIGMET_META)

    async def metar_for(idents):
        return {i: STATIONS[i] for i in idents if i in STATIONS}

    async def taf_for(ident):
        if ident != "VHHH":
            return None
        return {"icaoId": "VHHH", "rawTAF": "TAF VHHH 091400Z 0915/1015 10010KT"}

    async def station_ref():
        # 不 stub 的话端点会真的去读本地站点表/打上游，测试就不再是离线的了
        return {"VHHH": {"station": "VHHH", "name": "Hong Kong Intl", "country": "HK",
                         "state": "HK", "elev_m": 9.0, "lat": 22.309, "lon": 113.922}}

    monkeypatch.setattr(awc, "metar_stations", stations)
    monkeypatch.setattr(awc, "sigmets", sig)
    monkeypatch.setattr(awc, "metar_for", metar_for)
    monkeypatch.setattr(awc, "taf_for", taf_for)
    monkeypatch.setattr(awc, "station_reference", station_ref)
    a = FastAPI()
    a.include_router(router)
    return a


def _client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_metar_returns_requested_stations_in_order(app):
    async with _client(app) as c:
        r = await c.get("/aviation/metar", params={"ids": "EGLL,VHHH"})
        assert r.status_code == 200
        body = r.json()
        assert [s["station"] for s in body["stations"]] == ["EGLL", "VHHH"]
        assert body["meta"]["count"] == 3
        assert "Aviation Weather Center" in body["attribution"]


@pytest.mark.asyncio
async def test_metar_rejects_bad_and_too_many_ids(app):
    async with _client(app) as c:
        assert (await c.get("/aviation/metar", params={"ids": "VH!H"})).status_code == 400
        many = ",".join(f"K{i:03d}" for i in range(21))
        assert (await c.get("/aviation/metar", params={"ids": many})).status_code == 400


@pytest.mark.asyncio
async def test_global_geojson_excludes_uncategorized(app):
    async with _client(app) as c:
        body = (await c.get("/aviation/metar/global")).json()
        assert body["type"] == "FeatureCollection"
        ids = {f["properties"]["station"] for f in body["features"]}
        assert ids == {"VHHH", "EGLL"}
        f = next(f for f in body["features"] if f["properties"]["station"] == "VHHH")
        assert f["geometry"] == {"type": "Point", "coordinates": [113.922, 22.309]}
        assert f["properties"]["flight_category"] == "VFR"
        # METAR 快照没有站名，靠站点参考表补上
        assert f["properties"]["name"] == "Hong Kong Intl"
        assert f["properties"]["country"] == "HK"
        assert body["meta"]["station_reference"] == 1


@pytest.mark.asyncio
async def test_global_geojson_survives_missing_station_reference(app, monkeypatch):
    """站点参考表拿不到时只是没有站名，不能把整个图层拖挂。"""
    async def empty():
        return {}

    monkeypatch.setattr(awc, "station_reference", empty)
    async with _client(app) as c:
        r = await c.get("/aviation/metar/global")
        assert r.status_code == 200
        body = r.json()
        assert len(body["features"]) == 2
        assert "name" not in body["features"][0]["properties"]
        assert body["meta"]["station_reference"] == 0


@pytest.mark.asyncio
async def test_sigmets_geojson_closed_ring(app):
    async with _client(app) as c:
        body = (await c.get("/aviation/sigmets")).json()
        assert body["type"] == "FeatureCollection"
        f = body["features"][0]
        assert f["geometry"]["type"] == "Polygon"
        ring = f["geometry"]["coordinates"][0]
        assert ring[0] == ring[-1]
        assert f["properties"]["hazard_zh"] == "火山灰"
        assert f["properties"]["fir"] == "WIIF"
        assert f["properties"]["raw"].startswith("WVID20")
        assert body["meta"]["expired"] == 2


@pytest.mark.asyncio
async def test_taf_returns_raw_text(app):
    async with _client(app) as c:
        body = (await c.get("/aviation/taf", params={"ids": "VHHH,EGLL"})).json()
        assert [t["station"] for t in body["tafs"]] == ["VHHH"]
        assert "0915/1015" in body["tafs"][0]["raw"]


@pytest.mark.asyncio
async def test_summary_counts_and_low_visibility_list(app):
    async with _client(app) as c:
        body = (await c.get("/aviation/summary")).json()
        assert body["by_category"] == {"VFR": 1, "MVFR": 0, "IFR": 1, "LIFR": 0}
        assert body["uncategorized"] == 1
        assert body["total_stations"] == 3
        assert body["hazards"] == [{"hazard": "VA", "hazard_zh": "火山灰", "count": 1}]
        assert [a["station"] for a in body["low_visibility_airports"]] == ["EGLL"]
        assert body["sigmets"]["count"] == 1


@pytest.mark.asyncio
async def test_summary_survives_sigmet_failure(app, monkeypatch):
    async def boom():
        raise RuntimeError("sigmet upstream down")

    monkeypatch.setattr(awc, "sigmets", boom)
    async with _client(app) as c:
        body = (await c.get("/aviation/summary")).json()
        assert body["by_category"]["VFR"] == 1
        assert body["sigmets"] == {"count": 0, "expired": 0, "dropped": 0}
        assert "sigmet upstream down" in body["sigmets_error"]
