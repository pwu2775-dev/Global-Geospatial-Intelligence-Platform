# ruff: noqa: E402
from __future__ import annotations

import json
from pathlib import Path
import sys

import pytest

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from mcp_server.backend_client import BackendError
from mcp_server.config import MCPSettings
from mcp_server.server import create_server, main
from test_discovery import _context
from mcp_server.tokens import TokenRecord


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


def test_main_fails_at_startup_when_required_token_is_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    settings = MCPSettings(token_store_path=tmp_path / "mcp_tokens.json", require_token=True)
    monkeypatch.delenv("GGIP_MCP_TOKEN", raising=False)
    monkeypatch.setattr("mcp_server.server.load_settings", lambda: settings)

    with pytest.raises(SystemExit) as caught:
        main()

    assert caught.value.code == 2
    assert "缺少环境变量 GGIP_MCP_TOKEN" in capsys.readouterr().err


@pytest.mark.asyncio
async def test_only_granted_tool_groups_are_registered(tmp_path: Path) -> None:
    """未授权的工具组必须**根本不出现在 tools/list**，而不是调用时才拒绝——
    不出现才既守住权限边界又不浪费 Agent 的上下文（见设计文档 §四）。

    这里断言的是「恰好只有被授权那一组」，而不是「什么都没有」：后者在只注册了
    发现层时也能通过，等取数层接上来就会漏掉真正要防的东西——曾经正是这样让
    六个取数工具绕过了组授权与调用配额。"""
    ctx = _context(tmp_path)
    ctx.token = TokenRecord(
        id="token-1",
        name="仅取数",
        groups=("fetch",),
        created_at=0.0,
        last_used_at=None,
        revoked=False,
        preview="ggip_mcp_x••••yz",
    )

    names = {tool.name for tool in await create_server(ctx).list_tools()}

    # region_snapshot / risk_scan 也归 fetch 组：它们是取数的扇出与叠置，
    # 读到的数据与授权边界和逐个调取数工具完全一致，不该单独再要一份授权。
    assert names == {
        "ggip_get_features",
        "ggip_get_conflicts",
        "ggip_get_hazards",
        "ggip_get_weather",
        "ggip_get_movement",
        "ggip_geocode",
        "ggip_region_snapshot",
        "ggip_risk_scan",
        "ggip_get_stats",
    }
    assert not any(name.startswith("ggip_capabilities") or name == "ggip_describe_layer" for name in names)


@pytest.mark.asyncio
async def test_fetch_tools_are_subject_to_call_quota(tmp_path: Path) -> None:
    """取数工具必须和发现层一样受每分钟调用配额约束。

    回归测试：取数层曾自带一个不做配额检查的弱包装器，六个工具因此完全不受限。"""
    ctx = _context(tmp_path, calls_per_minute=1)
    server = create_server(ctx)

    await _call(server, "ggip_get_features", {"layer_id": "osint.cables"})
    exhausted = await _call(server, "ggip_get_features", {"layer_id": "osint.cables"})

    assert exhausted["ok"] is False
    assert exhausted["error"]["kind"] == "quota_exceeded"


@pytest.mark.asyncio
async def test_quota_exhaustion_returns_retryable_envelope(tmp_path: Path) -> None:
    server = create_server(_context(tmp_path, calls_per_minute=1))

    await _call(server, "ggip_capabilities")
    exhausted = await _call(server, "ggip_capabilities")

    assert exhausted["ok"] is False
    assert exhausted["error"]["kind"] == "quota_exceeded"
    assert exhausted["error"]["retryable"] is True
    assert "retry_after_s=" in exhausted["error"]["message"]


@pytest.mark.asyncio
async def test_backend_and_unexpected_errors_become_structured_envelopes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ctx = _context(tmp_path)
    server = create_server(ctx)

    async def backend_failure() -> dict:
        raise BackendError("upstream_timeout", "后端超时", retryable=True, upstream_status=504)

    monkeypatch.setattr(ctx.catalog, "get", backend_failure)
    backend_result = await _call(server, "ggip_capabilities")

    async def unexpected_failure() -> dict:
        raise RuntimeError("意外故障")

    monkeypatch.setattr(ctx.catalog, "get", unexpected_failure)
    internal_result = await _call(server, "ggip_capabilities")

    assert backend_result["error"] == {
        "kind": "upstream_timeout",
        "message": "后端超时",
        "retryable": True,
    }
    assert backend_result["meta"]["upstream_status"] == 504
    assert internal_result["ok"] is False
    assert internal_result["error"]["kind"] == "internal"
