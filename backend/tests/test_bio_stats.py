"""生物概览统计服务测试（合成数据，不联网）。

钉住：count 聚合正确、单个源失败降级 None（不写 0）、非数值 count 归一 None、
类群分布降序、缓存、类群失败不拖垮 KPI。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import bio_stats as svc


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


def _route_handler(routes: dict[str, dict]):
    def handle(request: httpx.Request) -> httpx.Response:
        url = str(request.url)  # 含 host + path，便于按完整 URL 匹配
        # 最长 key 优先，避免 "observations" 抢掉 "observations/species_counts"
        for key, payload in sorted(routes.items(), key=lambda kv: -len(kv[0])):
            if key in url:
                return httpx.Response(200, json=payload, request=request)
        raise AssertionError(f"未预期请求 {url}")
    return handle


def _install(monkeypatch, handler):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    def factory(*args, **kwargs):
        return real(*args, transport=transport, **kwargs)
    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


async def test_stats_aggregates_counts_and_taxa(monkeypatch):
    routes = {
        "occurrence/search": {"count": 3981794010},
        "dataset/search": {"count": 124870},
        "obis.org/v3/occurrence": {"total": 229119254},
        "observations": {"total_results": 395510246},
        "species_counts": {"total_results": 601540},
        "/taxa": {"total_results": 13, "results": [
            {"name": "Animalia", "observations_count": 202631935},
            {"name": "Plantae", "observations_count": 161458266},
            {"name": "Insecta", "observations_count": 99641073},
        ]},
    }
    _install(monkeypatch, _route_handler(routes))

    out = await svc.stats()
    c = out["counts"]
    assert c["gbif_occurrences"]["value"] == 3981794010
    assert c["gbif_datasets"]["value"] == 124870
    assert c["obis_occurrences"]["value"] == 229119254
    assert c["inat_observations"]["value"] == 395510246
    assert c["inat_species"]["value"] == 601540
    # 类群降序
    assert [t["name"] for t in out["taxa"]] == ["Animalia", "Plantae", "Insecta"]
    assert "非物种总数" in out["note"] or "采样" in out["note"]


async def test_single_source_failure_degrades_to_none_not_zero(monkeypatch):
    # occurrence/search 失败 → gbif_occurrences 为 None，其余正常
    def handle(request):
        path = request.url.path
        if "occurrence/search" in path:
            raise httpx.ConnectError("down")
        if "dataset/search" in path:
            return httpx.Response(200, json={"count": 100}, request=request)
        if "obis" in request.url.host or "/v3/occurrence" in path:
            return httpx.Response(200, json={"total": 200}, request=request)
        if "species_counts" in path:
            return httpx.Response(200, json={"total_results": 300}, request=request)
        if "observations" in path:
            return httpx.Response(200, json={"total_results": 400}, request=request)
        if "/taxa" in path:
            return httpx.Response(200, json={"results": []}, request=request)
        raise AssertionError(f"未预期 {request.url}")

    _install(monkeypatch, handle)
    out = await svc.stats()
    assert out["counts"]["gbif_occurrences"]["value"] is None
    assert out["counts"]["gbif_occurrences"]["status"] == "failed"
    assert out["counts"]["gbif_datasets"]["value"] == 100  # 其它不受影响


async def test_non_numeric_count_is_none(monkeypatch):
    # count 为字符串/None → 归一 None
    routes = {
        "occurrence/search": {"count": "not-a-number"},
        "dataset/search": {"count": None},
        "obis.org/v3/occurrence": {"total": 5},
        "observations": {"total_results": 6},
        "species_counts": {"total_results": 7},
        "/taxa": {"results": []},
    }
    _install(monkeypatch, _route_handler(routes))
    out = await svc.stats()
    assert out["counts"]["gbif_occurrences"]["value"] is None
    assert out["counts"]["gbif_datasets"]["value"] is None


async def test_stats_caches(monkeypatch):
    calls = {"n": 0}
    routes = {
        "occurrence/search": {"count": 1},
        "dataset/search": {"count": 2},
        "obis.org/v3/occurrence": {"total": 3},
        "observations": {"total_results": 4},
        "species_counts": {"total_results": 5},
        "/taxa": {"results": [{"name": "A", "observations_count": 9}]},
    }
    inner = _route_handler(routes)
    def handle(request):
        calls["n"] += 1
        return inner(request)
    _install(monkeypatch, handle)

    await svc.stats()
    first = calls["n"]
    await svc.stats()
    assert calls["n"] == first  # 二次命中缓存，不再请求


async def test_taxa_failure_keeps_kpi(monkeypatch):
    # taxa 接口失败 → taxa=None，但 KPI 全部正常返回
    def handle(request):
        path = request.url.path
        if "occurrence/search" in path:
            return httpx.Response(200, json={"count": 1}, request=request)
        if "dataset/search" in path:
            return httpx.Response(200, json={"count": 2}, request=request)
        if "obis" in request.url.host:
            return httpx.Response(200, json={"total": 3}, request=request)
        if "species_counts" in path:
            return httpx.Response(200, json={"total_results": 5}, request=request)
        if "observations" in path:
            return httpx.Response(200, json={"total_results": 4}, request=request)
        if "/taxa" in path:
            raise httpx.ConnectError("taxa down")
        raise AssertionError(f"未预期 {request.url}")

    _install(monkeypatch, handle)
    out = await svc.stats()
    assert out["taxa"] is None
    assert out["counts"]["gbif_occurrences"]["value"] == 1