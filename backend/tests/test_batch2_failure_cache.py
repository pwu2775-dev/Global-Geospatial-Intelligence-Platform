"""第二批 C 组回归：失败结果不再按完整 TTL 缓存（审查报告 2.4 / 2.16 / 2.27 / 3.6）。"""

from __future__ import annotations

import asyncio
import time

import httpx
import pytest


# ── 2.4 /osint/cctv：全部外部源失败 → 30 秒短缓存 ────────────────────────────


def _install_osint_transport(monkeypatch, handler):
    from app.api.v1 import osint as O
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(O.httpx, "AsyncClient", factory)


async def test_cctv_all_sources_failed_gets_short_cache(monkeypatch):
    from app.api.v1 import osint as O
    O._cache.clear()

    def handler(request):
        raise httpx.ConnectError("all upstreams down")
    _install_osint_transport(monkeypatch, handler)
    await O.cctv()
    entry = O._cache.get("cctv")
    assert entry is not None
    age = time.time() - entry[0]
    assert age > 260            # 写入时刻被回拨到 ~270s 前 → 有效 TTL 约 30 秒
    assert age < 300
    O._cache.clear()


async def test_cctv_partial_success_gets_full_ttl(monkeypatch):
    from app.api.v1 import osint as O
    O._cache.clear()

    def handler(request):
        url = str(request.url)
        if "tfl.gov.uk" in url:
            return httpx.Response(200, json=[{"commonName": "Cam", "lat": 51.5, "lon": -0.1,
                                              "additionalProperties": [{"key": "imageUrl", "value": "x"}]}],
                                  request=request)
        raise httpx.ConnectError("down")
    _install_osint_transport(monkeypatch, handler)
    await O.cctv()
    entry = O._cache.get("cctv")
    assert entry is not None
    assert time.time() - entry[0] < 5   # 正常写入，未回拨
    O._cache.clear()


# ── 2.16 weather_history：失败不写缓存 ───────────────────────────────────────


async def test_weather_history_failure_not_cached(monkeypatch):
    from app.services import weather_history as WH
    WH._baseline_cache.clear()
    WH._current_cache.clear()
    WH._extra_cache.clear()

    async def fail(client, url, params):
        return None, "boom"
    monkeypatch.setattr(WH, "_fetch_json", fail)

    result = await WH._get_baseline_block(None, 35.0, 139.0, 2011, 2025)
    assert result[0] is None and "失败" in result[1]
    assert len(WH._baseline_cache) == 0     # 旧实现：None 也缓存 24h

    result = await WH._get_current_block(None, 35.0, 139.0, 2026)
    assert all(v == {} for v in result[0].values())  # 两个上游全失败，所有指标空
    assert len(WH._current_cache) == 0

    result = await WH._get_extra_year_block(None, 35.0, 139.0, 2005)
    assert result[0] is None
    assert len(WH._extra_cache) == 0


async def test_weather_history_success_still_cached(monkeypatch):
    from app.services import weather_history as WH
    WH._baseline_cache.clear()
    WH._current_cache.clear()

    payload = {"daily": {"time": ["2012-01-01"], "temperature_2m_max": [5.0]}}

    async def ok(client, url, params):
        return payload, None
    monkeypatch.setattr(WH, "_fetch_json", ok)
    result = await WH._get_baseline_block(None, 35.0, 139.0, 2011, 2025)
    assert result[0] is not None
    assert len(WH._baseline_cache) == 1

    # 当年块：archive 失败但 forecast 成功 → 仍缓存（notes 如实随行）
    calls = {"n": 0}

    async def ok_forecast(client, url, params):
        calls["n"] += 1
        if "archive" in url:
            return None, "down"
        return {"daily": {"time": ["2026-11-29"], "temperature_2m_max": [9.0]}}, None
    monkeypatch.setattr(WH, "_fetch_json", ok_forecast)
    result = await WH._get_current_block(None, 35.0, 139.0, 2026)
    assert result[1] and "失败" in result[1]
    assert len(WH._current_cache) == 1


# ── 2.27 economy：失败/空结果不缓存 ──────────────────────────────────────────


async def test_economy_trade_ratelimited_not_cached(monkeypatch):
    from app.api.v1 import economy as E
    E._cache.clear()

    async def fail(url, params=None, timeout=30.0, headers=None, attempts=3):
        raise httpx.ConnectError("comtrade limited")
    monkeypatch.setattr(E, "_get_json", fail)
    out = await E.trade_flows(commodity="27", flow="X", year=2023)
    assert out["values"] == []
    assert E._cache.get("eco:trade:27:X:2023") is None   # 旧实现：空 values 缓存 24h

    async def ok(url, params=None, timeout=30.0, headers=None, attempts=3):
        return {"data": [{"primaryValue": 1234.5}]}
    monkeypatch.setattr(E, "_get_json", ok)
    out = await E.trade_flows(commodity="27", flow="X", year=2023)
    assert out["values"][0]["value"] == 1234.5
    assert E._cache.get("eco:trade:27:X:2023") is not None
    E._cache.clear()


async def test_economy_treasury_all_failed_not_cached(monkeypatch):
    from app.api.v1 import economy as E
    E._cache.clear()

    async def fail(url, params=None, timeout=30.0, headers=None, attempts=3):
        raise httpx.ConnectError("treasury down")
    monkeypatch.setattr(E, "_get_json", fail)
    out = await E.treasury()
    assert out["rates"] == [] and out["debt"] is None
    assert E._cache.get("eco:treasury") is None
    E._cache.clear()


async def test_economy_fred_all_failed_not_cached(monkeypatch):
    from app.api.v1 import economy as E
    E._cache.clear()
    monkeypatch.setattr(E.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(E.key_store, "user_keys", lambda sid: [])
    monkeypatch.setattr(E.key_store, "active_value", lambda sid, field="api_key": "k")

    async def fail(url, params=None):
        raise httpx.ConnectError("fred down")
    monkeypatch.setattr(E.httpx, "AsyncClient", _fail_client_factory(fail))
    out = await E.fred_indicators()
    assert out["indicators"] == []
    assert E._cache.get("eco:fred") is None
    E._cache.clear()


def _fail_client_factory(fail):
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(
            lambda request: fail(str(request.url), params=dict(request.url.params))), **kwargs)
    return factory


# ── 2.27 power.us_power：双 None 不缓存 ──────────────────────────────────────


async def test_us_power_double_none_not_cached(monkeypatch):
    from app.api.v1 import power as P
    P._cache.clear()
    monkeypatch.setattr(P.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(P.key_store, "active_value", lambda sid, field="api_key": "k")
    reported = []
    monkeypatch.setattr(P.key_store, "report_failure",
                        lambda sid, detail: reported.append((sid, detail)) or False)

    async def none_region(client, ba, key):
        return None

    async def empty_mix(client, ba, key):
        return []
    monkeypatch.setattr(P, "_eia_region", none_region)
    monkeypatch.setattr(P, "_eia_fuel_mix", empty_mix)
    out = await P.us_power(ba="CISO")
    assert out["demand"] is None and out["generation"] == []
    assert reported  # 失败上报仍在
    assert P._cache.get("power:us:CISO") is None   # 旧实现：缓存 1800s

    async def ok_region(client, ba, key):
        return {"demand": 1.0}

    async def ok_mix(client, ba, key):
        return [{"fuel": "solar", "gen": 2.0}]
    monkeypatch.setattr(P, "_eia_region", ok_region)
    monkeypatch.setattr(P, "_eia_fuel_mix", ok_mix)
    out = await P.us_power(ba="CISO")
    assert P._cache.get("power:us:CISO") is not None
    P._cache.clear()


# ── 3.6 rainpath /rain-path/context：含失败 notes 的结果短缓存 ────────────────

_WAY = {"type": "way", "id": 1,
        "tags": {"waterway": "river", "name": "测试河"},
        "geometry": [{"lon": 100.0, "lat": 30.0}, {"lon": 100.01, "lat": 30.0}]}


def _install_ctx(monkeypatch, overpass=None, admin=None, hydro=None):
    from app.api.v1 import rainpath as RP

    async def fake_overpass(query):
        if overpass is None:
            raise RuntimeError("overpass down")
        return overpass

    async def fake_admin(client, lon, lat):
        if admin is None:
            raise RuntimeError("nominatim down")
        return admin

    async def fake_hydro(coords, cum, sea):
        if hydro is None:
            raise RuntimeError("glofas down")
        return hydro
    monkeypatch.setattr(RP, "_overpass", fake_overpass)
    monkeypatch.setattr(RP, "_admin_at", fake_admin)
    monkeypatch.setattr(RP, "_hydrology", fake_hydro)
    return RP


def _coords():
    return [[100.0, 30.0], [100.005, 30.0], [100.01, 30.0]]


def _ctx_key(RP, coords, sea=False):
    route = RP.json.dumps([p[:2] for p in coords], separators=(",", ":"))
    return (sea, RP.hashlib.sha256(route.encode()).digest())


async def test_rainpath_ctx_partial_failure_short_ttl(monkeypatch):
    RP = _install_ctx(monkeypatch, overpass={"elements": [_WAY]}, admin=None, hydro=None)
    RP._CTX_CACHE.clear()
    coords = _coords()
    key = _ctx_key(RP, coords)
    out = await RP._run_context(coords)
    assert out["rivers"] and out["notes"]       # 部分成功 + 失败 notes
    entry = RP._CTX_CACHE.get(key)
    assert entry is not None
    assert entry[2] == RP._CTX_TTL_FAILED       # 60 秒，不再是 3600
    RP._CTX_CACHE.clear()


async def test_rainpath_ctx_full_success_full_ttl(monkeypatch):
    RP = _install_ctx(monkeypatch,
                      overpass={"elements": [_WAY]},
                      admin="中国 · 某省",
                      hydro={"discharge": [], "sst": None, "notes": []})
    RP._CTX_CACHE.clear()
    coords = _coords()
    key = _ctx_key(RP, coords)
    out = await RP._run_context(coords)
    assert not out["notes"]
    entry = RP._CTX_CACHE.get(key)
    assert entry is not None
    assert entry[2] == RP._CTX_TTL_OK
    RP._CTX_CACHE.clear()
