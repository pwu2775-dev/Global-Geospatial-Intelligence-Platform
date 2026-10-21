"""iNaturalist 公民科学观测服务测试。

全部合成数据 + monkeypatch，**不联网**。专项钉住：quality_grade 原样带回（不冒充
权威）、坐标模糊化标记（obscured/geoprivacy/taxon_geoprivacy）、缺许可 → None、
location "lat,lon" 字符串解析、0 坐标保留、参数与缓存、上游失败抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import inaturalist as svc

INAT_PAYLOAD = {
    "total_results": 9784,
    "page": 1,
    "per_page": 50,
    "results": [
        {
            "id": 254316609,
            "quality_grade": "research",
            "observed_on": "2026-10-12",
            "location": "27.3704639339,76.542946861",
            "obscured": False,
            "geoprivacy": "",
            "taxon_geoprivacy": "obscured",   # 受威胁物种坐标公开版已模糊
            "taxon": {
                "id": 130793,
                "name": "Panthera tigris tigris",
                "rank": "subspecies",
                "preferred_common_name": "Bengal Tiger",
            },
            "identifications_count": 2,
            "license_code": "cc-by-nc",
            "captive": False,
            "place_guess": "Keoladeo",
            "user": {"login": "varundixit2405"},
            "photos": [{
                "url": "https://inaturalist-open-data.s3.amazonaws.com/photos/753803/square.jpeg",
                "license_code": "cc-by-nc",
                "attribution": "(c) Vrushank Dixit, some rights reserved (CC BY-NC)",
            }],
        },
        {   # 缺失俱全：未鉴定的 casual，无坐标，未选许可
            "id": 1,
            "quality_grade": "casual",
            "obscured": True,
        },
        "garbage",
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


# ── parse_observation ───────────────────────────────────────────────────────

def test_parse_observation_maps_fields():
    rec = svc.parse_observation(INAT_PAYLOAD["results"][0])
    assert rec["quality_grade"] == "research"        # 分级原样带回
    assert rec["lat"] == 27.3704639339 and rec["lon"] == 76.542946861
    assert rec["taxon_id"] == 130793
    assert rec["scientific_name"] == "Panthera tigris tigris"
    assert rec["common_name"] == "Bengal Tiger"
    assert rec["geoprivacy"] is None                 # 空串 → None
    assert rec["taxon_geoprivacy"] == "obscured"     # 模糊化标记原样
    assert rec["license_code"] == "cc-by-nc"
    assert rec["photo_url"].endswith("square.jpeg")
    assert rec["photo_attribution"].startswith("(c)")
    assert rec["user_login"] == "varundixit2405"
    assert rec["captive"] is False


def test_parse_observation_missing_fields_are_none():
    rec = svc.parse_observation(INAT_PAYLOAD["results"][1])
    for field in ("observed_on", "lat", "lon", "geoprivacy", "taxon_geoprivacy",
                  "taxon_id", "scientific_name", "common_name", "taxon_rank",
                  "identifications_count", "license_code", "place_guess",
                  "user_login", "photo_url", "photo_license", "photo_attribution"):
        assert rec[field] is None
    assert rec["obscured"] is True
    assert rec["captive"] is False
    assert rec["quality_grade"] == "casual"


def test_parse_observation_garbage_and_bad_location():
    assert svc.parse_observation("garbage") is None
    assert svc.parse_observation(None) is None
    rec = svc.parse_observation({"id": 1, "location": "not-a-pair"})
    assert rec["lat"] is None and rec["lon"] is None
    rec = svc.parse_observation({"id": 2, "location": "0,0"})   # 0 合法保留
    assert rec["lat"] == 0.0 and rec["lon"] == 0.0


# ── observations ────────────────────────────────────────────────────────────

async def test_observations_builds_params_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        captured["path"] = request.url.path
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=INAT_PAYLOAD)

    _install(monkeypatch, handle)
    out = await svc.observations(taxon_name="Panthera tigris")
    assert captured["path"].endswith("/observations")
    assert captured["params"]["taxon_name"] == "Panthera tigris"
    assert captured["params"]["per_page"] == "50" and captured["params"]["page"] == "1"
    assert "quality_grade" not in captured["params"]  # any=不过滤，不发参
    assert out["count"] == 9784
    assert len(out["results"]) == 2
    assert out["attribution"] == svc.ATTRIBUTION
    await svc.observations(taxon_name="Panthera tigris")
    assert calls["n"] == 1


async def test_observations_quality_grade_filter_passes_param(monkeypatch):
    captured: dict = {}

    def handle(request: httpx.Request) -> httpx.Response:
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json={"total_results": 0, "results": []})

    _install(monkeypatch, handle)
    out = await svc.observations(taxon_name="Panthera tigris", quality_grade="research")
    assert captured["params"]["quality_grade"] == "research"
    assert out["count"] == 0 and out["results"] == []   # 0 是合法值


async def test_observations_geo_params(monkeypatch):
    captured: dict = {}

    def handle(request: httpx.Request) -> httpx.Response:
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json={"total_results": 0, "results": []})

    _install(monkeypatch, handle)
    await svc.observations(lat=-30.0, lon=30.0, radius_km=50)
    assert captured["params"]["lat"] == "-30.0"
    assert captured["params"]["lng"] == "30.0"
    assert captured["params"]["radius"] == "50.0"


async def test_observations_rejects_bad_grade():
    with pytest.raises(ValueError):
        await svc.observations(taxon_name="x", quality_grade="featured")


async def test_observations_requires_argument():
    with pytest.raises(ValueError):
        await svc.observations()


async def test_observations_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.observations(taxon_name="Panthera tigris")
