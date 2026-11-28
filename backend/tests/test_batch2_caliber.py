"""第二批 B 组回归：数据口径错误（审查报告 2.12 / 2.6 / 2.17 / 2.21 / 2.35 / 3.5）。

钉住：location-detail 的时区对齐、firms 与 /weather/aq 的键-URL 同源、
eurocontrol 上游指纹 6 小时轮换、geosearch 把 Nominatim 失败标 failed、
camera_archive 无时区标签帧按 UTC 淘汰、eurocontrol 年份非法返回 400。
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.services import camera_archive as ca
from app.services import eurocontrol as ec


# ── 2.12 location-detail：UTC+9 点位取到当前小时 ─────────────────────────────

def _install_weather_transport(monkeypatch, forecast_payload: dict):
    from app.api.v1 import weather as W

    def handler(request):
        url = str(request.url)
        if "flood-api" in url:
            return httpx.Response(200, json={"daily": {}}, request=request)
        if "elevation" in url:
            return httpx.Response(200, json={"elevation": [100.0]}, request=request)
        if "macrostrat" in url:
            return httpx.Response(200, json={"success": {"data": []}}, request=request)
        return httpx.Response(200, json=forecast_payload, request=request)

    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(W.httpx, "AsyncClient", factory)


async def test_location_detail_uses_utc_offset_for_hour_alignment(monkeypatch):
    """UTC+9 点位：hourly.time 是当地墙钟。修正后应取到「当前当地小时」的值。

    旧实现把本地墙钟当 UTC，东京会取到约 9 小时前的时步。"""
    from app.api.v1 import weather as W
    W._wxloc_cache.clear()

    offset_s = 9 * 3600
    # 固定到整点后 30 分钟，避开 now-1h 边界
    fixed = datetime.now(timezone.utc).replace(minute=30, second=0, microsecond=0)
    fixed_ts = fixed.timestamp()
    monkeypatch.setattr(W.time, "time", lambda: fixed_ts)

    local_now = fixed + timedelta(seconds=offset_s)
    local_midnight = (local_now - timedelta(hours=local_now.hour)) \
        .replace(minute=0, second=0, microsecond=0)
    hours = list(range(48))
    times = [(local_midnight + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in hours]
    # dew_point 的值 = 小时索引，取到哪个时步一眼可见
    payload = {
        "utc_offset_seconds": offset_s,
        "hourly": {"time": times,
                   "dew_point_2m": [float(h) for h in hours],
                   "uv_index": [None] * 48, "visibility": [None] * 48,
                   "cape": [None] * 48, "precipitation_probability": [None] * 48},
        "daily": {},
    }
    _install_weather_transport(monkeypatch, payload)
    out = await W.location_detail(lat=35.68, lon=139.77)  # 东京
    assert out["weather_extra"]["dew_point"] == float(local_now.hour)
    W._wxloc_cache.clear()


async def test_location_detail_zero_offset_still_aligns(monkeypatch):
    """UTC 点位（offset=0）行为不变：仍取当前 UTC 小时。"""
    from app.api.v1 import weather as W
    W._wxloc_cache.clear()

    fixed = datetime.now(timezone.utc).replace(minute=30, second=0, microsecond=0)
    monkeypatch.setattr(W.time, "time", lambda: fixed.timestamp())
    utc_midnight = fixed.replace(hour=0, minute=0, second=0, microsecond=0)
    hours = list(range(48))
    times = [(utc_midnight + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in hours]
    payload = {
        "utc_offset_seconds": 0,
        "hourly": {"time": times, "dew_point_2m": [float(h) for h in hours],
                   "uv_index": [None] * 48, "visibility": [None] * 48,
                   "cape": [None] * 48, "precipitation_probability": [None] * 48},
        "daily": {},
    }
    _install_weather_transport(monkeypatch, payload)
    out = await W.location_detail(lat=0.0, lon=0.0)
    assert out["weather_extra"]["dew_point"] == float(fixed.hour)
    W._wxloc_cache.clear()


# ── 2.21 /weather/aq：缓存键与上游 URL 同一坐标口径 ──────────────────────────

_AQ_BASE = "https://air-quality-api.open-meteo.com/v1/air-quality"


async def test_om_current_key_and_url_share_rounded_coords(monkeypatch):
    from app.api.v1 import weather as W
    W._aq_cache.clear()
    urls: list[str] = []

    def handler(request):
        urls.append(str(request.url))
        return httpx.Response(200, json={"current": {"us_aqi": 42}, "current_units": {}},
                              request=request)
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(W.httpx, "AsyncClient", factory)

    await W._om_current(_AQ_BASE, 35.6812, 139.7671, "us_aqi")
    await W._om_current(_AQ_BASE, 35.6788, 139.7702, "us_aqi")  # 同一 2 位小数格
    assert len(urls) == 1  # 第二次命中缓存，不再打上游
    assert "latitude=35.68" in urls[0] and "longitude=139.77" in urls[0]
    W._aq_cache.clear()


# ── 2.6 firms：缓存键与上游 URL 用同一份 bbox ────────────────────────────────

_FIRMS_BASE = "https://firms.modaps.eosdis.nasa.gov/api/area/csv"


async def test_firms_cache_key_and_url_share_bbox(monkeypatch):
    from app.api.v1 import osint as O
    O._cache.clear()
    urls: list[str] = []

    def handler(request):
        urls.append(str(request.url))
        return httpx.Response(200, text="latitude,longitude,bright_ti4,scan,track,acq_date,"
                                        "acq_time,satellite,instrument,confidence,version,"
                                        "bright_ti5,frp,daynight\n10.0,20.0,300,1,1,"
                                        "2026-11-29,0100,S,VIIRS,l,1.0NRT,1,d\n",
                              request=request)
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(O.httpx, "AsyncClient", factory)
    monkeypatch.setattr(O.key_store, "is_configured", lambda sid: True)

    async def fake_rotation(source_id, call, field="map_key"):
        return await call("FAKEKEY")
    monkeypatch.setattr(O, "request_with_rotation", fake_rotation)

    await O.firms(west=10.1, south=20.1, east=10.4, north=20.4, day=1)
    await O.firms(west=10.6, south=20.6, east=10.9, north=20.9, day=1)
    # 两个 bbox 取整后相同（10,20,10,20? 不——10.6→11）→ 不同键，各打一次
    assert len(urls) == 2
    # URL 用取整后的 bbox，与缓存键同源
    assert urls[0].startswith(f"{_FIRMS_BASE}/FAKEKEY/VIIRS_SNPP_NRT/10,20,10,20/1")
    assert urls[1].startswith(f"{_FIRMS_BASE}/FAKEKEY/VIIRS_SNPP_NRT/11,21,11,21/1")
    O._cache.clear()


async def test_firms_same_integer_bbox_hits_cache(monkeypatch):
    """west=10.1 与 west=10.4 取整相同 → 同键，第二次不再打上游。"""
    from app.api.v1 import osint as O
    O._cache.clear()
    urls: list[str] = []

    def handler(request):
        urls.append(str(request.url))
        return httpx.Response(200, text="latitude,longitude\n", request=request)
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(O.httpx, "AsyncClient", factory)
    monkeypatch.setattr(O.key_store, "is_configured", lambda sid: True)

    async def fake_rotation(source_id, call, field="map_key"):
        return await call("FAKEKEY")
    monkeypatch.setattr(O, "request_with_rotation", fake_rotation)

    await O.firms(west=10.1, south=20.1, east=10.4, north=20.4, day=1)
    await O.firms(west=10.2, south=20.2, east=10.4, north=20.4, day=1)
    assert len(urls) == 1
    O._cache.clear()


# ── 2.17 eurocontrol：上游指纹 6 小时轮换 ────────────────────────────────────

_CSV_A = "FLT_DATE,YEAR,MONTH_NUM,APT_ICAO,APT_NAME,STATE_NAME,FLT_DEP_1,FLT_ARR_1,FLT_TOT_1\n" \
         "2026-03-01,2026,3,EDDF,Frankfurt,Germany,100,100,200\n"
_CSV_B = "FLT_DATE,YEAR,MONTH_NUM,APT_ICAO,APT_NAME,STATE_NAME,FLT_DEP_1,FLT_ARR_1,FLT_TOT_1\n" \
         "2026-03-01,2026,3,EDDF,Frankfurt,Germany,150,150,300\n"


async def test_eurocontrol_upstream_fingerprint_rotates_async(monkeypatch):
    ec._cache.clear()
    downloads: list[str] = []

    async def fake_download(year):
        downloads.append(len(downloads))
        return _CSV_A if len(downloads) == 1 else _CSV_B
    monkeypatch.setattr(ec, "_download", fake_download)
    monkeypatch.setattr(ec.local_data, "local_file_or_none", lambda did: None)

    monkeypatch.setattr(ec.time, "time", lambda: 1_790_000_000.0)
    rows1, _ = await ec.load_year(2019)
    assert rows1[0]["total"] == 200  # 第一次下载

    # 时间片 +1（6 小时后）→ 指纹变化 → 重新下载
    monkeypatch.setattr(ec.time, "time", lambda: 1_790_000_000.0 + 6 * 3600 + 1)
    rows2, _ = await ec.load_year(2019)
    assert rows2[0]["total"] == 300
    assert len(downloads) == 2

    # 同一时间片内重复调用不重新下载
    rows3, _ = await ec.load_year(2019)
    assert len(downloads) == 2
    ec._cache.clear()


# ── 2.21 eurocontrol 年份非法 → 400 ──────────────────────────────────────────


async def test_eurocontrol_invalid_year_is_400():
    from app.api.v1 import eurocontrol as api
    resp = await api.traffic(year=1999, start=api.Query("", max_length=10),
                             end=api.Query("", max_length=10), top=api.Query(20, ge=1, le=100))
    assert resp.status_code == 400
    assert "年份需在" in resp.body.decode()


# ── 2.35 geosearch：Nominatim 失败标 failed ──────────────────────────────────


async def test_geosearch_marks_nominatim_failed(monkeypatch):
    from app.services import geosearch
    geosearch.reset_cache()

    async def boom(*a, **k):
        raise httpx.ConnectError("down")
    monkeypatch.setattr(geosearch.nominatim_client, "search", boom)
    out = await geosearch.search_all("Beijing", limit=5, sources=("nominatim",))
    status = next(s for s in out["sources"] if s["id"] == "nominatim")
    assert status["status"] == "failed"
    geosearch.reset_cache()


async def test_geosearch_nominatim_success_still_ok(monkeypatch):
    from app.services import geosearch
    geosearch.reset_cache()

    async def fake_search(q, limit=10, language="en", viewbox=None, bounded=False):
        return []
    monkeypatch.setattr(geosearch.nominatim_client, "search", fake_search)
    out = await geosearch.search_all("Beijing", limit=5, sources=("nominatim",))
    status = next(s for s in out["sources"] if s["id"] == "nominatim")
    assert status["status"] == "ok"  # 真·0 结果仍标 ok，不与失败混淆
    geosearch.reset_cache()


# ── 3.5 camera_archive：无时区标签的帧按 UTC 淘汰 ────────────────────────────

_NAIVE_OLD = (datetime.now(timezone.utc) - timedelta(days=40)).strftime("%Y-%m-%dT%H:%M:%S")


@pytest.fixture(autouse=True)
def _isolated_camera_dir(monkeypatch, tmp_path):
    # camera_archive 的测试走真实 tmp 目录，避免读写 backend/data（monkeypatch 自动恢复）
    monkeypatch.setattr(ca, "CAMERA_DIR", tmp_path)
    yield


def test_naive_timestamp_frames_expire(tmp_path):
    """直接落一份「40 天前、无时区标签」的索引（绕开 save_frame 内部的即时淘汰），
    enforce_retention 必须把它删掉；旧实现 naive 时间直接跳过淘汰 → 永不过期。"""
    import json as _json
    frame_dir = tmp_path / "snapshot-1a2b3c4d"
    frame_dir.mkdir()
    name = "20250101T000000Z.jpg"
    (frame_dir / name).write_bytes(b"jpeg")
    (frame_dir / "index.json").write_text(_json.dumps({"frames": [
        {"t": _NAIVE_OLD, "file": name, "bytes": 4, "sha1": "naive", "origin": "archive"},
    ]}), encoding="utf-8")
    result = ca.enforce_retention()
    assert result["dropped_age"] >= 1
    assert ca.list_frames("snapshot:1a2b3c4d") == []


def test_aware_recent_frames_survive():
    recent = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    ca.save_frame("snapshot:2b3c4d5e", b"recent", recent, origin="archive")
    result = ca.enforce_retention()
    assert result["dropped_age"] == 0
    assert len(ca.list_frames("snapshot:2b3c4d5e")) == 1
