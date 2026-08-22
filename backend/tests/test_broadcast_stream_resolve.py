"""Security tests for the broadcast playlist resolver."""

from __future__ import annotations

from collections.abc import Callable

import httpx
import pytest

from app.api.v1 import broadcast

_ALLOWED_URL = "http://yp.shoutcast.com/sbin/tunein-station.pls?id=123"


def install_transport(
    monkeypatch: pytest.MonkeyPatch,
    handler: Callable[[httpx.Request], httpx.Response],
):
    """Route broadcast's AsyncClient through an in-memory transport."""
    real_async_client = httpx.AsyncClient
    requests: list[httpx.Request] = []
    client_options: list[dict] = []

    def recording_handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return handler(request)

    def client_factory(*args, **kwargs):
        client_options.append(dict(kwargs))
        kwargs["transport"] = httpx.MockTransport(recording_handler)
        return real_async_client(*args, **kwargs)

    monkeypatch.setattr(broadcast.httpx, "AsyncClient", client_factory)
    return requests, client_options


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/secret",
        "http://[::1]/secret",
        "http://10.0.0.1/secret",
        "https://example.com/list.pls",
        "file:///etc/passwd",
        "ftp://yp.shoutcast.com/sbin/tunein-station.pls?id=1",
        "http://yp.shoutcast.com/other?id=1",
        "http://yp.shoutcast.com/sbin/tunein-station.pls",
        "http://yp.shoutcast.com/sbin/tunein-station.pls?id=abc",
        "http://yp.shoutcast.com/sbin/tunein-station.pls?id=1&id=2",
        "http://yp.shoutcast.com/sbin/tunein-station.pls?id=1&extra=2",
        "http://yp.shoutcast.com:8080/sbin/tunein-station.pls?id=1",
        "http://user@yp.shoutcast.com/sbin/tunein-station.pls?id=1",
        "http://yp.shoutcast.com/sbin/tunein-station.pls?id=1#fragment",
    ],
)
async def test_stream_resolve_rejects_non_shoutcast_urls_without_request(
    monkeypatch: pytest.MonkeyPatch,
    url: str,
):
    requests, _ = install_transport(
        monkeypatch,
        lambda request: httpx.Response(500, request=request),
    )

    result = await broadcast.stream_resolve(url=url)

    assert result == {"url": None}
    assert requests == []


@pytest.mark.asyncio
@pytest.mark.parametrize("scheme", ["http", "https"])
async def test_stream_resolve_parses_allowed_playlist_without_redirects(
    monkeypatch: pytest.MonkeyPatch,
    scheme: str,
):
    requests, options = install_transport(
        monkeypatch,
        lambda request: httpx.Response(
            200,
            content=b"[playlist]\nFile1=https://stream.example/live\n",
            request=request,
        ),
    )

    result = await broadcast.stream_resolve(
        url=f"{scheme}://yp.shoutcast.com/sbin/tunein-station.pls?id=123"
    )

    assert result == {"url": "https://stream.example/live"}
    assert len(requests) == 1
    assert options[0]["follow_redirects"] is False


@pytest.mark.asyncio
async def test_stream_resolve_does_not_follow_redirect_to_private_host(
    monkeypatch: pytest.MonkeyPatch,
):
    requests, _ = install_transport(
        monkeypatch,
        lambda request: httpx.Response(
            302,
            headers={"location": "http://127.0.0.1/internal"},
            request=request,
        ),
    )

    result = await broadcast.stream_resolve(url=_ALLOWED_URL)

    assert result == {"url": None}
    assert [str(request.url) for request in requests] == [_ALLOWED_URL]


@pytest.mark.asyncio
async def test_stream_resolve_rejects_playlist_over_128_kib(
    monkeypatch: pytest.MonkeyPatch,
):
    oversized = b"#" * (128 * 1024 + 1) + b"\nFile1=https://stream.example/late\n"
    install_transport(
        monkeypatch,
        lambda request: httpx.Response(200, content=oversized, request=request),
    )

    result = await broadcast.stream_resolve(url=_ALLOWED_URL)

    assert result == {"url": None}


@pytest.mark.asyncio
async def test_stream_resolve_skips_non_http_candidates(
    monkeypatch: pytest.MonkeyPatch,
):
    playlist = (
        "[playlist]\n"
        "File1=ftp://stream.example/invalid\n"
        "File2=file:///tmp/invalid\n"
        "File3=https://stream.example/live\n"
    ).encode()
    install_transport(
        monkeypatch,
        lambda request: httpx.Response(200, content=playlist, request=request),
    )

    result = await broadcast.stream_resolve(url=_ALLOWED_URL)

    assert result == {"url": "https://stream.example/live"}


@pytest.mark.asyncio
async def test_stream_resolve_returns_none_without_http_candidate(
    monkeypatch: pytest.MonkeyPatch,
):
    install_transport(
        monkeypatch,
        lambda request: httpx.Response(
            200,
            content=b"File1=ftp://stream.example/invalid\n",
            request=request,
        ),
    )

    result = await broadcast.stream_resolve(url=_ALLOWED_URL)

    assert result == {"url": None}
