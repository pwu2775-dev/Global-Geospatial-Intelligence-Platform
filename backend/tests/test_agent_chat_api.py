"""应用内对话 HTTP 接口：设置、会话、SSE 流、错误码、密钥不外泄。模型与工具都是假的。"""

from __future__ import annotations

import json
from dataclasses import dataclass

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.services as services_pkg
from app.api.v1 import agent_chat as api
from app.services.agent_chat import sessions as store
from app.services.agent_chat.providers.base import ProviderError, ToolCall, ToolSpec, TurnResult


@dataclass(frozen=True)
class Resolved:
    id: str = "c1"
    name: str = "本机 Ollama"
    protocol: str = "openai_compatible"
    base_url: str = "http://127.0.0.1:11434/v1"
    api_key: str = "sk-SECRET-KEY-42"
    model: str = "qwen"


class FakeConnections:
    def default_id(self):
        return "c1"

    def resolve(self, cid):
        if cid != "c1":
            raise KeyError(cid)
        return Resolved()


class FakeBridge:
    async def specs(self):
        return [ToolSpec("ggip_get_stats", "stats", {"type": "object", "properties": {"layer_id": {"type": "string"}}})]

    async def call(self, name, args):
        return json.dumps({"ok": True, "data": {"n": 3}}), False


class FakeProvider:
    protocol = "openai_compatible"
    model = "qwen"
    script: list = []

    def user_message(self, text):
        return {"role": "user", "content": text}

    def tool_results_messages(self, results):
        return [{"role": "tool", "tool_call_id": r.call_id, "content": r.content} for r in results]

    def stopped_assistant_message(self, partial):
        return {"role": "assistant", "content": partial or "(stopped)"}

    async def run_turn(self, *, system, tools, history, effort, emit):
        step = FakeProvider.script.pop(0)
        if isinstance(step, Exception):
            raise step
        text, calls = step
        if text:
            await emit("text", {"delta": text})
        msg = {"role": "assistant", "content": text or None}
        if calls:
            msg["tool_calls"] = [{"id": c.id, "type": "function", "function": {"name": c.name, "arguments": "{}"}} for c in calls]
        return TurnResult(msg, calls, "tool_use" if calls else "end_turn", {"input_tokens": 1, "output_tokens": 1})


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DATA_DIR", tmp_path)
    monkeypatch.setattr(services_pkg, "ai_connections", FakeConnections(), raising=False)
    monkeypatch.setattr(api, "get_bridge", lambda url, groups: FakeBridge())
    monkeypatch.setattr(api, "make_provider", lambda *a, **k: FakeProvider())
    app = FastAPI()
    app.include_router(api.router, prefix="/api/v1")
    return TestClient(app)


def parse_sse(text: str) -> list[tuple[str, dict]]:
    out = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        out.append((lines["event"], json.loads(lines["data"])))
    return out


def test_settings_defaults_and_validation(client):
    s = client.get("/api/v1/agent/chat/settings").json()
    assert s["connection_id"] == "c1" and s["effort"] == "medium"
    assert "simulation" not in s["groups"] and "fetch" in s["groups"]
    assert client.put("/api/v1/agent/chat/settings", json={"effort": "max"}).status_code == 400
    assert client.put("/api/v1/agent/chat/settings", json={"groups": ["nope"]}).status_code == 400
    s = client.put("/api/v1/agent/chat/settings", json={"effort": "high", "groups": ["discovery", "simulation"]}).json()
    assert s["effort"] == "high" and s["groups"] == ["discovery", "simulation"]


def test_full_stream_with_tool_and_persisted_session(client):
    FakeProvider.script = [("查一下", [ToolCall("t1", "ggip_get_stats", {"layer_id": "a"})]), ("有 3 条", [])]
    meta = client.post("/api/v1/agent/chat/sessions", json={}).json()
    assert meta["connection_name"] == "本机 Ollama" and meta["model"] == "qwen"
    r = client.post(f"/api/v1/agent/chat/sessions/{meta['id']}/messages", json={"text": "台风情况？", "lang": "zh-CN"})
    assert r.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(r.text)
    kinds = [e[0] for e in events]
    assert kinds == ["text", "tool_start", "tool_end", "text", "done"]
    assert events[2][1]["status"] == "ok"
    assert "SECRET-KEY" not in r.text
    session = client.get(f"/api/v1/agent/chat/sessions/{meta['id']}").json()["session"]
    assert session["title"] == "台风情况？" and session["message_count"] == 2
    parts = session["messages"][1]["parts"]
    assert parts[0] == {"type": "text", "text": "查一下"} and parts[1]["type"] == "tool" and parts[2]["text"] == "有 3 条"
    raw = (store._root() / "sessions" / f"{meta['id']}.json").read_text(encoding="utf-8")
    assert "SECRET-KEY" not in raw
    assert client.get("/api/v1/agent/chat/sessions").json()["sessions"][0]["id"] == meta["id"]


def test_provider_error_becomes_sse_error(client):
    FakeProvider.script = [ProviderError("auth_failed")]
    meta = client.post("/api/v1/agent/chat/sessions", json={}).json()
    events = parse_sse(client.post(f"/api/v1/agent/chat/sessions/{meta['id']}/messages", json={"text": "hi"}).text)
    assert events[-1] == ("error", {"code": "auth_failed", "retryable": False})


def test_unknown_connection_and_session(client):
    assert client.post("/api/v1/agent/chat/sessions", json={"connection_id": "zzz"}).status_code == 400
    assert client.get("/api/v1/agent/chat/sessions/" + "0" * 32).status_code == 404
    assert client.get("/api/v1/agent/chat/sessions/../../etc").status_code == 404
    assert client.post("/api/v1/agent/chat/sessions/" + "0" * 32 + "/stop").json() == {"stopped": False}


def test_delete_session(client):
    meta = client.post("/api/v1/agent/chat/sessions", json={}).json()
    assert client.delete(f"/api/v1/agent/chat/sessions/{meta['id']}").json() == {"ok": True}
    assert client.delete(f"/api/v1/agent/chat/sessions/{meta['id']}").status_code == 404


def test_message_length_limit(client):
    meta = client.post("/api/v1/agent/chat/sessions", json={}).json()
    r = client.post(f"/api/v1/agent/chat/sessions/{meta['id']}/messages", json={"text": "x" * 9000})
    assert r.status_code == 422
