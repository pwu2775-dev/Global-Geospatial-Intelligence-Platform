"""Argo 浮标服务测试。

全部合成数据 + monkeypatch，**不联网**。覆盖：
- GDAC 剖面索引解析（``parse_index``）；
- ERDDAP ``.csv`` 解析（跳过单位行）、每浮标最新位置、半径/海盆过滤；
- ERDDAP 失败时降级到 GDAC 本地索引、两者皆失败时抛异常；
- 单浮标温/盐剖面分组与排序。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import argo as svc

GDAC_INDEX = (
    "# Title : Profile directory file of the Argo Global Data Assembly Center\n"
    "# Format version : 2.0\n"
    "file,date,latitude,longitude,ocean,profiler_type,institution,date_update\n"
    "aoml/13857/profiles/D13857_001.nc,19970729200300,0.267,-16.032,A,845,AO,20260220143529\n"
    "aoml/13857/profiles/D13857_002.nc,19970809192112,0.072,-17.659,A,845,AO,20260220143530\n"
    "aoml/1901514/profiles/R1901514_100.nc,20261004100000,44.637,1.626,A,845,AO,20261005000000\n"
    "coriolis/6902744/profiles/R6902744_050.nc,20261001999999,,,P,845,IF,20261002000000\n"
)

ERDDAP_FLOATS_CSV = (
    "platform_number,latitude,longitude,time,data_center\n"
    ",degrees_north,degrees_east,UTC,\n"
    "1901514,1.626,-30.1,2026-09-23T13:23:32Z,AO\n"     # 大西洋（经度落在 [-70,20]）
    "1901514,1.628,-30.0,2026-10-04T07:23:24Z,AO\n"     # 最新，须被选中
    "1901514,1.62,-30.2,2026-09-10T00:00:00Z,AO\n"      # 更早，须被忽略
    "1901839,-17.11785,80.8389,2026-09-27T15:39:50Z,IF\n"   # 印度洋
    "6902744,0.045,-150.0,2026-08-03T04:52:00Z,\n"      # 太平洋；data_center 空 → None
)

ERDDAP_PROFILE_CSV = (
    "platform_number,time,latitude,longitude,pres,temp,psal\n"
    ",UTC,degrees_north,degrees_east,decibar,degree_Celsius,PSU\n"
    "1901514,2026-10-04T07:23:24Z,1.628,44.64,10.0,27.1,36.2\n"
    "1901514,2026-10-04T07:23:24Z,1.628,44.64,5.0,27.0,36.1\n"
    "1901514,2026-10-04T07:23:24Z,1.628,44.64,1.0,27.2,\n"     # psal 空 → None
    "1901514,2026-09-23T13:23:32Z,1.626,44.637,2.0,26.5,36.0\n"
)


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


_REAL = httpx.AsyncClient


def _install(monkeypatch, handler):
    def factory(**kw):
        return _REAL(transport=httpx.MockTransport(handler), **kw)

    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


def _erddap_handler(floats_csv: str = ERDDAP_FLOATS_CSV,
                    profile_csv: str = ERDDAP_PROFILE_CSV):
    def handle(request: httpx.Request) -> httpx.Response:
        assert "ArgoFloats.csv" in str(request.url)
        if "pres" in str(request.url):
            return httpx.Response(200, text=profile_csv)
        return httpx.Response(200, text=floats_csv)

    return handle


# ── parse_index（GDAC 索引）─────────────────────────────────────────────────

def test_parse_index_extracts_records_and_wmo():
    records = svc.parse_index(GDAC_INDEX)
    assert len(records) == 4                                   # 注释与表头不产生记录
    first = records[0]
    assert first["wmo"] == "13857"
    assert first["file"] == "aoml/13857/profiles/D13857_001.nc"
    assert first["lat"] == pytest.approx(0.267)
    assert first["lon"] == pytest.approx(-16.032)
    assert first["ocean"] == "A"
    assert first["institution"] == "AO"
    assert first["date"] == "19970729200300"


def test_parse_index_missing_coords_are_none():
    records = svc.parse_index(GDAC_INDEX)
    last = records[3]
    assert last["wmo"] == "6902744"
    assert last["lat"] is None and last["lon"] is None
    assert last["ocean"] == "P"


def test_parse_index_empty():
    assert svc.parse_index("# only comments\n") == []


def test_gdac_date_conversion():
    assert svc._gdac_date("19970729200300") == "1997-07-29T20:03:00Z"
    assert svc._gdac_date(None) is None


# ── ERDDAP CSV 解析 ─────────────────────────────────────────────────────────

def test_parse_erddap_csv_skips_units_row():
    rows = svc.parse_erddap_csv(ERDDAP_FLOATS_CSV)
    assert len(rows) == 5
    assert rows[0]["platform_number"] == "1901514"
    assert rows[0]["data_center"] == "AO"


def test_latest_floats_selects_max_time_per_float():
    rows = svc.parse_erddap_csv(ERDDAP_FLOATS_CSV)
    latest = svc._latest_floats_from_erddap(rows)
    assert set(latest) == {"1901514", "1901839", "6902744"}
    assert latest["1901514"]["last_date"] == "2026-10-04T07:23:24Z"   # 最新
    assert latest["1901514"]["lat"] == pytest.approx(1.628)
    assert latest["1901514"]["ocean"] == "Atlantic"
    assert latest["1901839"]["ocean"] == "Indian"
    assert latest["1901839"]["institution"] == "IF"
    assert latest["6902744"]["institution"] is None                  # 空 data_center


# ── floats（ERDDAP 路径）────────────────────────────────────────────────────

async def test_floats_erddap_end_to_end(monkeypatch):
    _install(monkeypatch, _erddap_handler())
    out = await svc.floats()
    assert out["count"] == 3
    assert out["source"].startswith("ERDDAP")
    assert {f["wmo"] for f in out["floats"]} == {"1901514", "1901839", "6902744"}
    assert "不是实时船位" in out["note"]
    assert out["attribution"] == svc.ATTRIBUTION


async def test_floats_ocean_filter(monkeypatch):
    _install(monkeypatch, _erddap_handler())
    out = await svc.floats(ocean="Indian")
    assert {f["wmo"] for f in out["floats"]} == {"1901839"}


async def test_floats_radius_filter(monkeypatch):
    _install(monkeypatch, _erddap_handler())
    # 以 floats 中 1901514 的坐标为心、半径 5 km → 只留它
    out = await svc.floats(lat=1.628, lon=-30.0, radius_km=5)
    assert {f["wmo"] for f in out["floats"]} == {"1901514"}
    # 半径极小且远离所有浮标 → 空
    out = await svc.floats(lat=0.0, lon=0.0, radius_km=1)
    assert out["floats"] == []


async def test_floats_caches(monkeypatch):
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        return _erddap_handler()(request)

    _install(monkeypatch, handle)
    await svc.floats()
    await svc.floats()
    assert calls["n"] == 1


# ── floats（GDAC 降级路径）──────────────────────────────────────────────────

async def test_floats_falls_back_to_gdac(monkeypatch, tmp_path):
    def boom(_request):
        raise httpx.ConnectError("erddap down")

    _install(monkeypatch, boom)
    index = tmp_path / "argo_index.txt"
    index.write_text(GDAC_INDEX, encoding="utf-8")
    monkeypatch.setattr(svc, "LOCAL_INDEX", index)

    out = await svc.floats()
    assert out["source"].startswith("GDAC")
    assert out["count"] == 3
    by_wmo = {f["wmo"]: f for f in out["floats"]}
    assert by_wmo["13857"]["last_date"] == "1997-08-09T19:21:12Z"     # 该浮标最新一条
    assert by_wmo["13857"]["ocean"] == "Atlantic"                     # A → Atlantic
    assert by_wmo["6902744"]["lat"] is None


async def test_floats_both_paths_fail_raises(monkeypatch, tmp_path):
    def boom(_request):
        raise httpx.ConnectError("erddap down")

    _install(monkeypatch, boom)
    monkeypatch.setattr(svc, "LOCAL_INDEX", tmp_path / "missing.txt")

    async def bad_download(_path):
        raise httpx.ConnectError("gdac down")

    monkeypatch.setattr(svc, "_download_index", bad_download)
    with pytest.raises(httpx.HTTPError):
        await svc.floats()


# ── float_profiles ──────────────────────────────────────────────────────────

async def test_float_profiles_groups_and_sorts(monkeypatch):
    _install(monkeypatch, _erddap_handler())
    out = await svc.float_profiles("1901514")
    assert out["wmo"] == "1901514"
    assert out["count"] == 2
    profiles = out["profiles"]
    assert [p["dateTime"] for p in profiles] == [
        "2026-09-23T13:23:32Z", "2026-10-04T07:23:24Z"]     # 时间升序
    recent = profiles[-1]
    assert [pt["pres"] for pt in recent["points"]] == [1.0, 5.0, 10.0]   # 按深度排序
    assert recent["points"][0]["psal"] is None               # 空盐度 → None
    assert recent["points"][-1]["temp"] == pytest.approx(27.1)


async def test_float_profiles_caches(monkeypatch):
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        return _erddap_handler()(request)

    _install(monkeypatch, handle)
    await svc.float_profiles("1901514")
    await svc.float_profiles("1901514")
    assert calls["n"] == 1


async def test_float_profiles_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.float_profiles("1901514")
