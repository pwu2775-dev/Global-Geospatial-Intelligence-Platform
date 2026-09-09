"""发现层工具：用小目录引导 Agent 按需读取单图层完整声明。"""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP

from ..context import ToolContext, suggest_layer_ids
from ..envelope import Meta, error_envelope, ok_envelope
from ..guard import guarded_tool


_COMPACT_LAYER_FIELDS = (
    "id",
    "domain",
    "name_zh",
    "tool",
    "geometry",
    "requires_key",
    "typical_count",
)


def _compact_layer(layer: dict[str, Any]) -> dict[str, Any]:
    """能力入口只保留选工具所需字段，完整参数会耗尽 Agent 的上下文预算。"""
    return {field: layer.get(field) for field in _COMPACT_LAYER_FIELDS}


def _granted_groups(ctx: ToolContext) -> list[str]:
    """无令牌时显式标识调试特例，避免被误认为生产授权状态。"""
    if ctx.token is None:
        return ["本机免鉴权模式（所有工具组均可用）"]
    return list(ctx.token.groups)




def register(mcp: FastMCP, ctx: ToolContext) -> None:
    """注册发现层；组授权由包装器在注册时判断而不是调用时拒绝。"""

    @guarded_tool(
        mcp,
        ctx,
        group="discovery",
        name="ggip_capabilities",
        description=(
            "GGIP 数据能力入口。不确定平台有什么数据时先调用此工具；它只返回精简图层清单，"
            "选定图层后再用 ggip_describe_layer 按需读取完整参数与限制。"
        ),
    )
    async def capabilities() -> dict[str, Any]:
        payload = await ctx.catalog.get()
        layers = [_compact_layer(layer) for layer in payload.get("layers", [])]
        return ok_envelope(
            {
                "domains": payload.get("domains", []),
                "layers": layers,
                "quota": ctx.quota.snapshot(ctx.token_id),
                "granted_tool_groups": _granted_groups(ctx),
            },
            Meta(count=len(layers)),
        )

    @guarded_tool(
        mcp,
        ctx,
        group="discovery",
        name="ggip_describe_layer",
        description="返回指定图层的完整声明，包括参数位置、数据源、许可、刷新周期与已知限制。",
    )
    async def describe_layer(layer_id: str) -> dict[str, Any]:
        layers = await ctx.catalog.layers()
        layer = layers.get(layer_id)
        if layer is None:
            suggestions = suggest_layer_ids(layer_id, layers)
            if suggestions:
                message = f"未知图层 ID：{layer_id}。相近候选：{', '.join(suggestions)}。"
            else:
                message = f"未知图层 ID：{layer_id}。目录中没有找到相近候选。"
            return error_envelope("unknown_layer", message, retryable=False)

        return ok_envelope(
            layer,
            Meta(
                layer_id=layer["id"],
                source=layer.get("source"),
                license=layer.get("license"),
            ),
        )
