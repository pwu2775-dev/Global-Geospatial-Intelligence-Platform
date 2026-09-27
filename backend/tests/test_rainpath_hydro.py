import asyncio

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
