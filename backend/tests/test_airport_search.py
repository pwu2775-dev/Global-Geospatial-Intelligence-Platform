from __future__ import annotations

from app.services import airport_search as svc


def _f(ident, name, iata=None, city=None, country="CN", rank=4, lon=0.0, lat=0.0, **extra):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"ident": ident, "name": name, "iata": iata, "city": city, "country": country, "rank": rank, **extra}}


FEATS = [
    _f("ZBAA", "Beijing Capital International Airport", "PEK", "Beijing", "CN", 4, 116.58, 40.08),
    _f("ZBAD", "Beijing Daxing International Airport", "PKX", "Beijing", "CN", 4, 116.41, 39.51),
    _f("RJTT", "Tokyo Haneda International Airport", "HND", "Tokyo", "JP", 4, 139.78, 35.55),
    _f("KPEK", "Pekin Municipal Heliport", None, "Pekin", "US", 1, -89.6, 40.5),
    _f("ZSPD", "Shanghai Pudong International Airport", "PVG", "Shanghai", "CN", 4, 121.8, 31.14),
]


def test_exact_iata_and_icao_come_first():
    assert svc.search(FEATS, "pek")[0]["ident"] == "ZBAA"
    assert svc.search(FEATS, "ZSPD")[0]["ident"] == "ZSPD"


def test_name_and_city_substring():
    ids = [r["ident"] for r in svc.search(FEATS, "beijing")]
    assert ids[:2] == ["ZBAA", "ZBAD"] or set(ids[:2]) == {"ZBAA", "ZBAD"}
    assert "RJTT" not in ids


def test_big_airports_outrank_small_for_equal_text_match():
    ids = [r["ident"] for r in svc.search(FEATS, "pek")]
    assert ids.index("ZBAA") < ids.index("KPEK")


def test_result_shape_and_limit():
    r = svc.search(FEATS, "international", limit=2)
    assert len(r) == 2 and {"ident", "name", "iata", "city", "country", "lon", "lat"} <= set(r[0])


def test_blank_or_short_query_returns_nothing():
    assert svc.search(FEATS, "") == [] and svc.search(FEATS, "  ") == [] and svc.search(FEATS, "z") == []


def test_chinese_city_alias_is_not_pretended():
    # 数据是 OurAirports 英文名：中文查询不命中就老实返回空，不做假的模糊匹配
    assert svc.search(FEATS, "北京") == []


import json

import pytest


@pytest.mark.asyncio
async def test_airports_search_endpoint(monkeypatch):
    from httpx import ASGITransport, AsyncClient
    from app.api.v1 import places, aviation
    from app.main import app

    async def noop():
        return None

    monkeypatch.setattr(places, "_ensure_airports", noop)
    monkeypatch.setitem(places._ap_cache, "full", json.dumps({"features": FEATS}).encode())
    monkeypatch.setitem(places._ap_cache, "ts", 123.0)
    aviation._parsed["ts"] = None
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/v1/aviation/airports/search", params={"q": "pek"})
        assert r.status_code == 200 and r.json()["results"][0]["ident"] == "ZBAA"
        assert (await c.get("/api/v1/aviation/airports/search", params={"q": "p"})).status_code == 422
