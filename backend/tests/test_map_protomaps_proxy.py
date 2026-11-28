"""Protomaps daily build 的同源 Range 代理（network mocked）。

build.protomaps.com 的 CORS 只放行 localhost:3000/5173 这类开发端口；桌面版（127.0.0.1:47615）
和任何部署地址直连都会被 403，底图静默回落到默认深色样式。所以前端改走后端代理。
"""

from __future__ import annotations

from unittest.mock import AsyncMock

import httpx
import pytest

from app.api.v1 import map as map_api


@pytest.fixture(autouse=True)
def clear_cache():
    map_api._TILE_CACHE.clear()
    yield
    map_api._TILE_CACHE.clear()


def _upstream(status=206, body=b"PMTiles", headers=None):
    h = {"content-type": "application/octet-stream", "content-range": "bytes 0-6/1000", "etag": '"abc"'}
    h.update(headers or {})
    return httpx.Response(status, content=body, headers=h, request=httpx.Request("GET", "https://build.protomaps.com/x"))


async def test_forwards_range_and_returns_partial_content(monkeypatch):
    get = AsyncMock(return_value=_upstream())
    monkeypatch.setattr(map_api._TILE_HTTP, "get", get)

    r = await map_api.protomaps_build("20261127", range="bytes=0-6")

    assert r.status_code == 206
    assert r.body == b"PMTiles"
    assert r.headers["content-range"] == "bytes 0-6/1000"
    assert r.headers["etag"] == '"abc"'
    url = get.call_args.args[0]
    assert url == "https://build.protomaps.com/20261127.pmtiles"
    assert get.call_args.kwargs["headers"]["Range"] == "bytes=0-6"


async def test_requires_range_header():
    # 整个归档上百 GB，不带 Range 的请求绝不转发
    r = await map_api.protomaps_build("20261127", range=None)
    assert r.status_code == 416


async def test_rejects_bad_build_name_and_oversized_range():
    assert (await map_api.protomaps_build("../etc", range="bytes=0-1")).status_code == 400
    assert (await map_api.protomaps_build("20261127", range="bytes=0-99999999")).status_code == 416
    assert (await map_api.protomaps_build("20261127", range="bytes=5-")).status_code == 416


async def test_upstream_404_passes_through_for_build_probing(monkeypatch):
    monkeypatch.setattr(map_api._TILE_HTTP, "get", AsyncMock(return_value=_upstream(404, b"")))
    r = await map_api.protomaps_build("20261101", range="bytes=0-0")
    assert r.status_code == 404


async def test_repeated_range_is_served_from_cache(monkeypatch):
    get = AsyncMock(return_value=_upstream())
    monkeypatch.setattr(map_api._TILE_HTTP, "get", get)
    await map_api.protomaps_build("20261127", range="bytes=0-6")
    r = await map_api.protomaps_build("20261127", range="bytes=0-6")
    assert r.status_code == 206 and r.body == b"PMTiles"
    assert get.await_count == 1
