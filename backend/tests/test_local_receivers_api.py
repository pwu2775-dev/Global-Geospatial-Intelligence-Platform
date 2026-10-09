import time
import httpx
import pytest
from fastapi import FastAPI
from app.api.v1.local_receivers import router
from app.services import local_receivers as service


@pytest.mark.asyncio
async def test_http_crud_probe_snapshot_and_late_disable(tmp_path, monkeypatch):
    monkeypatch.setattr(service, "STORE_PATH", tmp_path / "receivers.json")
    service._loaded_path = None
    service._receivers.clear()
    service._results.clear()
    service._locks.clear()
    async def fetch(url):
        if url.endswith("ships.json"):
            return {"now": time.time(), "ships": [{"mmsi": 999000001, "lat": 22, "lon": 113, "seen_pos": 0}]}
        return {"now": time.time(), "aircraft": [{"hex": "abc123", "lat": 22, "lon": 113, "seen_pos": 0}]}
    monkeypatch.setattr(service, "fetch_json", fetch)
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        config = {"name": "LAN", "url": "http://192.168.100.170:8080/data/aircraft.json", "enabled": False}
        assert (await client.post("/local-receivers/probe", json=config)).json()["plotted"] == 1
        assert (await client.get("/local-receivers/receivers")).json()["receivers"] == []
        a = (await client.post("/local-receivers/receivers", json=config)).json()
        assert (await client.get("/local-receivers/snapshot")).json()["aircraft"] == []
        a = (await client.put(f"/local-receivers/receivers/{a['id']}", json={**config, "enabled": True})).json()
        ais = {"kind": "ais", "name": "AIS", "url": "http://192.168.100.170:8081/data/ships.json", "enabled": True}
        s = (await client.post("/local-receivers/receivers", json=ais)).json()
        snapshot = (await client.get("/local-receivers/snapshot")).json()
        assert len(snapshot["aircraft"]) == 1 and len(snapshot["ships"]) == 1
        assert (await client.post("/local-receivers/receivers", json={**config, "url": "http://example.com/aircraft.json"})).status_code == 422
        assert (await client.put("/local-receivers/receivers/missing", json=config)).status_code == 404
        service._results.clear()
        async def delayed(url):
            service.save_receiver(service.ReceiverInput(**config), a["id"])
            return {"now": time.time(), "aircraft": [{"hex": "abc123", "lat": 22, "lon": 113, "seen_pos": 0}]}
        monkeypatch.setattr(service, "fetch_json", delayed)
        result = await service.poll(a)
        assert result["aircraft"] == [] and not result["enabled"]
        assert (await client.delete(f"/local-receivers/receivers/{a['id']}")).status_code == 200
        assert (await client.delete(f"/local-receivers/receivers/{s['id']}")).status_code == 200
        assert (await client.get("/local-receivers/receivers")).json()["receivers"] == []
