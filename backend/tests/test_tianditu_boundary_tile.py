"""天地图"全球境界"官方边界瓦片代理：/map/tile/tianditu-boundary/{z}/{x}/{y}.png"""

from __future__ import annotations

import httpx
import pytest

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


async def test_tianditu_boundary_tile_returns_404_when_key_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "", raising=False)
    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 404


async def test_tianditu_boundary_tile_rejects_zoom_out_of_range(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "fake-key", raising=False)
    resp = await map_api.tianditu_boundary_tile(z=25, x=0, y=0)
    assert resp.status_code == 400


async def test_tianditu_boundary_tile_forwards_key_and_coordinates(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)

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
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    _mock_client(monkeypatch, lambda r: httpx.Response(404))

    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 404


async def test_tianditu_boundary_tile_returns_502_when_upstream_unreachable(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("boom", request=request)

    _mock_client(monkeypatch, handler)

    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 502


async def test_tianditu_boundary_tile_sends_browser_user_agent(monkeypatch):
    """浏览器端密钥会拒绝非浏览器 UA（403 code 301012），代理必须带浏览器 UA。"""
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["ua"] = request.headers.get("user-agent", "")
        return httpx.Response(200, content=b"png", headers={"content-type": "image/png"})

    _mock_client(monkeypatch, handler)
    await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert seen["ua"].startswith("Mozilla/5.0") and "GGIP" not in seen["ua"]


async def test_tianditu_boundary_tile_surfaces_upstream_rejection_as_502(monkeypatch):
    """密钥类型/白名单/额度问题：上游 403 + JSON，不能伪装成 404，要带原因返回 502。"""
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    _mock_client(monkeypatch, lambda r: httpx.Response(403, json={"code": 301012, "msg": "权限类型错误"}))
    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 502 and b"301012" in resp.body


async def test_tianditu_boundary_tile_json_body_with_200_is_rejection_too(monkeypatch):
    monkeypatch.setattr(settings, "tianditu_api_key", "secret-tk", raising=False)
    _mock_client(monkeypatch, lambda r: httpx.Response(200, json={"code": 1}))
    resp = await map_api.tianditu_boundary_tile(z=4, x=10, y=5)
    assert resp.status_code == 502
