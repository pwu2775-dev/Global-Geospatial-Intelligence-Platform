"""工具注册守卫：工具组授权 + 每分钟配额 + 统一错误信封。

刻意独立成模块而不是留在 `server.py`：工具模块需要它，而 `server.py` 又要导入
工具模块，放在入口文件里就只能靠「延迟导入」躲开循环依赖——那种写法一旦有人
把导入提到模块顶层就会炸，且炸得莫名其妙。守卫本身不依赖任何工具，放这里最稳。

**所有 `ggip_*` 工具都必须经由 `guarded_tool` 注册。** 绕过它就等于绕过授权与
配额——曾经出现过一个工具模块自带弱包装器、结果六个取数工具完全不受组授权和
调用配额约束的情况，这就是本模块存在的直接原因。
"""

from __future__ import annotations

import asyncio
import inspect
import logging
import math
from collections.abc import Awaitable, Callable
from functools import wraps
from typing import Any, ParamSpec

from mcp.server.fastmcp import FastMCP

from .backend_client import BackendError
from .calllog import report
from .context import ToolContext
from .envelope import Meta, error_envelope, to_text
from .quota import QuotaExceeded

P = ParamSpec("P")

logger = logging.getLogger(__name__)


def allows_tool_group(ctx: ToolContext, group: str) -> bool:
    """未授权工具不注册，避免把不可用能力也塞进 Agent 的上下文。"""
    if ctx.token is None:
        return not ctx.settings.require_token
    return ctx.tokens.allows(ctx.token, group)


def guarded_tool(
    mcp: FastMCP,
    ctx: ToolContext,
    *,
    group: str,
    name: str,
    description: str,
) -> Callable[[Callable[P, Awaitable[dict[str, Any]]]], Callable[P, Awaitable[str]]]:
    """注册受工具组、配额和统一信封保护的工具。"""

    def decorator(
        handler: Callable[P, Awaitable[dict[str, Any]]],
    ) -> Callable[P, Awaitable[str]]:
        if not allows_tool_group(ctx, group):
            # 保留原函数供模块导入和单测使用，但绝不让它出现在 tools/list。
            return handler  # type: ignore[return-value]

        @wraps(handler)
        async def protected(*args: P.args, **kwargs: P.kwargs) -> str:
            # 上报放在每一条返回路径上（含各类错误），而不是只记成功的——
            # 面板要回答的问题是"Agent 现在在做什么、卡在哪"，只记成功调用就会
            # 出现"面板一片安静，实际 Agent 正在被配额反复拒绝"的误导。
            def done(envelope: dict[str, Any]) -> str:
                report(ctx, name, envelope)
                return to_text(envelope)

            try:
                ctx.quota.check_call(ctx.token_id)
                if ctx.token is not None and not await asyncio.to_thread(
                    ctx.tokens.authorize_call, ctx.token.id, group
                ):
                    return done(error_envelope(
                        "not_authorized", "当前会话令牌不可用或未获工具组授权", retryable=False,
                    ))
                result = handler(*args, **kwargs)
                envelope = await result if inspect.isawaitable(result) else result
                return done(envelope)
            except QuotaExceeded as exc:
                retry_after_s = math.ceil(exc.retry_after_s)
                return done(
                    error_envelope(
                        "quota_exceeded",
                        f"{exc.message}；retry_after_s={retry_after_s}",
                        retryable=True,
                    )
                )
            except BackendError as exc:
                return done(
                    error_envelope(
                        exc.kind,
                        exc.message,
                        retryable=exc.retryable,
                        meta=Meta(upstream_status=exc.upstream_status),
                    )
                )
            except Exception:
                # MCP 协议错误缺少稳定的分类，不能让业务异常直接冒泡到那一层。
                # 但**绝不能连异常本身也一起吞掉**——本项目在 _fetch_elevation_batch
                # 上踩过这个坑：`except Exception: return None` 把真实的 429 藏了起来，
                # 最后只能靠写独立脚本绕过生产代码路径才查出根因。给 Agent 的信封可以
                # 保持粗粒度，但完整堆栈必须落到 stderr（stdout 归 MCP 协议独占）。
                logger.exception("工具 %s 执行时发生未预期错误", name)
                return done(
                    error_envelope(
                        "internal",
                        f"工具 {name} 执行时发生未预期错误，详情见服务端日志",
                        retryable=False,
                    )
                )

        # `@wraps` 会把 handler 的 `__annotations__` 整个搬过来（含
        # `-> dict[str, Any]`），并设置 `__wrapped__`。FastMCP 读签名来生成工具的
        # 输入/输出模式，于是它认定返回值必须是 dict，而包装器实际返回的是
        # `to_text()` 的字符串——结果**每一次工具调用**都在 pydantic 输出校验处失败。
        # 参数注解必须保留（输入模式靠它生成），所以只把返回类型改回真实的 str。
        #
        # 注意光改 `__annotations__` 不够：`inspect.signature` 会优先跟随
        # `__wrapped__` 取到原函数的签名，覆盖不掉返回注解。必须显式设
        # `__signature__`（它的优先级高于 `__wrapped__`）。
        # 这个 bug 只有走完整 MCP 客户端链路才暴露得出来——测试若走
        # `_tool_manager.call_tool` 这种不做输出校验的内部路径就会漏掉。
        protected.__annotations__ = {**getattr(handler, "__annotations__", {}), "return": str}
        protected.__signature__ = inspect.signature(handler).replace(return_annotation=str)  # type: ignore[attr-defined]
        return mcp.tool(name=name, description=description)(protected)

    return decorator
