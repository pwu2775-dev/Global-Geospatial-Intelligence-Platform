"""点位历史气象参考图测试（上游网络全部 mock，离线）。

覆盖：日期对齐、15 年默认范围计算、extra_years 超过 4 个报 422、
单个上游失败时其余指标仍正常返回、per-point 缓存命中不重复请求上游。
"""

from __future__ import annotations

from datetime import date, timedelta

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import weather_history as api
from app.services import weather_history as svc
from app.services.climate import is_leap, slot_of

LAT, LON = 39.9, 116.4


@pytest.fixture(autouse=True)
def clear_cache():
    svc._baseline_cache.clear()
    svc._current_cache.clear()
    svc._extra_cache.clear()
    yield
    svc._baseline_cache.clear()
    svc._current_cache.clear()
    svc._extra_cache.clear()


# ── 纯函数：日期对齐 / 默认年份范围 ──────────────────────────────────────


def test_slot_alignment_matches_climate_convention():
    # 2 月 29 日在闰年固定占槽位 59，与 climate.slot_of 完全一致
    assert slot_of(2, 29) == 59
    assert slot_of(1, 1) == 0
    assert slot_of(12, 31) == 365


def test_daily_json_to_years_leap_year_has_feb29_slot():
    payload = {"daily": {
        "time": ["2024-02-28", "2024-02-29", "2024-03-01"],
        "temperature_2m_max": [10.0, 11.0, 12.0],
    }}
    out = svc._daily_json_to_years(payload, "temperature_2m_max")
    assert out[2024][58] == 10.0  # 2 月 28 日
    assert out[2024][59] == 11.0  # 2 月 29 日
    assert out[2024][60] == 12.0  # 3 月 1 日


def test_daily_json_to_years_non_leap_year_feb29_slot_stays_none():
    payload = {"daily": {
        "time": ["2023-02-28", "2023-03-01"],
        "temperature_2m_max": [9.0, 13.0],
    }}
    out = svc._daily_json_to_years(payload, "temperature_2m_max")
    assert not is_leap(2023)
    assert out[2023][58] == 9.0
    assert out[2023][59] is None  # 平年 2 月 29 日槽位补 None
    assert out[2023][60] == 13.0


def test_daily_json_to_years_splits_multiple_years_in_one_response():
    payload = {"daily": {
        "time": ["2022-12-31", "2023-01-01"],
        "precipitation_sum": [1.0, 2.0],
    }}
    out = svc._daily_json_to_years(payload, "precipitation_sum")
    assert set(out.keys()) == {2022, 2023}
    assert out[2022][365] == 1.0  # 2022 年 12 月 31 日（slot_of 按闰年口径固定映射到 365）
    assert out[2023][0] == 2.0  # 2023 年 1 月 1 日


def test_daily_json_to_years_missing_field_is_empty():
    payload = {"daily": {"time": ["2023-01-01"]}}  # 无该字段
    out = svc._daily_json_to_years(payload, "wind_speed_10m_max")
    assert out == {}


def test_default_year_range_is_last_15_complete_years():
    start, end = svc.default_year_range(2026)
    assert (start, end) == (2011, 2025)
    assert end - start + 1 == 15


# ── 上游 mock 基础设施 ────────────────────────────────────────────────


def _daily_response(start: str, end: str, field_value: float = 5.0) -> dict:
    d0, d1 = date.fromisoformat(start), date.fromisoformat(end)
    n = (d1 - d0).days + 1
    times = [(d0 + timedelta(days=i)).isoformat() for i in range(n)]
    return {"daily": {
        "time": times,
        "temperature_2m_max": [field_value] * n,
        "temperature_2m_min": [field_value - 5] * n,
        "precipitation_sum": [1.0] * n,
        "relative_humidity_2m_mean": [55.0] * n,
        "wind_speed_10m_max": [12.0] * n,
    }}


class FakeUpstream:
    def __init__(self, fail: set[str] | None = None):
        self.calls: list[str] = []
        self.fail = fail or set()

    async def get(self, url, params=None):
        self.calls.append(url)
        params = params or {}
        if "archive-api" in url:
            if "archive" in self.fail:
                raise httpx.ConnectError("archive down")
            start, end = params["start_date"], params["end_date"]
            return httpx.Response(200, json=_daily_response(start, end), request=httpx.Request("GET", url))
        if "api.open-meteo.com/v1/forecast" in url:
            if "forecast" in self.fail:
                raise httpx.ConnectError("forecast down")
            today = date.today()
            end = (today + timedelta(days=15)).isoformat()
            return httpx.Response(
                200, json=_daily_response(today.isoformat(), end, field_value=8.0),
                request=httpx.Request("GET", url),
            )
        raise AssertionError(f"未预期的 GET {url}")


_ORIG_ASYNC_GET = httpx.AsyncClient.get


def _install(monkeypatch, up: FakeUpstream):
    async def fget(self, url, params=None, **kw):
        u = str(url)
        if "archive-api" in u or "open-meteo.com/v1/forecast" in u:
            return await up.get(u, params)
        # 非上游气象请求（例如测试用的 ASGI 内部客户端自身请求）放行，避免全局
        # monkeypatch httpx.AsyncClient.get 连带拦截了 httpx.AsyncClient(transport=ASGITransport)
        # 这个测试客户端本身对 /api/v1/... 的调用。
        return await _ORIG_ASYNC_GET(self, url, params=params, **kw)

    monkeypatch.setattr(httpx.AsyncClient, "get", fget)


# ── 端到端组装（服务函数，全部 mock） ────────────────────────────────────


@pytest.mark.asyncio
async def test_fetch_point_weather_history_happy_path(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)

    resp = await svc.fetch_point_weather_history(LAT, LON)

    assert resp["lat"] == LAT and resp["lon"] == LON
    # baseline_from/to 必须等于实际拿到数据的最近 15 年范围，不能是写死的气候常模年份——
    # 否则 YearOverlayChart 按这个区间过滤 years 数组算基线均值带时会一个年份都过滤不到，
    # 画出一条空带（这是子代理交付时发现的真实设计矛盾，已修正）。
    default_start, default_end = svc.default_year_range(resp["current_year"])
    assert resp["baseline_from"] == default_start and resp["baseline_to"] == default_end
    assert set(resp["metrics"].keys()) == {"temp_max", "temp_min", "precipitation", "humidity", "wind"}

    years = resp["metrics"]["temp_max"]["years"]
    assert len(years) >= 16  # 15 年基线 + 当年
    for y in years:
        assert len(y["values"]) == 366
    # 基线区间本身必须真的能在 years 里找到数据，否则上面的断言就是自欺欺人
    year_set = {y["year"] for y in years}
    assert any(default_start <= yr <= default_end for yr in year_set)

    hum_years = resp["metrics"]["humidity"]["years"]
    sample_vals = [v for y in hum_years for v in y["values"] if v is not None]
    assert sample_vals and all(0 <= v <= 100 for v in sample_vals)


@pytest.mark.asyncio
async def test_single_upstream_failure_degrades_that_part_only(monkeypatch):
    # forecast 失败，archive 仍成功 —— 当年实测部分仍应有数据，note 里说明预报失败
    up = FakeUpstream(fail={"forecast"})
    _install(monkeypatch, up)

    resp = await svc.fetch_point_weather_history(LAT, LON)

    assert resp["note"] and "预报" in resp["note"]
    current_year = resp["current_year"]
    cur_series = next(y for y in resp["metrics"]["temp_max"]["years"] if y["year"] == current_year)
    assert any(v is not None for v in cur_series["values"])  # 实测部分仍在
    # 其它指标同样应当正常出数
    for mk in resp["metrics"]:
        cur = next(y for y in resp["metrics"][mk]["years"] if y["year"] == current_year)
        assert any(v is not None for v in cur["values"])


@pytest.mark.asyncio
async def test_baseline_failure_degrades_to_null_with_note_but_current_year_ok(monkeypatch):
    up = FakeUpstream(fail={"archive"})
    _install(monkeypatch, up)

    resp = await svc.fetch_point_weather_history(LAT, LON)

    assert resp["note"] and "基线" in resp["note"]
    start, end = svc.default_year_range(resp["current_year"])
    baseline_series = next(y for y in resp["metrics"]["temp_max"]["years"] if y["year"] == start)
    assert all(v is None for v in baseline_series["values"])
    assert len(baseline_series["values"]) == 366
    # archive 失败连累当年实测部分也失败（同一请求失败），但结构不应崩，整体仍 200 级别可用
    assert resp["metrics"]["temp_max"]["years"]


@pytest.mark.asyncio
async def test_per_point_cache_hit_does_not_refetch(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)

    await svc.fetch_point_weather_history(LAT, LON)
    n = len(up.calls)
    assert n > 0

    await svc.fetch_point_weather_history(LAT, LON)
    assert len(up.calls) == n  # 命中缓存，未重复请求上游

    await svc.fetch_point_weather_history(LAT + 5, LON + 5)
    assert len(up.calls) > n  # 不同经纬度 → 新请求


@pytest.mark.asyncio
async def test_extra_year_is_fetched_and_cached(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)

    resp = await svc.fetch_point_weather_history(LAT, LON, extra_years=[1999])
    years = [y["year"] for y in resp["metrics"]["temp_max"]["years"]]
    assert 1999 in years
    n = len(up.calls)

    # 再次请求同一 extra_year，应命中 extra 缓存不重复拉
    await svc.fetch_point_weather_history(LAT, LON, extra_years=[1999])
    assert len(up.calls) == n


# ── 路由层：参数校验 ──────────────────────────────────────────────────


@pytest.fixture
async def client():
    from httpx import ASGITransport, AsyncClient

    app = FastAPI()
    app.include_router(api.router, prefix="/api/v1")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        yield c


@pytest.mark.asyncio
async def test_extra_years_over_limit_is_422(client, monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)
    r = await client.get(
        f"/api/v1/weather/point-history?lat={LAT}&lon={LON}&extra_years=1990,1991,1992,1993,1994",
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_extra_years_non_numeric_is_422(client, monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)
    r = await client.get(f"/api/v1/weather/point-history?lat={LAT}&lon={LON}&extra_years=abc")
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_out_of_range_lat_lon_is_422(client):
    r = await client.get(f"/api/v1/weather/point-history?lat=91&lon={LON}")
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_point_history_endpoint_happy_path(client, monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)
    r = await client.get(f"/api/v1/weather/point-history?lat={LAT}&lon={LON}")
    assert r.status_code == 200
    body = r.json()
    assert body["source_name"] == "Open-Meteo Archive/Forecast API"
    assert len(body["metrics"]["wind"]["years"]) >= 16
