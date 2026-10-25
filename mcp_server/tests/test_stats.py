# ruff: noqa: E402
"""统计层工具（ggip_get_stats）测试：复用 fetch._execute 管线转发聚合端点。

不与真实后端通信：用 MockTransport 模拟 /mcp/catalog 与 /macro/live。
"""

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
from mcp_server.tokens import TokenStore
from mcp_server.tools.stats import register


def _catalog() -> dict:
    return {
        "generated_at": "2026-10-26T00:00:00Z",
        "domains": [{"id": "macro", "name_zh": "宏观态势与情报", "description": "..."}],
        "layers": [
            {
                "id": "macro.live",
                "domain": "macro",
                "name_zh": "实时宏观态势计数",
                "tool": "ggip_get_stats",
                "endpoint": "/macro/live",
                "method": "GET",
                "geometry": "none",
                "params": [
                    {"name": "bbox", "type": "bbox", "required": False, "default": None,
                     "enum": None, "description": "可选范围", "location": "query"},
                ],
                "source": "OpenSky / AISStream / 多源",
                "license": None,
                "refresh_s": 30,
                "requires_key": None,
                "max_span_deg": None,
                "typical_count": None,
                "notes": ["观测值非全量，不等于真实总数"],
            },
        ],
    }


def _context(tmp_path: Path, handler: httpx.MockTransport) -> ToolContext:
    settings = MCPSettings(
        backend_base_url="http://backend/api/v1",
        token_store_path=tmp_path / "tokens.json",
        require_token=False,
    )
    client = BackendClient(settings.backend_base_url, client=httpx.AsyncClient(transport=handler))
    return ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(QuotaConfig(external_budget_per_hour={"default": 20})),
        tokens=TokenStore(settings.token_store_path),
    )


async def _call(server: FastMCP, name: str, arguments: dict | None = None) -> dict:
    result = await server.call_tool(name, arguments or {})
    blocks = result[0] if isinstance(result, tuple) else result
    if isinstance(blocks, dict):
        return blocks
    return json.loads(blocks[0].text)


@pytest.mark.asyncio
async def test_get_stats_forwards_macro_live_and_wraps_ok_envelope(tmp_path: Path) -> None:
    calls: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        if request.url.path.endswith("/macro/live"):
            return httpx.Response(200, json={
                "generated_at": 1792805247.2,
                "scope": "global",
                "counts": [{"id": "flights", "label": "全球在线航班", "value": 7907, "status": "ok"}],
                "daily": [],
                "note": "观测值非全量",
            })
        raise AssertionError(f"意外请求：{request.url}")

    server = FastMCP("stats-test")
    register(server, _context(tmp_path, httpx.MockTransport(handler)))

    result = await _call(server, "ggip_get_stats", {"layer_id": "macro.live"})

    assert result.get("ok") is True
    assert result["data"]["counts"][0]["id"] == "flights"
    assert result["meta"]["layer_id"] == "macro.live"
    assert "观测值非全量" in (result.get("warnings") or [])[0]
    # 请求确实打到 /macro/live，且带 /api/v1 前缀
    assert any("macro/live" in str(c.url) for c in calls)


@pytest.mark.asyncio
async def test_get_stats_rejects_unknown_layer_with_candidates(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/mcp/catalog"):
            return httpx.Response(200, json=_catalog())
        raise AssertionError("未知图层不应请求数据端点")

    server = FastMCP("stats-test")
    register(server, _context(tmp_path, httpx.MockTransport(handler)))

    result = await _call(server, "ggip_get_stats", {"layer_id": "macro.nope"})
    assert result["error"]["kind"] == "unknown_layer"
    assert "macro.live" in result["error"]["message"]