"""Anthropic（Claude）接入：官方 anthropic SDK，流式 + 工具调用。

- 历史按 Messages API 原生格式保存；每轮把 response.content 原样（含 thinking 块）追加回历史。
- Claude 模型用 adaptive thinking + output_config.effort；自定义 base_url（中转、兼容网关）上跑的
  非 claude- 模型不发这两个参数，避免被网关 400。
- 只在官方地址时开启服务端拒答回退（server-side-fallback beta，fallbacks="default"），
  自定义 base_url 的网关大多不认这个 beta。
- 顶层 cache_control 自动缓存（工具定义与系统提示词固定，历史只追加），提示词前缀稳定才命中。
"""

from __future__ import annotations

from typing import Any

import anthropic

from .base import (
    STOP_END,
    STOP_MAX_TOKENS,
    STOP_PAUSE,
    STOP_REFUSAL,
    STOP_TOOL,
    Emit,
    ProviderError,
    ToolCall,
    ToolResult,
    ToolSpec,
    TurnResult,
)

MAX_TOKENS = 64000
FALLBACK_BETA = "server-side-fallback-2026-07-01"

_STOP_MAP = {
    "end_turn": STOP_END,
    "stop_sequence": STOP_END,
    "tool_use": STOP_TOOL,
    "max_tokens": STOP_MAX_TOKENS,
    "refusal": STOP_REFUSAL,
    "pause_turn": STOP_PAUSE,
}


def _client(api_key: str | None, base_url: str | None) -> anthropic.AsyncAnthropic:
    """单独成函数，测试里 monkeypatch 成假客户端。"""
    return anthropic.AsyncAnthropic(api_key=api_key or None, base_url=base_url or None, max_retries=2)


def map_error(exc: Exception) -> ProviderError:
    """SDK 异常 → 稳定错误码。顺序从具体到宽泛。"""
    if isinstance(exc, (anthropic.AuthenticationError, anthropic.PermissionDeniedError)):
        return ProviderError("auth_failed")
    if isinstance(exc, anthropic.NotFoundError):
        return ProviderError("model_not_found")
    if isinstance(exc, anthropic.RateLimitError):
        return ProviderError("rate_limited", retryable=True)
    if isinstance(exc, anthropic.BadRequestError):
        message = str(getattr(exc, "message", "") or exc).lower()
        return ProviderError("no_tools" if "tool" in message else "bad_request")
    if isinstance(exc, anthropic.APITimeoutError):
        return ProviderError("timeout", retryable=True)
    if isinstance(exc, anthropic.APIConnectionError):
        return ProviderError("network", retryable=True)
    if isinstance(exc, anthropic.APIStatusError):
        return ProviderError("upstream_error", retryable=getattr(exc, "status_code", 0) >= 500)
    return ProviderError("upstream_error", retryable=True)


def _dump(block: Any) -> dict[str, Any]:
    """SDK 内容块 → 可 JSON 序列化、可原样回填的 dict（fallback 块的 from 字段要按别名导出）。"""
    if isinstance(block, dict):
        return block
    return block.model_dump(mode="json", by_alias=True, exclude_none=True)


class AnthropicProvider:
    protocol = "anthropic"

    def __init__(self, *, api_key: str | None, base_url: str | None, model: str) -> None:
        self.model = model
        self._official = not base_url
        self._client = _client(api_key, base_url)

    # ── 历史格式 ──────────────────────────────────────────────────────────
    def user_message(self, text: str) -> dict[str, Any]:
        return {"role": "user", "content": text}

    def tool_results_messages(self, results: list[ToolResult]) -> list[dict[str, Any]]:
        # 一轮里的全部工具结果放进同一条 user 消息（拆开会让模型以后不再并行调用）
        return [{
            "role": "user",
            "content": [
                {"type": "tool_result", "tool_use_id": r.call_id, "content": r.content, "is_error": r.is_error}
                for r in results
            ],
        }]

    def stopped_assistant_message(self, partial_text: str) -> dict[str, Any]:
        return {"role": "assistant", "content": [{"type": "text", "text": partial_text or "(stopped)"}]}

    # ── 一轮请求 ──────────────────────────────────────────────────────────
    def _params(self, *, system: str, tools: list[ToolSpec], history: list[dict[str, Any]], effort: str) -> dict[str, Any]:
        tool_defs = [
            {"name": t.name, "description": t.description, "input_schema": t.input_schema, "eager_input_streaming": True}
            for t in sorted(tools, key=lambda t: t.name)
        ]
        params: dict[str, Any] = {
            "model": self.model,
            "max_tokens": MAX_TOKENS,
            "system": system,
            "messages": history,
            "cache_control": {"type": "ephemeral"},
        }
        if tool_defs:
            params["tools"] = tool_defs
        if self.model.startswith("claude-"):
            params["thinking"] = {"type": "adaptive", "display": "summarized"}
            params["output_config"] = {"effort": effort}
        return params

    async def run_turn(self, *, system: str, tools: list[ToolSpec], history: list[dict[str, Any]],
                       effort: str, emit: Emit) -> TurnResult:
        params = self._params(system=system, tools=tools, history=history, effort=effort)
        try:
            if self._official and self.model.startswith("claude-"):
                manager = self._client.beta.messages.stream(betas=[FALLBACK_BETA], fallbacks="default", **params)
            else:
                manager = self._client.messages.stream(**params)
            async with manager as stream:
                async for event in stream:
                    if getattr(event, "type", None) != "content_block_delta":
                        continue
                    delta = event.delta
                    if delta.type == "text_delta" and delta.text:
                        await emit("text", {"delta": delta.text})
                    elif delta.type == "thinking_delta" and getattr(delta, "thinking", ""):
                        await emit("thinking", {"delta": delta.thinking})
                final = await stream.get_final_message()
        except ValueError as exc:
            # eager 输入流里出现 SDK 完全解析不了的 JSON：本轮作废，由循环决定是否重试
            raise ProviderError("bad_response", retryable=True, detail=str(exc)) from None
        except anthropic.AnthropicError as exc:
            raise map_error(exc) from None

        content = [_dump(b) for b in final.content]
        if not content:
            # 拒答发生在任何输出之前时 content 为空；空的 assistant 消息回填会让下一轮 400
            content = [{"type": "text", "text": "(no output)"}]
        calls: list[ToolCall] = []
        for block in content:
            if block.get("type") != "tool_use":
                continue
            args = block.get("input")
            calls.append(ToolCall(
                id=str(block.get("id")), name=str(block.get("name")),
                arguments=args if isinstance(args, dict) else None,
                parse_error=None if isinstance(args, dict) else "tool input is not a JSON object",
            ))
        usage = getattr(final, "usage", None)
        return TurnResult(
            assistant_message={"role": "assistant", "content": content},
            tool_calls=calls,
            stop_reason=_STOP_MAP.get(str(final.stop_reason), STOP_END),
            usage={
                "input_tokens": int(getattr(usage, "input_tokens", 0) or 0),
                "output_tokens": int(getattr(usage, "output_tokens", 0) or 0),
                "cache_read_input_tokens": int(getattr(usage, "cache_read_input_tokens", 0) or 0),
            },
            fallback_used=any(b.get("type") == "fallback" for b in content),
        )
