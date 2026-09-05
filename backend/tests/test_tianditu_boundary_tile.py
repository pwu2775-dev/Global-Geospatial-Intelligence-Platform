"""天地图"全球境界"官方边界瓦片代理：/map/tile/tianditu-boundary/{z}/{x}/{y}.png"""

from __future__ import annotations

import httpx
import pytest

from app.api.v1 import map as map_api


def _mock_client(monkeypatch, handler):
    real_async_client = httpx.AsyncClient
    requests: list[httpx.Request] = []

    def recording_handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return handler(request)

    def client_factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(recording_handler)
        return real_async_client(*args, **kwargs)

    monkeypatch.setattr(map_api.httpx, "AsyncClient", client_factory)
    return requests


async def test_tianditu_boundary_tile_returns_404_when_key_not_configured(monkeypatch):
    monkeypatch.setattr(map_api.settings, "tianditu_api_key", "", raising=False)
    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 404


async def test_tianditu_boundary_tile_rejects_zoom_out_of_range(monkeypatch):
    monkeypatch.setattr(map_api.settings, "tianditu_api_key", "fake-key", raising=False)
    resp = await map_api.tianditu_boundary_tile(z=25, x=0, y=0)
    assert resp.status_code == 400


async def test_tianditu_boundary_tile_forwards_key_and_coordinates(monkeypatch):
    monkeypatch.setattr(map_api.settings, "tianditu_api_key", "secret-tk", raising=False)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["tk"] == "secret-tk"
        assert request.url.params["LAYER"] == "ibo"
        assert request.url.params["TILEMATRIXSET"] == "w"
        assert request.url.params["TILEMATRIX"] == "4"
        assert request.url.params["TILEROW"] == "5"
        assert request.url.params["TILECOL"] == "10"
        return httpx.Response(200, content=b"\x89PNG-fake-tile-bytes", headers={"content-type": "image/png"})

    _mock_client(monkeypatch, handler)

    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 200
    assert resp.body == b"\x89PNG-fake-tile-bytes"


async def test_tianditu_boundary_tile_returns_404_on_upstream_miss(monkeypatch):
    monkeypatch.setattr(map_api.settings, "tianditu_api_key", "secret-tk", raising=False)
    _mock_client(monkeypatch, lambda r: httpx.Response(404))

    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 404


async def test_tianditu_boundary_tile_returns_502_when_upstream_unreachable(monkeypatch):
    monkeypatch.setattr(map_api.settings, "tianditu_api_key", "secret-tk", raising=False)

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("boom", request=request)

    _mock_client(monkeypatch, handler)

    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 502
