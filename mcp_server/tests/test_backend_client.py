from __future__ import annotations

import json

import httpx
import pytest

from backend_client import BackendClient, BackendError


def make_client(handler, **kwargs) -> BackendClient:
    """用传入的传输层模拟后端，确保测试只覆盖客户端的归一逻辑。"""
    return BackendClient(
        "http://backend.test/api/v1",
        client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        **kwargs,
    )


@pytest.mark.asyncio
async def test_get_drops_none_params_and_returns_backend_response() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/v1/catalog"
        assert request.url.params == httpx.QueryParams({"keep": "value"})
        return httpx.Response(200, json={"layers": []})

    backend = make_client(handler)
    try:
        response = await backend.get("/catalog", {"keep": "value", "skip": None})
    finally:
        await backend.aclose()

    assert response.data == {"layers": []}
    assert response.status == 200
    assert response.elapsed_ms >= 0


@pytest.mark.asyncio
async def test_post_sends_json_body() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert json.loads(request.content) == {"bbox": [1, 2, 3, 4]}
        return httpx.Response(201, json={"created": True})

    backend = make_client(handler)
    try:
        response = await backend.post("layers", {"bbox": [1, 2, 3, 4]})
    finally:
        await backend.aclose()

    assert response.data == {"created": True}
    assert response.status == 201


@pytest.mark.asyncio
async def test_timeout_becomes_retryable_upstream_timeout() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    backend = make_client(handler)
    try:
        with pytest.raises(BackendError) as caught:
            await backend.get("catalog")
    finally:
        await backend.aclose()

    assert caught.value.kind == "upstream_timeout"
    assert caught.value.retryable is True
    assert caught.value.upstream_status is None


@pytest.mark.asyncio
async def test_transport_error_becomes_retryable_upstream_error() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    backend = make_client(handler)
    try:
        with pytest.raises(BackendError) as caught:
            await backend.get("catalog")
    finally:
        await backend.aclose()

    assert caught.value.kind == "upstream_error"
    assert caught.value.retryable is True
    assert caught.value.upstream_status is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status", "kind", "retryable"),
    [
        (400, "invalid_params", False),
        (422, "invalid_params", False),
        (401, "not_authorized", False),
        (403, "not_authorized", False),
        (404, "unknown_layer", False),
        (429, "upstream_error", False),
        (500, "upstream_error", True),
        (503, "upstream_error", True),
    ],
)
async def test_http_statuses_are_normalized(
    status: int, kind: str, retryable: bool
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"detail": "failure"})

    backend = make_client(handler)
    try:
        with pytest.raises(BackendError) as caught:
            await backend.get("catalog")
    finally:
        await backend.aclose()

    assert caught.value.kind == kind
    assert caught.value.retryable is retryable
    assert caught.value.upstream_status == status


@pytest.mark.asyncio
async def test_response_larger_than_max_bytes_is_rejected() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"x" * 17)

    backend = make_client(handler, max_bytes=16)
    try:
        with pytest.raises(BackendError) as caught:
            await backend.get("catalog")
    finally:
        await backend.aclose()

    assert caught.value.kind == "upstream_error"
    assert caught.value.retryable is False
    assert "16" in caught.value.message


@pytest.mark.asyncio
async def test_invalid_json_becomes_non_retryable_upstream_error() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"not json")

    backend = make_client(handler)
    try:
        with pytest.raises(BackendError) as caught:
            await backend.get("catalog")
    finally:
        await backend.aclose()

    assert caught.value.kind == "upstream_error"
    assert caught.value.retryable is False


@pytest.mark.asyncio
async def test_aclose_does_not_close_injected_client() -> None:
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200)))
    backend = BackendClient("http://backend.test", client=client)

    await backend.aclose()

    assert client.is_closed is False
    await client.aclose()
