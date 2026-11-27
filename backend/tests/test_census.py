"""US Census 服务单元测试（合成 payload，不联网）。

钉住：无 key 时短路且**不请求上游**；parse_rows 跳过列头、population 转 int、
空串/非数字 → None（不写 0）、fips 取末列；states/counties 缓存且请求带上
`key=`；上游失败调用 report_failure 并抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import census


@pytest.fixture(autouse=True)
def _clear():
    census.reset_cache()
    yield
    census.reset_cache()


def _install(monkeypatch, handler, calls):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        calls["n"] += 1
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(census.httpx, "AsyncClient", factory)


def _configure(monkeypatch, value="test-key"):
    monkeypatch.setattr(census.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(census.key_store, "active_value", lambda sid, field="api_key": value)


# ── 无 key 短路 ─────────────────────────────────────────────────────────────

async def test_states_without_key_short_circuits_without_upstream(monkeypatch):
    calls = {"n": 0}
    monkeypatch.setattr(census.key_store, "is_configured", lambda sid: False)

    def handler(request):                      # 不应被调用
        calls["n"] += 1
        return httpx.Response(200, json=[], request=request)

    _install(monkeypatch, handler, calls)
    out = await census.states()
    assert out["enabled"] is False and out["note"] == census.CENSUS_NOTE
    assert out["note_id"] == "censusMissingKey"
    assert calls["n"] == 0


async def test_counties_without_key_short_circuits(monkeypatch):
    calls = {"n": 0}
    monkeypatch.setattr(census.key_store, "is_configured", lambda sid: False)

    def handler(request):
        calls["n"] += 1
        return httpx.Response(200, json=[], request=request)

    _install(monkeypatch, handler, calls)
    out = await census.counties("06")
    assert out["enabled"] is False and out["note"] == census.CENSUS_NOTE
    assert out["note_id"] == "censusMissingKey"
    assert calls["n"] == 0


# ── parse_rows ──────────────────────────────────────────────────────────────

def test_parse_rows_skips_header_and_converts():
    payload = [
        ["NAME", "P1_001N", "state"],
        ["California", "39538223", "06"],
        ["Nowhere", "", "99"],
        ["Badland", "abc", "98"],
    ]
    rows = census.parse_rows(payload)
    assert rows[0] == {"name": "California", "population": 39538223, "fips": "06"}
    assert rows[1]["population"] is None        # 空串 → None，绝不写 0
    assert rows[2]["population"] is None        # 非数字 → None
    assert all(r["population"] != 0 for r in rows)
    assert rows[0]["fips"] == "06"              # fips 取末列


def test_parse_rows_header_only_or_empty_is_empty_list():
    assert census.parse_rows([["NAME", "P1_001N", "state"]]) == []
    assert census.parse_rows([]) == []


# ── states ──────────────────────────────────────────────────────────────────

async def test_states_caches_sends_key_and_sorts_desc(monkeypatch):
    _configure(monkeypatch, "secret-key")
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=[
            ["NAME", "P1_001N", "state"],
            ["Wyoming", "576851", "56"],
            ["California", "39538223", "06"],
        ], request=request)

    _install(monkeypatch, handler, calls)
    a = await census.states()
    b = await census.states()
    assert calls["n"] == 1                       # 第二次命中缓存
    assert seen["params"]["key"] == "secret-key"  # key= 参数带上
    assert seen["params"]["for"] == "state:*"
    assert a["enabled"] is True
    assert a["dataset"] == "2020 dec/pl"
    assert [s["fips"] for s in a["states"]] == ["06", "56"]   # 按人口降序
    assert a["count"] == 2
    assert a["note"] == census._STATES_NOTE and a["note_id"] == "censusStatesScope"
    assert a["attribution"] == census.ATTRIBUTION
    assert b["states"][0]["population"] == 39538223


# ── counties ────────────────────────────────────────────────────────────────

async def test_counties_uses_state_filter_and_caches(monkeypatch):
    _configure(monkeypatch, "k")
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=[
            ["NAME", "P1_001N", "county"],
            ["Los Angeles County", "10014009", "037"],
        ], request=request)

    _install(monkeypatch, handler, calls)
    a = await census.counties("06")
    await census.counties("06")
    assert calls["n"] == 1
    assert seen["params"]["in"] == "state:06"
    assert seen["params"]["for"] == "county:*"
    assert seen["params"]["key"] == "k"
    assert a["state"] == "06"
    assert a["note"] == census._COUNTIES_NOTE and a["note_id"] == "censusCountiesScope"
    assert a["counties"][0]["fips"] == "037"


async def test_counties_blank_fips_raises(monkeypatch):
    _configure(monkeypatch, "k")
    with pytest.raises(ValueError):
        await census.counties("   ")


# ── 失败路径 ────────────────────────────────────────────────────────────────

async def test_states_failure_reports_and_raises(monkeypatch):
    _configure(monkeypatch, "k")
    failures: list = []
    monkeypatch.setattr(
        census.key_store, "report_failure",
        lambda sid, detail="": (failures.append((sid, detail)), False)[1],
    )

    def handler(request):
        raise httpx.ConnectError("down")

    calls = {"n": 0}
    _install(monkeypatch, handler, calls)
    with pytest.raises(RuntimeError):
        await census.states()
    assert failures and failures[0][0] == "census"


async def test_states_html_response_reports_and_raises(monkeypatch):
    """假 key 时上游返回 HTML 页（无效 JSON）——同样 report_failure 并抛异常。"""
    _configure(monkeypatch, "bad-key")
    failures: list = []
    monkeypatch.setattr(
        census.key_store, "report_failure",
        lambda sid, detail="": (failures.append(sid), False)[1],
    )

    def handler(request):
        return httpx.Response(
            200, text="<html><title>Invalid Key</title></html>",
            headers={"content-type": "text/html"}, request=request,
        )

    calls = {"n": 0}
    _install(monkeypatch, handler, calls)
    with pytest.raises(RuntimeError):
        await census.states()
    assert failures == ["census"]
