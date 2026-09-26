"""台湾周边解放军活动图层(/osint/taiwan-adiz)：纯函数 + 路由级(上游全部 mock)。"""

from __future__ import annotations

import datetime as dt

import httpx
import pytest

from app.services import taiwan_adiz as svc

D = dt.date


def _feat(activity_date: str, source: str = "centerline", **over):
    props = {
        "date": "2026-09-25", "activity_date": activity_date, "bulletin_seq": 1, "item": None,
        "geometry_source": source, "area_km2": 100.0, "centroid_lon": 121.0, "centroid_lat": 24.0,
        "aircraft_sorties": 2, "adiz_violation_sorties": 1, "median_line_crossings": 0,
        "adiz_sectors": "eastern", "plan_vessels": 6, "official_ships": 5,
        "source_page": "https://air.mnd.gov.tw/x", "source_image": "https://air.mnd.gov.tw/y.jpg",
        "caveat": "schematic", "positional_uncertainty_km": 60,
    }
    props.update(over)
    geom = ({"type": "LineString", "coordinates": [[120, 24], [121, 25]]} if source == "balloon_track"
            else {"type": "Polygon", "coordinates": [[[120, 24], [121, 24], [121, 25], [120, 24]]]})
    return {"type": "Feature", "geometry": geom, "properties": props}


FC = {"type": "FeatureCollection", "metadata": {"positional_uncertainty_km": 60},
      "features": [_feat("2026-09-01"), _feat("2026-09-02", "balloon_track"), _feat("2026-09-02"), _feat("2026-09-10")]}

DAYS = {"metadata": {}, "days": [
    {"date": "2026-09-01", "publication_date": "2026-09-02", "aircraft_sorties": 10, "adiz_violation_sorties": 4,
     "median_line_crossings": 2, "adiz_sectors": "northern;eastern", "plan_vessels": 7, "official_ships": None, "has_diagram": True},
    {"date": "2026-09-02", "publication_date": "2026-09-03", "aircraft_sorties": None, "adiz_violation_sorties": None,
     "median_line_crossings": None, "adiz_sectors": None, "plan_vessels": 5, "official_ships": 1, "has_diagram": False},
    {"date": "2026-09-10", "publication_date": "2026-09-11", "aircraft_sorties": 3, "adiz_violation_sorties": 3,
     "median_line_crossings": 0, "adiz_sectors": "eastern", "plan_vessels": 6, "official_ships": 2, "has_diagram": True},
]}


def test_parse_date_accepts_iso_and_rejects_garbage():
    assert svc.parse_date("2026-09-01") == D(2026, 9, 1)
    for bad in ("", "2026/09/01", "abc", "2026-13-01", None):
        with pytest.raises(ValueError):
            svc.parse_date(bad)


def test_select_activity_filters_by_activity_date_inclusive():
    out = svc.select_activity(FC, D(2026, 9, 2), D(2026, 9, 10))
    assert [f["properties"]["activity_date"] for f in out["features"]] == ["2026-09-02", "2026-09-02", "2026-09-10"]


def test_select_activity_classifies_kind_and_slims_properties():
    out = svc.select_activity(FC, D(2026, 9, 2), D(2026, 9, 2))
    kinds = sorted(f["properties"]["kind"] for f in out["features"])
    assert kinds == ["activity", "balloon"]
    p = out["features"][0]["properties"]
    assert "source_image" not in p and "bulletin_seq" not in p     # 只留前端要用的字段
    assert p["source_page"].startswith("https://air.mnd.gov.tw")


def test_select_activity_empty_range():
    assert svc.select_activity(FC, D(2027, 1, 1), D(2027, 1, 2))["features"] == []


def test_range_totals_sums_days_once_and_counts_missing_honestly():
    t = svc.range_totals(DAYS["days"], D(2026, 9, 1), D(2026, 9, 10))
    assert t["days"] == 3
    assert t["aircraft_sorties"] == 13
    assert t["median_line_crossings"] == 2
    assert t["plan_vessels"] == 18
    assert t["official_ships"] == 3
    assert t["missing"]["aircraft_sorties"] == 1        # 9-02 通报未给出架次，不能当 0 算
    assert t["days_with_median_crossing"] == 1


def test_range_totals_empty():
    t = svc.range_totals(DAYS["days"], D(2030, 1, 1), D(2030, 1, 2))
    assert t["days"] == 0 and t["aircraft_sorties"] == 0


def test_days_list_is_compact_and_sorted():
    rows = svc.days_list(DAYS)
    assert [r["date"] for r in rows] == ["2026-09-01", "2026-09-02", "2026-09-10"]
    assert set(rows[0]) >= {"date", "aircraft_sorties", "median_line_crossings", "has_diagram"}


# ── 路由 ─────────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def reset_cache():
    svc._reset_cache()
    yield
    svc._reset_cache()


def _patch_upstream(monkeypatch, fail=False):
    calls = {"n": 0}

    async def fake(url):
        calls["n"] += 1
        if fail:
            raise httpx.ConnectError("down")
        if url.endswith("adiz.geojson"):
            return FC
        if url.endswith("days.json"):
            return DAYS
        return {"type": "FeatureCollection", "features": [], "metadata": {}}
    monkeypatch.setattr(svc, "_http_get_json", fake)
    return calls


@pytest.mark.asyncio
async def test_meta_route_returns_range_and_attribution(monkeypatch):
    from app.api.v1 import taiwan_adiz as api
    _patch_upstream(monkeypatch)
    out = await api.meta()
    assert out["min_date"] == "2026-09-01" and out["max_date"] == "2026-09-10"
    assert "Ministry of National Defense" in out["attribution"]
    assert out["caveat"] == "schematic" and out["positional_uncertainty_km"] == 60


@pytest.mark.asyncio
async def test_activity_route_defaults_to_latest_day_and_caches(monkeypatch):
    from app.api.v1 import taiwan_adiz as api
    calls = _patch_upstream(monkeypatch)
    out = await api.activity(start=None, end=None)
    assert {f["properties"]["activity_date"] for f in out["features"]} == {"2026-09-10"}
    n = calls["n"]
    await api.activity(start="2026-09-01", end="2026-09-02")
    assert calls["n"] == n                                # 6h 缓存命中，不再回源


@pytest.mark.asyncio
async def test_activity_route_validates_dates_and_span(monkeypatch):
    from app.api.v1 import taiwan_adiz as api
    _patch_upstream(monkeypatch)
    assert (await api.activity(start="bad", end="2026-09-02")).status_code == 400
    assert (await api.activity(start="2026-09-05", end="2026-09-01")).status_code == 400
    assert (await api.activity(start="2024-01-01", end="2026-09-01")).status_code == 400   # 超过最大跨度


@pytest.mark.asyncio
async def test_upstream_down_serves_stale_cache_then_502_when_cold(monkeypatch):
    from app.api.v1 import taiwan_adiz as api
    _patch_upstream(monkeypatch, fail=True)
    r = await api.meta()
    assert r.status_code == 502                           # 冷启动无缓存：明确报上游失败
    _patch_upstream(monkeypatch)
    await api.meta()                                      # 成功一次，进缓存
    svc._expire_cache()                                   # 模拟 TTL 过期
    _patch_upstream(monkeypatch, fail=True)
    out = await api.meta()
    assert out["max_date"] == "2026-09-10" and out["stale"] is True   # 过期但上游挂了：给旧数据并标 stale
