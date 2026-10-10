"""USGS NWIS 水文服务测试。

全部合成数据 + monkeypatch，**不联网**。专项钉住：缺失值/填充值 → None（不写 0）、
取最新一条、参数码校验、sites 上限、RDB 列名定位与格式行跳过、缓存与失败抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import nwis as svc

IV_PAYLOAD = {
    "value": {
        "timeSeries": [
            {
                "sourceInfo": {
                    "siteName": "POTOMAC RIVER NEAR WASH, DC",
                    "siteCode": [{"value": "01646500", "agencyCode": "USGS"}],
                    "geoLocation": {"geogLocation": {"latitude": 38.94977778,
                                                     "longitude": -77.12763889}},
                },
                "variable": {"variableCode": [{"value": "00060"}],
                             "unit": {"unitCode": "ft3/s"}, "noDataValue": -999999.0},
                "values": [{"value": [
                    {"value": "1530", "qualifiers": ["P"],
                     "dateTime": "2026-10-10T15:50:00.000-04:00"},
                    {"value": "1520", "qualifiers": ["P"],
                     "dateTime": "2026-10-10T14:50:00.000-04:00"},
                    {"value": "1510", "qualifiers": ["P"],
                     "dateTime": "2026-10-10T13:50:00.000-04:00"},
                ]}],
            },
            {
                "sourceInfo": {
                    "siteName": "ICE SITE",
                    "siteCode": [{"value": "05010000"}],
                    "geoLocation": {"geogLocation": {"latitude": 49.0, "longitude": -97.0}},
                },
                "variable": {"variableCode": [{"value": "00060"}],
                             "unit": {"unitCode": "ft3/s"}, "noDataValue": -999999.0},
                # 结冰期：有 qualifier Ice，但**没有 value 字段**
                "values": [{"value": [{"qualifiers": ["Ice"],
                                       "dateTime": "2026-01-10T08:00:00.000-06:00"}]}],
            },
            {
                "sourceInfo": {
                    "siteName": "FILL SITE",
                    "siteCode": [{"value": "99999999"}],
                    "geoLocation": {"geogLocation": {"latitude": 40.0, "longitude": -80.0}},
                },
                "variable": {"variableCode": [{"value": "00065"}],
                             "unit": {"unitCode": "ft"}, "noDataValue": -999999.0},
                "values": [{"value": [{"value": "-999999", "qualifiers": ["P"],
                                       "dateTime": "2026-10-10T15:00:00.000-05:00"}]}],
            },
        ]
    }
}

SITES_RDB = (
    "#\n"
    "# US Geological Survey\n"
    "#\n"
    "agency_cd\tsite_no\tstation_nm\tsite_tp_cd\tdec_lat_va\tdec_long_va\talt_va\thuc_cd\n"
    "5s\t15s\t50s\t7s\t16s\t16s\t8s\t16s\n"
    "USGS\t01646580\tPOTOMAC RIVER AT CHAIN BRIDGE\tST\t38.9295555\t-77.1169232\t\t02070010\n"
    "USGS\t01646600\tPIMMIT RUN NEAR FALLS CHURCH\tST\t38.91150019\t-77.1844248\t269.55\t02070010\n"
    "USGS\t00000001\tNO GEOMETRY SITE\tST\t\t\t\t02070010\n"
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


# ── parse_iv ────────────────────────────────────────────────────────────────

def test_parse_iv_takes_latest_value():
    out = svc.parse_iv(IV_PAYLOAD)
    assert len(out["series"]) == 3
    flow = out["series"][0]
    assert flow["site"] == "01646500"
    assert flow["name"] == "POTOMAC RIVER NEAR WASH, DC"
    assert flow["parameter"] == "00060"
    assert flow["param_label"] == "流量"
    assert flow["unit"] == "ft3/s"
    assert flow["value"] == pytest.approx(1530.0)      # 取 dateTime 最大的一条
    assert flow["qualifiers"] == ["P"]
    assert flow["dateTime"] == "2026-10-10T15:50:00.000-04:00"
    assert flow["geolocation"]["lat"] == pytest.approx(38.94977778)
    assert flow["geolocation"]["lon"] == pytest.approx(-77.12763889)


def test_parse_iv_missing_value_keeps_qualifier():
    ice = svc.parse_iv(IV_PAYLOAD)["series"][1]
    assert ice["value"] is None                        # 不写 0
    assert ice["qualifiers"] == ["Ice"]
    assert ice["dateTime"] == "2026-01-10T08:00:00.000-06:00"


def test_parse_iv_fill_value_becomes_none():
    stage = svc.parse_iv(IV_PAYLOAD)["series"][2]
    assert stage["parameter"] == "00065"
    assert stage["param_label"] == "水位"
    assert stage["value"] is None                      # -999999 填充值 → None


def test_parse_iv_empty_payload():
    assert svc.parse_iv({})["series"] == []


# ── parse_sites ─────────────────────────────────────────────────────────────

def test_parse_sites_skips_comments_format_and_maps_by_name():
    sites = svc.parse_sites(SITES_RDB)
    assert len(sites) == 3                             # 格式行 `5s 15s ...` 被跳过
    first = sites[0]
    assert first["site_no"] == "01646580"
    assert first["name"] == "POTOMAC RIVER AT CHAIN BRIDGE"
    assert first["lat"] == pytest.approx(38.9295555)
    assert first["lon"] == pytest.approx(-77.1169232)
    assert first["site_type"] == "ST"
    assert first["huc"] == "02070010"
    assert first["agency"] == "USGS"


def test_parse_sites_missing_geometry_is_none():
    missing = svc.parse_sites(SITES_RDB)[2]
    assert missing["site_no"] == "00000001"
    assert missing["lat"] is None and missing["lon"] is None
    assert missing["alt"] is None


def test_parse_sites_empty():
    assert svc.parse_sites("# only comments\n") == []


def test_parse_sites_reordered_columns():
    rdb = ("site_no\tdec_long_va\tstation_nm\tdec_lat_va\n"
           "15s\t16s\t50s\t16s\n"
           "01646500\t-77.12\tSOMEWHERE\t38.95\n")
    sites = svc.parse_sites(rdb)
    assert sites[0]["site_no"] == "01646500"
    assert sites[0]["lon"] == pytest.approx(-77.12)
    assert sites[0]["lat"] == pytest.approx(38.95)
    assert sites[0]["name"] == "SOMEWHERE"


# ── current ─────────────────────────────────────────────────────────────────

def _handler(captured: dict):
    def handle(request: httpx.Request) -> httpx.Response:
        captured["path"] = request.url.path
        captured["params"] = dict(request.url.params)
        if request.url.path.endswith("/iv/"):
            return httpx.Response(200, json=IV_PAYLOAD)
        if request.url.path.endswith("/site/"):
            return httpx.Response(200, text=SITES_RDB)
        raise AssertionError(f"未预期的 GET {request.url}")

    return handle


async def test_current_returns_series_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        return _handler(captured)(request)

    _install(monkeypatch, handle)
    out = await svc.current("01646500,05010000", parameter="00060")
    assert captured["params"]["sites"] == "01646500,05010000"
    assert captured["params"]["parameterCd"] == "00060"
    assert captured["params"]["format"] == "json"
    assert out["parameter"] == "00060"
    assert out["param_label"] == "流量"
    assert out["unit"] == "cfs"
    assert len(out["sites"]) == 3
    assert "不是全球" in out["note"]

    await svc.current("01646500,05010000", parameter="00060")
    assert calls["n"] == 1


async def test_current_too_many_sites_raises():
    with pytest.raises(ValueError):
        await svc.current(",".join(str(i) for i in range(11)))


async def test_current_unknown_parameter_raises():
    with pytest.raises(ValueError):
        await svc.current("01646500", parameter="99999")


async def test_current_empty_sites_raises():
    with pytest.raises(ValueError):
        await svc.current("   ")


async def test_current_failure_raises(monkeypatch):
    def boom(_request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, boom)
    with pytest.raises(httpx.HTTPError):
        await svc.current("01646500")


# ── sites_in_huc ────────────────────────────────────────────────────────────

async def test_sites_in_huc_parses_and_caches(monkeypatch):
    captured: dict = {}
    calls = {"n": 0}

    def handle(request):
        calls["n"] += 1
        return _handler(captured)(request)

    _install(monkeypatch, handle)
    out = await svc.sites_in_huc("02070010", parameter="00060")
    assert captured["params"]["huc"] == "02070010"
    assert captured["params"]["format"] == "rdb"
    assert out["huc"] == "02070010"
    assert len(out["sites"]) == 3

    await svc.sites_in_huc("02070010", parameter="00060")
    assert calls["n"] == 1


async def test_sites_in_huc_unknown_parameter_raises():
    with pytest.raises(ValueError):
        await svc.sites_in_huc("02070010", parameter="99999")
