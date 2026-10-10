"""WorldPop 服务单元测试（合成目录 payload，不联网）。

钉住：parse_catalog 字段映射与 files[0] 取 file_url、缺失取 None；
catalog 按 (iso3, subtype) 缓存且 iso3 归一化；上游失败抛异常、空 data 返回空
datasets（两者区分）；subtypes 缓存。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import worldpop as wp


@pytest.fixture(autouse=True)
def _clear():
    wp.reset_cache()
    yield
    wp.reset_cache()


def _dataset(**over) -> dict:
    base = {
        "title": "The spatial distribution of population in 2020, China",
        "desc": "Estimated total number of people per grid-cell.",
        "popyear": "2020",
        "doi": "10.5258/SOTON/WP00645",
        "citation": "WorldPop (2020).",
        "files": ["https://data.worldpop.org/GIS/.../chn_ppp_2020.tif"],
        "license": "https://hub.worldpop.org/data/licence.txt",
        "data_format": "Geotiff",
        "country": "China",
        "iso3": "CHN",
    }
    base.update(over)
    return base


def _install(monkeypatch, handler, calls=None):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        if calls is not None:
            calls["n"] += 1
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(wp.httpx, "AsyncClient", factory)


# ── parse_catalog ───────────────────────────────────────────────────────────

def test_parse_catalog_maps_fields_and_takes_first_file():
    out = wp.parse_catalog({"data": [_dataset()]})
    assert len(out) == 1
    row = out[0]
    assert set(row) == {
        "title", "desc", "popyear", "doi", "citation", "file_url",
        "license", "data_format", "country", "iso3",
    }
    assert row["title"] == "The spatial distribution of population in 2020, China"
    assert row["popyear"] == "2020"
    assert row["doi"] == "10.5258/SOTON/WP00645"
    assert row["file_url"] == "https://data.worldpop.org/GIS/.../chn_ppp_2020.tif"
    assert row["iso3"] == "CHN"


def test_parse_catalog_missing_files_and_license_are_none():
    out = wp.parse_catalog({"data": [_dataset(files=[], license=None)]})
    assert out[0]["file_url"] is None
    assert out[0]["license"] is None


def test_parse_catalog_rejects_payload_without_data():
    with pytest.raises(ValueError):
        wp.parse_catalog({"foo": 1})


# ── catalog ─────────────────────────────────────────────────────────────────

async def test_catalog_queries_iso3_and_caches(monkeypatch):
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json={"data": [_dataset()]}, request=request)

    _install(monkeypatch, handler, calls)
    a = await wp.catalog("chn")
    b = await wp.catalog("CHN")          # iso3 归一化 → 命中同一缓存
    assert calls["n"] == 1
    assert seen["params"]["iso3"] == "CHN"
    assert a["iso3"] == "CHN"
    assert a["subtype"] == "wpgp"
    assert a["count"] == 1
    assert a["datasets"][0]["file_url"].endswith(".tif")
    assert a["attribution"] == wp.ATTRIBUTION
    assert "不提供按经纬度取人口值" in a["note"]
    assert b["subtype"] == a["subtype"]


async def test_catalog_empty_data_returns_empty_datasets(monkeypatch):
    def handler(request):
        return httpx.Response(200, json={"data": []}, request=request)

    _install(monkeypatch, handler)
    out = await wp.catalog("VAT")
    assert out["datasets"] == []
    assert out["count"] == 0


async def test_catalog_upstream_failure_raises(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await wp.catalog("CHN")


# ── subtypes ────────────────────────────────────────────────────────────────

async def test_subtypes_caches(monkeypatch):
    calls = {"n": 0}

    def handler(request):
        return httpx.Response(
            200,
            json={"data": [{"name": "Population Counts", "alias": "wpgp"}]},
            request=request,
        )

    _install(monkeypatch, handler, calls)
    first = await wp.subtypes()
    second = await wp.subtypes()
    assert calls["n"] == 1
    assert first == [{"name": "Population Counts", "alias": "wpgp"}]
    assert second == first


async def test_subtypes_upstream_failure_raises(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await wp.subtypes()
