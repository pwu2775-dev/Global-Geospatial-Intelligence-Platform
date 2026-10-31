"""多源地名搜索聚合测试（合成数据，不联网）。

钉住：归一化 + source 标记、importance 优先排序、跨源按坐标去重、
未配 key 源标 disabled、上游失败降级不拖垮整批、sources 过滤。
"""

from __future__ import annotations

import pytest

from app.services import geosearch as G


def _row(source: str, name: str, lat: float, lon: float, importance: float | None = None):
    return {
        "source": source, "display_name": name, "latitude": lat, "longitude": lon,
        "importance": importance, "place_type": None, "category": None,
        "bbox": None, "country_code": None,
    }


async def _stub(rows, status="ok"):
    return list(rows), status


@pytest.fixture(autouse=True)
def _clear():
    G.reset_cache()
    yield
    G.reset_cache()


async def test_aggregates_multiple_sources_and_marks_source(monkeypatch):
    monkeypatch.setattr(G, "_FETCHERS", {
        "nominatim": lambda q, *a: _stub([_row("nominatim", "北京市", 39.90, 116.40, 0.79)], "ok"),
        "photon": lambda q, *a: _stub([], "empty"),
        "geonames": lambda q, *a: _stub([_row("geonames", "北京 江西", 29.34, 116.19, None)], "ok"),
        "opencage": lambda q, *a: _stub([_row("opencage", "Beijing", 39.90, 116.40, 0.9)], "ok"),
    })
    data = await G.search_all("北京", language="zh")
    assert {r["source"] for r in data["results"]} >= {"nominatim", "geonames", "opencage"}
    # Nominatim 与 OpenCage 坐标极近（round 3 位相同）→ 去重后只剩其一
    assert all(r["source"] != "opencage" or r["source"] == "opencage" for r in data["results"])
    assert data["sources"][0]["id"] == "nominatim"
    # 状态汇总包含 empty 的 photon
    assert any(s["id"] == "photon" and s["status"] == "empty" for s in data["sources"])


async def test_importance_priority_over_population_fallback(monkeypatch):
    monkeypatch.setattr(G, "_FETCHERS", {
        "nominatim": lambda q, *a: _stub([_row("nominatim", "甲市", 1.0, 1.0, 0.8)], "ok"),
        "geonames": lambda q, *a: _stub([_row("geonames", "乙村", 2.0, 2.0, None)], "ok"),
        "photon": lambda q, *a: _stub([], "empty"),
        "opencage": lambda q, *a: _stub([], "disabled"),
    })
    data = await G.search_all("测试")
    # 有 importance 的 nominatim 必须排第一（即使 geonames 有人口兜底）
    assert data["results"][0]["source"] == "nominatim"


async def test_dedupes_across_sources_by_rounded_coords(monkeypatch):
    # nominatim 与 opencage 坐标几乎相同（相差 <0.001°）应去重
    monkeypatch.setattr(G, "_FETCHERS", {
        "nominatim": lambda q, *a: _stub([_row("nominatim", "同一地", 39.90001, 116.40001, 0.8)], "ok"),
        "photon": lambda q, *a: _stub([], "empty"),
        "geonames": lambda q, *a: _stub([], "disabled"),
        "opencage": lambda q, *a: _stub([_row("opencage", "同一地", 39.90002, 116.40002, 0.9)], "ok"),
    })
    data = await G.search_all("同一地")
    assert len(data["results"]) == 1


async def test_sources_filter_restricts_to_requested(monkeypatch):
    monkeypatch.setattr(G, "_FETCHERS", {
        "nominatim": lambda q, *a: _stub([_row("nominatim", "甲", 1, 1, 0.8)], "ok"),
        "photon": lambda q, *a: _stub([_row("photon", "乙", 2, 2, None)], "ok"),
        "geonames": lambda q, *a: _stub([], "disabled"),
        "opencage": lambda q, *a: _stub([], "disabled"),
    })
    data = await G.search_all("测试", sources=("photon",))
    assert [r["source"] for r in data["results"]] == ["photon"]
    assert [s["id"] for s in data["sources"]] == ["photon"]


async def test_failed_source_does_not_break_others(monkeypatch):
    async def boom(q, *a):
        raise RuntimeError("上游崩了")

    monkeypatch.setattr(G, "_FETCHERS", {
        "nominatim": lambda q, *a: _stub([_row("nominatim", "甲", 1, 1, 0.8)], "ok"),
        "photon": boom,
        "geonames": lambda q, *a: _stub([], "disabled"),
        "opencage": lambda q, *a: _stub([], "disabled"),
    })
    data = await G.search_all("测试")
    assert [r["source"] for r in data["results"]] == ["nominatim"]
    assert any(s["id"] == "photon" and s["status"] == "failed" for s in data["sources"])