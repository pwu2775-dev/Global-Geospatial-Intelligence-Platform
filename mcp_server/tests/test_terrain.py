# ruff: noqa: E402
"""地形与路径工具的注册、路由和语义告警回归测试。"""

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
from mcp_server.tools.terrain import register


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
    params: list[dict],
    method: str = "GET",
    notes: list[str] | None = None,
    max_span_deg: float | None = None,
) -> dict:
    return {
        "id": layer_id,
        "domain": "terrain",
        "name_zh": layer_id,
        "tool": tool,
        "endpoint": endpoint,
        "method": method,
        "geometry": "point",
        "params": params,
        "source": "测试信源",
        "license": "Test-1.0",
        "refresh_s": None,
        "requires_key": None,
        "max_span_deg": max_span_deg,
        "typical_count": None,
        "notes": notes or [],
    }


def _catalog() -> dict:
    return {
        "generated_at": "2026-09-10T00:00:00Z",
        "domains": [],
        "layers": [
            _layer(
                "osint.elevation_grid",
                "ggip_terrain",
                "/osint/elevation-grid",
                params=[_param("bbox", required=True), _param("cols"), _param("rows")],
                max_span_deg=3.0,
                notes=["行列最大值均为 90；大网格可能受分钟级限流影响"],
            ),
            _layer(
                "osint.route",
                "ggip_route",
                "/osint/route",
                params=[_param("coords", required=True), _param("profile")],
                notes=["profile 仅接受 driving、walking、cycling；其它值会回退 driving"],
            ),
            _layer(
                "osint.overpass",
                "ggip_osm_query",
                "/osint/overpass",
                method="POST",
                params=[_param("query", required=True, location="body")],
                notes=[
                    "只允许带标签和显式 bbox 的 node/way/relation 查询；最多 12 个 selector、4096 字符和 8MB 响应",
                    "查询 OSM 行政区划 relation 时成员会被拍平成散落 LineString，不是闭合面",
                ],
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
                external_budget_per_hour={"default": 20, "overpass": 20},
            )
        ),
        tokens=TokenStore(settings.token_store_path),
    )
    if token_groups is not None:
        context.token = TokenRecord(
            id="terrain-test-token",
            name="地形测试",
            groups=token_groups,
            created_at=0.0,
            last_used_at=None,
            revoked=False,
            preview="ggip_mcp_x••••yz",
        )
    return context


async def _call(server: FastMCP, name: str, arguments: dict | None = None) -> dict:
    """走公开调用入口，确保检验 guarded_tool 的真实返回类型。"""
    result = await server.call_tool(name, arguments or {})
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):
        return blocks
    return json.loads(blocks[0].text)


def _server(context: ToolContext) -> FastMCP:
    server = FastMCP("terrain-test")
    register(server, context)
    return server


@pytest.mark.asyncio
async def test_tools_are_hidden_without_terrain_grant(tmp_path: Path) -> None:
    """组未授权时不暴露工具，才能避免 Agent 反复调用不可用能力。"""
    context = _context(tmp_path, httpx.MockTransport(lambda _: httpx.Response(500)), token_groups=("fetch",))

    names = {tool.name for tool in await _server(context).list_tools()}

    assert "ggip_terrain" not in names
    assert "ggip_route" not in names
    assert "ggip_osm_query" not in names


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("name", "arguments"),
    [
        ("ggip_terrain", {"layer_id": "osint.elevation_grid", "bbox": "0,0,1,1"}),
        ("ggip_route", {"params": {"coords": "114,22;114.1,22.1"}}),
        ("ggip_osm_query", {"params": {"query": 'node["amenity"](22,114,23,115);'}}),
    ],
)
async def test_each_tool_is_subject_to_call_quota(
    tmp_path: Path, name: str, arguments: dict
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={})

    server = _server(
        _context(tmp_path, httpx.MockTransport(handler), calls_per_minute=1)
    )

    await _call(server, name, arguments)
    exhausted = await _call(server, name, arguments)

    assert exhausted["ok"] is False
    assert exhausted["error"]["kind"] == "quota_exceeded"


@pytest.mark.asyncio
async def test_osm_query_posts_query_in_request_body(tmp_path: Path) -> None:
    query = 'way["highway"](22.1,114.0,22.2,114.1);'

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        assert request.url.path.endswith("/osint/overpass")
        assert request.method == "POST"
        assert json.loads(request.content) == {"query": query}
        return httpx.Response(200, json={"type": "FeatureCollection", "features": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_osm_query",
        {"params": {"query": query}},
    )

    assert result["ok"] is True


@pytest.mark.asyncio
async def test_route_invalid_profile_discloses_driving_fallback(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        assert request.url.params["profile"] == "horseback"
        return httpx.Response(200, json={"routes": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_route",
        {"params": {"coords": "114,22;114.1,22.1", "profile": "horseback"}},
    )

    assert any("horseback" in warning and "driving" in warning for warning in result["warnings"])


@pytest.mark.asyncio
async def test_terrain_rejects_layers_owned_by_route_tool(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("归属校验失败时不应请求业务端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_terrain",
        {"layer_id": "osint.route", "params": {"coords": "114,22;114.1,22.1"}},
    )

    assert result["error"]["kind"] == "unknown_layer"
    assert "ggip_route" in result["error"]["message"]


@pytest.mark.asyncio
async def test_terrain_returns_catalog_notes_as_warnings(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        assert request.url.path.endswith("/osint/elevation-grid")
        return httpx.Response(200, json={"points": []})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_terrain",
        {"layer_id": "osint.elevation_grid", "params": {"bbox": "0,0,1,1"}},
    )

    assert "行列最大值均为 90；大网格可能受分钟级限流影响" in result["warnings"]
