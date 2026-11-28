"""密钥脱敏（审查报告 1.3）：异常文本与错误响应不得携带请求网址里的密钥。

钉住：redact_secrets 对各类密钥参数名（含大小写变体）生效、非密钥参数原样保留；
upstream_error_text 只给状态码/类名、绝不带网址；census/power 端点在上游 403 时
响应体不含假密钥；key_store 健康记录（GET /keys/status 的来源）同样脱敏。
测试一律用明显的假值 TESTSECRET123。
"""

from __future__ import annotations

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import census as census_api
from app.api.v1 import power as power_api
from app.core.redact import redact_secrets, upstream_error_text
from app.services import census, key_store

SECRET = "TESTSECRET123"
_URL = f"https://api.census.gov/data/2020/dec/pl?get=NAME,P1_001N&for=state:*&key={SECRET}"


# ── redact_secrets：参数名与大小写 ───────────────────────────────────────────

@pytest.mark.parametrize("param", [
    "key", "api_key", "apikey", "token", "access_token", "tk", "appid",
    "subscription-key", "client_secret", "map_key",
    # 大小写变体同样命中（上游参数名大小写不一：EIA api_key、天地图 TK、Mapillary access_token…）
    "KEY", "Api_Key", "APIKEY", "Token", "ACCESS_TOKEN", "Tk", "AppID", "Subscription-Key",
])
def test_redact_secrets_masks_secret_param_values(param):
    text = f"Client error '403 Forbidden' for url 'https://api.example.com/v1/data?{param}={SECRET}&year=2024'"
    out = redact_secrets(text)
    assert SECRET not in out
    assert f"{param}=***" in out
    assert "year=2024" in out          # 非密钥参数原样保留


def test_redact_secrets_keeps_non_secret_text_and_urls():
    assert redact_secrets("普通错误文本，没有网址") == "普通错误文本，没有网址"
    assert redact_secrets("https://api.open-meteo.com/v1/forecast?latitude=31.2&longitude=121.4") == \
        "https://api.open-meteo.com/v1/forecast?latitude=31.2&longitude=121.4"
    # 一段文本里多个网址都处理
    text = f"先访问 https://a.example.com/?key={SECRET} 失败，又试了 https://b.example.com/?token={SECRET}&ok=1"
    out = redact_secrets(text)
    assert SECRET not in out and "ok=1" in out


def test_redact_secrets_empty_and_http_scheme():
    assert redact_secrets("") == ""
    out = redact_secrets(f"HTTP://api.shoutcast.com/legacy/Top500?k={SECRET}&limit=1")
    assert SECRET not in out and "k=***" in out


# ── upstream_error_text：只含状态码/类名 ─────────────────────────────────────

def test_upstream_error_text_for_status_error_has_no_url():
    request = httpx.Request("GET", _URL)
    exc = httpx.HTTPStatusError(
        f"Client error '403 Forbidden' for url '{_URL}'", request=request,
        response=httpx.Response(403, request=request),
    )
    assert upstream_error_text(exc) == "HTTP 403"
    assert SECRET not in upstream_error_text(exc)
    assert "://" not in upstream_error_text(exc)      # 不含任何网址


@pytest.mark.parametrize("exc, expected", [
    (httpx.ConnectError("Connection refused"), "ConnectError"),
    (httpx.ReadTimeout("timed out"), "ReadTimeout"),
    (ValueError("上游无有效数据"), "ValueError"),
])
def test_upstream_error_text_for_other_exceptions_is_class_name(exc, expected):
    assert upstream_error_text(exc) == expected


# ── 端到端：上游 403（网址带假密钥）→ 对外响应与健康记录都不含假密钥 ──────────

def _configure(monkeypatch, value=SECRET):
    monkeypatch.setattr(census.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(census.key_store, "active_value", lambda sid, field="api_key": value)


def _install_403(monkeypatch):
    real = httpx.AsyncClient

    def handler(request):
        return httpx.Response(403, text="forbidden", request=request)

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(census.httpx, "AsyncClient", factory)


async def test_census_403_error_text_and_health_record_do_not_leak_key(monkeypatch):
    _configure(monkeypatch)
    _install_403(monkeypatch)
    failures: list[tuple[str, str]] = []
    monkeypatch.setattr(
        census.key_store, "report_failure",
        lambda sid, detail="": (failures.append((sid, detail)), False)[1],
    )
    with pytest.raises(RuntimeError) as ei:
        await census.states()
    assert SECRET not in str(ei.value)
    assert SECRET not in repr(ei.value)
    assert failures and failures[0][0] == "census"
    assert SECRET not in failures[0][1]


def test_census_api_response_body_does_not_leak_key(monkeypatch):
    """端点层：service 抛出的错误文案（已脱敏）再拼进 upstream_error，仍不含假密钥。"""
    async def boom():
        raise RuntimeError(f"US Census 请求失败: Client error '403 Forbidden' for url '{_URL}'")

    monkeypatch.setattr(census, "states", boom)
    app = FastAPI()
    app.include_router(census_api.router)
    c = TestClient(app)
    r = c.get("/census/states")
    assert r.status_code == 502
    assert SECRET not in r.text
    # 即便文案漏了网址，upstream_error 的兜底脱敏也要把 query 里的密钥值擦掉
    assert "key=***" in r.text or "US Census" in r.text


def test_power_us_crude_imports_response_does_not_leak_key(monkeypatch):
    """EIA 403（api_key 在网址参数里）→ /power/fuels/imports 的 502 体不含假密钥。"""
    monkeypatch.setattr(power_api.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(power_api.key_store, "active_value", lambda sid, field="api_key": SECRET)
    power_api._cache.clear()
    real = httpx.AsyncClient

    def handler(request):
        return httpx.Response(403, text="forbidden", request=request)

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(power_api.httpx, "AsyncClient", factory)
    resp = __import__("asyncio").run(power_api.us_crude_imports())
    body = resp.body.decode("utf-8")
    assert resp.status_code == 502
    assert SECRET not in body
    power_api._cache.clear()


def test_key_store_health_record_does_not_leak_key(monkeypatch):
    """GET /keys/status 的数据源（record_health → status）也要脱敏。"""
    ks = key_store.key_store
    monkeypatch.setattr(ks, "_data", {"census": {"keys": [{"api_key": SECRET}], "active_index": 0}})
    monkeypatch.setattr(ks, "_save", lambda: None)
    ks.record_health("census", 0, False, f"请求失败: Client error '403 Forbidden' for url '{_URL}'")
    st = ks.status("census")
    health_detail = st["keys"][0]["health"]["detail"]
    assert SECRET not in health_detail
    masked = st["keys"][0]["masked"]["api_key"]
    assert SECRET not in masked and "•" in masked


def test_keys_status_endpoint_does_not_leak_key(monkeypatch):
    """HTTP 层：PUT 过的密钥池 + 带网址的健康记录 → /keys/status 全文不含假密钥。"""
    from app.api.v1 import api_keys
    ks = key_store.key_store
    monkeypatch.setattr(ks, "_data", {"census": {"keys": [{"api_key": SECRET}], "active_index": 0}})
    monkeypatch.setattr(ks, "_save", lambda: None)
    ks.record_health("census", 0, False, f"请求失败: for url '{_URL}'")
    app = FastAPI()
    app.include_router(api_keys.router)
    c = TestClient(app)
    r = c.get("/keys/status")
    assert r.status_code == 200
    assert SECRET not in r.text
