"""Tests for the bounded Overpass query proxy."""

from __future__ import annotations

import httpx
import pytest

from app.api.v1 import osint
from app.api.v1.osint import _OverpassTooLarge, _validate_overpass_query


def query(body: str, timeout: int = 25) -> str:
    return f"[out:json][timeout:{timeout}];\n({body}\n);\nout geom;"


@pytest.mark.parametrize(
    "body",
    [
        'node["amenity"="hospital"](30.0,120.0,31.0,121.0);',
        'way["landuse"="military"](30,120,30.5,120.5);node["military"](30,120,30.5,120.5);',
        'relation["building"]["type"="multipolygon"](30,120,30.2,120.2);',
        'node["amenity"~"bank|atm"](30,120,30.2,120.2);',
    ],
)
def test_validate_overpass_accepts_tagged_bbox_queries(body: str):
    assert _validate_overpass_query(query(body)) is None


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        ("node[amenity=hospital];out;", "格式"),
        (query('node["amenity"="hospital"];'), "selector"),
        (query("node(30,120,31,121);"), "selector"),
        (query('node["amenity"="hospital"](-91,120,31,121);'), "bbox"),
        (query('node["amenity"="hospital"](31,120,30,121);'), "bbox"),
        (query('node["amenity"="hospital"](20,100,30,120);'), "范围"),
        (query('node[around:500](30,120,31,121);'), "selector"),
        (query('area["name"="London"]->.a;'), "selector"),
        (query('node["amenity"="hospital"](30,120,31,121);>;'), "selector"),
        (query('node["amenity"="hospital"](30,120,31,121);', timeout=90), "timeout"),
    ],
)
def test_validate_overpass_rejects_expensive_or_unbounded_queries(raw: str, reason: str):
    error = _validate_overpass_query(raw)
    assert error is not None
    assert reason in error


def test_validate_overpass_limits_selector_count():
    body = "".join(
        'node["amenity"="hospital"](30,120,30.1,120.1);' for _ in range(13)
    )
    assert "数量" in (_validate_overpass_query(query(body)) or "")


def test_validate_overpass_limits_query_length():
    raw = query('node["name"="' + "x" * 4100 + '"](30,120,30.1,120.1);')
    assert "过长" in (_validate_overpass_query(raw) or "")


# ── _fetch_overpass_json 多镜像容错（真实复现过：本地代理常把 overpass-api.de ──
# 按 SNI 拦截，本网络下直连它会 100% 超时/连接失败；不打真实网络，用假
# httpx.AsyncClient 模拟"第一个镜像连不上、第二个镜像能用"。

class _FakeStreamResponse:
    def __init__(self, chunks: list[bytes], status: int = 200):
        self._chunks = chunks
        self._status = status

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def raise_for_status(self):
        if self._status >= 400:
            raise httpx.HTTPStatusError("boom", request=httpx.Request("POST", "http://x"),
                                         response=httpx.Response(self._status))

    async def aiter_bytes(self, chunk_size: int = 65536):
        for chunk in self._chunks:
            yield chunk


class _FakeAsyncClient:
    """按 url 分发预设行为；未登记的 url 一律抛连接失败（模拟镜像不可达）。"""

    behaviors: dict[str, object] = {}

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def stream(self, method: str, url: str, **kwargs):
        behavior = self.behaviors.get(url)
        if behavior is None:
            raise httpx.ConnectError("mirror unreachable")
        return behavior


@pytest.fixture(autouse=True)
def _reset_overpass_mirror_state(monkeypatch):
    monkeypatch.setattr(osint, "_overpass_ok_mirror", None)
    _FakeAsyncClient.behaviors = {}
    yield
    _FakeAsyncClient.behaviors = {}


async def test_fetch_overpass_json_falls_back_to_next_reachable_mirror(monkeypatch):
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
    ok_mirror = osint._OVERPASS_MIRRORS[1]
    _FakeAsyncClient.behaviors = {ok_mirror: _FakeStreamResponse([b'{"elements": []}'])}

    data = await osint._fetch_overpass_json("[out:json][timeout:25];(node(1,1,2,2););out geom;")

    assert data == {"elements": []}
    assert osint._overpass_ok_mirror == ok_mirror


async def test_fetch_overpass_json_remembers_last_good_mirror_and_tries_it_first(monkeypatch):
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
    ok_mirror = osint._OVERPASS_MIRRORS[2]
    calls: list[str] = []
    real_stream = _FakeAsyncClient.stream

    def tracking_stream(self, method, url, **kwargs):
        calls.append(url)
        return real_stream(self, method, url, **kwargs)

    monkeypatch.setattr(_FakeAsyncClient, "stream", tracking_stream)
    _FakeAsyncClient.behaviors = {ok_mirror: _FakeStreamResponse([b'{"elements": []}'])}

    await osint._fetch_overpass_json("q1")
    calls.clear()
    await osint._fetch_overpass_json("q2")

    assert calls == [ok_mirror]  # 第二次请求直接命中记住的镜像，不再从头试第一个


async def test_fetch_overpass_json_raises_when_all_mirrors_unreachable(monkeypatch):
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
    _FakeAsyncClient.behaviors = {}
    with pytest.raises(httpx.HTTPError):
        await osint._fetch_overpass_json("q")


async def test_fetch_overpass_json_raises_too_large_without_trying_other_mirrors(monkeypatch):
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
    first_mirror = osint._OVERPASS_MIRRORS[0]
    oversized = [b"x" * (osint._OVERPASS_MAX_RESPONSE_BYTES + 1)]
    _FakeAsyncClient.behaviors = {
        first_mirror: _FakeStreamResponse(oversized),
        osint._OVERPASS_MIRRORS[1]: _FakeStreamResponse([b'{"elements": []}']),
    }

    with pytest.raises(_OverpassTooLarge):
        await osint._fetch_overpass_json("q")
    # 没有因为"太大"就换下一个镜像重试——太大是该镜像的真实结果，不是连通性问题
    assert osint._overpass_ok_mirror is None
