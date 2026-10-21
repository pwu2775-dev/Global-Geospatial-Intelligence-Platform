"""OBIS 海洋物种出现记录服务测试。

全部合成数据 + monkeypatch，**不联网**。专项钉住：缺失字段 → None（不写 0）、
0,0 坐标保留、环境上下文哨兵字段（sst/shoredistance/bathymetry 负值）不带出、
flags 原样保留、参数与缓存、上游失败抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import obis as svc

OCC_PAYLOAD = {
    "total": 522646,
    "results": [
        {
            "id": "00000d3e-1ac8-417b-8a65-7af94c50747d",
            "scientificName": "Thunnus albacares",
            "originalScientificName": "Thunnus albacares",
            "aphiaID": 127027,
            "decimalLatitude": 0.0,       # 0 是合法坐标，必须保留
            "decimalLongitude": 0.0,
            "eventDate": "2000-07-12T12:00:00Z",
            "year": "2000",
            "basisOfRecord": "HumanObservation",
            "waterBody": "Indian",
            "locality": "North Sand Bluff",
            "country": "South Africa",
            "institutionCode": "MCM",
            "flags": ["NO_DEPTH", "ON_LAND"],
            # 环境上下文：负值是「未取值」哨兵，不得带出
            "sst": 23.58,
            "sss": 35.31,
            "bathymetry": -22,
            "shoredistance": -14,
        },
        {"id": "x", "scientificName": "Thunnus thynnus"},  # 其余缺失 → None
        "garbage",  # 非 dict 条目必须丢弃
    ],
}


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


_REAL = httpx.AsyncClient


def _install(monkeypatch, handler):
    def factory(**kw):
        return _REAL(transport=httpx.MockTransport(handler), **kw)

    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


# ── parse_occurrence ────────────────────────────────────────────────────────

def test_parse_occurrence_maps_fields_and_keeps_zero_coords():
    rec = svc.parse_occurrence(OCC_PAYLOAD["results"][0])
    assert rec["scientific_name"] == "Thunnus albacares"
    assert rec["aphia_id"] == 127027
    assert rec["lat"] == 0.0 and rec["lon"] == 0.0     # 0 保留
    assert rec["water_body"] == "Indian"
    assert rec["flags"] == ["NO_DEPTH", "ON_LAND"]     # 质量提示原样保留
    # 环境哨兵字段绝不透传
    for forbidden in ("sst", "sss", "bathymetry", "shoredistance"):
        assert forbidden not in rec


def test_parse_occurrence_missing_fields_are_none():
    rec = svc.parse_occurrence(OCC_PAYLOAD["results"][1])
    for field in ("original_scientific_name", "aphia_id", "lat", "lon",
                  "event_date", "year", "basis_of_record", "water_body",
                  "locality", "country", "institution_code", "flags"):
        assert rec[field] is None
    assert rec["scientific_name"] == "Thunnus thynnus"


def test_parse_occurrence_drops_garbage_and_none():
    assert svc.parse_occurrence("garbage") is None
    assert svc.parse_occurrence(None) is None


def test_parse_occurrence_non_numeric_coord_is_none():
    rec = svc.parse_occurrence({"id": "1", "decimalLatitude": "N/A",
                                "decimalLongitude": ""})
    assert rec["lat"] is None and rec["lon"] is None


# ── occurrence_search ───────────────────────────────────────────────────────

async def test_occurrence_search_builds_params_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        captured["path"] = request.url.path
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=OCC_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.occurrence_search(scientificname="Thunnus", limit=50)
    assert captured["path"].endswith("/occurrence")
    assert captured["params"] == {"limit": "50", "offset": "0", "scientificname": "Thunnus"}
    assert out["count"] == 522646                     # 精确总数原样
    assert len(out["results"]) == 2                   # garbage 被丢弃
    assert out["attribution"] == svc.ATTRIBUTION
    await svc.occurrence_search(scientificname="Thunnus", limit=50)
    assert calls["n"] == 1                            # 第二次命中缓存


async def test_occurrence_search_aphia_param(monkeypatch):
    captured: dict = {}

    def handle(request: httpx.Request) -> httpx.Response:
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json={"total": 3, "results": []})

    _install(monkeypatch, handle)
    out = await svc.occurrence_search(aphia_id=127027)
    assert captured["params"]["aphiaid"] == "127027"
    assert "scientificname" not in captured["params"]
    assert out["count"] == 3


async def test_occurrence_search_limit_capped(monkeypatch):
    captured: dict = {}

    def handle(request: httpx.Request) -> httpx.Response:
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json={"total": 0, "results": []})

    _install(monkeypatch, handle)
    await svc.occurrence_search(scientificname="x", limit=999)
    assert captured["params"]["limit"] == "300"


async def test_occurrence_search_empty_is_honest(monkeypatch):
    _install(monkeypatch, lambda request: httpx.Response(
        200, json={"total": 0, "results": []}))
    out = await svc.occurrence_search(scientificname="不存在的家伙")
    assert out["results"] == []
    assert out["count"] == 0


async def test_occurrence_search_requires_argument():
    with pytest.raises(ValueError):
        await svc.occurrence_search()


async def test_occurrence_search_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.occurrence_search(scientificname="Thunnus")
