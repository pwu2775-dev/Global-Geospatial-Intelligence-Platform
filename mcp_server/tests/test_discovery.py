# ruff: noqa: E402
from __future__ import annotations

import json
from pathlib import Path
import sys

import httpx
import pytest

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from mcp_server.backend_client import BackendClient
from mcp_server.config import MCPSettings
from mcp_server.context import CatalogCache, ToolContext
from mcp_server.quota import QuotaConfig, QuotaGuard
from mcp_server.server import create_server
from mcp_server.tokens import TokenRecord, TokenStore


def _catalog() -> dict:
    return {
        "generated_at": "2026-09-09T00:00:00Z",
        "domains": [
            {"id": "infrastructure", "name_zh": "基础设施", "description": "静态设施"},
            {"id": "hazards", "name_zh": "灾害与风险", "description": "灾害事件"},
        ],
        "layers": [
            {
                "id": "osint.datacenters",
                "domain": "infrastructure",
                "name_zh": "数据中心",
                "tool": "ggip_get_features",
                "endpoint": "/osint/datacenters",
                "method": "GET",
                "geometry": "point",
                "params": [
                    {
                        "name": "bbox",
                        "type": "bbox",
                        "required": True,
                        "default": None,
                        "enum": None,
                        "description": "查询范围",
                        "location": "query",
                    }
                ],
                "source": "OpenInfraMap / OSM",
                "license": "ODbL",
                "refresh_s": 86400,
                "requires_key": None,
                "max_span_deg": 3.0,
                "typical_count": 200,
                "notes": ["已知限制"],
            },
            {
                "id": "osint.earthquakes",
                "domain": "hazards",
                "name_zh": "地震",
                "tool": "ggip_get_hazards",
                "endpoint": "/osint/earthquakes",
                "method": "GET",
                "geometry": "point",
                "params": [],
                "source": "USGS",
                "license": None,
                "refresh_s": 300,
                "requires_key": "usgs",
                "max_span_deg": None,
                "typical_count": 20,
                "notes": [],
            },
        ],
    }


def _context(tmp_path: Path, *, calls_per_minute: int = 60) -> ToolContext:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/v1/mcp/catalog"
        return httpx.Response(200, json=_catalog())

    settings = MCPSettings(
        backend_base_url="http://backend/api/v1",
        token_store_path=tmp_path / "mcp_tokens.json",
        require_token=False,
        calls_per_minute=calls_per_minute,
    )
    http_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    client = BackendClient(settings.backend_base_url, client=http_client)
    return ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(QuotaConfig(calls_per_minute=calls_per_minute)),
        tokens=TokenStore(settings.token_store_path),
    )


async def _call(server, name: str, arguments: dict | None = None) -> dict:
    """经 FastMCP 的**公开** call_tool 调用，而不是 _tool_manager 内部路径。

    公开路径会按工具声明的输出模式校验返回值——曾经正是因为测试走内部路径，
    漏掉了「包装器返回 str 但注解声明 dict」这个让每次真实调用都失败的 bug。"""
    result = await server.call_tool(name, arguments or {})
    # 不同版本的 FastMCP 分别返回「内容块序列」或「(内容块序列, 结构化输出)」元组。
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):  # 纯结构化输出形态
        return blocks
    return json.loads(blocks[0].text)


@pytest.mark.asyncio
async def test_capabilities_returns_compact_layers_quota_and_grants(tmp_path: Path) -> None:
    ctx = _context(tmp_path)
    ctx.token = TokenRecord(
        id="token-1",
        name="测试令牌",
        groups=("discovery", "fetch"),
        created_at=0.0,
        last_used_at=None,
        revoked=False,
        preview="ggip_mcp_x••••yz",
    )

    result = await _call(create_server(ctx), "ggip_capabilities")

    assert result["ok"] is True
    assert result["data"]["domains"] == _catalog()["domains"]
    assert result["data"]["quota"]["calls_remaining"] == 59
    assert result["data"]["granted_tool_groups"] == ["discovery", "fetch"]
    assert set(result["data"]["layers"][0]) == {
        "id",
        "domain",
        "name_zh",
        "tool",
        "geometry",
        "requires_key",
        "typical_count",
    }
    assert "params" not in result["data"]["layers"][0]
    assert "notes" not in result["data"]["layers"][0]


@pytest.mark.asyncio
async def test_describe_layer_returns_complete_contract_and_suggests_close_id(tmp_path: Path) -> None:
    server = create_server(_context(tmp_path))

    found = await _call(server, "ggip_describe_layer", {"layer_id": "osint.datacenters"})
    missing = await _call(server, "ggip_describe_layer", {"layer_id": "osint.datacenter"})

    assert found["ok"] is True
    layer = found["data"]
    assert layer["params"][0]["location"] == "query"
    assert layer["notes"] == ["已知限制"]
    assert layer["source"] == "OpenInfraMap / OSM"
    assert layer["license"] == "ODbL"
    assert layer["max_span_deg"] == 3.0
    assert layer["refresh_s"] == 86400
    assert missing["ok"] is False
    assert missing["error"]["kind"] == "unknown_layer"
    assert "osint.datacenters" in missing["error"]["message"]
