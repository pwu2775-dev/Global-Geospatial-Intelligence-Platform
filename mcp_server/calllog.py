"""把每次工具调用上报给后端，供「智能体」面板实时显示 Agent 正在做什么。

设计取舍：上报是**审计辅助**，不是工具契约的一部分。所以它必须满足两条硬约束——
1. **绝不拖慢工具调用**：以后台任务发出，不 await 其完成；
2. **绝不让上报失败传染成工具失败**：Agent 拿不到数据和"日志没记上"是两码事，
   后者不该让前者返回错误。

但"不传染"不等于"静默"：失败要落到 stderr 日志里。本项目在
`_fetch_elevation_batch` 上吃过静默吞异常的亏，那次是把真实的 429 藏了起来。
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from .context import ToolContext

logger = logging.getLogger(__name__)

#: 后台上报任务的强引用集合。asyncio 只持弱引用，不留着的话任务可能在跑完前被 GC。
_PENDING: set[asyncio.Task[None]] = set()


def _bbox_summary(meta: dict[str, Any]) -> list[float] | None:
    bbox = meta.get("bbox")
    return bbox if isinstance(bbox, list) else None


def build_entry(ctx: ToolContext, tool: str, envelope: dict[str, Any]) -> dict[str, Any]:
    """从信封里提取审计要点，字段名严格对齐后端的 `CallLogBody`。

    只取结构化事实，**不带任何调用参数原文**——参数里可能夹带令牌之类的敏感值，
    而面板要的信息（调了什么工具、看的哪片区域、拿到多少条、是否截断/出错）
    信封的 meta 里已经全有了。

    字段名必须逐个对上后端模型：它声明了 `extra="ignore"`，名字对不上的字段会被
    **静默丢弃**，而缺了必填的 `tool_name` 则整条 422；再叠加本模块"上报失败不
    传染工具调用"的设计，最终表现就是面板日志永远空白且毫无报错。
    这条跨进程契约由 `backend/tests/test_mcp_call_log_contract.py` 交叉校验锁定。
    """
    meta = envelope.get("meta") or {}
    error = envelope.get("error") or {}
    return {
        "timestamp": meta.get("fetched_at"),
        "token_name": ctx.token.name if ctx.token is not None else "（本机免鉴权）",
        "tool_name": tool,
        "layer_id": meta.get("layer_id"),
        "bbox": _bbox_summary(meta),
        "duration_ms": meta.get("elapsed_ms"),
        "count": meta.get("count"),
        "truncated": bool(meta.get("truncated")),
        "error": not envelope.get("ok"),
        "error_type": error.get("kind"),
    }


async def _post(ctx: ToolContext, entry: dict[str, Any]) -> None:
    try:
        await ctx.client.post("/mcp/calls", entry)
    except Exception:
        # 上报失败不影响 Agent 已经拿到的数据，但要留下痕迹便于排查面板为何没日志。
        logger.warning("MCP 调用日志上报失败：tool=%s", entry.get("tool"), exc_info=True)


def report(ctx: ToolContext, tool: str, envelope: dict[str, Any]) -> None:
    """发起一次后台上报；调用方不必 await，也不会因上报出错而失败。"""
    if not ctx.settings.report_calls:
        return
    try:
        task = asyncio.create_task(_post(ctx, build_entry(ctx, tool, envelope)))
    except RuntimeError:
        # 没有运行中的事件循环（例如同步上下文里的单测），放弃上报即可。
        return
    _PENDING.add(task)
    task.add_done_callback(_PENDING.discard)
