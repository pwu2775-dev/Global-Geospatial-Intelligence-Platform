"""把 mcp_server 的工具在后端进程内暴露给应用内对话。

不另起 stdio 子进程：直接用 `mcp_server.server.create_server(ctx)` 建一个 FastMCP 实例，
通过它的 list_tools() / call_tool() 取定义、执行。这样每次调用仍然经过
`mcp_server.guard.guarded_tool`——工具组授权、配额、统一信封与外部 MCP 完全一致，
应用内对话不会多出一条绕过安全边界的路径。

授权：用一个只存在于内存的令牌记录（id="in-app-agent"），工具组由用户在面板里勾选。
`ToolContext.tokens` 换成 `_InAppTokens`（只实现 guard 用到的 allows / authorize_call），
不往 MCP 令牌文件里写任何东西，也不会出现在「外部接入」的令牌列表里。
"""

from __future__ import annotations

import asyncio
import json
import logging
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .providers.base import ToolSpec

logger = logging.getLogger(__name__)

# 后端从 backend/ 启动，仓库根默认不在 sys.path（与 api/v1/mcp_admin.py 同一做法）
_REPOSITORY_ROOT = Path(__file__).resolve().parents[4]
if str(_REPOSITORY_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPOSITORY_ROOT))

IN_APP_TOKEN_ID = "in-app-agent"
#: 应用内对话默认启用的工具组：取数与地图展示；推演（重计算）与侦察默认关闭
DEFAULT_IN_APP_GROUPS: tuple[str, ...] = ("discovery", "fetch", "timeseries", "terrain", "presentation")
#: 单次工具结果写进对话的上限，防止一次大结果撑爆上下文
MAX_RESULT_CHARS = 60_000


class ToolsUnavailable(RuntimeError):
    """mcp_server 组件缺失（例如只部署了 backend）。"""


def available_groups() -> list[dict[str, str]]:
    """可勾选的工具组（id + 中文名 + 说明），复用 mcp_admin 给「外部接入」用的同一份描述。"""
    try:
        from app.api.v1.mcp_admin import _tool_groups_payload

        return _tool_groups_payload()
    except Exception:  # noqa: BLE001 - 组件缺失时给空列表，由调用方提示
        logger.warning("读取 MCP 工具组失败", exc_info=True)
        return []


def all_group_ids() -> tuple[str, ...]:
    try:
        from mcp_server.tokens import TOOL_GROUPS
    except ImportError:
        return ()
    return tuple(TOOL_GROUPS)


@dataclass(frozen=True)
class _Record:
    """与 mcp_server.tokens.TokenRecord 字段一致的内存令牌。"""

    id: str
    name: str
    groups: tuple[str, ...]
    created_at: float
    last_used_at: float | None
    revoked: bool
    preview: str


class _InAppTokens:
    """guard 只调用 allows / authorize_call 两个方法。"""

    def __init__(self, groups: tuple[str, ...]) -> None:
        self._groups = frozenset(groups)

    def allows(self, record: Any, group: str) -> bool:
        return not getattr(record, "revoked", False) and group in self._groups

    def authorize_call(self, token_id: str, group: str) -> bool:
        return token_id == IN_APP_TOKEN_ID and group in self._groups


def _content_text(result: Any) -> str:
    """FastMCP.call_tool 返回 内容块序列 / (内容块序列, 结构化结果) / dict，统一取文本。"""
    if isinstance(result, tuple) and result:
        result = result[0]
    if isinstance(result, dict):
        return json.dumps(result, ensure_ascii=False)
    parts: list[str] = []
    for block in result or []:
        text = getattr(block, "text", None)
        if isinstance(text, str):
            parts.append(text)
    return "\n".join(parts)


def _is_error_envelope(text: str) -> bool:
    try:
        obj = json.loads(text)
    except ValueError:
        return False
    return isinstance(obj, dict) and obj.get("ok") is False


class ToolBridge:
    """一组工具权限对应一个 FastMCP 实例；工具组变了就新建一个。"""

    def __init__(self, backend_base_url: str, groups: tuple[str, ...]) -> None:
        try:
            from mcp_server.backend_client import BackendClient
            from mcp_server.config import load_settings
            from mcp_server.context import CatalogCache, ToolContext
            from mcp_server.server import create_server
        except ImportError as exc:  # pragma: no cover - 打包遗漏时才会发生
            raise ToolsUnavailable(str(exc)) from exc

        import dataclasses

        base = load_settings()
        settings = dataclasses.replace(base, backend_base_url=backend_base_url, require_token=True)
        client = BackendClient(settings.backend_base_url, timeout_s=settings.timeout_s)
        self.groups = tuple(sorted(set(groups)))
        self._ctx = ToolContext(
            settings=settings,
            client=client,
            catalog=CatalogCache(client),
            quota=_shared_quota(settings),
            tokens=_InAppTokens(self.groups),  # type: ignore[arg-type]
            token=_Record(id=IN_APP_TOKEN_ID, name=IN_APP_TOKEN_ID, groups=self.groups,
                          created_at=time.time(), last_used_at=None, revoked=False, preview=""),  # type: ignore[arg-type]
        )
        self._server = create_server(self._ctx)
        self._specs: list[ToolSpec] | None = None
        self._spec_lock = asyncio.Lock()

    async def specs(self) -> list[ToolSpec]:
        async with self._spec_lock:
            if self._specs is None:
                tools = await self._server.list_tools()
                self._specs = sorted(
                    (ToolSpec(name=t.name, description=t.description or "",
                              input_schema=dict(t.inputSchema or {"type": "object", "properties": {}}))
                     for t in tools),
                    key=lambda s: s.name,
                )
            return list(self._specs)

    async def call(self, name: str, arguments: dict[str, Any]) -> tuple[str, bool]:
        """执行工具，返回 (结果文本, 是否为错误)。异常不外抛：转成错误文本让模型自行调整。"""
        try:
            result = await self._server.call_tool(name, arguments)
        except Exception as exc:  # noqa: BLE001 - 工具层异常（参数校验失败、未知工具等）回给模型
            logger.info("应用内工具调用失败 %s: %s", name, exc)
            return json.dumps({"ok": False, "error": {"kind": "tool_error", "message": str(exc)[:500]}},
                              ensure_ascii=False), True
        text = _content_text(result)
        if len(text) > MAX_RESULT_CHARS:
            text = text[:MAX_RESULT_CHARS] + f"\n…[truncated: result longer than {MAX_RESULT_CHARS} chars]"
        return text, _is_error_envelope(text)


_QUOTA: Any = None


def _shared_quota(settings: Any) -> Any:
    """配额在整个后端进程里共享一份：换工具组重建 FastMCP 时不能把计数清零。"""
    global _QUOTA
    if _QUOTA is None:
        from mcp_server.quota import QuotaConfig, QuotaGuard

        _QUOTA = QuotaGuard(QuotaConfig(calls_per_minute=settings.calls_per_minute,
                                        external_budget_per_hour=settings.external_budget_per_hour))
    return _QUOTA


_BRIDGES: dict[tuple[str, tuple[str, ...]], ToolBridge] = {}


def get_bridge(backend_base_url: str, groups: tuple[str, ...]) -> ToolBridge:
    key = (backend_base_url, tuple(sorted(set(groups))))
    bridge = _BRIDGES.get(key)
    if bridge is None:
        if len(_BRIDGES) >= 16:
            _BRIDGES.clear()
        bridge = _BRIDGES[key] = ToolBridge(backend_base_url, key[1])
    return bridge
