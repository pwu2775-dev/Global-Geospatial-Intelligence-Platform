"""OpenCage 地理编码服务单元测试（合成 payload，不联网）。

钉住：无 key 短路且**不请求上游**；parse_results 字段映射、坐标/字段缺失 → None（不写 0）；
正向 query 空抛 ValueError；反向坐标越界抛 ValueError；缓存；上游失败/401 report_failure 并抛异常。
"""

from __future__ import annotations

import httpx
import pytest

from app.services import opencage as svc

FORWARD_PAYLOAD = {
    "rate": {"limit": 2500, "remaining": 2499, "reset": 1791763200},
    "total_results": 1,
    "results": [
        {
            "formatted": "Berlin, Germany",
            "geometry": {"lat": 52.5173885, "lng": 13.3951309},
            "confidence": 8,
            "components": {"_type": "city", "ISO_3166-1_alpha-2": "DE", "city": "Berlin"},
            "annotations": {"timezone": {"name": "Europe/Berlin"}},
        },
        {
            "formatted": "No coords placeholder",
            "geometry": {},
            "confidence": None,
            "components": {},
            "annotations": {},
        },
    ],
    "status": {"code": 200, "message": "OK"},
}


@pytest.fixture(autouse=True)
def _clear():
    svc.reset_cache()
    yield
    svc.reset_cache()


def _install(monkeypatch, handler, calls=None):
    real = httpx.AsyncClient
    transport = httpx.MockTransport(handler)

    def factory(*args, **kwargs):
        if calls is not None:
            calls["n"] += 1
        return real(*args, transport=transport, **kwargs)

    monkeypatch.setattr(svc.httpx, "AsyncClient", factory)


def _configure(monkeypatch, value="test-key"):
    monkeypatch.setattr(svc.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(svc.key_store, "active_value", lambda sid, field="api_key": value)


# ── 无 key 短路 ─────────────────────────────────────────────────────────────

async def test_forward_without_key_short_circuits(monkeypatch):
    calls = {"n": 0}
    monkeypatch.setattr(svc.key_store, "is_configured", lambda sid: False)

    def handler(request):
        calls["n"] += 1
        return httpx.Response(200, json={}, request=request)

    _install(monkeypatch, handler, calls)
    out = await svc.forward("Berlin")
    assert out == {"enabled": False, "note": svc.OPENCAGE_NOTE}
    assert calls["n"] == 0


# ── parse_results ───────────────────────────────────────────────────────────

def test_parse_results_maps_fields_and_missing_geometry_none():
    rows, rate = svc.parse_results(FORWARD_PAYLOAD)
    assert len(rows) == 2
    assert rows[0]["formatted"] == "Berlin, Germany"
    assert rows[0]["latitude"] == pytest.approx(52.5173885)
    assert rows[0]["longitude"] == pytest.approx(13.3951309)
    assert rows[0]["confidence"] == pytest.approx(8)
    assert rows[0]["place_type"] == "city"
    assert rows[0]["timezone"] == "Europe/Berlin"
    # 无坐标/无置信度 → None（绝不写 0）
    assert rows[1]["latitude"] is None
    assert rows[1]["longitude"] is None
    assert rows[1]["confidence"] is None
    assert rate["limit"] == 2500 and rate["remaining"] == 2499


def test_parse_results_empty():
    rows, rate = svc.parse_results({})
    assert rows == []
    # 空 payload 的 rate 三项均为 None（不写 0，表示「未知额度」）
    assert rate == {"limit": None, "remaining": None, "reset": None}


# ── forward ─────────────────────────────────────────────────────────────────

async def test_forward_sends_key_and_caches(monkeypatch):
    _configure(monkeypatch, "secret")
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=FORWARD_PAYLOAD, request=request)

    _install(monkeypatch, handler, calls)
    a = await svc.forward("Berlin", limit=3, language="en", countrycode="de")
    b = await svc.forward("Berlin", limit=3, language="en", countrycode="de")
    assert calls["n"] == 1                      # 二次命中缓存
    assert b is not a                           # 缓存返回副本，避免调用方篡改缓存
    assert seen["params"]["key"] == "secret"
    assert seen["params"]["q"] == "Berlin"
    assert seen["params"]["limit"] == "3"
    assert seen["params"]["language"] == "en"
    assert seen["params"]["countrycode"] == "de"
    assert a["enabled"] is True
    assert a["count"] == 2
    assert a["total_results"] == 1
    assert a["results"][0]["formatted"] == "Berlin, Germany"


async def test_forward_blank_query_raises(monkeypatch):
    _configure(monkeypatch, "k")
    with pytest.raises(ValueError):
        await svc.forward("   ")


# ── reverse ─────────────────────────────────────────────────────────────────

async def test_reverse_sends_lat_lng_and_caches(monkeypatch):
    _configure(monkeypatch, "k")
    calls = {"n": 0}
    seen: dict = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=FORWARD_PAYLOAD, request=request)

    _install(monkeypatch, handler, calls)
    await svc.reverse(51.5, -0.12, limit=2)
    await svc.reverse(51.5, -0.12, limit=2)
    assert calls["n"] == 1
    assert seen["params"]["q"] == "51.5,-0.12"
    assert seen["params"]["key"] == "k"


async def test_reverse_out_of_range_raises(monkeypatch):
    _configure(monkeypatch, "k")
    with pytest.raises(ValueError):
        await svc.reverse(999, 0)


# ── 失败路径 ────────────────────────────────────────────────────────────────

async def test_failure_reports_and_raises(monkeypatch):
    _configure(monkeypatch, "k")
    failures: list = []
    monkeypatch.setattr(
        svc.key_store, "report_failure",
        lambda sid, detail="": (failures.append((sid, detail)), False)[1],
    )

    def handler(request):
        raise httpx.ConnectError("down")

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await svc.forward("Berlin")
    assert failures and failures[0][0] == "opencage"


async def test_401_reports_and_raises(monkeypatch):
    _configure(monkeypatch, "bad-key")
    failures: list = []
    monkeypatch.setattr(
        svc.key_store, "report_failure",
        lambda sid, detail="": (failures.append(sid), False)[1],
    )

    def handler(request):
        return httpx.Response(401, json={"status": {"code": 401, "message": "unknown API key"}},
                              request=request)

    _install(monkeypatch, handler)
    with pytest.raises(RuntimeError):
        await svc.forward("Berlin")
    assert failures == ["opencage"]