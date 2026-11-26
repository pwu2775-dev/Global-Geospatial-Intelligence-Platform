"""Source coverage, optional-source semantics and credentials safety."""
import re
import time
import httpx
from pathlib import Path

from app.api.v1 import status
from app.services.status_catalog import ADDITIONAL_SERVICES, KEY_STATUS_NAMES
from app.services.status_ids import STATUS_SOURCE_IDS


def test_every_catalog_source_has_a_real_frontend_consumer():
    consumers = (Path(__file__).resolve().parents[2] / "frontend/src/utils/serviceConsumers.ts").read_text(encoding="utf-8")
    names = [s[0] for s in status._services()] + [v[0] for v in KEY_STATUS_NAMES.values()]
    assert len({s[0] for s in ADDITIONAL_SERVICES}) == len(ADDITIONAL_SERVICES)
    # 前端登记表已按稳定 id 建索引（显示名走三语目录），这里按 id 核对每个信源都有真实消费方
    registered = set(re.findall(r'^  "([a-z0-9.-]+)": \{', consumers, re.M))
    missing = [name for name in names if STATUS_SOURCE_IDS.get(name) not in registered]
    assert not missing, missing


def test_status_source_ids_cover_every_probe_and_have_frontend_catalog_entries():
    catalog = (Path(__file__).resolve().parents[2] / "frontend/src/i18n/catalogs/statusSources.ts").read_text(encoding="utf-8")
    names = [s[0] for s in status._services()] + [v[0] for v in KEY_STATUS_NAMES.values()]
    assert set(names) <= STATUS_SOURCE_IDS.keys()
    assert len(set(STATUS_SOURCE_IDS.values())) == len(STATUS_SOURCE_IDS)
    assert all(f'"{source_id}": r(' in catalog for source_id in STATUS_SOURCE_IDS.values())


async def test_unconfigured_source_does_not_make_network_requests(monkeypatch):
    monkeypatch.setattr(status.key_store, "is_configured", lambda sid: False)
    result = await status._key_probe("geonames", "GeoNames 全球地名", "search")
    assert result["status"] == "unknown"
    assert result["error"] == "未配置"
    assert status._summary([result]) == {"up": 0, "slow": 0, "down": 0, "unknown": 1, "total": 1}


async def test_key_probe_reuses_semantic_validation_and_caches_without_leaking_keys(monkeypatch):
    status._probe_cache.clear()
    monkeypatch.setattr(status.key_store, "is_configured", lambda sid: True)
    monkeypatch.setattr(status.key_store, "active_value", lambda *args: "private-username")
    calls = []

    async def test(credentials):
        calls.append(credentials)
        return False, "HTTP 200 GeoNames quota error private-username"

    monkeypatch.setitem(status.TEST_FUNCS, "geonames", test)
    result = await status._key_probe("geonames", "GeoNames 全球地名", "search")
    assert result["status"] == "down"
    assert "private-username" not in str(result)
    assert await status._key_probe("geonames", "GeoNames 全球地名", "search") == result
    assert len(calls) == 1
    status._probe_cache.clear()


def test_receiver_status_is_read_only_and_disabled_is_not_down(monkeypatch):
    monkeypatch.setattr(status.local_receivers, "list_receivers", lambda: [
        {"id": "one", "kind": "ais", "name": "接收站", "enabled": False},
        {"id": "two", "kind": "adsb", "name": "天线", "enabled": True},
    ])
    monkeypatch.setattr(status.local_receivers, "_results", {"two": (time.time(), {"state": "connected"})})
    monkeypatch.setattr(status.local_receivers, "fresh_result", lambda value: value)
    results = status._internal_statuses()[1:]
    assert results[0]["status"] == "unknown"
    assert results[0]["error"] == "已停用"
    assert results[1]["status"] == "up"


async def test_head_not_supported_falls_back_to_get_and_missing_aircraft_is_not_an_outage():
    methods = []

    def handler(request):
        methods.append(request.method)
        if request.method == "HEAD":
            return httpx.Response(405)
        return httpx.Response(404, json={"response": "unknown aircraft"})

    status._probe_cache.clear()
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await status._probe(client, "adsbdb 航空器资料", "aircraft", "https://example.com", "HEAD")
    assert methods == ["HEAD", "GET"]
    assert result["status"] == "up"
    status._probe_cache.clear()
