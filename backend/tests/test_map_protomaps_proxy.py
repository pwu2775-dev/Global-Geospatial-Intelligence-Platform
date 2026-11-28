"""Protomaps daily build 的同源 Range 代理（network mocked）。

build.protomaps.com 的 CORS 只放行 localhost:3000/5173 这类开发端口；桌面版（127.0.0.1:47615）
和任何部署地址直连都会被 403，底图静默回落到默认深色样式。所以前端改走后端代理。

上游归档整份上百 GB：代理必须流式转发、边读边限长——上游无视 Range 返回 200 全量时，
绝不允许把整份响应读进内存（审查报告 2.8）。
"""

from __future__ import annotations

import httpx
import pytest

from app.api.v1 import map as map_api


@pytest.fixture(autouse=True)
def clear_cache():
    map_api._TILE_CACHE.clear()
    yield
    map_api._TILE_CACHE.clear()


def _client(handler) -> httpx.AsyncClient:
    """带 MockTransport 的真实 AsyncClient——端点走 httpx 原生 stream 接口。"""
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def _upstream(status=206, body=b"PMTiles", headers=None):
    h = {"content-type": "application/octet-stream", "content-range": "bytes 0-6/1000", "etag": '"abc"'}
    h.update(headers or {})
    return httpx.Response(status, content=body, headers=h, request=httpx.Request("GET", "https://build.protomaps.com/x"))


async def test_forwards_range_and_returns_partial_content(monkeypatch):
    seen: dict = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["range"] = request.headers.get("range")
        return _upstream()

    monkeypatch.setattr(map_api, "_TILE_HTTP", _client(handler))

    r = await map_api.protomaps_build("20261127", range="bytes=0-6")

    assert r.status_code == 206
    assert r.body == b"PMTiles"
    assert r.headers["content-range"] == "bytes 0-6/1000"
    assert r.headers["etag"] == '"abc"'
    assert seen["url"] == "https://build.protomaps.com/20261127.pmtiles"
    assert seen["range"] == "bytes=0-6"


async def test_requires_range_header():
    # 整个归档上百 GB，不带 Range 的请求绝不转发
    r = await map_api.protomaps_build("20261127", range=None)
    assert r.status_code == 416


async def test_rejects_bad_build_name_and_oversized_range():
    assert (await map_api.protomaps_build("../etc", range="bytes=0-1")).status_code == 400
    assert (await map_api.protomaps_build("20261127", range="bytes=0-99999999")).status_code == 416
    assert (await map_api.protomaps_build("20261127", range="bytes=5-")).status_code == 416


async def test_upstream_404_passes_through_for_build_probing(monkeypatch):
    monkeypatch.setattr(map_api, "_TILE_HTTP", _client(lambda request: _upstream(404, b"")))
    r = await map_api.protomaps_build("20261101", range="bytes=0-0")
    assert r.status_code == 404


async def test_repeated_range_is_served_from_cache(monkeypatch):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        return _upstream()

    monkeypatch.setattr(map_api, "_TILE_HTTP", _client(handler))
    await map_api.protomaps_build("20261127", range="bytes=0-6")
    r = await map_api.protomaps_build("20261127", range="bytes=0-6")
    assert r.status_code == 206 and r.body == b"PMTiles"
    assert calls["n"] == 1


# ── 上游无视 Range：绝不整份读进内存 ─────────────────────────────────────────

def _stream_response(chunks, *, status=200, headers=None):
    """content 为惰性异步生成器的流式 Response，配合 pulled 计数器统计端点实际读取的块数。"""
    pulled = {"n": 0}

    async def gen():
        for _chunk in chunks:
            pulled["n"] += 1
            yield _chunk

    h = {"content-type": "application/octet-stream"}
    h.update(headers or {})
    return httpx.Response(status, content=gen(), headers=h,
                          request=httpx.Request("GET", "https://build.protomaps.com/x")), pulled


async def test_upstream_ignoring_range_aborts_early_with_502(monkeypatch):
    """上游无视 Range 返回 200 且正文远大于请求范围：立刻中断，读取字节数有上限。"""
    chunks = [b"x" * 65536] * 4096          # 相当于 256 MB 的"全量"流
    resp, pulled = _stream_response(chunks)
    monkeypatch.setattr(map_api, "_TILE_HTTP", _client(lambda request: resp))

    r = await map_api.protomaps_build("20261127", range="bytes=0-99")

    assert r.status_code == 502
    assert b"upstream ignored Range" in r.body
    # 请求范围 100 字节：读满 100 后必须停，绝不把 256 MB 的流读完
    assert pulled["n"] <= 2


async def test_oversized_content_length_is_rejected_without_reading_body(monkeypatch):
    """Content-Length 已知且超长（上游无视 Range 的另一种形态）→ 不读正文直接 502。"""
    resp, pulled = _stream_response([b"x" * 65536] * 4096,
                                    headers={"content-length": str(100 * 1024 * 1024 * 1024)})
    monkeypatch.setattr(map_api, "_TILE_HTTP", _client(lambda request: resp))

    r = await map_api.protomaps_build("20261127", range="bytes=0-99")

    assert r.status_code == 502
    assert b"upstream ignored Range" in r.body
    assert pulled["n"] == 0                  # 一个字节都没读
