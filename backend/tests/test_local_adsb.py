import json
import time

import httpx
import pytest
from pydantic import ValidationError
from app.services import local_receivers as service


@pytest.fixture(autouse=True)
def isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(service, "STORE_PATH", tmp_path / "receivers.json")
    service._receivers.clear()
    service._results.clear()
    service._locks.clear()
    service._loaded_path = None


def receiver(**kw):
    return service.ReceiverInput(name="测试接收机", url="http://192.168.100.170:8080/data/aircraft.json", **kw)


@pytest.mark.parametrize("url", ["http://example.com/data/aircraft.json", "http://169.254.169.254/aircraft.json", "file:///tmp/aircraft.json", "http://user:password@192.168.1.1/aircraft.json", "http://127.0.0.1/api/keys", "http://0.0.0.0/aircraft.json", "http://224.0.0.1/aircraft.json"])
def test_only_explicit_lan_json_endpoints_are_accepted(url):
    with pytest.raises(ValidationError):
        service.ReceiverInput(name="x", url=url)


def test_configuration_persists_without_enabling_by_default():
    saved = service.save_receiver(receiver())
    assert saved["enabled"] is False
    assert json.loads(service.STORE_PATH.read_text(encoding="utf-8"))[0]["url"].startswith("http://192.168.")
    service._receivers.clear()
    service._loaded_path = None
    assert service.list_receivers()[0]["id"] == saved["id"]


def test_parser_converts_units_preserves_zero_and_omits_stale_or_missing_positions():
    now = time.time()
    payload = {"now": now, "aircraft": [
        {"hex": "ABC123", "flight": " TEST1 ", "lat": 0, "lon": 0, "alt_baro": 10000, "alt_geom": 11000, "gs": 0, "track": 0, "baro_rate": -600, "seen": 1, "seen_pos": 2, "rssi": -12.2},
        {"hex": "abc124", "lat": 22, "lon": 113, "alt_baro": "ground", "seen": 0, "seen_pos": 0},
        {"hex": "abc125", "lat": 22, "lon": 113, "seen": 0, "seen_pos": 61},
        {"hex": "abc126", "seen": 0},
        {"hex": "bad", "lat": 22, "lon": 113, "seen": 0},
        {"hex": "abc127", "lat": float("nan"), "lon": 113, "seen_pos": 0},
    ]}
    result = service.normalize(payload, {"id": "r1", "name": "LAN"}, now)
    assert len(result["aircraft"]) == 2
    a = result["aircraft"][0]
    assert a["icao24"] == "abc123" and a["callsign"] == "TEST1"
    assert a["altitude"] == 3048 and a["geometric_altitude"] == 3352.8
    assert a["velocity"] == 0 and a["heading"] == 0
    assert a["vertical_rate"] == pytest.approx(-3.048)
    assert a["rssi"] == -12.2 and a["receiver_id"] == "r1"
    assert result["aircraft"][1]["on_ground"]
    assert result["without_position"] == 1 and result["expired"] == 1
    frozen = service.normalize(payload, {"id": "r1", "name": "LAN"}, now + 90)
    assert frozen["stale"] and frozen["aircraft"] == []


def test_legacy_dump1090_names_and_non_icao_addresses():
    payload = {"now": time.time(), "aircraft": [{"hex": "~abcdef", "lat": 1, "lon": 2, "altitude": 0, "speed": 100, "vert_rate": 0, "seen_pos": 0}]}
    a = service.normalize(payload, {"id": "r", "name": "x"}, time.time())["aircraft"][0]
    assert a["icao24"] == "~abcdef" and a["altitude"] == 0
    assert a["velocity"] == pytest.approx(51.4444)


@pytest.mark.asyncio
async def test_disabled_receivers_never_fetch(monkeypatch):
    saved = service.save_receiver(receiver())
    async def fail(*args):
        pytest.fail("disabled source must not access LAN")
    monkeypatch.setattr(service, "fetch_json", fail)
    snapshot = await service.snapshot()
    assert snapshot["aircraft"] == [] and snapshot["receivers"][0]["state"] == "disabled"
    assert saved["id"] == snapshot["receivers"][0]["id"]


@pytest.mark.asyncio
async def test_source_failure_does_not_keep_old_aircraft_and_recovers(monkeypatch):
    saved = service.save_receiver(receiver(enabled=True, poll_seconds=2))
    online = True
    async def fetch(url):
        if not online:
            raise ValueError("连接失败")
        return {"now": time.time(), "aircraft": [{"hex": "abc123", "lat": 22, "lon": 113, "seen_pos": 0}]}
    monkeypatch.setattr(service, "fetch_json", fetch)
    assert len((await service.snapshot())["aircraft"]) == 1
    service._results.clear()
    online = False
    failed = await service.snapshot()
    assert failed["aircraft"] == [] and failed["receivers"][0]["state"] == "error"
    service._results.clear()
    online = True
    assert len((await service.snapshot())["aircraft"]) == 1
    service.delete_receiver(saved["id"])
    assert service.list_receivers() == []


@pytest.mark.asyncio
async def test_redirects_and_oversized_responses_are_rejected(monkeypatch):
    real = httpx.AsyncClient
    def patch(response):
        monkeypatch.setattr(service.httpx, "AsyncClient", lambda **kw: real(**kw, transport=httpx.MockTransport(lambda _: response)))
    patch(httpx.Response(302, headers={"location": "http://example.com/aircraft.json"}))
    with pytest.raises(ValueError):
        await service.fetch_json(receiver().url)
    patch(httpx.Response(200, content=b"x" * (service.MAX_BYTES + 1)))
    with pytest.raises(ValueError):
        await service.fetch_json(receiver().url)
