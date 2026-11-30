"""OpenAI 兼容协议接入（DeepSeek / 通义千问 / Kimi / 智谱 / OpenRouter / Ollama / LM Studio …）。

用后端已有的 httpx 直连 `POST {base_url}/chat/completions`（stream=true）并自行解析 SSE，
不引入 openai SDK（原因见 docs/agent-chat-design.md §6）。

- tools 用 function 格式；流式的 tool_calls 按 index 分片到达，按 index 累积 id / 名称 / arguments，
  流结束后再把 arguments 当 JSON 解析——解析失败不执行，回报错误让模型重试。
- 工具结果以 role="tool" + tool_call_id 写回。
- 推理模型的 reasoning_content 只推给前端折叠显示，不写回历史（各家对回传要求不一，不回传最稳）。
"""

from __future__ import annotations

import json
import re
import uuid
from typing import Any

import httpx

from .base import (
    STOP_END,
    STOP_MAX_TOKENS,
    STOP_REFUSAL,
    STOP_TOOL,
    Emit,
    ProviderError,
    ToolCall,
    ToolResult,
    ToolSpec,
    TurnResult,
)

CONNECT_TIMEOUT_S = 15.0
#: 两个流式分片之间允许的最长间隔（推理模型首个 token 可能很慢）
READ_TIMEOUT_S = 300.0
MAX_STREAM_BYTES = 16 * 1024 * 1024

_FINISH_MAP = {"stop": STOP_END, "tool_calls": STOP_TOOL, "function_call": STOP_TOOL,
               "length": STOP_MAX_TOKENS, "content_filter": STOP_REFUSAL}
_TOOL_NAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _http_client() -> httpx.AsyncClient:
    """单独成函数，测试里替换成 MockTransport。"""
    return httpx.AsyncClient(timeout=httpx.Timeout(READ_TIMEOUT_S, connect=CONNECT_TIMEOUT_S))


def map_status(status: int, body: str) -> ProviderError:
    lowered = body.lower()
    if status in (401, 403):
        return ProviderError("auth_failed")
    if status == 404:
        return ProviderError("model_not_found")
    if status == 429:
        return ProviderError("rate_limited", retryable=True)
    if status in (400, 422):
        if "tool" in lowered or "function" in lowered:
            return ProviderError("no_tools")
        if "model" in lowered and ("not found" in lowered or "not exist" in lowered or "does not exist" in lowered):
            return ProviderError("model_not_found")
        return ProviderError("bad_request")
    return ProviderError("upstream_error", retryable=status >= 500)


def parse_sse_lines(lines: list[str]) -> tuple[list[dict[str, Any]], bool]:
    """把 SSE 文本行解析成 JSON 分片列表；返回 (分片, 是否遇到 [DONE])。坏行跳过。"""
    chunks: list[dict[str, Any]] = []
    done = False
    for line in lines:
        line = line.strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if data == "[DONE]":
            done = True
            continue
        try:
            obj = json.loads(data)
        except ValueError:
            continue
        if isinstance(obj, dict):
            chunks.append(obj)
    return chunks, done


class _Accumulator:
    """按 OpenAI 流式分片拼出完整的助手消息。"""

    def __init__(self) -> None:
        self.text: list[str] = []
        self.calls: dict[int, dict[str, str]] = {}
        self.finish: str | None = None
        self.usage: dict[str, int] = {}

    def feed(self, chunk: dict[str, Any]) -> tuple[str, str]:
        """吸收一个分片，返回 (文本增量, 推理增量)。"""
        if isinstance(chunk.get("usage"), dict):
            u = chunk["usage"]
            details = u.get("prompt_tokens_details") or {}
            self.usage = {
                "input_tokens": int(u.get("prompt_tokens") or 0),
                "output_tokens": int(u.get("completion_tokens") or 0),
                "cache_read_input_tokens": int(details.get("cached_tokens") or u.get("prompt_cache_hit_tokens") or 0),
            }
        choices = chunk.get("choices") or []
        if not choices or not isinstance(choices[0], dict):
            return "", ""
        choice = choices[0]
        if choice.get("finish_reason"):
            self.finish = str(choice["finish_reason"])
        delta = choice.get("delta") or {}
        text = delta.get("content") or ""
        reasoning = delta.get("reasoning_content") or delta.get("reasoning") or ""
        if text:
            self.text.append(text)
        for part in delta.get("tool_calls") or []:
            if not isinstance(part, dict):
                continue
            index = int(part.get("index") or 0)
            slot = self.calls.setdefault(index, {"id": "", "name": "", "arguments": ""})
            if part.get("id"):
                slot["id"] = str(part["id"])
            fn = part.get("function") or {}
            if fn.get("name"):
                slot["name"] += str(fn["name"]) if not slot["name"] else ""
            if fn.get("arguments"):
                slot["arguments"] += str(fn["arguments"])
        return (text if isinstance(text, str) else ""), (reasoning if isinstance(reasoning, str) else "")

    def result(self) -> tuple[dict[str, Any], list[ToolCall], str]:
        calls: list[ToolCall] = []
        raw_calls: list[dict[str, Any]] = []
        for index in sorted(self.calls):
            slot = self.calls[index]
            call_id = slot["id"] or f"call_{uuid.uuid4().hex[:12]}"
            raw_calls.append({"id": call_id, "type": "function",
                              "function": {"name": slot["name"], "arguments": slot["arguments"] or "{}"}})
            try:
                args = json.loads(slot["arguments"] or "{}")
                parse_error = None if isinstance(args, dict) else "arguments is not a JSON object"
            except ValueError:
                args, parse_error = None, "arguments is not valid JSON"
            calls.append(ToolCall(id=call_id, name=slot["name"],
                                  arguments=args if isinstance(args, dict) else None, parse_error=parse_error))
        message: dict[str, Any] = {"role": "assistant", "content": "".join(self.text) or None}
        if raw_calls:
            message["tool_calls"] = raw_calls
        stop = _FINISH_MAP.get(self.finish or "", STOP_TOOL if calls else STOP_END)
        if calls and stop == STOP_END:
            stop = STOP_TOOL  # 有些实现给 tool_calls 时 finish_reason 仍写 stop
        return message, calls, stop


class OpenAICompatProvider:
    protocol = "openai_compatible"

    def __init__(self, *, api_key: str | None, base_url: str, model: str) -> None:
        self.model = model
        self._api_key = api_key or ""
        self._url = base_url.rstrip("/") + "/chat/completions"

    def user_message(self, text: str) -> dict[str, Any]:
        return {"role": "user", "content": text}

    def tool_results_messages(self, results: list[ToolResult]) -> list[dict[str, Any]]:
        return [{"role": "tool", "tool_call_id": r.call_id,
                 "content": (("ERROR: " if r.is_error else "") + r.content)} for r in results]

    def stopped_assistant_message(self, partial_text: str) -> dict[str, Any]:
        return {"role": "assistant", "content": partial_text or "(stopped)"}

    def _payload(self, *, system: str, tools: list[ToolSpec], history: list[dict[str, Any]]) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, *history],
            "stream": True,
        }
        tool_defs = [
            {"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.input_schema}}
            for t in sorted(tools, key=lambda t: t.name) if _TOOL_NAME_RE.match(t.name)
        ]
        if tool_defs:
            payload["tools"] = tool_defs
            payload["tool_choice"] = "auto"
        return payload

    async def run_turn(self, *, system: str, tools: list[ToolSpec], history: list[dict[str, Any]],
                       effort: str, emit: Emit) -> TurnResult:
        del effort  # OpenAI 兼容各家对推理力度参数不统一，不发送
        headers = {"Content-Type": "application/json", "Accept": "text/event-stream"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"
        acc = _Accumulator()
        received = 0
        try:
            async with _http_client() as client:
                async with client.stream("POST", self._url, headers=headers,
                                         json=self._payload(system=system, tools=tools, history=history)) as resp:
                    if resp.status_code >= 400:
                        body = (await resp.aread())[:4096].decode("utf-8", "replace")
                        raise map_status(resp.status_code, body)
                    content_type = resp.headers.get("content-type", "")
                    if "text/event-stream" not in content_type and "json" in content_type:
                        # 少数网关忽略 stream=true 直接回整体 JSON：按一个完整分片处理
                        whole = json.loads(await resp.aread())
                        choice = (whole.get("choices") or [{}])[0]
                        msg = choice.get("message") or {}
                        acc.feed({"choices": [{"delta": {"content": msg.get("content"),
                                                         "tool_calls": [{**tc, "index": i} for i, tc in enumerate(msg.get("tool_calls") or [])]},
                                               "finish_reason": choice.get("finish_reason")}],
                                  "usage": whole.get("usage")})
                        if msg.get("content"):
                            await emit("text", {"delta": msg["content"]})
                    else:
                        buffer = ""
                        async for piece in resp.aiter_text():
                            received += len(piece)
                            if received > MAX_STREAM_BYTES:
                                raise ProviderError("bad_response", detail="stream too large")
                            buffer += piece
                            *lines, buffer = buffer.split("\n")
                            chunks, _ = parse_sse_lines(lines)
                            for chunk in chunks:
                                text, reasoning = acc.feed(chunk)
                                if reasoning:
                                    await emit("thinking", {"delta": reasoning})
                                if text:
                                    await emit("text", {"delta": text})
                        chunks, _ = parse_sse_lines([buffer])
                        for chunk in chunks:
                            text, _ = acc.feed(chunk)
                            if text:
                                await emit("text", {"delta": text})
        except ProviderError:
            raise
        except httpx.TimeoutException:
            raise ProviderError("timeout", retryable=True) from None
        except httpx.HTTPError:
            raise ProviderError("network", retryable=True) from None
        except ValueError:
            raise ProviderError("bad_response") from None

        message, calls, stop = acc.result()
        if message.get("content") is None and not message.get("tool_calls"):
            message["content"] = "(no output)"
        return TurnResult(assistant_message=message, tool_calls=calls, stop_reason=stop, usage=acc.usage)
