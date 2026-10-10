"""NOAA NDBC 浮标服务测试。

专项钉住三条诚实规则：``MM``/缺失 → ``None`` 而不是 0、观测有时刻不是「当前」、
两地址并发取回且失败抛异常。全部用合成数据 + monkeypatch，**不联网**。
"""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.services import ndbc

STATIONS_XML = """<?xml version="1.0" encoding="utf-8"?>
<stations created="2026-10-10T00:00:00Z" count="3">
  <station id="41010" lat="28.878" lon="-78.485" name="Canaveral" owner="NDBC" pgm="NDBC" type="buoy" elev="0"/>
  <station id="42001" lat="25.900" lon="-89.700" name="Gulf" owner="NDBC" pgm="NDBC" type="fixed" elev="0"/>
  <station id="51001" lat="19.100" lon="-160.000" name="Hawaii" owner="NDBC" pgm="NDBC" type="dart" elev="0"/>
</stations>
"""

# 22 列数据行；最后一行不足 22 列，必须被跳过
LATEST_TXT = """#STN LAT LON YYYY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES PTDY ATMP WTMP DEWP VIS TIDE
#text deg deg  yr mo day hr mn degT m/s m/s  m  sec sec degT hPa hPa degC degC degC nmi ft
41010 28.878 -78.485 2026 10 10 04 00 145 4.5 6.0 1.2 5.0 4.0 130 1012.5 0.5 26.0 28.5 24.0 MM MM
42001 25.900 -89.700 2026 10 10 05 30 MM MM MM MM MM MM MM MM MM MM MM MM MM 3.2
99999 1.000 2.000 2026 10 10 03 00 90 10.0 12.0 0.0 8.0 7.0 80 1000.0 MM 20.0 22.0 MM 1.0 0.5
12345 1 2 3 4
"""

WEIRD_XML = """<stations>
  <station id="13001" lat="12.0" lon="-23.0" name="NE Extension" owner="O" pgm="P" type="buoy" elev="0"/>
  <station id="99999" lat="1.5" lon="2.5" name="Weird" owner="X" type="weird"/>
  <station id="88888" name="NoGeom" type="fixed"/>
</stations>"""


@pytest.fixture(autouse=True)
def _clear():
    ndbc.reset_cache()
    yield
    ndbc.reset_cache()


def _install_http(monkeypatch, handler):
    real = httpx.AsyncClient
    factory = lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    monkeypatch.setattr(ndbc.httpx, "AsyncClient", factory)


# ── parse_latest ─────────────────────────────────────────────────────────────

def test_parse_latest_mm_is_none_and_numbers_are_float():
    obs = ndbc.parse_latest(LATEST_TXT)
    row = obs["41010"]
    assert row["lat"] == pytest.approx(28.878)
    assert row["lon"] == pytest.approx(-78.485)
    assert row["fields"]["WSPD"] == pytest.approx(4.5)
    assert row["fields"]["PRES"] == pytest.approx(1012.5)
    assert row["fields"]["VIS"] is None          # MM → None，不是 0
    assert row["fields"]["TIDE"] is None

    gulf = obs["42001"]
    assert gulf["fields"]["WSPD"] is None        # 全 MM 保留键、值为 None
    assert set(gulf["fields"]) == set(ndbc.FIELD_ZH)   # 恰好 14 个字段


def test_parse_latest_skips_header_and_short_lines():
    obs = ndbc.parse_latest(LATEST_TXT)
    assert set(obs) == {"41010", "42001", "99999"}
    assert "#STN" not in obs
    assert "#text" not in obs
    assert "12345" not in obs                    # 不足 22 列的行被跳过


def test_parse_latest_builds_iso_obs_time():
    obs = ndbc.parse_latest(LATEST_TXT)
    assert obs["41010"]["obs_time"] == "2026-10-10T04:00"
    assert obs["42001"]["obs_time"] == "2026-10-10T05:30"
    assert obs["99999"]["obs_time"] == "2026-10-10T03:00"


# ── parse_stations ───────────────────────────────────────────────────────────

def test_parse_stations_extracts_fields_and_type_zh():
    by_id = {s["id"]: s for s in ndbc.parse_stations(STATIONS_XML)}
    canaveral = by_id["41010"]
    assert canaveral["type"] == "buoy"
    assert canaveral["type_zh"] == "浮标"
    assert canaveral["lat"] == pytest.approx(28.878)
    assert canaveral["lon"] == pytest.approx(-78.485)
    assert by_id["51001"]["type_zh"] == "DART 海啸浮标"


def test_parse_stations_unknown_type_and_missing_fields():
    by_id = {s["id"]: s for s in ndbc.parse_stations(WEIRD_XML)}
    assert by_id["99999"]["type_zh"] == "其他"       # 未知 type → 其他
    assert by_id["88888"]["lat"] is None and by_id["88888"]["lon"] is None
    assert by_id["88888"]["name"] == "NoGeom"


# ── buoys（站表 + 观测 join）────────────────────────────────────────────────

def _buoys_handler(request: httpx.Request) -> httpx.Response:
    url = str(request.url)
    if url == ndbc.STATIONS_URL:
        return httpx.Response(200, text=STATIONS_XML)
    if url == ndbc.LATEST_URL:
        return httpx.Response(200, text=LATEST_TXT)
    raise AssertionError(f"未预期的 GET {url}")


@pytest.mark.asyncio
async def test_buoys_joins_points_and_observations(monkeypatch):
    _install_http(monkeypatch, _buoys_handler)
    out = await ndbc.buoys()
    assert out["count"] == 3
    assert {p["id"] for p in out["points"]} == {"41010", "42001", "51001"}
    # 有观测但不在站表里的 99999 进 observations，不进 points（不凭空造站）
    assert "99999" in out["observations"]
    assert all(p["id"] != "99999" for p in out["points"])
    # 有站表但无观测的 51001 有 point，但 observation 里自然缺键
    assert "51001" not in out["observations"]
    assert out["meta"]["note"] == "海上现场实测，约 10 分钟更新"


@pytest.mark.asyncio
async def test_buoys_types_filter_and_updated_is_latest(monkeypatch):
    _install_http(monkeypatch, _buoys_handler)
    out = await ndbc.buoys(types=["buoy", "dart"])
    assert {p["id"] for p in out["points"]} == {"41010", "51001"}
    assert out["count"] == 2
    # updated 取**所有**观测里最新的（42001 05:30，而非被过滤类型）
    assert out["updated"] == "2026-10-10T05:30"


@pytest.mark.asyncio
async def test_buoys_fetches_both_sources_concurrently(monkeypatch):
    events: list[str] = []

    async def fake_stations():
        events.append("stations:start")
        await asyncio.sleep(0.02)
        events.append("stations:end")
        return ([{"id": "1", "type": "buoy"}], {"count": 1})

    async def fake_latest():
        events.append("latest:start")
        await asyncio.sleep(0.02)
        events.append("latest:end")
        return {"1": {"obs_time": "2026-01-01T00:00", "fields": {}}}

    monkeypatch.setattr(ndbc, "stations", fake_stations)
    monkeypatch.setattr(ndbc, "_latest_obs", fake_latest)
    out = await ndbc.buoys()
    assert out["count"] == 1
    # 两段 0.02s 的 sleep 若串行，总时长会 ~0.04s；并发则 latest 在 stations 结束前就已开始
    assert events.index("stations:start") < events.index("latest:start")
    assert events.index("latest:start") < events.index("stations:end")


@pytest.mark.asyncio
async def test_buoys_raises_on_upstream_failure(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install_http(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await ndbc.buoys()