"""模型接入的统一接口。

对话循环（loop.py）只认这里的类型：一轮请求流式产出文本/思考增量（经 emit 回调推给前端），
结束时给出「要追加进历史的助手消息（各协议原生格式）」「工具调用」「统一的结束原因」。
历史一律按各协议的原生格式保存——一个会话绑定一种协议，不在不同厂商之间回放。
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

Emit = Callable[[str, dict[str, Any]], Awaitable[None]]

#: 统一的结束原因
STOP_END = "end_turn"
STOP_TOOL = "tool_use"
STOP_MAX_TOKENS = "max_tokens"
STOP_REFUSAL = "refusal"
STOP_PAUSE = "pause_turn"


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_schema: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any] | None
    #: 参数无法解析成 JSON 对象时的说明；有值时不执行工具，直接回报错误让模型重试
    parse_error: str | None = None


@dataclass(frozen=True)
class ToolResult:
    call_id: str
    content: str
    is_error: bool = False


@dataclass
class TurnResult:
    assistant_message: dict[str, Any]
    tool_calls: list[ToolCall]
    stop_reason: str
    usage: dict[str, int] = field(default_factory=dict)
    fallback_used: bool = False


class ProviderError(Exception):
    """模型调用失败。code 是前端三语提示用的稳定 id（见设计文档 SSE error）。"""

    def __init__(self, code: str, *, retryable: bool = False, detail: str = "") -> None:
        super().__init__(detail or code)
        self.code = code
        self.retryable = retryable
        self.detail = detail


class Provider(Protocol):
    protocol: str
    model: str

    def user_message(self, text: str) -> dict[str, Any]: ...

    def tool_results_messages(self, results: list[ToolResult]) -> list[dict[str, Any]]: ...

    def stopped_assistant_message(self, partial_text: str) -> dict[str, Any]: ...

    async def run_turn(
        self,
        *,
        system: str,
        tools: list[ToolSpec],
        history: list[dict[str, Any]],
        effort: str,
        emit: Emit,
    ) -> TurnResult: ...
