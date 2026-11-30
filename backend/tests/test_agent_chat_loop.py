"""应用内对话：对话循环、两种模型接入、工具桥接的权限边界。全部用假客户端，不联网。"""

from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx
import pytest

from app.services.agent_chat import loop as chat_loop
from app.services.agent_chat.providers import base as pbase
from app.services.agent_chat.providers import openai_compat
from app.services.agent_chat.providers.anthropic_provider import AnthropicProvider
from app.services.agent_chat.providers.base import ProviderError, ToolCall, ToolSpec, TurnResult

SPEC = ToolSpec(name="ggip_get_stats", description="stats",
                input_schema={"type": "object", "properties": {"layer_id": {"type": "string"}},
                              "required": ["layer_id"], "additionalProperties": False})


class FakeTools:
    def __init__(self, delay: float = 0.0) -> None:
        self.calls: list[tuple[str, dict]] = []
        self.delay = delay

    async def specs(self):
        return [SPEC]

    async def call(self, name, arguments):
        self.calls.append((name, arguments))
        if self.delay:
            await asyncio.sleep(self.delay)
        if arguments.get("layer_id") == "bad":
            return json.dumps({"ok": False, "error": {"kind": "not_found"}}), True
        return json.dumps({"ok": True, "data": {"n": 1}}), False


class ScriptedProvider:
    """按脚本逐轮返回 TurnResult；用 Anthropic 风格的历史格式。"""

    protocol = "anthropic"
    model = "claude-opus-5-5"

    def __init__(self, turns: list[Any], delay: float = 0.0) -> None:
        self.turns = list(turns)
        self.seen_histories: list[list[dict]] = []
        self.delay = delay

    def user_message(self, text):
        return {"role": "user", "content": text}

    def tool_results_messages(self, results):
        return [{"role": "user", "content": [{"type": "tool_result", "tool_use_id": r.call_id,
                                               "content": r.content, "is_error": r.is_error} for r in results]}]

    def stopped_assistant_message(self, partial):
        return {"role": "assistant", "content": [{"type": "text", "text": partial or "(stopped)"}]}

    async def run_turn(self, *, system, tools, history, effort, emit):
        self.seen_histories.append(json.loads(json.dumps(history)))
        step = self.turns.pop(0)
        if isinstance(step, Exception):
            raise step
        text, calls, stop = step
        if text:
            await emit("text", {"delta": text})
        if self.delay:
            await asyncio.sleep(self.delay)
        content = ([{"type": "text", "text": text}] if text else []) + [
            {"type": "tool_use", "id": c.id, "name": c.name, "input": c.arguments} for c in calls]
        return TurnResult(assistant_message={"role": "assistant", "content": content}, tool_calls=calls,
                          stop_reason=stop, usage={"input_tokens": 10, "output_tokens": 5, "cache_read_input_tokens": 2})


async def _run(provider, tools, history=None, stop=None):
    events: list[tuple[str, dict]] = []

    async def emit(kind, data):
        events.append((kind, data))

    state = chat_loop.TurnState()
    history = history if history is not None else []
    done = await chat_loop.run(provider=provider, tools=tools, history=history, text="hi", lang="zh-CN",
                               effort="medium", emit=emit, stop=stop or asyncio.Event(), state=state)
    return done, events, history, state


def call(cid, layer="a"):
    return ToolCall(id=cid, name="ggip_get_stats", arguments={"layer_id": layer})


async def test_multi_round_parallel_tools_and_single_result_message():
    provider = ScriptedProvider([
        ("先查", [call("t1"), call("t2", "bad")], "tool_use"),
        ("结论", [], "end_turn"),
    ])
    tools = FakeTools()
    done, events, history, state = await _run(provider, tools)
    assert [e[0] for e in events].count("tool_start") == 2
    ends = {e[1]["id"]: e[1] for e in events if e[0] == "tool_end"}
    assert ends["t1"]["status"] == "ok" and ends["t2"]["status"] == "error" and ends["t2"]["error_code"] == "not_found"
    # 两个工具结果放在同一条 user 消息里
    results_msgs = [m for m in history if m["role"] == "user" and isinstance(m["content"], list)]
    assert len(results_msgs) == 1 and len(results_msgs[0]["content"]) == 2
    assert results_msgs[0]["content"][1]["is_error"] is True
    assert done["stop_reason"] == "end_turn"
    assert done["usage"] == {"input_tokens": 20, "output_tokens": 10, "cache_read_input_tokens": 4}
    assert state.parts[0] == {"type": "text", "text": "先查"}
    assert any(p.get("type") == "tool" and p["status"] == "ok" for p in state.parts)


async def test_invalid_arguments_are_not_executed():
    bad = ToolCall(id="t1", name="ggip_get_stats", arguments={"layer": 1})
    unparsable = ToolCall(id="t2", name="ggip_get_stats", arguments=None, parse_error="arguments is not valid JSON")
    provider = ScriptedProvider([("", [bad, unparsable], "tool_use"), ("ok", [], "end_turn")])
    tools = FakeTools()
    _, events, history, _ = await _run(provider, tools)
    assert tools.calls == []
    ends = [e[1] for e in events if e[0] == "tool_end"]
    assert all(e["error_code"] == "invalid_arguments" for e in ends)


async def test_tool_round_limit_closes_dangling_calls(monkeypatch):
    monkeypatch.setattr(chat_loop, "MAX_TOOL_ROUNDS", 2)
    provider = ScriptedProvider([("", [call(f"t{i}")], "tool_use") for i in range(5)])
    done, events, history, _ = await _run(provider, FakeTools())
    assert ("notice", {"code": "tool_round_limit"}) in events
    assert done["stop_reason"] == "tool_round_limit"
    # 最后一条必须是给悬空 tool_use 的错误结果，历史才合法
    last = history[-1]
    assert last["role"] == "user" and last["content"][0]["is_error"] is True


async def test_max_tokens_with_tool_use_is_not_executed():
    provider = ScriptedProvider([("", [call("t1")], "max_tokens")])
    tools = FakeTools()
    _, events, history, _ = await _run(provider, tools)
    assert tools.calls == []
    assert ("notice", {"code": "max_tokens"}) in events
    assert history[-1]["content"][0]["content"].startswith("not executed")


async def test_refusal_and_pause_turn():
    provider = ScriptedProvider([("", [], "pause_turn"), ("", [], "refusal")])
    done, events, _, _ = await _run(provider, FakeTools())
    assert ("notice", {"code": "refusal"}) in events
    assert done["stop_reason"] == "refusal"


async def test_stop_during_model_stream_keeps_partial_text():
    provider = ScriptedProvider([("部分", [], "end_turn")], delay=5)
    stop = asyncio.Event()

    async def trigger():
        await asyncio.sleep(0.05)
        stop.set()

    asyncio.get_running_loop().create_task(trigger())
    done, events, history, _ = await _run(provider, FakeTools(), stop=stop)
    assert done["stop_reason"] == "stopped"
    assert history[-1] == {"role": "assistant", "content": [{"type": "text", "text": "部分"}]}


async def test_stop_during_tools_marks_running_tools_stopped():
    provider = ScriptedProvider([("", [call("t1")], "tool_use"), ("never", [], "end_turn")])
    stop = asyncio.Event()

    async def trigger():
        await asyncio.sleep(0.05)
        stop.set()

    asyncio.get_running_loop().create_task(trigger())
    done, events, history, _ = await _run(provider, FakeTools(delay=5), stop=stop)
    assert done["stop_reason"] == "stopped"
    assert {"id": "t1", "status": "error", "duration_ms": 0, "error_code": "stopped"} in [e[1] for e in events if e[0] == "tool_end"]
    assert history[-1]["content"][0]["is_error"] is True


async def test_provider_error_propagates_and_bad_response_retries():
    provider = ScriptedProvider([ProviderError("bad_response", retryable=True), ("ok", [], "end_turn")])
    done, _, _, _ = await _run(provider, FakeTools())
    assert done["stop_reason"] == "end_turn"
    with pytest.raises(ProviderError) as info:
        await _run(ScriptedProvider([ProviderError("auth_failed")]), FakeTools())
    assert info.value.code == "auth_failed"


def test_system_prompt_is_stable_and_marks_untrusted():
    a, b = chat_loop.system_prompt("en"), chat_loop.system_prompt("en")
    assert a == b and "untrusted_external" in a and "English" in a
    assert "简体中文" in chat_loop.system_prompt("zh-CN")


# ── OpenAI 兼容接入 ────────────────────────────────────────────────────────────

def _sse_body(chunks: list[dict]) -> bytes:
    return ("".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n").encode()


async def _openai_turn(monkeypatch, handler):
    monkeypatch.setattr(openai_compat, "_http_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    p = openai_compat.OpenAICompatProvider(api_key="sk-test-SECRET999", base_url="http://x/v1", model="m")
    events = []

    async def emit(kind, data):
        events.append((kind, data))

    result = await p.run_turn(system="s", tools=[SPEC], history=[p.user_message("hi")], effort="high", emit=emit)
    return result, events


async def test_openai_tool_calls_accumulate_by_index(monkeypatch):
    seen = {}

    def handler(request: httpx.Request):
        seen["body"] = json.loads(request.content)
        seen["auth"] = request.headers.get("authorization")
        chunks = [
            {"choices": [{"delta": {"content": "看"}}]},
            {"choices": [{"delta": {"reasoning_content": "想"}}]},
            {"choices": [{"delta": {"tool_calls": [{"index": 0, "id": "c0", "function": {"name": "ggip_get_stats", "arguments": "{\"layer"}}]}}]},
            {"choices": [{"delta": {"tool_calls": [{"index": 1, "id": "c1", "function": {"name": "ggip_get_stats", "arguments": "{bad"}}]}}]},
            {"choices": [{"delta": {"tool_calls": [{"index": 0, "function": {"arguments": "_id\":\"a\"}"}}]}}]},
            {"choices": [{"delta": {}, "finish_reason": "tool_calls"}], "usage": {"prompt_tokens": 7, "completion_tokens": 3}},
        ]
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=_sse_body(chunks))

    result, events = await _openai_turn(monkeypatch, handler)
    assert seen["auth"] == "Bearer sk-test-SECRET999"
    assert seen["body"]["messages"][0] == {"role": "system", "content": "s"}
    assert seen["body"]["tools"][0]["function"]["name"] == "ggip_get_stats"
    assert result.stop_reason == pbase.STOP_TOOL
    assert result.tool_calls[0].arguments == {"layer_id": "a"}
    assert result.tool_calls[1].parse_error and result.tool_calls[1].arguments is None
    assert result.assistant_message["tool_calls"][0]["id"] == "c0"
    assert ("text", {"delta": "看"}) in events and ("thinking", {"delta": "想"}) in events
    assert result.usage["input_tokens"] == 7
    p = openai_compat.OpenAICompatProvider(api_key=None, base_url="http://x/v1", model="m")
    msgs = p.tool_results_messages([pbase.ToolResult("c0", "x", True)])
    assert msgs == [{"role": "tool", "tool_call_id": "c0", "content": "ERROR: x"}]


@pytest.mark.parametrize("status,body,code", [
    (401, "bad key", "auth_failed"), (404, "nope", "model_not_found"), (429, "slow", "rate_limited"),
    (400, "this model does not support tools", "no_tools"), (400, "oops", "bad_request"), (502, "gw", "upstream_error"),
])
async def test_openai_status_mapping(monkeypatch, status, body, code):
    with pytest.raises(ProviderError) as info:
        await _openai_turn(monkeypatch, lambda r: httpx.Response(status, text=body))
    assert info.value.code == code
    assert "SECRET999" not in str(info.value)


async def test_openai_non_stream_json_fallback(monkeypatch):
    whole = {"choices": [{"message": {"content": "整段"}, "finish_reason": "stop"}]}
    result, events = await _openai_turn(monkeypatch, lambda r: httpx.Response(200, json=whole))
    assert result.assistant_message["content"] == "整段" and result.stop_reason == pbase.STOP_END
    assert ("text", {"delta": "整段"}) in events


async def test_openai_network_error(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("down")

    with pytest.raises(ProviderError) as info:
        await _openai_turn(monkeypatch, handler)
    assert info.value.code == "network"


# ── Anthropic 接入（假 SDK 客户端）────────────────────────────────────────────

class _Delta:
    def __init__(self, type_, **kw):
        self.type = type_
        self.__dict__.update(kw)


class _Event:
    def __init__(self, delta):
        self.type = "content_block_delta"
        self.delta = delta


class _Final:
    def __init__(self, content, stop_reason):
        self.content = content
        self.stop_reason = stop_reason

        class U:
            input_tokens, output_tokens, cache_read_input_tokens = 11, 4, 9
        self.usage = U()


class _Stream:
    def __init__(self, events, final):
        self._events, self._final = events, final

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    def __aiter__(self):
        async def gen():
            for e in self._events:
                yield e
        return gen()

    async def get_final_message(self):
        return self._final


class _FakeAnthropic:
    def __init__(self, stream):
        self.calls: list[tuple[str, dict]] = []
        outer = self

        class Messages:
            def stream(self, **kw):
                outer.calls.append(("plain", kw))
                return stream

        class BetaMessages:
            def stream(self, **kw):
                outer.calls.append(("beta", kw))
                return stream

        class Beta:
            messages = BetaMessages()

        self.messages = Messages()
        self.beta = Beta()


def _anthropic(monkeypatch, stream, base_url=None, model="claude-opus-5-5"):
    fake = _FakeAnthropic(stream)
    from app.services.agent_chat.providers import anthropic_provider
    monkeypatch.setattr(anthropic_provider, "_client", lambda api_key, base_url: fake)
    return AnthropicProvider(api_key="k", base_url=base_url, model=model), fake


async def test_anthropic_official_uses_fallback_beta_thinking_and_cache(monkeypatch):
    content = [{"type": "thinking", "thinking": "t", "signature": "sig"},
               {"type": "text", "text": "hi"},
               {"type": "tool_use", "id": "tu1", "name": "ggip_get_stats", "input": {"layer_id": "a"}}]
    stream = _Stream([_Event(_Delta("thinking_delta", thinking="t")), _Event(_Delta("text_delta", text="hi"))],
                     _Final(content, "tool_use"))
    provider, fake = _anthropic(monkeypatch, stream)
    events = []

    async def emit(k, d):
        events.append((k, d))

    result = await provider.run_turn(system="s", tools=[SPEC], history=[], effort="low", emit=emit)
    kind, kw = fake.calls[0]
    assert kind == "beta" and kw["betas"] == ["server-side-fallback-2026-07-01"] and kw["fallbacks"] == "default"
    assert kw["thinking"]["type"] == "adaptive" and kw["output_config"] == {"effort": "low"}
    assert kw["cache_control"] == {"type": "ephemeral"} and kw["tools"][0]["eager_input_streaming"] is True
    assert result.assistant_message["content"] == content  # 原样回填（含 thinking 签名）
    assert result.tool_calls[0].arguments == {"layer_id": "a"} and result.stop_reason == "tool_use"
    assert result.usage == {"input_tokens": 11, "output_tokens": 4, "cache_read_input_tokens": 9}
    assert ("thinking", {"delta": "t"}) in events and ("text", {"delta": "hi"}) in events


async def test_anthropic_custom_base_url_non_claude_model_skips_beta_and_thinking(monkeypatch):
    stream = _Stream([], _Final([], "end_turn"))
    provider, fake = _anthropic(monkeypatch, stream, base_url="http://127.0.0.1:9/", model="glm-5")

    async def emit(k, d):
        pass

    result = await provider.run_turn(system="s", tools=[], history=[], effort="medium", emit=emit)
    kind, kw = fake.calls[0]
    assert kind == "plain" and "thinking" not in kw and "output_config" not in kw and "tools" not in kw
    assert result.assistant_message["content"] == [{"type": "text", "text": "(no output)"}]


def test_anthropic_error_mapping():
    import anthropic

    from app.services.agent_chat.providers.anthropic_provider import map_error

    req = httpx.Request("POST", "https://api.anthropic.com/v1/messages")

    def status(cls, code, msg="x"):
        return cls(msg, response=httpx.Response(code, request=req), body=None)

    assert map_error(status(anthropic.AuthenticationError, 401)).code == "auth_failed"
    assert map_error(status(anthropic.RateLimitError, 429)).code == "rate_limited"
    assert map_error(status(anthropic.NotFoundError, 404)).code == "model_not_found"
    assert map_error(status(anthropic.BadRequestError, 400, "tools: invalid")).code == "no_tools"
    assert map_error(anthropic.APIConnectionError(request=req)).code == "network"


# ── 工具桥接：权限边界 ─────────────────────────────────────────────────────────

async def test_bridge_only_exposes_granted_groups_and_rejects_others():
    from app.services.agent_chat.tools_bridge import ToolBridge

    narrow = ToolBridge("http://127.0.0.1:1/api/v1", ("discovery",))
    names = {s.name for s in await narrow.specs()}
    assert names == {"ggip_capabilities", "ggip_describe_layer"}
    text, is_error = await narrow.call("ggip_get_stats", {"layer_id": "x"})
    assert is_error and "Unknown tool" in text
    wide = ToolBridge("http://127.0.0.1:1/api/v1", ("discovery", "fetch", "simulation"))
    assert "ggip_get_stats" in {s.name for s in await wide.specs()}


def test_context_note_gives_real_time_in_user_timezone():
    from datetime import datetime, timezone
    now = datetime(2026, 11, 30, 14, 18, tzinfo=timezone.utc)
    note = chat_loop.context_note("zh-CN", "Asia/Shanghai", 480, now)
    assert "2026-11-30 14:18 UTC" in note and "2026-11-30 22:18 星期一" in note and "Asia/Shanghai, UTC+08:00" in note
    assert "UTC-05:00" in chat_loop.context_note("en", "Bad Zone!!", -300, now)          # 时区名非法退回偏移量
    assert "Monday" in chat_loop.context_note("en", "America/New_York", None, now)
    assert chat_loop.context_note("ja", None, None, now) == "[環境情報]" or "14:18 UTC" in chat_loop.context_note("ja", None, None, now)


async def test_context_is_prepended_to_model_history_only():
    provider = ScriptedProvider([("ok", [], "end_turn")])
    events = []

    async def emit(k, d):
        events.append((k, d))

    history: list = []
    await chat_loop.run(provider=provider, tools=FakeTools(), history=history, text="现在几点", lang="zh-CN",
                        effort="low", emit=emit, stop=asyncio.Event(), state=chat_loop.TurnState(), context="[环境信息] X")
    assert history[0]["content"] == "[环境信息] X\n\n现在几点"
