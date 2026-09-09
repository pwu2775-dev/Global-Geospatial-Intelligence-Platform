# ruff: noqa: E402
"""时序工具的安全注册、目录路由与回放语义回归测试。"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import httpx
import pytest
from mcp.server.fastmcp import FastMCP

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from mcp_server.backend_client import BackendClient
from mcp_server.config import MCPSettings
from mcp_server.context import CatalogCache, ToolContext
from mcp_server.quota import QuotaConfig, QuotaGuard
from mcp_server.tokens import TokenRecord, TokenStore


def _param(name: str, *, required: bool = False, location: str = "query") -> dict:
    return {
        "name": name,
        "type": "string",
        "required": required,
        "default": None,
        "enum": None,
        "description": name,
        "location": location,
    }


def _layer(
    layer_id: str,
    tool: str,
    endpoint: str,
    *,
    params: list[dict] | None = None,
    requires_key: str | None = None,
) -> dict:
    return {
        "id": layer_id,
        "domain": "timeseries",
        "name_zh": layer_id,
        "tool": tool,
        "endpoint": endpoint,
        "method": "GET",
        "geometry": "point",
        "params": params or [],
        "source": "测试录制器",
        "license": "Test-1.0",
        "refresh_s": None,
        "requires_key": requires_key,
        "max_span_deg": None,
        "typical_count": None,
        "notes": [],
    }


def _catalog() -> dict:
    return {
        "generated_at": "2026-09-10T00:00:00Z",
        "domains": [],
        "layers": [
            _layer(
                "timeseries.aircraft_track",
                "ggip_get_track",
                "/aircraft/{icao24}/track",
                params=[_param("icao24", required=True, location="path")],
            ),
            _layer(
                "timeseries.ship_track",
                "ggip_get_track",
                "/ships/{mmsi}/track",
                params=[_param("mmsi", required=True, location="path")],
                requires_key="aisstream",
            ),
            _layer(
                "timeseries.aircraft_replay_snapshot",
                "ggip_replay_snapshot",
                "/aircraft/replay/snapshot",
                params=[_param("at", required=True), _param("tolerance")],
            ),
            _layer(
                "timeseries.aircraft_replay_bounds",
                "ggip_replay_snapshot",
                "/aircraft/replay/bounds",
            ),
            _layer(
                "features.sites",
                "ggip_get_features",
                "/features/sites",
            ),
        ],
    }


def _context(
    tmp_path: Path,
    handler: httpx.AsyncBaseTransport | httpx.MockTransport,
    *,
    calls_per_minute: int = 60,
    token_groups: tuple[str, ...] | None = None,
) -> ToolContext:
    settings = MCPSettings(
        backend_base_url="http://backend/api/v1",
        token_store_path=tmp_path / "tokens.json",
        require_token=token_groups is not None,
    )
    http_client = httpx.AsyncClient(transport=handler)
    client = BackendClient(settings.backend_base_url, client=http_client)
    context = ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(
            QuotaConfig(
                calls_per_minute=calls_per_minute,
                external_budget_per_hour={"default": 20, "aisstream": 20},
            )
        ),
        tokens=TokenStore(settings.token_store_path),
    )
    if token_groups is not None:
        context.token = TokenRecord(
            id="timeseries-test-token",
            name="时序测试",
            groups=token_groups,
            created_at=0.0,
            last_used_at=None,
            revoked=False,
            preview="ggip_mcp_x••••yz",
        )
    return context


async def _call(server: FastMCP, name: str, arguments: dict | None = None) -> dict:
    """经公开入口调用，才能测到 guarded_tool 对返回文本与配额的真实约束。"""
    result = await server.call_tool(name, arguments or {})
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):
        return blocks
    return json.loads(blocks[0].text)


def _server(context: ToolContext) -> FastMCP:
    # 延迟导入让新增模块缺失时由实际测试断言失败，先证明测试确实覆盖了待实现能力。
    from mcp_server.tools.timeseries import register

    server = FastMCP("timeseries-test")
    register(server, context)
    return server


@pytest.mark.asyncio
async def test_tools_are_hidden_without_timeseries_grant(tmp_path: Path) -> None:
    """未授权时不注册，Agent 才不会看到实际不可用的时间线能力。"""
    context = _context(
        tmp_path,
        httpx.MockTransport(lambda _: httpx.Response(500)),
        token_groups=("fetch",),
    )

    names = {tool.name for tool in await _server(context).list_tools()}

    assert "ggip_get_track" not in names
    assert "ggip_replay_snapshot" not in names


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("name", "arguments"),
    [
        ("ggip_get_track", {"layer_id": "timeseries.aircraft_track", "entity_id": "abc123"}),
        (
            "ggip_replay_snapshot",
            {"layer_id": "timeseries.aircraft_replay_bounds"},
        ),
    ],
)
async def test_each_tool_is_subject_to_call_quota(
    tmp_path: Path, name: str, arguments: dict
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={"available": True})

    server = _server(
        _context(tmp_path, httpx.MockTransport(handler), calls_per_minute=1)
    )

    await _call(server, name, arguments)
    exhausted = await _call(server, name, arguments)

    assert exhausted["ok"] is False
    assert exhausted["error"]["kind"] == "quota_exceeded"


@pytest.mark.asyncio
async def test_track_entity_id_is_written_to_the_catalog_path_parameter(tmp_path: Path) -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        if request.url.path.endswith("/aircraft/abc123/track"):
            return httpx.Response(200, json={"coordinates": []})
        if request.url.path.endswith("/ships/123456789/track"):
            return httpx.Response(200, json={"coordinates": []})
        raise AssertionError(f"意外请求：{request.url}")

    server = _server(_context(tmp_path, httpx.MockTransport(handler)))
    aircraft = await _call(
        server,
        "ggip_get_track",
        {"layer_id": "timeseries.aircraft_track", "entity_id": "abc123"},
    )
    ship = await _call(
        server,
        "ggip_get_track",
        {"layer_id": "timeseries.ship_track", "entity_id": "123456789"},
    )

    assert aircraft["ok"] is True
    assert ship["ok"] is True
    assert requests[1].url.path.endswith("/aircraft/abc123/track")
    assert requests[2].url.path.endswith("/ships/123456789/track")


@pytest.mark.asyncio
async def test_track_rejects_conflicting_entity_id_in_params(tmp_path: Path) -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("冲突参数不应请求业务端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_get_track",
        {
            "layer_id": "timeseries.aircraft_track",
            "entity_id": "abc123",
            "params": {"icao24": "other"},
        },
    )

    assert result["error"]["kind"] == "invalid_params"
    assert "不同值" in result["error"]["message"]
    assert len(requests) == 1


@pytest.mark.asyncio
async def test_empty_replay_snapshot_warns_that_the_time_may_precede_recording(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        assert request.url.path.endswith("/aircraft/replay/snapshot")
        return httpx.Response(200, json={"at": 1_700_000_000, "count": 0, "aircraft": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_replay_snapshot",
        {"layer_id": "timeseries.aircraft_replay_snapshot", "params": {"at": 1_700_000_000}},
    )

    assert result["ok"] is True
    assert any("可能不在录制区间" in warning for warning in result["warnings"])
    assert any("bounds" in warning for warning in result["warnings"])


@pytest.mark.asyncio
async def test_replay_snapshot_redirects_layers_owned_by_another_tool(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("归属校验失败时不应请求业务端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_replay_snapshot",
        {"layer_id": "features.sites"},
    )

    assert result["error"]["kind"] == "unknown_layer"
    assert "ggip_get_features" in result["error"]["message"]
