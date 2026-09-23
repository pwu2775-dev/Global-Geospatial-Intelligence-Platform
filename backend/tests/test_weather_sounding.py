"""模式探空预报测试（上游网络全部 mock，离线）。

覆盖：Magnus-Tetens 露点公式、地面+等压面组装、当前时次与整点对齐、
等压面缺失字段时跳过该层而非编造、上游失败时优雅降级、per-point 缓存命中不重复请求。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import weather_sounding as svc

LAT, LON = 22.55, 113.9


@pytest.fixture(autouse=True)
def clear_cache():
    svc._cache.clear()
    yield
    svc._cache.clear()


# ── 纯函数：Magnus-Tetens 露点公式 ──────────────────────────────────────


def test_dewpoint_saturated_air_equals_temperature():
    # 相对湿度 100% 时露点应约等于气温本身
    d = svc.dewpoint_c(20.0, 100.0)
    assert d is not None
    assert abs(d - 20.0) < 0.2


def test_dewpoint_known_reference_value():
    # 25°C / 50% RH 的教科书参考值约 13.9°C（NWS 露点速查表）
    d = svc.dewpoint_c(25.0, 50.0)
    assert d is not None
    assert abs(d - 13.9) < 0.5


def test_dewpoint_none_when_inputs_missing():
    assert svc.dewpoint_c(None, 50.0) is None
    assert svc.dewpoint_c(20.0, None) is None
    assert svc.dewpoint_c(20.0, 0.0) is None


# ── _hour_key：整点对齐 ─────────────────────────────────────────────────


def test_hour_key_truncates_to_the_hour():
    assert svc._hour_key("2026-09-23T20:30") == "2026-09-23T20:00"
    assert svc._hour_key("2026-09-23T00:00") == "2026-09-23T00:00"


# ── 上游 mock ────────────────────────────────────────────────────────────


def _hourly_payload(n_hours: int = 48) -> dict:
    times = [f"2026-09-23T{h % 24:02d}:00" for h in range(n_hours)]
    out: dict = {"time": times}
    for p in svc.PRESSURE_LEVELS:
        # 简单的随高度递减温度场，露点比温度低 5°C 对应的相对湿度，风速随高度增加
        base_t = 25.0 - (1000 - p) * 0.02
        out[f"temperature_{p}hPa"] = [base_t] * n_hours
        out[f"relative_humidity_{p}hPa"] = [60.0] * n_hours
        out[f"wind_speed_{p}hPa"] = [10.0 + (1000 - p) * 0.05] * n_hours
        out[f"wind_direction_{p}hPa"] = [270.0] * n_hours
        out[f"geopotential_height_{p}hPa"] = [(1000 - p) * 30.0] * n_hours
    return out


class FakeUpstream:
    def __init__(self, fail: bool = False, current_time: str = "2026-09-23T20:30", drop_level: int | None = None):
        self.calls = 0
        self.fail = fail
        self.current_time = current_time
        self.drop_level = drop_level

    async def get(self, url, params=None):
        self.calls += 1
        if self.fail:
            raise httpx.ConnectError("upstream down")
        hourly = _hourly_payload()
        if self.drop_level is not None:
            for k in list(hourly.keys()):
                if k.endswith(f"_{self.drop_level}hPa"):
                    del hourly[k]
        return httpx.Response(200, json={
            "elevation": 9.0,
            "current": {
                "time": self.current_time,
                "temperature_2m": 27.4, "relative_humidity_2m": 78,
                "dew_point_2m": 23.2, "surface_pressure": 1013.5,
                "wind_speed_10m": 11.0, "wind_direction_10m": 101,
            },
            "hourly": hourly,
        }, request=httpx.Request("GET", url))


_ORIG_GET = httpx.AsyncClient.get


def _install(monkeypatch, up: FakeUpstream):
    async def fget(self, url, params=None, **kw):
        if "open-meteo.com/v1/forecast" in str(url):
            return await up.get(str(url), params)
        return await _ORIG_GET(self, url, params=params, **kw)
    monkeypatch.setattr(httpx.AsyncClient, "get", fget)


# ── fetch_sounding ────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_happy_path_returns_surface_and_all_levels(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)

    resp = await svc.fetch_sounding(LAT, LON)

    assert resp["lat"] == LAT and resp["lon"] == LON
    assert resp["surface"] is not None
    assert resp["surface"]["temp_c"] == 27.4
    assert resp["surface"]["dewpoint_c"] == 23.2
    assert len(resp["levels"]) == len(svc.PRESSURE_LEVELS)
    # 层按气压从大到小（贴地→高空）排列，与 PRESSURE_LEVELS 声明顺序一致
    assert [lv["pressure_hpa"] for lv in resp["levels"]] == svc.PRESSURE_LEVELS
    assert resp["note"] is None


@pytest.mark.asyncio
async def test_dewpoint_is_computed_for_each_level_not_copied_from_surface(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)
    resp = await svc.fetch_sounding(LAT, LON)
    # mock 里所有层都是同一相对湿度但温度不同，露点应各层不同、且不等于地面露点
    dewpoints = {lv["dewpoint_c"] for lv in resp["levels"]}
    assert len(dewpoints) > 1
    assert resp["surface"]["dewpoint_c"] not in dewpoints


@pytest.mark.asyncio
async def test_missing_level_field_is_skipped_not_fabricated(monkeypatch):
    up = FakeUpstream(drop_level=500)
    _install(monkeypatch, up)
    resp = await svc.fetch_sounding(LAT, LON)
    pressures = [lv["pressure_hpa"] for lv in resp["levels"]]
    assert 500 not in pressures
    assert len(resp["levels"]) == len(svc.PRESSURE_LEVELS) - 1


@pytest.mark.asyncio
async def test_current_time_not_matching_any_hourly_slot_degrades_with_note(monkeypatch):
    up = FakeUpstream(current_time="2099-01-01T00:15")  # 整点对齐后在 hourly.time 里找不到
    _install(monkeypatch, up)
    resp = await svc.fetch_sounding(LAT, LON)
    assert resp["levels"] == []
    assert resp["note"] and "对齐" in resp["note"]
    # 地面实况仍然正常（不依赖等压面对齐）
    assert resp["surface"]["temp_c"] == 27.4


@pytest.mark.asyncio
async def test_upstream_failure_degrades_gracefully_with_note(monkeypatch):
    up = FakeUpstream(fail=True)
    _install(monkeypatch, up)
    resp = await svc.fetch_sounding(LAT, LON)
    assert resp["surface"] is None
    assert resp["levels"] == []
    assert resp["note"] and "请求失败" in resp["note"]


@pytest.mark.asyncio
async def test_per_point_cache_hit_does_not_refetch(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)
    await svc.fetch_sounding(LAT, LON)
    await svc.fetch_sounding(LAT, LON)
    assert up.calls == 1


@pytest.mark.asyncio
async def test_different_points_are_cached_separately(monkeypatch):
    up = FakeUpstream()
    _install(monkeypatch, up)
    await svc.fetch_sounding(LAT, LON)
    await svc.fetch_sounding(LAT + 5, LON + 5)
    assert up.calls == 2
