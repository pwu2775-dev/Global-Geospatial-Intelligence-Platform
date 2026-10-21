"""WoRMS（世界海洋物种名录）服务测试。

全部合成数据 + monkeypatch，**不联网**。专项钉住：isExtinct=null 保留 None、
0/1 环境位照常保留、404 → record=None（无记录≠故障）、like 模糊匹配如实返回、
零匹配是正常空、缓存与上游失败抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import worms as svc

WORMS_RECORD = {
    "AphiaID": 126065,
    "url": "https://www.marinespecies.org/aphia.php?p=taxdetails&id=126065",
    "scientificname": "Thunnus",
    "authority": "South, 1845",
    "status": "accepted",
    "unacceptreason": None,
    "rank": "Genus",
    "valid_AphiaID": 126065,
    "valid_name": "Thunnus",
    "valid_authority": "South, 1845",
    "kingdom": "Animalia",
    "phylum": "Chordata",
    "class": "Teleostei",
    "order": "Scombriformes",
    "family": "Scombridae",
    "genus": "Thunnus",
    "isMarine": 1,
    "isBrackish": 1,
    "isFreshwater": 0,      # 0 是合法值，必须保留
    "isTerrestrial": 0,
    "isExtinct": None,      # null 不是 0
    "match_type": "like",
    "modified": "2014-11-21T13:09:37.943Z",
    "citation": "Froese & Pauly (2026) FishBase…",
}

UNACCEPTED_RECORD = {
    **WORMS_RECORD,
    "AphiaID": 999000,
    "scientificname": "Old Name",
    "status": "unaccepted",
    "unacceptreason": "junior homonym",
    "valid_AphiaID": 126065,
    "valid_name": "Thunnus",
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


# ── parse_record ────────────────────────────────────────────────────────────

def test_parse_record_maps_fields():
    rec = svc.parse_record(WORMS_RECORD)
    assert rec["aphia_id"] == 126065
    assert rec["scientific_name"] == "Thunnus"
    assert rec["status"] == "accepted"
    assert rec["rank"] == "Genus"
    assert rec["valid_name"] == "Thunnus"
    assert rec["is_marine"] == 1
    assert rec["is_freshwater"] == 0        # 0 保留
    assert rec["is_extinct"] is None        # null 不是 0
    assert rec["match_type"] == "like"
    assert "citation" not in rec            # 过长的引用不带出


def test_parse_record_unaccepted_keeps_reason_and_valid_name():
    rec = svc.parse_record(UNACCEPTED_RECORD)
    assert rec["status"] == "unaccepted"
    assert rec["unaccept_reason"] == "junior homonym"
    assert rec["valid_name"] == "Thunnus"   # 现行有效学名原样给出


def test_parse_record_garbage_is_none():
    assert svc.parse_record("garbage") is None
    assert svc.parse_record(None) is None


# ── aphia（按 ID）────────────────────────────────────────────────────────────

async def test_aphia_by_id_and_cache(monkeypatch):
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        assert request.url.path.endswith("/AphiaRecordByAphiaID/126065")
        return httpx.Response(200, json=WORMS_RECORD)

    _install(monkeypatch, handle)
    out = await svc.aphia(126065)
    assert out["record"]["aphia_id"] == 126065
    assert out["attribution"] == svc.ATTRIBUTION
    await svc.aphia(126065)
    assert calls["n"] == 1


async def test_aphia_404_means_no_record_not_failure(monkeypatch):
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(404)

    _install(monkeypatch, handle)
    out = await svc.aphia(99999999)
    assert out["record"] is None            # 无该记录 ≠ 数据源故障
    assert out["aphia_id"] == 99999999
    await svc.aphia(99999999)
    assert calls["n"] == 1                  # 空结果同样缓存


async def test_aphia_failure_raises(monkeypatch):
    _install(monkeypatch, lambda request: httpx.Response(500))
    with pytest.raises((httpx.HTTPError, RuntimeError, OSError)):
        await svc.aphia(126065)


async def test_aphia_requires_int():
    with pytest.raises(ValueError):
        await svc.aphia("abc")  # type: ignore[arg-type]


# ── match（按名）─────────────────────────────────────────────────────────────

async def test_match_builds_params_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        captured["path"] = request.url.path
        captured["params"] = dict(request.url.params)
        return httpx.Response(200, json=[WORMS_RECORD, UNACCEPTED_RECORD])

    _install(monkeypatch, handle)
    out = await svc.match("Thunnus")
    assert "/AphiaRecordsByName/Thunnus" in captured["path"]
    assert captured["params"]["marine_only"] == "true"
    assert out["count"] == 2
    assert out["name"] == "Thunnus"
    assert out["records"][0]["status"] == "accepted"
    await svc.match("Thunnus")
    assert calls["n"] == 1


async def test_match_no_result_is_honest_empty(monkeypatch):
    _install(monkeypatch, lambda request: httpx.Response(200, json=[]))
    out = await svc.match("不存在的学名xyz")
    assert out["count"] == 0 and out["records"] == []


async def test_match_requires_name():
    with pytest.raises(ValueError):
        await svc.match("   ")


async def test_match_records_capped_at_five(monkeypatch):
    payload = [WORMS_RECORD] * 9
    _install(monkeypatch, lambda request: httpx.Response(200, json=payload))
    out = await svc.match("Widely distributed")
    assert out["count"] == 9
    assert len(out["records"]) == 5
