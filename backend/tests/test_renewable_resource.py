"""可再生资源服务测试（NASA POWER + Global Solar Atlas）。

所有上游网络全部 mock，**不联网**。合成 payload 使用与真实响应一致的字段结构。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import renewable_resource as svc

MONTHS = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN",
          "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")
LAT, LON = 22.3, 113.9


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


# ── 合成 payload ──────────────────────────────────────────────────────

_POWER_ANN = {
    "ALLSKY_SFC_SW_DWN": 4.0766, "ALLSKY_SFC_SW_DNI": 2.689,
    "ALLSKY_SFC_SW_DIFF": 2.0885, "CLRSKY_SFC_SW_DWN": 5.965,
    "WS10M": 4.47, "WS50M": 5.6, "WD50M": 95.5, "T2M": 23.49,
}


def power_payload(overrides: dict | None = None) -> dict:
    overrides = overrides or {}
    parameter = {}
    parameters = {}
    for name, ann in _POWER_ANN.items():
        series = {m: round(ann, 4) for m in MONTHS}
        series["ANN"] = ann
        parameter[name] = series
        parameters[name] = {"units": "kW-hr/m^2/day", "longname": f"long {name}"}
    # 不属于 POWER_PARAMS 的参数，解析时必须被丢弃
    parameter["TOA_SW_DWN"] = {**{m: 9.9 for m in MONTHS}, "ANN": 9.9}
    # 可注入的缺测 / 非数字
    for name, value in overrides.items():
        parameter[name][value[0]] = value[1]
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [LON, LAT, 17.55]},
        "properties": {"parameter": parameter},
        "parameters": parameters,
        "header": {
            "sources": ["MERRA2", "SYN1DEG", "POWER"],
            "range": "20-year Meteorological and Solar Monthly & Annual Climatologies "
                     "(January 2001 - December 2020)",
        },
    }


_SOLAR_ANN = {"PVOUT_csi": 1237.84, "DNI": 906.05, "GHI": 1480.05, "DIF": 841.24,
              "GTI_opta": 1529.86, "OPTA": 18, "TEMP": 23.19, "ELE": 10}


def solar_payload(monthly_dict: bool = True) -> dict:
    monthly_data = {}
    for ok, name in enumerate(("TEMP", "PVOUT_csi", "GHI", "DIF", "DNI", "GTI_opta")):
        vals = [100.0 + ok + i for i in range(12)]
        monthly_data[name] = {m: v for m, v in zip(MONTHS, vals, strict=True)} if monthly_dict else vals
    layer = {"unit": "kWh/kWp", "method": "PV simulation model",
             "period": {"from": "satregion", "to": "2025"},
             "updated": "2026-04-01", "version": "2.0", "sources": ["Solargis"]}
    return {
        "annual": {"metadata": {"layers": {"PVOUT_csi": layer}},
                   "data": dict(_SOLAR_ANN)},
        "monthly": {"metadata": {"layers": {}}, "data": monthly_data},
    }


# ── httpx mock ────────────────────────────────────────────────────────


_REAL_ASYNC_CLIENT = httpx.AsyncClient


def _install(monkeypatch, handler):
    def factory(**kw):
        return _REAL_ASYNC_CLIENT(transport=httpx.MockTransport(handler), **kw)

    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


def _handler(calls: dict, *, fail: set[str] | None = None, monthly_dict: bool = True):
    fail = fail or set()

    def handle(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.startswith(svc.POWER_URL):
            calls["power"] += 1
            if "power" in fail:
                raise httpx.ConnectError("power down")
            return httpx.Response(200, json=power_payload())
        if url.startswith(svc.SOLAR_ATLAS_URL):
            calls["solar"] += 1
            if "solar" in fail:
                raise httpx.ConnectError("solar down")
            return httpx.Response(200, json=solar_payload(monthly_dict))
        raise AssertionError(f"未预期的 GET {url}")

    return handle


# ── parse_power ───────────────────────────────────────────────────────


def test_parse_power_annual_monthly_units_labels_and_header():
    out = svc.parse_power(power_payload())
    assert out["elevation_m"] == 17.55
    assert out["annual"]["ALLSKY_SFC_SW_DWN"] == pytest.approx(4.0766)
    assert out["annual"]["WS50M"] == pytest.approx(5.6)
    assert len(out["monthly"]["ALLSKY_SFC_SW_DWN"]) == 12
    assert set(out["monthly"]["ALLSKY_SFC_SW_DWN"]) == set(MONTHS)
    assert out["units"]["ALLSKY_SFC_SW_DWN"] == "kW-hr/m^2/day"
    assert out["labels"]["ALLSKY_SFC_SW_DWN"] == "水平面总辐照"
    assert out["sources"] == ["MERRA2", "SYN1DEG", "POWER"]
    assert "2001" in out["period"] and "2020" in out["period"]
    assert "非当前实测" in out["note"]


def test_parse_power_only_keeps_known_params():
    out = svc.parse_power(power_payload())
    assert set(out["annual"]) <= set(svc.POWER_PARAMS)
    assert "TOA_SW_DWN" not in out["annual"]
    assert "TOA_SW_DWN" not in out["monthly"]


def test_parse_power_fill_value_and_non_numeric_become_none():
    payload = power_payload(overrides={"ALLSKY_SFC_SW_DWN": ("FEB", -999.0),
                                       "T2M": ("MAR", "N/A")})
    out = svc.parse_power(payload)
    assert out["monthly"]["ALLSKY_SFC_SW_DWN"]["FEB"] is None
    assert out["monthly"]["T2M"]["MAR"] is None
    # 其余月份仍是真实值，不因一个缺测被清零
    assert out["monthly"]["ALLSKY_SFC_SW_DWN"]["JAN"] == pytest.approx(4.0766)
    assert out["monthly"]["T2M"]["JAN"] == pytest.approx(23.49)


def test_parse_power_missing_geometry_gives_none_elevation():
    payload = power_payload()
    payload.pop("geometry")
    out = svc.parse_power(payload)
    assert out["elevation_m"] is None


# ── parse_solar_atlas ─────────────────────────────────────────────────


def test_parse_solar_atlas_annual_and_layers():
    out = svc.parse_solar_atlas(solar_payload())
    assert out["annual"]["PVOUT_csi"] == pytest.approx(1237.84)
    assert out["annual"]["OPTA"] == pytest.approx(18.0)
    assert out["labels"]["PVOUT_csi"] == "光伏发电量(晶体硅)"
    layer = out["layers"]["PVOUT_csi"]
    assert layer["unit"] == "kWh/kWp"
    assert layer["method"] == "PV simulation model"
    assert layer["updated"] == "2026-04-01"
    assert layer["period"] == {"from": "satregion", "to": "2025"}
    assert "模型推算" in out["note"]


def test_parse_solar_atlas_monthly_dict_input():
    out = svc.parse_solar_atlas(solar_payload(monthly_dict=True))
    vals = out["monthly"]["PVOUT_csi"]
    assert isinstance(vals, list) and len(vals) == 12
    assert vals[0] == pytest.approx(101.0)
    assert vals[11] == pytest.approx(112.0)


def test_parse_solar_atlas_monthly_list_input():
    out = svc.parse_solar_atlas(solar_payload(monthly_dict=False))
    vals = out["monthly"]["GHI"]
    assert isinstance(vals, list) and len(vals) == 12
    assert vals[0] == pytest.approx(102.0)
    assert vals[-1] == pytest.approx(113.0)


def test_parse_solar_atlas_monthly_unknown_shape_is_none():
    payload = solar_payload()
    payload["monthly"]["data"]["TEMP"] = "garbage"
    out = svc.parse_solar_atlas(payload)
    assert out["monthly"]["TEMP"] is None


# ── power_climatology / solar_atlas：缓存 + 失败抛异常 ──────────────────


async def test_power_climatology_caches_second_call(monkeypatch):
    calls = {"power": 0, "solar": 0}
    _install(monkeypatch, _handler(calls))
    first = await svc.power_climatology(LAT, LON)
    await svc.power_climatology(LAT, LON)
    assert calls["power"] == 1
    assert first["annual"]["WS10M"] == pytest.approx(4.47)
    # 不同点位 → 重新请求
    await svc.power_climatology(LAT + 1, LON + 1)
    assert calls["power"] == 2


async def test_power_climatology_failure_raises(monkeypatch):
    calls = {"power": 0, "solar": 0}
    _install(monkeypatch, _handler(calls, fail={"power"}))
    with pytest.raises(httpx.HTTPError):
        await svc.power_climatology(LAT, LON)


async def test_solar_atlas_caches_and_failure_raises(monkeypatch):
    calls = {"power": 0, "solar": 0}
    _install(monkeypatch, _handler(calls))
    await svc.solar_atlas(LAT, LON)
    await svc.solar_atlas(LAT, LON)
    assert calls["solar"] == 1

    svc.reset_cache()
    _install(monkeypatch, _handler(calls, fail={"solar"}))
    with pytest.raises(httpx.HTTPError):
        await svc.solar_atlas(LAT, LON)


# ── resource ──────────────────────────────────────────────────────────


async def test_resource_both_success(monkeypatch):
    calls = {"power": 0, "solar": 0}
    _install(monkeypatch, _handler(calls))
    out = await svc.resource(LAT, LON)
    assert out["errors"] == {}
    assert out["available"] is True
    assert out["power"] is not None and out["solar_atlas"] is not None
    assert out["power"]["annual"]["ALLSKY_SFC_SW_DWN"] == pytest.approx(4.0766)
    assert out["solar_atlas"]["annual"]["PVOUT_csi"] == pytest.approx(1237.84)
    assert out["attribution"] == svc.ATTRIBUTION


async def test_resource_one_failure_does_not_break_other(monkeypatch):
    calls = {"power": 0, "solar": 0}
    _install(monkeypatch, _handler(calls, fail={"solar"}))
    out = await svc.resource(LAT, LON)
    assert out["available"] is True
    assert set(out["errors"]) == {"solar_atlas"}
    assert out["power"] is not None
    # 失败方必须是 None，不能是 {} 或 0
    assert out["solar_atlas"] is None


async def test_resource_both_failure(monkeypatch):
    calls = {"power": 0, "solar": 0}
    _install(monkeypatch, _handler(calls, fail={"power", "solar"}))
    out = await svc.resource(LAT, LON)
    assert out["available"] is False
    assert set(out["errors"]) == {"power", "solar_atlas"}
    assert out["power"] is None and out["solar_atlas"] is None
