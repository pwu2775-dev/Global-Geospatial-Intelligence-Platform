"""航空事故 / 海难记录图层：Wikidata SPARQL 结果解析与缓存（上游 mock）。"""

from __future__ import annotations

import pytest

from app.services import accidents as svc


def _row(qid="Q18173", label="日本航空123號班機空難", wkt="Point(138.693888888 36.001388888)",
         date="1985-08-12T00:00:00Z", deaths="520"):
    r = {"i": {"value": f"http://www.wikidata.org/entity/{qid}"}, "iLabel": {"value": label},
         "c": {"value": wkt}}
    if date is not None:
        r["d"] = {"value": date}
    if deaths is not None:
        r["deaths"] = {"value": deaths}
    return r


def test_parse_builds_point_feature_with_lon_lat_order():
    f = svc.parse_bindings([_row()], "aviation")[0]
    assert f["geometry"] == {"type": "Point", "coordinates": [138.693888888, 36.001388888]}
    p = f["properties"]
    assert p["name"] == "日本航空123號班機空難" and p["date"] == "1985-08-12" and p["year"] == 1985
    assert p["deaths"] == 520 and p["kind"] == "aviation"
    assert p["url"] == "https://www.wikidata.org/wiki/Q18173"


def test_missing_deaths_and_date_stay_null_not_zero():
    p = svc.parse_bindings([_row(date=None, deaths=None)], "maritime")[0]["properties"]
    assert p["deaths"] is None and p["date"] is None and p["year"] is None


def test_unlabeled_items_are_dropped():
    # Wikidata 标签服务在没有任何语言标签时回退成 QID 本身：这种条目对用户没有信息量
    assert svc.parse_bindings([_row(label="Q123456")], "aviation") == []


def test_bad_or_out_of_range_coordinates_are_dropped():
    rows = [_row(wkt="garbage"), _row(wkt="Point(200 10)"), _row(wkt="Point(10 95)"), _row(wkt="Point(0 0)", qid="Q9")]
    out = svc.parse_bindings(rows, "aviation")
    assert [f["properties"]["qid"] for f in out] == ["Q9"]


def test_duplicate_items_are_merged_keeping_max_deaths():
    out = svc.parse_bindings([_row(deaths="3"), _row(deaths="520")], "aviation")
    assert len(out) == 1 and out[0]["properties"]["deaths"] == 520


def test_negative_or_nonnumeric_deaths_become_null():
    assert svc.parse_bindings([_row(deaths="-4")], "aviation")[0]["properties"]["deaths"] is None
    assert svc.parse_bindings([_row(deaths="many")], "aviation")[0]["properties"]["deaths"] is None


def test_queries_are_one_per_class():
    assert len(svc.build_queries("aviation")) == 1 and "Q744913" in svc.build_queries("aviation")[0]
    qs = svc.build_queries("maritime")
    assert len(qs) == 3 and all(q.count("wdt:P279*") == 1 for q in qs)
    assert any("Q2620513" in q for q in qs) and any("Q906512" in q for q in qs)
    with pytest.raises(ValueError):
        svc.build_queries("rail")


@pytest.fixture(autouse=True)
def _reset():
    svc._reset_cache()
    yield
    svc._reset_cache()


@pytest.mark.asyncio
async def test_get_features_caches_and_falls_back_to_stale_on_failure(monkeypatch):
    calls = {"n": 0}

    async def ok(_q):
        calls["n"] += 1
        return [_row()]

    monkeypatch.setattr(svc, "_run_query", ok)
    a, stale_a = await svc.get_features("aviation")
    b, stale_b = await svc.get_features("aviation")
    assert calls["n"] == 1 and a == b and not stale_a and not stale_b

    svc._expire_cache()

    async def boom(_q):
        raise RuntimeError("upstream down")

    monkeypatch.setattr(svc, "_run_query", boom)
    c, stale_c = await svc.get_features("aviation")
    assert c == a and stale_c is True


@pytest.mark.asyncio
async def test_get_features_raises_when_no_cache_and_upstream_down(monkeypatch):
    async def boom(_q):
        raise RuntimeError("upstream down")

    monkeypatch.setattr(svc, "_run_query", boom)
    with pytest.raises(RuntimeError):
        await svc.get_features("maritime")


@pytest.mark.asyncio
async def test_endpoint_shape_and_upstream_failure_status(monkeypatch):
    from httpx import ASGITransport, AsyncClient
    from app.main import app

    async def ok(_q):
        return [_row()]

    monkeypatch.setattr(svc, "_run_query", ok)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/api/v1/osint/accidents/aviation")
        assert r.status_code == 200
        j = r.json()
        assert j["type"] == "FeatureCollection" and j["count"] == 1 and j["coverage"] == "notable-only"
        assert j["features"][0]["properties"]["deaths"] == 520

        svc._reset_cache()

        async def boom(_q):
            raise RuntimeError("down")

        monkeypatch.setattr(svc, "_run_query", boom)
        r2 = await c.get("/api/v1/osint/accidents/maritime")
        assert r2.status_code == 502 and r2.json()["features"] == []
