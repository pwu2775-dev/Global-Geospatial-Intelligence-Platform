import time
import pytest
from app.services.local_ais import normalize_ais
from app.services.local_receivers import ReceiverInput, normalize, fresh_result
from pydantic import ValidationError


def test_ais_zero_values_and_unavailable_codes_do_not_become_false_measurements():
    now = time.time()
    result = normalize_ais({"now": now, "ships": [
        {"mmsi": "003669991", "lat": 0, "lon": 0, "seen_pos": 0, "sog": 0, "cog": 0, "heading": 511, "ship_type": 70, "name": "船舶"},
        {"mmsi": 999000002, "lat": 22, "lon": 113, "seen_pos": 2, "sog": 102.3, "cog": 360},
        {"mmsi": 999000003, "lat": 91, "lon": 181, "seen_pos": 0},
        {"mmsi": 999000004, "lat": 22, "lon": 113, "seen_pos": 301},
        {"mmsi": 999000005, "name": "只有静态资料"},
    ]}, {"id": "s", "name": "AIS"}, now)
    assert len(result["ships"]) == 2
    a, b = result["ships"]
    assert a["mmsi"] == 3669991 and a["sog"] == 0 and a["cog"] == 0
    assert a["heading"] is None and a["type_name"] == "货船"
    assert b["sog"] is None and b["cog"] is None
    assert result["invalid"] == 1 and result["expired"] == 1 and result["without_position"] == 1


def test_receiver_kind_requires_matching_endpoint():
    with pytest.raises(ValidationError):
        ReceiverInput(kind="ais", name="x", url="http://192.168.100.170/data/aircraft.json")
    assert ReceiverInput(kind="ais", name="x", url="http://192.168.100.170/data/ships.json").kind == "ais"


def test_demo_is_explicit_and_real_disconnected_decoder_does_not_look_online():
    payload = {"now": time.time(), "aircraft": [], "_ggip_receiver_online": False}
    with pytest.raises(ValueError, match="未就绪"):
        normalize(payload, {"id": "a", "name": "x"})
    payload["_ggip_demo"] = True
    assert normalize(payload, {"id": "a", "name": "x"})["demo"] is True


def test_cached_positions_expire_before_next_configured_poll():
    now = time.time()
    result = {"kind": "ais", "state": "connected", "snapshot_time": now,
              "ships": [{"ts": now - 301, "mmsi": 999000001}], "aircraft": []}
    assert fresh_result(result)["ships"] == []
    result["snapshot_time"] = now - 350
    result["ships"] = [{"ts": now, "mmsi": 999000001}]
    assert fresh_result(result)["state"] == "stale"
    assert fresh_result(result)["ships"] == []
