# ruff: noqa: E402
"""推演工具的授权、目录分流与模型事实边界回归测试。"""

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
from mcp_server.tools.simulation import register


def _param(
    name: str,
    *,
    required: bool = False,
    description: str = "测试参数",
    enum: tuple[str, ...] | None = None,
) -> dict:
    return {
        "name": name,
        "type": "enum" if enum else "number",
        "required": required,
        "default": None,
        "enum": enum,
        "description": description,
        "location": "query",
    }


def _layer(
    layer_id: str,
    tool: str,
    endpoint: str,
    *,
    name_zh: str,
    params: list[dict] | None = None,
    notes: list[str] | None = None,
) -> dict:
    return {
        "id": layer_id,
        "domain": "simulation",
        "name_zh": name_zh,
        "tool": tool,
        "endpoint": endpoint,
        "method": "GET",
        "geometry": "polygon",
        "params": params or [],
        "source": "测试推演",
        "license": None,
        "refresh_s": None,
        "requires_key": None,
        "max_span_deg": None,
        "typical_count": None,
        "notes": notes or [],
    }


def _catalog() -> dict:
    return {
        "generated_at": "2026-09-10T00:00:00Z",
        "domains": [],
        "layers": [
            _layer(
                "simulation.nuclear_weapons",
                "ggip_list_scenarios",
                "/simulation/weapons",
                name_zh="核推演公开当量参考库",
                notes=["参考参数并非实时观测"],
            ),
            _layer(
                "simulation.nuclear",
                "ggip_simulate",
                "/simulation/nuclear",
                name_zh="核打击效应推演",
                params=[
                    _param("lat", required=True, description="爆心纬度，-90~90"),
                    _param("lon", required=True, description="爆心经度，-180~180"),
                    _param("yield_kt", description="核当量，0~100000"),
                    _param("burst", description="起爆方式", enum=("air", "surface")),
                ],
                notes=["气象不可用时使用默认气象，并在 meta.sources 标记"],
            ),
            _layer(
                "simulation.flood_scenarios",
                "ggip_list_scenarios",
                "/simulation/flood/scenarios",
                name_zh="洪水情景预设",
            ),
            _layer(
                "simulation.flood",
                "ggip_simulate",
                "/simulation/flood/simulate",
                name_zh="洪水淹没推演",
                params=[
                    _param("lat", required=True, description="中心纬度，-90~90"),
                    _param("lon", required=True, description="中心经度，-180~180"),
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
    client = BackendClient(settings.backend_base_url, client=httpx.AsyncClient(transport=handler))
    context = ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(QuotaConfig(calls_per_minute=calls_per_minute)),
        tokens=TokenStore(settings.token_store_path),
    )
    if token_groups is not None:
        context.token = TokenRecord(
            id="simulation-test-token",
            name="推演测试",
            groups=token_groups,
            created_at=0.0,
            last_used_at=None,
            revoked=False,
            preview="ggip_mcp_x••••yz",
        )
    return context


async def _call(server: FastMCP, name: str, arguments: dict | None = None) -> dict:
    """经公开入口调用，才能验证守卫实际返回的文本信封。"""
    result = await server.call_tool(name, arguments or {})
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):
        return blocks
    return json.loads(blocks[0].text)


def _server(context: ToolContext) -> FastMCP:
    server = FastMCP("simulation-test")
    register(server, context)
    return server


@pytest.mark.asyncio
async def test_tools_are_hidden_without_simulation_grant(tmp_path: Path) -> None:
    """无权限时不暴露推演入口，避免 Agent 把不可用能力纳入计划。"""
    context = _context(tmp_path, httpx.MockTransport(lambda _: httpx.Response(500)), token_groups=("fetch",))

    names = {tool.name for tool in await _server(context).list_tools()}

    assert "ggip_list_scenarios" not in names
    assert "ggip_simulate" not in names


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("name", "arguments"),
    [
        ("ggip_list_scenarios", {}),
        ("ggip_simulate", {"layer_id": "simulation.nuclear", "params": {"lat": 1, "lon": 2}}),
    ],
)
async def test_each_tool_is_subject_to_call_quota(
    tmp_path: Path, name: str, arguments: dict
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        return httpx.Response(200, json={})

    server = _server(_context(tmp_path, httpx.MockTransport(handler), calls_per_minute=1))

    await _call(server, name, arguments)
    exhausted = await _call(server, name, arguments)

    assert exhausted["error"]["kind"] == "quota_exceeded"


@pytest.mark.asyncio
async def test_list_without_kind_returns_index_without_backend_request(tmp_path: Path) -> None:
    """完整目录只给索引，防止无目的地把所有场景塞进 Agent 上下文。"""
    def handler(_: httpx.Request) -> httpx.Response:
        raise AssertionError("无 kind 时不应请求后端")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_list_scenarios",
    )

    nuclear = next(item for item in result["data"]["kinds"] if item["kind"] == "nuclear")
    assert result["ok"] is True
    assert nuclear["simulate_layer_id"] == "simulation.nuclear"
    assert nuclear["catalog_layer_id"] == "simulation.nuclear_weapons"


@pytest.mark.asyncio
async def test_list_with_kind_fetches_only_its_catalog(tmp_path: Path) -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        assert request.url.path.endswith("/simulation/flood/scenarios")
        return httpx.Response(200, json={"scenarios": [{"id": "riverine"}]})

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_list_scenarios",
        {"kind": "flood"},
    )

    assert result["data"] == {"scenarios": [{"id": "riverine"}]}
    assert len(requests) == 2


@pytest.mark.asyncio
async def test_simulate_discloses_model_status_catalog_notes_and_degraded_inputs(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        assert request.url.path.endswith("/simulation/nuclear")
        return httpx.Response(
            200,
            json={"meta": {"degraded": True, "sources": {"weather": "unavailable", "elevation": "ok"}}},
        )

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_simulate",
        {"layer_id": "simulation.nuclear", "params": {"lat": 1, "lon": 2, "burst": "air"}},
    )

    assert any("模型输出非观测事实" in warning for warning in result["warnings"])
    assert "气象不可用时使用默认气象，并在 meta.sources 标记" in result["warnings"]
    assert any("weather=unavailable" in warning for warning in result["warnings"])


@pytest.mark.asyncio
async def test_simulate_rejects_out_of_range_params_before_data_request(tmp_path: Path) -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("超范围参数不应请求推演端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_simulate",
        {"layer_id": "simulation.nuclear", "params": {"lat": 91, "lon": 2}},
    )

    assert result["error"]["kind"] == "invalid_params"
    assert "-90~90" in result["error"]["message"]
    assert len(requests) == 1


@pytest.mark.asyncio
async def test_simulate_directs_catalog_layer_to_list_tool(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("工具归属错误时不应请求业务端点")

    result = await _call(
        _server(_context(tmp_path, httpx.MockTransport(handler))),
        "ggip_simulate",
        {"layer_id": "simulation.flood_scenarios", "params": {}},
    )

    assert result["error"]["kind"] == "unknown_layer"
    assert "ggip_list_scenarios" in result["error"]["message"]
