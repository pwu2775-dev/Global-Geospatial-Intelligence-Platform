"""官方气象预警聚合：字段归一化、缺密钥降级、单源故障隔离与缓存。

全部用注入的假上游，不触网、不依赖真实 API key。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import weather_sources as ws


@pytest.fixture(autouse=True)
def _clear_cache():
    ws._cache.clear()
    yield
    ws._cache.clear()


def _owm_alert(**over):
    base = {
        "sender_name": "NWS Philadelphia", "event": "Hurricane Warning",
        "start": 1794186000, "end": 1794272400,  # 2026-11-09 / 11-10 01:00 UTC
        "description": "Official NWS warning text",
        "tags": ["Extreme temperature"],
    }
    base.update(over)
    return base


def _qw_alert(**over):
    base = {
        "id": "202511091119105837988676", "senderName": "珠海市气象台",
        "issuedTime": "2026-11-09T11:19+08:00",
        "messageType": {"code": "alert", "supersedes": []},
        "eventType": {"name": "大风", "code": "1006"},
        "urgency": "expected", "severity": "severe", "certainty": "likely",
        "icon": "1006", "color": {"code": "orange", "red": 230, "green": 130, "blue": 40, "alpha": 1},
        "effectiveTime": "2026-11-09T11:19+08:00", "onsetTime": "2026-11-09T12:00+08:00",
        "expireTime": "2026-11-10T11:19+08:00",
        "headline": "珠海市气象台发布大风橙色预警信号",
        "description": "预计未来24小时内将出现8级以上大风，请做好防范。",
        "criteria": "24小时内平均风力可达8级以上", "responseTypes": [],
        "instruction": "1. 关好门窗。\n2. 停止户外作业。",
    }
    base.update(over)
    return base


def _install(monkeypatch, *, owm_key="owm-key", qw_key="qw-jwt", qw_host="abc.re.qweatherapi.com",
             owm_alerts=None, qw_alerts=None, owm_error=None, qw_error=None, qw_code=None):
    calls: list[tuple[str, dict, dict]] = []
    owm_alerts = [_owm_alert()] if owm_alerts is None else owm_alerts
    qw_alerts = [_qw_alert()] if qw_alerts is None else qw_alerts

    async def fake_get_json(url, *, params=None, headers=None):
        if "openweathermap" in url:
            calls.append(("owm", params or {}, headers or {}))
            if owm_error:
                raise owm_error
            return {"alerts": owm_alerts}
        if "weatheralert/v1/current" in url:
            calls.append(("qw", params or {}, headers or {}))
            if qw_error:
                raise qw_error
            payload = {"code": qw_code or "200",
                       "metadata": {"attributions": ["以官方发布为准"]},
                       "alerts": qw_alerts}
            return payload
        raise AssertionError(f"意外上游：{url}")

    monkeypatch.setattr(ws, "_get_json", fake_get_json)
    monkeypatch.setattr(
        ws.key_store, "active_value",
        lambda source_id, field="api_key": {
            ("openweather", "api_key"): owm_key,
            ("qweather", "api_key"): qw_key,
            ("qweather", "api_host"): qw_host,
        }.get((source_id, field), ""),
    )
    return calls


async def test_fetch_alerts_normalizes_both_sources(monkeypatch):
    calls = _install(monkeypatch)
    out = await ws.fetch_alerts(22.17, 113.61)
    assert out["ok_count"] == 2 and len(out["alerts"]) == 2
    by_source = {a["source"]: a for a in out["alerts"]}
    owm = by_source["openweather"]
    assert owm["sender"] == "NWS Philadelphia" and owm["event"] == "Hurricane Warning"
    assert owm["effective_at"] and owm["effective_at"].startswith("2026-11-09T")
    assert owm["expire_at"] and owm["tags"] == ["Extreme temperature"]
    assert owm["attribution"].startswith("Weather data provided by OpenWeather")
    qw = by_source["qweather"]
    assert qw["headline"] == "珠海市气象台发布大风橙色预警信号"
    assert qw["severity"] == "severe" and qw["color"] == "orange"
    assert qw["event"] == "大风" and qw["instruction"].startswith("1. 关好门窗")
    assert qw["issued_at"] == "2026-11-09T11:19+08:00"
    assert "以官方发布为准" in qw["attribution"]
    # 只取 alerts 的 One Call 参数；和风用专属 Host + 路径经纬度
    assert calls[0][1]["exclude"] == "current,minutely,hourly,daily"
    assert calls[0][1]["appid"] == "owm-key"
    assert calls[1][1]["lang"] == "zh"


async def test_qweather_v1_uses_dedicated_host_and_two_decimal_path(monkeypatch):
    seen: list[str] = []
    _install(monkeypatch)
    original = ws._get_json

    async def recording(url, *, params=None, headers=None):
        seen.append(url)
        return await original(url, params=params, headers=headers)

    monkeypatch.setattr(ws, "_get_json", recording)
    await ws.fetch_alerts(22.17364, 113.61465)
    qw_urls = [u for u in seen if "weatheralert" in u]
    assert qw_urls == ["https://abc.re.qweatherapi.com/weatheralert/v1/current/22.17/113.61"]


async def test_fetch_alerts_without_keys_returns_empty_and_always_200_shape(monkeypatch):
    _install(monkeypatch, owm_key="", qw_key="")
    out = await ws.fetch_alerts(22.17, 113.61)
    assert out["alerts"] == [] and out["ok_count"] == 0
    assert {s["status"] for s in out["sources"]} == {"missing_key"}
    assert any("Open-Meteo 不提供" in n for n in out["notes"])


async def test_single_alert_source_failure_is_isolated(monkeypatch):
    _install(monkeypatch, owm_error=httpx.ConnectError("boom"))
    out = await ws.fetch_alerts(22.17, 113.61)
    assert out["ok_count"] == 1 and len(out["alerts"]) == 1
    by_id = {s["id"]: s for s in out["sources"]}
    assert by_id["openweather"]["status"] == "error"
    assert "ConnectError" in by_id["openweather"]["note"]
    assert by_id["qweather"]["status"] == "ok"


async def test_qweather_v1_error_code_is_reported(monkeypatch):
    _install(monkeypatch, qw_code="403")
    out = await ws.fetch_alerts(22.17, 113.61)
    by_id = {s["id"]: s for s in out["sources"]}
    assert by_id["qweather"]["status"] == "error" and "403" in by_id["qweather"]["note"]
    assert "v7" in by_id["qweather"]["note"] or "JWT" in by_id["qweather"]["note"]


async def test_qweather_http_error_hints_v1_migration(monkeypatch):
    err = httpx.HTTPStatusError("401", request=httpx.Request("GET", "https://x"),
                                response=httpx.Response(401))
    _install(monkeypatch, qw_error=err)
    out = await ws.fetch_alerts(22.17, 113.61)
    by_id = {s["id"]: s for s in out["sources"]}
    assert by_id["qweather"]["status"] == "error"
    assert "2026-10-01" in by_id["qweather"]["note"]


async def test_alerts_are_deduplicated_sorted_and_cached(monkeypatch):
    same = _qw_alert()
    calls = _install(monkeypatch, owm_alerts=[], qw_alerts=[same, same])
    first = await ws.fetch_alerts(22.17, 113.61)
    assert len(first["alerts"]) == 1                 # 按 id 去重
    assert len(calls) == 2
    ws._cache.clear()                                # 清掉缓存后应重新打上游
    _ = await ws.fetch_alerts(22.17, 113.61)
    assert len(calls) == 4
    # 有成功源时缓存：同一坐标重复请求不再打上游
    ws._cache.clear()
    calls2 = _install(monkeypatch)
    a = await ws.fetch_alerts(30.0, 120.0)
    b = await ws.fetch_alerts(30.0, 120.0)
    assert a == b and len(calls2) == 2


async def test_severity_sorting_puts_extreme_first(monkeypatch):
    _install(monkeypatch, owm_alerts=[], qw_alerts=[
        _qw_alert(id="minor-1", severity="minor", headline="蓝色预警"),
        _qw_alert(id="extreme-1", severity="extreme", headline="红色预警"),
    ])
    out = await ws.fetch_alerts(22.17, 113.61)
    assert out["alerts"][0]["headline"] == "红色预警"


def test_ts_iso_handles_unix_and_is_strings():
    assert ws._ts_iso(0).startswith("1970-01-01T00:00:00")
    assert ws._ts_iso("2026-11-09T11:19+08:00") == "2026-11-09T11:19+08:00"
    assert ws._ts_iso(None) is None and ws._ts_iso("") is None
