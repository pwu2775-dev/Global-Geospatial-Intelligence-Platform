import asyncio
import httpx
import pytest
from fastapi import HTTPException
from app.api.v1 import broadcast

@pytest.fixture(autouse=True)
def clear_cache(monkeypatch):
    monkeypatch.setattr(broadcast, "_cache", {})
    monkeypatch.setattr(broadcast, "_rb_ok", [])
    monkeypatch.setattr(broadcast, "_RB_MIRRORS", ["https://slow.example", "https://fast.example"])

def transport(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(broadcast.httpx, "AsyncClient", lambda **kw: real(**{**kw, "transport": httpx.MockTransport(handler)}))

@pytest.mark.asyncio
async def test_healthy_mirror_does_not_wait_for_dead_primary(monkeypatch):
    cancelled = asyncio.Event()
    async def response(request):
        if request.url.host == "slow.example":
            try:
                await asyncio.sleep(1)
            finally:
                cancelled.set()
            return httpx.Response(500)
        return httpx.Response(200, json=[{"name":"Radio", "url":"https://example.com/live"}])
    transport(monkeypatch, response)
    result = await asyncio.wait_for(broadcast._rb_fetch("/json/stations/search"), .2)
    assert result[0]["name"] == "Radio"
    assert cancelled.is_set()

@pytest.mark.asyncio
async def test_outage_is_not_cached_as_empty_search(monkeypatch):
    online = False
    def response(request):
        return httpx.Response(200, json=[{"name":"Recovered", "url":"https://example.com/live"}]) if online else httpx.Response(503)
    transport(monkeypatch, response)
    with pytest.raises(HTTPException) as error:
        await broadcast._rb_search({"limit":10}, "radio-test")
    assert error.value.status_code == 503
    assert "radio-test" not in broadcast._cache
    online = True
    assert (await broadcast._rb_search({"limit":10}, "radio-test"))[0]["name"] == "Recovered"

@pytest.mark.asyncio
async def test_real_empty_search_is_valid_and_cached(monkeypatch):
    transport(monkeypatch, lambda req: httpx.Response(200,json=[]))
    assert await broadcast._rb_search({"name":"does not exist"}, "empty") == []
    assert broadcast._cache["empty"][1] == []

@pytest.mark.asyncio
async def test_invalid_station_payload_does_not_break_normalization(monkeypatch):
    transport(monkeypatch, lambda req: httpx.Response(200,json=[None,"bad",{"name":"Valid","url":"https://example.com/live"}]))
    assert [s["name"] for s in await broadcast._rb_search({}, "mixed")] == ["Valid"]
