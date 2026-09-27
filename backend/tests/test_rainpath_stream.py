import json

import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import rainpath as api
from app.services import rainpath_river as rr

Z = 12


def _tile(tx, ty):
    gx, _ = np.meshgrid(np.arange(256) + tx * 256, np.arange(256) + ty * 256)
    return np.maximum(2400 - gx, 0).astype(np.float32) * 1.0  # 向东下降，x≥2400 为海平面（tile x=9 起）


def _client(monkeypatch, ctx=None, coast=True, tile_fn=None, ways=None):
    async def fake_tile(_c, z, x, y):
        return (tile_fn or _tile)(x, y)

    async def fake_load(net, cell):
        net.add_ways(list(ways or []), cell)

    monkeypatch.setattr(api, "_NET", rr.RiverNet())
    monkeypatch.setattr(api, "_load_cell", fake_load)

    async def fake_ctx(coords, emit=None, sea=False):
        if emit:
            emit({"type": "progress", "stage": "rivers", "done": True})
        return ctx or {"rivers": [], "waters": [], "admin": [], "notes": []}

    async def fake_coast(_lon, _lat):
        return coast

    monkeypatch.setattr(api, "_get_tile", fake_tile)
    monkeypatch.setattr(api, "_run_context", fake_ctx)
    monkeypatch.setattr(api, "_coast_near", fake_coast)
    app = FastAPI()
    app.include_router(api.router)
    return TestClient(app)


def _events(resp):
    return [json.loads(line) for line in resp.text.splitlines() if line.strip()]


def test_stream_emits_progress_then_result_then_context(monkeypatch):
    c = _client(monkeypatch, {"rivers": [{"name": "甲河", "kind": "river", "from_km": 0, "to_km": 1}], "waters": [], "admin": [], "notes": []})
    # 起点：像素 x=700,y=1000 → 反算经纬度
    from app.services import rainpath as rp
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    r = c.get("/terrain/rain-path/stream", params={"lon": lon, "lat": lat})
    assert r.status_code == 200
    ev = _events(r)
    types = [e["type"] for e in ev]
    assert types[0] == "progress" and ev[0]["stage"] == "dem"
    assert "result" in types and types[-1] == "context"
    assert types.index("result") < types.index("context")
    traces = [e for e in ev if e.get("stage") == "trace"]
    assert len(traces) >= 3
    assert all("steps" in e for e in traces)
    assert traces[-1]["steps"] >= traces[0]["steps"]
    res = next(e for e in ev if e["type"] == "result")
    assert res["stop"] == "sea" and res["length_km"] > 0
    assert ev[-1]["rivers"][0]["name"] == "甲河"


def test_stream_error_event_on_no_data(monkeypatch):
    async def none_tile(_c, z, x, y):
        return False
    monkeypatch.setattr(api, "_get_tile", none_tile)
    app = FastAPI()
    app.include_router(api.router)
    ev = _events(TestClient(app).get("/terrain/rain-path/stream", params={"lon": 10, "lat": 10}))
    assert ev[-1]["type"] == "error" and "DEM" in ev[-1]["error"]


def test_plain_endpoint_still_works(monkeypatch):
    c = _client(monkeypatch)
    from app.services import rainpath as rp
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    d = c.get("/terrain/rain-path", params={"lon": lon, "lat": lat}).json()
    assert d["stop"] == "sea" and len(d["coords"][0]) == 3


def _plain(monkeypatch, coast):
    from app.services import rainpath as rp
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    return _client(monkeypatch, coast=coast).get("/terrain/rain-path", params={"lon": lon, "lat": lat}).json()


def test_no_coastline_nearby_is_lowland_not_sea(monkeypatch):
    d = _plain(monkeypatch, False)
    assert d["stop"] == "lowland" and "海岸线" in d["stop_text"]


def test_coast_check_failure_is_unverified(monkeypatch):
    d = _plain(monkeypatch, None)
    assert d["stop"] == "sea_unverified" and "未能" in d["stop_text"]


def test_coastline_nearby_confirms_sea(monkeypatch):
    assert _plain(monkeypatch, True)["stop"] == "sea"


def _flat_pit_tile(tx, ty):
    """整片 10 m 平地，只在像素 (700, 500000) 处有个 9 m 的单格坑：DEM 一步也走不动。"""
    a = np.full((256, 256), 10.0, dtype=np.float32)
    if (tx, ty) == (700 // 256, 500000 // 256):
        a[500000 % 256, 700 % 256] = 9.0
    return a


def test_lowland_pit_rescues_onto_river_and_follows_it_to_the_sea(monkeypatch):
    from app.services import rainpath as rp
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    river = {"type": "way", "id": 1, "nodes": [1, 2, 3], "tags": {"waterway": "river", "name": "测试河"},
             "geometry": [{"lon": lon + 0.003, "lat": lat - 0.002}, {"lon": lon + 0.02, "lat": lat - 0.002}, {"lon": lon + 0.05, "lat": lat - 0.004}]}
    c = _client(monkeypatch, tile_fn=_flat_pit_tile, ways=[river], coast=True)
    d = c.get("/terrain/rain-path", params={"lon": lon, "lat": lat}).json()
    assert d["stop"] == "sea"
    modes = [s["mode"] for s in d["segments"]]
    assert "river" in modes and d["river_km"] > 2
    assert any("测试河" in s["names"] for s in d["segments"])
    # 路径最终落在河的末端附近，而不是被 DEM 甩去别处
    assert abs(d["coords"][-1][0] - (lon + 0.05)) < 1e-4


def test_start_on_river_snaps_immediately(monkeypatch):
    from app.services import rainpath as rp
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    river = {"type": "way", "id": 1, "nodes": [1, 2], "tags": {"waterway": "stream"},
             "geometry": [{"lon": lon - 0.001, "lat": lat + 0.0005}, {"lon": lon + 0.03, "lat": lat + 0.0005}]}
    d = _client(monkeypatch, tile_fn=_flat_pit_tile, ways=[river]).get("/terrain/rain-path", params={"lon": lon, "lat": lat}).json()
    assert d["segments"][0]["mode"] == "river" and d["river_km"] > 2


def test_lowland_without_any_river_stops_honestly(monkeypatch):
    from app.services import rainpath as rp
    lon, lat = rp.pixel_to_lonlat(700.5, 500000.5, Z)
    d = _client(monkeypatch, tile_fn=_flat_pit_tile).get("/terrain/rain-path", params={"lon": lon, "lat": lat})
    j = d.json()
    assert d.status_code in (200, 400)
    if d.status_code == 200:
        assert j["stop"] == "lowland_flat"
