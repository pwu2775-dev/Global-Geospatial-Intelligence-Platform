"""天地图影像（卫星）瓦片代理：/map/tile/tianditu-satellite/{z}/{x}/{y}.jpg"""

from __future__ import annotations

import httpx

from app.api.v1 import map as map_api
from app.config import settings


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


async def test_tianditu_satellite_tile_returns_404_when_key_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "", raising=False)
    resp = await map_api.tianditu_satellite_tile(z=4, x=10, y=5)
    assert resp.status_code == 404


async def test_tianditu_satellite_tile_rejects_zoom_out_of_range(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "fake-key", raising=False)
    resp = await map_api.tianditu_satellite_tile(z=25, x=0, y=0)
    assert resp.status_code == 400


async def test_tianditu_satellite_tile_forwards_img_layer_and_coordinates(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["tk"] == "secret-tk"
        assert request.url.params["LAYER"] == "img"          # 卫星影像图层
        assert request.url.params["TILEMATRIXSET"] == "w"
        assert request.url.params["TILEMATRIX"] == "12"
        assert request.url.params["TILEROW"] == "1660"
        assert request.url.params["TILECOL"] == "3374"
        return httpx.Response(200, content=b"\xff\xd8fake-jpeg", headers={"content-type": "image/jpg"})

    _mock_client(monkeypatch, handler)
    resp = await map_api.tianditu_satellite_tile(z=12, x=3374, y=1660)
    assert resp.status_code == 200
    assert resp.body == b"\xff\xd8fake-jpeg"


async def test_tianditu_satellite_tile_returns_404_on_upstream_miss(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    _mock_client(monkeypatch, lambda r: httpx.Response(404))
    resp = await map_api.tianditu_satellite_tile(z=12, x=3374, y=1660)
    assert resp.status_code == 404


async def test_tianditu_satellite_tile_sends_browser_user_agent(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["ua"] = request.headers.get("user-agent", "")
        return httpx.Response(200, content=b"jpeg", headers={"content-type": "image/jpg"})

    _mock_client(monkeypatch, handler)
    await map_api.tianditu_satellite_tile(z=12, x=3374, y=1660)
    assert seen["ua"].startswith("Mozilla/5.0") and "GGIP" not in seen["ua"]


async def test_tianditu_satellite_tile_surfaces_rejection_as_502(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    _mock_client(monkeypatch, lambda r: httpx.Response(403, json={"code": 301012, "msg": "权限类型错误"}))
    resp = await map_api.tianditu_satellite_tile(z=12, x=3374, y=1660)
    assert resp.status_code == 502 and b"301012" in resp.body