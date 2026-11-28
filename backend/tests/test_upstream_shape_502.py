"""上游异常形态的回归测试（第二批修复，审查报告 2.5/2.13/2.14/2.15/2.22/2.23/2.25/2.26/2.31/2.32/3.3/3.4）。

钉住：上游 200 但正文非 JSON / 非 XML / JSON 不是对象 / protobuf 截断 / CSV 坏行 /
坏日期行 / 缺 coordinates 要素 / pres=None 排序时，端点按 502/400 降级而非裸 500。
全部走 mock，不联网。
"""

from __future__ import annotations

import io
import json
import zipfile

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import ocean, recon as R, transport as T
from app.api.v1.osint import _arcgis_cyclones, cyclones_list
from app.services import hurricanes as H
from app.services import macro_live as M
from app.services import taiwan_adiz as svc

_HTML = "<html>blocked by WAF</html>"


def _resp_200_text(url: str, text: str) -> httpx.Response:
    return httpx.Response(200, text=text, request=httpx.Request("GET", url))


# ── 2.5 recon：上游 200 但正文不是 JSON → 502 ────────────────────────────────


def _install_recon_non_json(monkeypatch, text=_HTML):
    async def fake(url, **kw):
        return _resp_200_text(url, text)
    monkeypatch.setattr(R, "_get_json", fake)


async def test_recon_whois_ip_rdap_non_json_is_502(monkeypatch):
    R._cache.clear()
    _install_recon_non_json(monkeypatch)
    with pytest.raises(HTTPException) as ei:
        await R.recon_whois("203.0.113.10")
    assert ei.value.status_code == 502
    R._cache.clear()


async def test_recon_whois_domain_rdap_non_json_falls_back(monkeypatch):
    """域名分支：RDAP 正文非 JSON 应落到 whois43 兜底，而不是 500。"""
    R._cache.clear()
    _install_recon_non_json(monkeypatch)
    monkeypatch.setattr(R, "_whois43", lambda s, q, timeout=10.0: "Domain Status: ok")
    out = await R.recon_whois("example.com")
    assert out["source"].startswith("whois43")
    R._cache.clear()


async def test_recon_cve_non_json_is_502(monkeypatch):
    R._cache.clear()
    R._nvd_hits.clear()
    monkeypatch.setattr(R.key_store, "active_value", lambda sid, field="api_key": "")
    _install_recon_non_json(monkeypatch)
    with pytest.raises(HTTPException) as ei:
        await R.recon_cve(keyword="openssl", results=5, severity=None)
    assert ei.value.status_code == 502
    R._cache.clear()


async def test_recon_kev_non_json_is_502(monkeypatch):
    R._cache.clear()
    _install_recon_non_json(monkeypatch)
    with pytest.raises(HTTPException) as ei:
        await R.recon_threat_kev(days=30)
    assert ei.value.status_code == 502
    R._cache.clear()


async def test_recon_threat_recent_non_json_is_502(monkeypatch):
    R._cache.clear()
    R._nvd_hits.clear()
    monkeypatch.setattr(R.key_store, "active_value", lambda sid, field="api_key": "")
    _install_recon_non_json(monkeypatch)
    with pytest.raises(HTTPException) as ei:
        await R.recon_threat_recent(days=7, limit=20, severity=None)
    assert ei.value.status_code == 502
    R._cache.clear()


async def test_recon_wallet_btc_non_json_is_502(monkeypatch):
    R._cache.clear()
    _install_recon_non_json(monkeypatch)
    with pytest.raises(HTTPException) as ei:
        await R.recon_wallet_btc("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")
    assert ei.value.status_code == 502
    R._cache.clear()


async def test_recon_wallet_eth_non_json_is_502(monkeypatch):
    R._cache.clear()
    _install_recon_non_json(monkeypatch)
    with pytest.raises(HTTPException) as ei:
        await R.recon_wallet_eth("0x" + "ab" * 20)
    assert ei.value.status_code == 502
    R._cache.clear()


# ── 2.13 NDBC：非法 XML（ET.ParseError 不是 ValueError）→ 502 ────────────────


async def test_ndbc_bad_xml_degrades_to_502(monkeypatch):
    from app.services import ndbc
    ndbc.reset_cache()

    async def fake_fetch(url):
        # 注意要用「非法 XML」：纯 <html> 包裹的 HTML 是合法 XML，不会触发 ParseError
        return "<html><b>503 Service Unavailable</b>"
    monkeypatch.setattr(ndbc, "_fetch_text", fake_fetch)
    resp = await ocean.ocean_buoys(types=None)
    assert resp.status_code == 502
    ndbc.reset_cache()


# ── 2.14 taiwan_adiz：days.json 坏日期行 → 跳过，不 500 ──────────────────────


def test_days_list_skips_missing_or_bad_dates():
    payload = {"days": [
        {"date": "2026-01-03", "aircraft_sorties": 9},
        {"date": None, "aircraft_sorties": 1},          # 日期缺失
        {"date": "not-a-date", "aircraft_sorties": 2},  # 日期非法
        {"aircraft_sorties": 3},                        # 无日期键
        {"date": "2026-01-01", "aircraft_sorties": 5},
    ]}
    rows = svc.days_list(payload)
    assert [r["date"] for r in rows] == ["2026-01-01", "2026-01-03"]


async def test_meta_route_with_bad_date_rows_is_ok(monkeypatch):
    async def fake_get(url):
        return ({"days": [{"date": None}, {"date": "2026-01-01", "aircraft_sorties": 2}]}, False)
    monkeypatch.setattr(svc, "get_dataset", fake_get)
    from app.api.v1 import taiwan_adiz as api
    out = await api.meta()
    assert out["min_date"] == "2026-01-01"


async def test_activity_route_with_bad_date_rows_ok(monkeypatch):
    async def fake_get(url):
        if url == svc.URL_DAYS:
            return ({"days": [{"date": "2026-01-01", "aircraft_sorties": 2}]}, False)
        return ({"type": "FeatureCollection", "features": []}, False)
    monkeypatch.setattr(svc, "get_dataset", fake_get)
    from app.api.v1 import taiwan_adiz as api
    out = await api.activity(start="2026-01-01", end="2026-01-02")
    assert out["totals"]["days"] == 1
    assert out["totals"]["missing"]["aircraft_sorties"] == 0


# ── 2.15 / 3.4 气旋：缺 coordinates 要素与坏质心风速 ─────────────────────────


def _layer(features):
    return {"type": "FeatureCollection", "features": features}


def test_hurricanes_build_tolerates_missing_coordinates():
    layers = {
        1: _layer([{"type": "Feature", "geometry": {"type": "Point"}, "properties": {"STORMNAME": "ALPHA", "DTG": 1}}]),
        0: _layer([{"type": "Feature", "geometry": {"type": "Point"}, "properties": {"STORMNAME": "ALPHA"}}]),
        2: _layer([]), 3: _layer([]), 4: _layer([]),
    }
    fc, storms = H.build(layers, lambda kmh: ("TC", "热带气旋", "#9fb0c0"))
    # 缺 coordinates 的观测/预报点被跳过，不抛 KeyError
    assert fc["count"] == 0
    assert storms == []


async def test_arcgis_cyclones_build_failure_returns_none(monkeypatch):
    """build 若仍抛异常，必须被 _arcgis_cyclones 吞掉返回 None（GDACS 回退可达）。"""
    monkeypatch.setattr(H, "build", lambda *a, **k: (_ for _ in ()).throw(KeyError("coordinates")))
    assert await _arcgis_cyclones() is None


def _install_gdacs_fallback(monkeypatch, centroid_ws="N/A"):
    async def fake_cached_get(key, url, ttl):
        if key == "tc-list":
            return {"features": [{"properties": {"eventtype": "TC", "eventid": 1,
                                                 "episodeid": 1, "eventname": "Test"}}]}
        return {"features": [
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [140.0, 20.0]},
             "properties": {"Class": "Point_Centroid", "windspeed": centroid_ws}},
        ]}

    async def fake_primary():
        return None
    from app.api.v1 import osint as O
    monkeypatch.setattr(O, "_cached_get", fake_cached_get)
    monkeypatch.setattr(O, "_arcgis_cyclones", fake_primary)


async def test_cyclones_list_bad_centroid_windspeed_no_500(monkeypatch):
    _install_gdacs_fallback(monkeypatch, centroid_ws="N/A")
    out = await cyclones_list()
    assert out["count"] == 1
    assert out["storms"][0]["windspeed"] is None
    assert out["storms"][0]["maxwind"] == 0


# ── 2.22 transport：上游 JSON 不是对象 → 502 ─────────────────────────────────


def _install_transport_json(monkeypatch, payload):
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        kwargs.pop("transport", None)
        return real(*args, transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json=payload, request=request)), **kwargs)
    monkeypatch.setattr(T.httpx, "AsyncClient", factory)


async def test_ports_activity_array_json_is_502(monkeypatch):
    T._cache.pop("tr:ports", None)
    _install_transport_json(monkeypatch, [{"portid": "1"}])
    resp = await T.ports_activity()
    assert resp.status_code == 502
    T._cache.pop("tr:ports", None)


async def test_road_tms_array_json_is_502(monkeypatch):
    T._cache.pop("tr:roadtms", None)
    _install_transport_json(monkeypatch, ["not", "an", "object"])
    resp = await T.road_tms()
    assert resp.status_code == 502
    T._cache.pop("tr:roadtms", None)


async def test_bikeshare_networks_array_json_is_502(monkeypatch):
    T._cache.pop("tr:bike:networks", None)
    _install_transport_json(monkeypatch, ["n1", "n2"])
    resp = await T.bikeshare_networks()
    assert resp.status_code == 502
    T._cache.pop("tr:bike:networks", None)


# ── 2.23 OVapi protobuf 截断 → struct.error 被接住 ──────────────────────────


def test_decode_ovapi_truncated_fixed32_no_crash():
    # FeedMessage(entity) → FeedEntity(vehicle) → VehiclePosition(position) →
    # Position 的 fixed32 字段声明 4 字节但只给 2 字节：struct.unpack 抛
    # struct.error（继承 Exception），旧代码接不住 → 整个端点 500
    data = bytes([0x12, 0x07, 0x22, 0x05, 0x12, 0x03, 0x0D, 0x41, 0x42])
    assert T._decode_ovapi_vehicles(data) == []


# ── 2.25 GTFS CSV 坏行 → 502 降级 ────────────────────────────────────────────


async def test_gtfs_bad_csv_row_degrades_to_502(monkeypatch):
    """GTFS CSV 超长字段行触发 csv.Error（超限），端点应回 502 而非 500。

    注：本测试临时调低全局 csv 字段上限制造 csv.Error（NUL 在当前 Python 不再抛
    错）；结束即恢复，不影响其他用例。"""
    import csv as _csv
    monkeypatch.setattr(T, "_read_transit_network_cache", lambda path: None)
    T._cache.pop("tr:transit-vehicles:bad-feed", None)

    original_limit = _csv.field_size_limit()
    _csv.field_size_limit(128)
    try:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("routes.txt",
                       "route_id,route_short_name,route_type\nR1," + "超长字段" * 400 + ",0\n")
        payload = buf.getvalue()

        real = httpx.AsyncClient

        def factory(*args, **kwargs):
            return real(*args, transport=httpx.MockTransport(
                lambda request: httpx.Response(200, content=payload, request=request)), **kwargs)
        monkeypatch.setattr(T.httpx, "AsyncClient", factory)

        async def fake_rotation(source_id, call, field="api_key"):
            # 走真实的 _call 流式下载路径，把响应体灌进 archive 再解析
            return await call("dummy-key")
        monkeypatch.setattr(T, "request_with_rotation", fake_rotation)
        out = await T._load_transit_network("bad-feed")
        assert getattr(out, "status_code", None) == 502
    finally:
        _csv.field_size_limit(original_limit)


# ── 2.26 uk_power：上游 JSON 是数组 → 降级不 500 ─────────────────────────────


async def test_uk_power_array_json_degrades(monkeypatch):
    from app.api.v1 import power as P
    P._cache.pop("power:uk", None)
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json=[1, 2], request=request)), **kwargs)
    monkeypatch.setattr(P.httpx, "AsyncClient", factory)
    out = await P.uk_power()
    assert out["enabled"] is False
    P._cache.pop("power:uk", None)


# ── 2.24 macro_live：单源抛异常不打穿整页 ────────────────────────────────────


async def test_macro_live_daily_metrics_maps_exception_to_fallback(monkeypatch):
    async def boom():
        raise TypeError("unexpected")

    def ok(mid):
        async def fake():
            return M._daily(mid, "指标", "单位", "来源", None, None, None)
        return fake
    monkeypatch.setattr(M, "_daily_nasdaq", boom)
    monkeypatch.setattr(M, "_daily_treasury", ok("us_mkt_rate"))
    monkeypatch.setattr(M, "_daily_debt", ok("usdebt"))
    monkeypatch.setattr(M, "_daily_kev", ok("kev"))

    async def fake_oil():
        return [M._daily("wti", "WTI 原油现货", "美元/桶", "EIA", None, None, None)]
    monkeypatch.setattr(M, "_daily_oil", fake_oil)
    metrics = await M._daily_metrics()
    nasdaq = next(m for m in metrics if m["id"] == "nasdaq")
    assert nasdaq["status"] == "failed"
    assert nasdaq["value"] is None


# ── 2.25 census：空白 fips → 400 ─────────────────────────────────────────────


async def test_census_blank_fips_is_400(monkeypatch):
    from app.api.v1 import census as C
    from app.services import census as cs
    monkeypatch.setattr(cs.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(cs.key_store, "active_value", lambda sid, field="api_key": "k")
    resp = await C.counties("   ")
    assert resp.status_code == 400


# ── 2.25 nasdaq / hdi：csv.Error 降级 ────────────────────────────────────────


async def test_economy_nasdaq_csv_error_is_503(monkeypatch):
    import csv as _csv
    from app.api.v1 import economy as E

    async def boom():
        raise _csv.Error("line contains NUL")
    monkeypatch.setattr("app.services.nasdaq.snapshot", boom)
    with pytest.raises(HTTPException) as ei:
        await E.nasdaq_index()
    assert ei.value.status_code == 503


def test_hdi_bad_csv_raises_dataset_error():
    import csv as _csv
    from app.services import hdi
    # 字段超长（超过临时调低的字段上限）→ csv.Error → DatasetError（RuntimeError 子类）
    original = _csv.field_size_limit()
    _csv.field_size_limit(64)
    try:
        bad = "iso3,country,hdi_2022\nCHN," + "x" * 500 + ",0.8\n"
        with pytest.raises(hdi.DatasetError):
            hdi.parse_csv(bad)
    finally:
        _csv.field_size_limit(original)


# ── 2.31 argo：同剖面多个 pres=None 不抛 TypeError ───────────────────────────


def test_argo_profile_sort_two_none_pres():
    from app.services import argo
    rows = [
        {"time": "2026-01-01T00:00:00Z", "latitude": 1.0, "longitude": 1.0,
         "pres": None, "temp": 1.0, "psal": 1.0},
        {"time": "2026-01-01T00:00:00Z", "latitude": 1.0, "longitude": 1.0,
         "pres": None, "temp": 2.0, "psal": 2.0},
        {"time": "2026-01-01T00:00:00Z", "latitude": 1.0, "longitude": 1.0,
         "pres": 10.0, "temp": 3.0, "psal": 3.0},
    ]
    profiles = argo._group_profiles(rows)
    assert len(profiles) == 1
    pres = [p["pres"] for p in profiles[0]["points"]]
    assert pres == [10.0, None, None]  # 有值在前，None 稳定排最后


# ── 2.32 spacecraft_orbit_elements：空数据段 → 走重试 → 503 ─────────────────


async def test_spacecraft_orbit_elements_empty_segment_is_503(monkeypatch):
    from app.api.v1 import solar_system as S
    from app.core.bounded_cache import BoundedLockPool
    S._HORIZONS_CACHE.clear()
    monkeypatch.setattr(S, "_lock_for", lambda key: _SingleLock())
    payload = {"result": "$$SOE\n$$EOE\n"}  # 数据段为空

    def handler(request):
        return httpx.Response(200, json=payload, request=request)
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(S.httpx, "AsyncClient", factory)
    monkeypatch.setattr(S.asyncio, "sleep", _nosleep)
    with pytest.raises(HTTPException) as ei:
        await S.spacecraft_orbit_elements(-61)
    assert ei.value.status_code == 503
    S._HORIZONS_CACHE.clear()


class _SingleLock:
    """绕开 _lock_for 的事件循环绑定：直接给一把普通 asyncio.Lock。"""

    def __init__(self):
        import asyncio
        self._lock = asyncio.Lock()

    async def __aenter__(self):
        await self._lock.acquire()

    async def __aexit__(self, *exc):
        self._lock.release()


async def _nosleep(*a, **k):
    return None


# ── 3.3 local_receivers：存储文件损坏 → 空表 + warning ───────────────────────


def test_local_receivers_corrupt_store_treated_as_empty(tmp_path, monkeypatch):
    import logging
    from app.services import local_receivers as LR
    store = tmp_path / "local_receivers.json"
    store.write_text("{ this is not json", encoding="utf-8")
    monkeypatch.setattr(LR, "STORE_PATH", store)
    monkeypatch.setattr(LR, "_loaded_path", None)
    records = []
    handler = logging.Handler()
    handler.emit = lambda rec: records.append(rec)
    log = logging.getLogger("app.services.local_receivers")
    log.addHandler(handler)
    try:
        assert LR.list_receivers() == []
    finally:
        log.removeHandler(handler)
    assert records  # 记了 warning


# ── 3.4 的 response 形状检查：cyclones/list 的 windspeed 键仍在 ──────────────


async def test_cyclones_list_numeric_centroid_still_works(monkeypatch):
    _install_gdacs_fallback(monkeypatch, centroid_ws="85")
    out = await cyclones_list()
    assert out["storms"][0]["windspeed"] == 85
