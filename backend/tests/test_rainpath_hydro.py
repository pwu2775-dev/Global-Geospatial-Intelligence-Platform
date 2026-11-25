import asyncio
from types import SimpleNamespace

from app.api.v1 import rainpath as api


class FakeResp:
    def __init__(self, data, status=200):
        self._d, self.status_code = data, status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError("http")

    def json(self):
        return self._d


def fake_client_factory(flood, marine):
    class C:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def get(self, url, params=None):
            r = flood if "flood" in url else marine
            if isinstance(r, Exception):
                raise r
            return FakeResp(r)
    return C


COORDS = [[113.0 + i * 0.01, 22.0, 5.0] for i in range(10)]
CUM = [i * 1.0 for i in range(10)]


def test_hydrology_samples_four_points_and_sst(monkeypatch):
    flood = [{"longitude": 113.0, "latitude": 22.0, "daily": {"river_discharge": [10, 11, 12, 13, 14, 15, 16, 17], "river_discharge_max": [1, 1, 1, 20, 30, 25, 20, 15]}}
             for _ in range(4)]
    marine = {"current": {"sea_surface_temperature": 24.6}}
    monkeypatch.setattr(api.httpx, "AsyncClient", fake_client_factory(flood, marine))
    h = asyncio.run(api._hydrology(COORDS, CUM, True))
    assert len(h["discharge"]) == 4 and h["discharge"][0]["current"] == 13 and h["discharge"][0]["forecast_max"] == 30
    assert h["discharge"][0]["past_mean"] == 11
    assert h["sst"]["value"] == 24.6
    assert "水温" in h["caveat"]


def test_hydrology_degrades_per_source(monkeypatch):
    monkeypatch.setattr(api.httpx, "AsyncClient", fake_client_factory(RuntimeError("boom"), {"current": {"sea_surface_temperature": None}}))
    h = asyncio.run(api._hydrology(COORDS, CUM, True))
    assert h["discharge"] == [] and h["sst"] is None and any("GloFAS" in n for n in h["notes"])


def test_hydrology_skips_sst_inland(monkeypatch):
    called = []
    class C(fake_client_factory({"daily": {}}, {})):
        async def get(self, url, params=None):
            called.append(url)
            return FakeResp({"daily": {}})
    monkeypatch.setattr(api.httpx, "AsyncClient", C)
    asyncio.run(api._hydrology(COORDS, CUM, False))
    assert not any("marine" in u for u in called)


async def test_context_cache_distinguishes_paths_with_the_same_endpoints(monkeypatch):
    async def overpass(_query):
        return {"elements": []}

    async def admin(_client, _lon, _lat):
        return None

    async def hydrology(coords, _cumulative, _sea):
        return {"discharge": [{"lat": coords[1][1]}]}

    async def no_sleep(_seconds):
        pass

    monkeypatch.setattr(api, "_overpass", overpass)
    monkeypatch.setattr(api, "_admin_at", admin)
    monkeypatch.setattr(api, "_hydrology", hydrology)
    monkeypatch.setattr(api, "asyncio", SimpleNamespace(gather=asyncio.gather, sleep=no_sleep))
    monkeypatch.setattr(api, "_CTX_CACHE", type(api._CTX_CACHE)())

    north_path = api.CtxBody(coords=[[113.0, 22.0], [113.1, 22.1], [113.2, 22.0]])
    south_path = api.CtxBody(coords=[[113.0, 22.0], [113.1, 21.9], [113.2, 22.0]])
    north = await api.rain_path_context(north_path)
    south = await api.rain_path_context(south_path)

    assert north["hydrology"]["discharge"][0]["lat"] == 22.1
    assert south["hydrology"]["discharge"][0]["lat"] == 21.9
