import asyncio
import json

import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.requests import ClientDisconnect

from app.api.v1 import rainpath as api
from app.services import dem_source
from app.services import rainpath_river as rr

Z = 12


@pytest.fixture(autouse=True)
def _aws_by_default(monkeypatch):
    """默认不去探测 Mapterhorn 覆盖（不联网）；需要的用例自己覆盖 _pick_source。"""
    async def pick(prefer, lon, lat):
        return dem_source.AWS
    monkeypatch.setattr(api, "_pick_source", pick)


def _tile(tx, ty):
    gx, _ = np.meshgrid(np.arange(256) + tx * 256, np.arange(256) + ty * 256)
    return np.maximum(2400 - gx, 0).astype(np.float32) * 1.0  # 向东下降，x≥2400 为海平面（tile x=9 起）


def _client(monkeypatch, ctx=None, coast=True, tile_fn=None, ways=None):
    async def fake_tile(_c, z, x, y, src=None):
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
    async def none_tile(_c, z, x, y, src=None):
        return False
    monkeypatch.setattr(api, "_get_tile", none_tile)
    app = FastAPI()
    app.include_router(api.router)
    ev = _events(TestClient(app).get("/terrain/rain-path/stream", params={"lon": 10, "lat": 10}))
    assert ev[-1]["type"] == "error" and "DEM" in ev[-1]["error"]


@pytest.mark.parametrize("phase", ["trace", "context"])
@pytest.mark.parametrize("asgi_version", ["2.3", "2.4"])
async def test_stream_disconnect_cancels_active_stage(monkeypatch, phase, asgi_version):
    cancelled = asyncio.Event()
    disconnected = asyncio.Event()
    finished = asyncio.Event()
    release = asyncio.Event()

    async def wait_for_disconnect(emit):
        emit({"type": "progress", "stage": "disconnect-test"})
        try:
            await release.wait()
        except asyncio.CancelledError:
            cancelled.set()
            raise
        finally:
            finished.set()

    async def trace(_lon, _lat, _z, emit, _dem):
        if phase == "trace":
            await wait_for_disconnect(emit)
        return {"coords": [[0, 0], [0, 0.1]]}

    async def context(_coords, emit, _sea):
        await wait_for_disconnect(emit)
        return {}

    async def receive():
        await disconnected.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        if b"disconnect-test" in message.get("body", b""):
            if asgi_version == "2.4":
                raise OSError("Client closed the stream")
            disconnected.set()
            await asyncio.Future()

    monkeypatch.setattr(api, "_run_trace", trace)
    monkeypatch.setattr(api, "_run_context", context)
    response = await api.rain_path_stream(lon=0, lat=0, z=None, dem="aws")
    scope = {"type": "http", "asgi": {"spec_version": asgi_version}}
    try:
        if asgi_version == "2.4":
            with pytest.raises(ClientDisconnect):
                await asyncio.wait_for(response(scope, receive, send), timeout=2)
        else:
            await asyncio.wait_for(response(scope, receive, send), timeout=2)
        assert cancelled.is_set()
    finally:
        release.set()
        await asyncio.wait_for(finished.wait(), timeout=2)
        await response.body_iterator.aclose()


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


# ───────────── Mapterhorn（512 px）选源与回退 ─────────────

def _mh_tile(tx, ty):
    gx, _ = np.meshgrid(np.arange(512) + tx * 512, np.arange(512) + ty * 512)
    return np.maximum(2400 - gx, 0).astype(np.float32)


def _mh_client(monkeypatch, covered_x_max=None, picked=True):
    """picked=True：_pick_source 返回 Mapterhorn；covered_x_max：Mapterhorn 瓦片 x 超过它就 404（False）。"""
    async def fake_tile(_c, z, x, y, src=None):
        if src is not None and src.name == "mapterhorn":
            if covered_x_max is not None and x > covered_x_max:
                return False
            return _mh_tile(x, y)
        return _tile(x, y)

    async def pick(prefer, lon, lat):
        return dem_source.mapterhorn_source() if picked and prefer != "aws" else dem_source.AWS

    async def fake_coast(_lon, _lat):
        return True

    async def fake_load(net, cell):
        net.add_ways([], cell)

    monkeypatch.setattr(api, "_get_tile", fake_tile)
    monkeypatch.setattr(api, "_pick_source", pick)
    monkeypatch.setattr(api, "_coast_near", fake_coast)
    monkeypatch.setattr(api, "_NET", rr.RiverNet())
    monkeypatch.setattr(api, "_load_cell", fake_load)
    app = FastAPI()
    app.include_router(api.router)
    return TestClient(app)


def _mh_start():
    from app.services import rainpath as rp
    return rp.pixel_to_lonlat(700.5, 1_500_000.5, 13, 512)


def test_mapterhorn_512px_tiles_trace_to_the_sea_and_report_source(monkeypatch):
    lon, lat = _mh_start()
    d = _mh_client(monkeypatch).get("/terrain/rain-path", params={"lon": lon, "lat": lat}).json()
    assert d["stop"] == "sea"
    assert d["dem"]["name"] == "mapterhorn" and d["dem"]["tile_size"] == 512 and d["dem"]["zoom"] == 13
    assert "Mapterhorn" in d["dem"]["source"] and not d["notes"]
    # 长度按 512 像素的地面分辨率换算：z13/512 ≈ 9.6 m/像素（×cos 纬度），东向约 1700 像素
    from app.services import rainpath as rp
    expect_km = 1700 * rp.metres_per_pixel(lat, 13, 512) / 1000
    assert abs(d["length_km"] - expect_km) / expect_km < 0.1


def test_mapterhorn_coverage_edge_falls_back_to_aws_with_a_note(monkeypatch):
    lon, lat = _mh_start()
    d = _mh_client(monkeypatch, covered_x_max=2).get("/terrain/rain-path", params={"lon": lon, "lat": lat}).json()
    assert d["dem"]["name"] == "aws" and d["dem"]["tile_size"] == 256
    assert any("退回 AWS" in n for n in d["notes"])
    assert d["stop"] in ("sea", "sea_unverified", "lowland", "lowland_flat", "sink", "max_steps")


def test_dem_aws_forces_aws_even_when_mapterhorn_is_available(monkeypatch):
    lon, lat = _mh_start()
    d = _mh_client(monkeypatch).get("/terrain/rain-path", params={"lon": lon, "lat": lat, "dem": "aws"}).json()
    assert d["dem"]["name"] == "aws"


def test_legacy_z_param_means_aws_at_that_zoom(monkeypatch):
    lon, lat = _mh_start()
    d = _mh_client(monkeypatch).get("/terrain/rain-path", params={"lon": lon, "lat": lat, "z": 12}).json()
    assert d["dem"]["name"] == "aws" and d["dem"]["zoom"] == 12


def test_mapterhorn_tiles_are_cached_separately_from_aws(monkeypatch):
    api._TILES.clear()
    import asyncio
    calls = []

    class R:
        status_code = 200
        content = b"x"
        def raise_for_status(self): pass

    class C:
        async def get(self, url):
            calls.append(url)
            return R()

    monkeypatch.setattr(api, "decode_terrarium", lambda b, size=256: np.zeros((size, size), dtype=np.float32))
    mh = dem_source.mapterhorn_source()
    a1 = asyncio.run(api._get_tile(C(), 13, 1, 1, mh))
    a2 = asyncio.run(api._get_tile(C(), 13, 1, 1, dem_source.AWS))
    assert a1.shape == (512, 512) and a2.shape == (256, 256)
    assert calls[0].startswith("https://tiles.mapterhorn.com/13/1/1.webp") and "amazonaws" in calls[1]
