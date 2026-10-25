"""GGIP MCP 的 stdio 入口与统一工具安全边界。"""

from __future__ import annotations

import asyncio
import os
import sys

from mcp.server.fastmcp import FastMCP

from .backend_client import BackendClient
from .config import MCPSettings, load_settings
from .context import CatalogCache, ToolContext
from .guard import allows_tool_group, guarded_tool  # noqa: F401  (对外保留的注册入口)
from .quota import QuotaConfig, QuotaGuard
from .tokens import TokenStore

__all__ = ["build_context", "create_server", "guarded_tool", "allows_tool_group", "main"]


def build_context(settings: MCPSettings) -> ToolContext:
    """把进程级依赖集中在这里，测试才能替换整个上下文而不碰全局状态。"""
    client = BackendClient(settings.backend_base_url, timeout_s=settings.timeout_s)
    return ToolContext(
        settings=settings,
        client=client,
        catalog=CatalogCache(client),
        quota=QuotaGuard(
            QuotaConfig(
                calls_per_minute=settings.calls_per_minute,
                external_budget_per_hour=settings.external_budget_per_hour,
            )
        ),
        tokens=TokenStore(settings.token_store_path),
    )


def create_server(ctx: ToolContext) -> FastMCP:
    """仅注册当前令牌可见的工具，保持 tools/list 与权限边界一致。"""
    mcp = FastMCP("ggip")
    # 逐个显式注册，不做目录自动扫描——工具集规模是本设计的核心约束，
    # 新增工具必须是一处看得见的改动（见 tools/__init__.py 的说明）。
    from .tools import analysis, discovery, fetch, presentation, simulation, stats, terrain, timeseries

    discovery.register(mcp, ctx)
    fetch.register(mcp, ctx)
    terrain.register(mcp, ctx)
    timeseries.register(mcp, ctx)
    simulation.register(mcp, ctx)
    stats.register(mcp, ctx)
    analysis.register(mcp, ctx)
    presentation.register(mcp, ctx)
    return mcp


def _verify_startup_token(ctx: ToolContext) -> None:
    """在接入 stdio 前失败，避免客户端误以为无工具是正常运行。"""
    plaintext = os.environ.get("GGIP_MCP_TOKEN")
    if not plaintext:
        if ctx.settings.require_token:
            print("启动失败：缺少环境变量 GGIP_MCP_TOKEN，当前配置要求访问令牌。", file=sys.stderr)
            raise SystemExit(2)
        print("警告：未提供 GGIP_MCP_TOKEN，正以本机免鉴权模式启动。", file=sys.stderr)
        return

    token = ctx.tokens.verify(plaintext)
    if token is not None:
        ctx.token = token
        return

    if ctx.settings.require_token:
        print("启动失败：GGIP_MCP_TOKEN 无效或已被吊销。", file=sys.stderr)
        raise SystemExit(2)
    print("警告：GGIP_MCP_TOKEN 无效，正以本机免鉴权模式启动。", file=sys.stderr)


def main() -> None:
    """加载配置并以 stdio 运行；stdout 必须只留给 MCP 协议消息。"""
    ctx = build_context(load_settings())
    try:
        _verify_startup_token(ctx)
        create_server(ctx).run(transport="stdio")
    finally:
        # 令牌的 last_used_at 是去抖落盘的，退出时必须补一次，否则最后一段审计丢失。
        ctx.tokens.flush()
        # `run()` 返回时它自己创建的事件循环已经关掉了，此处再 `asyncio.run` 关闭
        # httpx 客户端会撞上 "Event loop is closed"——连接随进程退出自然释放，
        # 为了一个必然失败的清理动作在每次退出时刷一屏堆栈不值得。
        try:
            asyncio.run(ctx.client.aclose())
        except RuntimeError:
            pass


if __name__ == "__main__":
    main()
