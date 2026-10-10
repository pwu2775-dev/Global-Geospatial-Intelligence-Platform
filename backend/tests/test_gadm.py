"""GADM 服务单元测试（合成 GeoJSON，不联网）。

钉住：国家子集与排序、level 校验、iso3 归一化、按 (iso3, level) 缓存、
上游 404 抛异常而非返回空 features、返回结构含「不构成官方领土主张」note。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import gadm


@pytest.fixture(autouse=True)
def _clear():
    gadm.reset_cache()
    yield
    gadm.reset_cache()


def _collection() -> dict:
    feature = {
        "type": "Feature",
        "properties": {"GID_0": "CHN", "COUNTRY": "China"},
        "geometry": {"type": "Polygon", "coordinates": []},
    }
    return {"type": "FeatureCollection", "features": [dict(feature), dict(feature)]}


def _install(monkeypatch, handler, calls=None):
    """把 gadm 模块里的 httpx.AsyncClient 换成走 MockTransport 的实例。"""
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        if calls is not None:
            calls["n"] += 1
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(gadm.httpx, "AsyncClient", factory)


# ── country_list ────────────────────────────────────────────────────────────

def test_country_list_contains_major_countries():
    rows = gadm.country_list()
    codes = {r["iso3"] for r in rows}
    assert {"CHN", "DEU", "USA", "RUS", "JPN"} <= codes
    assert all(set(r) == {"iso3", "name_zh"} for r in rows)


def test_country_list_sorted_by_name_zh():
    names = [r["name_zh"] for r in gadm.country_list()]
    assert names == sorted(names)


# ── region 校验 ─────────────────────────────────────────────────────────────

@pytest.mark.parametrize("level", [-1, 4, 9])
async def test_region_rejects_bad_level(level):
    with pytest.raises(ValueError):
        await gadm.region("CHN", level)


async def test_region_rejects_blank_iso3():
    with pytest.raises(ValueError):
        await gadm.region("   ", 0)


# ── region 正常路径 ─────────────────────────────────────────────────────────

async def test_region_uppercases_iso3_and_returns_geojson(monkeypatch):
    seen: dict = {}

    def handler(request):
        seen["url"] = str(request.url)
        return httpx.Response(200, json=_collection(), request=request)

    _install(monkeypatch, handler)
    out = await gadm.region("chn", 0)

    assert "gadm41_CHN_0.json" in seen["url"]
    assert out["iso3"] == "CHN"
    assert out["level"] == 0
    assert out["type"] == "FeatureCollection"
    assert out["features"] == _collection()["features"]
    assert out["count"] == 2
    assert out["attribution"] == gadm.ATTRIBUTION
    assert "领土主张" in out["note"]


async def test_region_caches_by_iso3_and_level(monkeypatch):
    calls = {"n": 0}

    def handler(request):
        return httpx.Response(200, json=_collection(), request=request)

    _install(monkeypatch, handler, calls)
    await gadm.region("CHN", 0)
    await gadm.region("CHN", 0)          # 命中缓存
    assert calls["n"] == 1
    await gadm.region("CHN", 1)          # 不同 level → 重新请求
    assert calls["n"] == 2
    await gadm.region("USA", 0)          # 不同国家 → 重新请求
    assert calls["n"] == 3


# ── region 失败路径 ─────────────────────────────────────────────────────────

async def test_region_404_raises_not_empty_features(monkeypatch):
    def handler(request):
        return httpx.Response(404, request=request)

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await gadm.region("VAT", 3)


async def test_region_network_error_raises_runtime_error(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await gadm.region("CHN", 0)
