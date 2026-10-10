"""GBIF 生物多样性服务测试。

全部合成数据 + monkeypatch，**不联网**。专项钉住：缺失字段 → None（不写 0）、
count=-1 原样返回、limit 收敛到 300、radius 转 geometry WKT、缓存与失败抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import gbif as svc

OCC_PAYLOAD = {
    "offset": 0,
    "limit": 2,
    "endOfRecords": False,
    "count": -1,  # GBIF 对超大数据集不做精确计数
    "results": [
        {
            "key": 1,
            "scientificName": "Canis lupus",
            "taxonRank": "SPECIES",
            "kingdom": "Animalia",
            "phylum": "Chordata",
            "class": "Mammalia",
            "order": "Carnivora",
            "family": "Canidae",
            "genus": "Canis",
            "decimalLatitude": 0.0,        # 0 是合法坐标，必须保留
            "decimalLongitude": 0.0,
            "country": "CN",
            "eventDate": "2020-01-01",
            "basisOfRecord": "HUMAN_OBSERVATION",
            "occurrenceStatus": "PRESENT",
            "taxonKey": 244,
        },
        {"key": 2, "scientificName": "Panthera tigris", "taxonRank": "SPECIES"},  # 其余缺失 → None
        "garbage",  # 非 dict 条目必须丢弃
    ],
}

MATCH_FULL = {
    "usageKey": 5219173,
    "scientificName": "Canis lupus Linnaeus, 1758",
    "canonicalName": "Canis lupus",
    "rank": "SPECIES",
    "status": "ACCEPTED",
    "confidence": 99,
    "matchType": "EXACT",
    "kingdom": "Animalia",
    "phylum": "Chordata",
    "class": "Mammalia",
    "order": "Carnivora",
    "family": "Canidae",
    "genus": "Canis",
    "species": "Canis lupus",
}

MATCH_NONE = {"confidence": 100, "matchType": "NONE", "synonym": False}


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


def _search_handler(captured: dict, payload: dict = OCC_PAYLOAD):
    def handle(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=payload)

    return handle


# ── parse_search ────────────────────────────────────────────────────────────

def test_parse_search_maps_fields_and_keeps_zero_coords():
    out = svc.parse_search(OCC_PAYLOAD)
    assert out["count"] == -1                      # 不硬改成 0
    assert out["endOfRecords"] is False
    assert out["offset"] == 0 and out["limit"] == 2
    assert len(out["results"]) == 2                # 非 dict 条目被丢弃
    first = out["results"][0]
    assert first["rank"] == "SPECIES"              # taxonRank → rank
    assert first["lat"] == 0.0 and first["lon"] == 0.0   # 0 保留
    assert first["country"] == "CN"
    assert first["eventDate"] == "2020-01-01"
    assert "taxonKey" not in first                 # 清洗后不带 taxonKey


def test_parse_search_missing_fields_are_none():
    rec = svc.parse_search(OCC_PAYLOAD)["results"][1]
    for field in ("kingdom", "phylum", "class", "order", "family", "genus",
                  "lat", "lon", "country", "eventDate", "basisOfRecord", "occurrenceStatus"):
        assert rec[field] is None
    assert rec["scientificName"] == "Panthera tigris"


def test_parse_search_empty_payload():
    out = svc.parse_search({})
    assert out["results"] == []
    assert out["count"] is None


def test_parse_search_non_numeric_coord_is_none():
    out = svc.parse_search({"results": [{"key": 1, "decimalLatitude": "N/A",
                                         "decimalLongitude": ""}]})
    assert out["results"][0]["lat"] is None
    assert out["results"][0]["lon"] is None


# ── parse_species_match ─────────────────────────────────────────────────────

def test_parse_species_match_full():
    out = svc.parse_species_match(MATCH_FULL)
    assert out["name"] == "Canis lupus Linnaeus, 1758"
    assert out["taxonKey"] == 5219173              # usageKey → taxonKey
    assert out["confidence"] == 99
    assert out["matchType"] == "EXACT"
    assert out["kingdom"] == "Animalia"
    assert out["species"] == "Canis lupus"


def test_parse_species_match_none():
    out = svc.parse_species_match(MATCH_NONE)
    assert out["matchType"] == "NONE"
    assert out["taxonKey"] is None
    assert out["rank"] is None
    assert out["kingdom"] is None


# ── search ──────────────────────────────────────────────────────────────────

async def test_search_builds_params_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        return _search_handler(captured)(request)

    _install(monkeypatch, handle)
    out = await svc.search(q="wolf", taxon_key=244, country="CN", limit=2)
    assert captured["params"]["q"] == "wolf"
    assert captured["params"]["taxonKey"] == "244"
    assert captured["params"]["country"] == "CN"
    assert captured["params"]["hasCoordinate"] == "true"
    assert out["count"] == -1
    assert out["attribution"] == svc.ATTRIBUTION
    assert "偏差" in out["note"]
    # 第二次同样参数 → 命中缓存
    await svc.search(q="wolf", taxon_key=244, country="CN", limit=2)
    assert calls["n"] == 1


async def test_search_limit_capped_to_300(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    out = await svc.search(limit=5000)
    assert captured["params"]["limit"] == "300"
    assert out["limit"] == 300


async def test_search_point_uses_decimal_lat_lon(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    await svc.search(lat=38.9, lon=-77.0, has_coordinate=True)
    assert captured["params"]["decimalLatitude"] == "38.9"
    assert captured["params"]["decimalLongitude"] == "-77.0"
    assert "geometry" not in captured["params"]


async def test_search_radius_uses_geometry_wkt(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    await svc.search(lat=38.9, lon=-77.0, radius_km=10)
    assert captured["params"]["geometry"].startswith("POLYGON((")
    assert "decimalLatitude" not in captured["params"]


async def test_search_radius_without_point_raises():
    with pytest.raises(ValueError):
        await svc.search(radius_km=10)


async def test_search_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.search(q="wolf")


async def test_search_no_coordinate_omits_flag(monkeypatch):
    captured: dict = {}
    _install(monkeypatch, _search_handler(captured))
    await svc.search(q="wolf", has_coordinate=False)
    assert "hasCoordinate" not in captured["params"]


# ── species_match ───────────────────────────────────────────────────────────

async def test_species_match_and_cache(monkeypatch):
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        assert dict(request.url.params)["name"] == "Canis lupus"
        return httpx.Response(200, json=MATCH_FULL)

    _install(monkeypatch, handle)
    out = await svc.species_match("Canis lupus")
    assert out["query"] == "Canis lupus"
    assert out["taxonKey"] == 5219173
    await svc.species_match("Canis lupus")
    assert calls["n"] == 1


async def test_species_match_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.species_match("Canis lupus")
