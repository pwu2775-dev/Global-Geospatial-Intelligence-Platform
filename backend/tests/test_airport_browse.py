"""机场浏览（筛选/分页/排序口径）与航空气象云底的测试。"""

from __future__ import annotations

import json

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import aviation, places
from app.services import airport_search


def _f(ident, type_="large_airport", rank=4, iata=None, sched=False, nrwy=0,
       country="US", city=None, name=None, lon=0.0, lat=0.0):
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {
            "ident": ident, "name": name or ident, "type": type_, "rank": rank,
            "iata": iata, "elev_ft": None, "city": city, "country": country,
            "sched": sched, "nrwy": nrwy,
        },
    }


FEATURES = [
    _f("AAAA", iata="AAA", sched=True, nrwy=1, country="US", city="Alpha", name="Alpha Intl"),
    _f("BBBB", iata="BBB", sched=True, nrwy=9, country="US", city="Beta", name="Beta Intl"),
    _f("CCCC", iata=None, sched=False, nrwy=2, country="CN", city="Gamma", name="Gamma Field",
       type_="medium_airport", rank=3),
    _f("DDDD", iata="DDD", sched=False, nrwy=1, country="CN", name="Delta Strip",
       type_="small_airport", rank=2),
    _f("EEEE", iata=None, sched=False, nrwy=0, country="CN", name="Echo Heli",
       type_="heliport", rank=1),
]


# ── 排序口径 ────────────────────────────────────────────────────────────────

def test_default_order_is_popularity_heuristic():
    rows, total = airport_search.browse(FEATURES, limit=10)
    assert total == 5
    # 有定期航班 + 有 IATA + 跑道多 的排最前；BBBB(9 条) 应压过 AAAA(1 条)
    assert [r["ident"] for r in rows][:2] == ["BBBB", "AAAA"]
    # 无定期航班、无 IATA 的直升机坪排最后
    assert rows[-1]["ident"] == "EEEE"


def test_popularity_note_never_claims_traffic_ranking():
    note = airport_search.POPULARITY_NOTE
    assert "不是旅客吞吐量排名" in note
    assert "启发式" in note


def test_keyword_switches_to_relevance_order():
    rows, total = airport_search.browse(FEATURES, query="beta", limit=10)
    assert total == 1
    assert rows[0]["ident"] == "BBBB"


def test_keyword_too_short_falls_back_to_popularity():
    rows, _ = airport_search.browse(FEATURES, query="b", limit=10)
    assert [r["ident"] for r in rows][:2] == ["BBBB", "AAAA"]


# ── 筛选 ────────────────────────────────────────────────────────────────────

def test_filters_by_type_country_sched_and_iata():
    assert airport_search.browse(FEATURES, type_="heliport")[1] == 1
    assert airport_search.browse(FEATURES, country="CN")[1] == 3
    assert airport_search.browse(FEATURES, sched=True)[1] == 2
    assert airport_search.browse(FEATURES, iata_only=True)[1] == 3
    # 组合筛选
    rows, total = airport_search.browse(FEATURES, country="CN", iata_only=True)
    assert total == 1 and rows[0]["ident"] == "DDDD"


def test_filters_accumulate_with_keyword():
    rows, total = airport_search.browse(FEATURES, query="intl", country="US")
    assert total == 2
    assert {r["ident"] for r in rows} == {"AAAA", "BBBB"}
    # 同一关键词换国家就没有了
    assert airport_search.browse(FEATURES, query="intl", country="CN")[1] == 0


# ── 分页 ────────────────────────────────────────────────────────────────────

def test_pagination_is_stable_and_disjoint():
    page1, total = airport_search.browse(FEATURES, limit=2, offset=0)
    page2, _ = airport_search.browse(FEATURES, limit=2, offset=2)
    page3, _ = airport_search.browse(FEATURES, limit=2, offset=4)
    ids = [r["ident"] for r in page1 + page2 + page3]
    assert total == 5
    assert len(ids) == 5 and len(set(ids)) == 5, ids


def test_country_facet_counts_and_order():
    facet = airport_search.country_facet(FEATURES)
    assert facet[0] == {"code": "CN", "count": 3}
    assert {"code": "US", "count": 2} in facet


# ── 端点 ────────────────────────────────────────────────────────────────────

@pytest.fixture
def app(monkeypatch):
    async def _noop():
        return None

    payload = json.dumps({"type": "FeatureCollection", "features": FEATURES}).encode("utf-8")
    monkeypatch.setattr(places, "_ensure_airports", _noop)
    monkeypatch.setattr(places, "_ap_cache", {"ts": 1.0, "major": payload, "full": payload,
                                              "runways": {}})
    aviation._parsed["ts"] = None          # 让模块级解析缓存失效
    a = FastAPI()
    a.include_router(aviation.router)
    return a


def _client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_browse_endpoint_shape(app):
    async with _client(app) as c:
        r = await c.get("/aviation/airports/browse", params={"limit": 2})
        assert r.status_code == 200
        body = r.json()
        assert body["sort"] == "popularity"
        assert body["total"] == 5 and body["returned"] == 2 and body["offset"] == 0
        assert body["popularity_note"] and body["attribution"]
        assert [a["ident"] for a in body["airports"]] == ["BBBB", "AAAA"]
        assert body["countries"][0] == {"code": "CN", "count": 3}
        assert "heliport" in body["types"]


@pytest.mark.asyncio
async def test_browse_endpoint_reports_relevance_sort(app):
    async with _client(app) as c:
        body = (await c.get("/aviation/airports/browse", params={"q": "gamma"})).json()
        assert body["sort"] == "relevance"
        assert [a["ident"] for a in body["airports"]] == ["CCCC"]


@pytest.mark.asyncio
async def test_browse_endpoint_rejects_unknown_type(app):
    async with _client(app) as c:
        assert (await c.get("/aviation/airports/browse", params={"type": "bogus"})).status_code == 400


# ── 云底（ceiling）──────────────────────────────────────────────────────────

def test_ceiling_is_lowest_bkn_or_ovc_base():
    rec = {"clouds": [{"cover": "FEW", "base_ft": 200}, {"cover": "BKN", "base_ft": 1100},
                      {"cover": "OVC", "base_ft": 1700}]}
    assert aviation._ceiling_ft(rec) == 1100


def test_ceiling_none_when_no_bkn_or_ovc():
    assert aviation._ceiling_ft({"clouds": [{"cover": "FEW", "base_ft": 400}]}) is None
    assert aviation._ceiling_ft({"clouds": []}) is None
    assert aviation._ceiling_ft({}) is None
    # 有 BKN 但没给高度 → 仍然是无云底，不猜
    assert aviation._ceiling_ft({"clouds": [{"cover": "BKN", "base_ft": None}]}) is None


def test_ceiling_ignores_case():
    assert aviation._ceiling_ft({"clouds": [{"cover": "bkn", "base_ft": 500}]}) == 500
