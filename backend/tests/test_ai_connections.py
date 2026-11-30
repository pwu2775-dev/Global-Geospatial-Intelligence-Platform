"""AI 模型连接后端的存储、接口、连通性测试与模型列表（全程不联网）。"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from types import SimpleNamespace

import anthropic
import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.ai_connections import router
from app.core.bounded_cache import BoundedLRUCache
from app.services import ai_connections

API = "/api/v1/agent"
SECRET = "sk-test-SECRET123456"


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(ai_connections, "DATA_DIR", tmp_path)
    monkeypatch.setattr(ai_connections, "_MODEL_CACHE", BoundedLRUCache(64, max_age=600))
    monkeypatch.setattr(ai_connections, "_ENV_LAST_TEST", None)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    return TestClient(app)


@pytest.fixture
def mock_httpx(monkeypatch):
    def install(handler):
        monkeypatch.setattr(
            ai_connections, "_httpx_client",
            lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler), timeout=15),
        )
    return install


class FakeMessages:
    def __init__(self, error=None):
        self.error = error
        self.calls = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return SimpleNamespace(content=[])


class FakeModels:
    def __init__(self, items):
        self.items = items

    def list(self):
        return SimpleNamespace(data=self.items)


class FakeAnthropic:
    def __init__(self, messages=None, models=None):
        self.messages = messages or FakeMessages()
        self.models = models or FakeModels([])

    async def close(self):
        return None


def anthropic_error(cls, status, message="bad"):
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    response = httpx.Response(status, request=request)
    if cls in (anthropic.APITimeoutError,):
        return cls(request)
    if cls in (anthropic.APIConnectionError,):
        return cls(message=message, request=request)
    return cls(message, response=response, body=None)


def create_conn(client, **overrides):
    body = {
        "name": "测试连接",
        "protocol": "openai_compatible",
        "base_url": "https://api.example.com/v1",
        "api_key": SECRET,
        "model": "m1",
        "preset_id": "deepseek",
    }
    body.update(overrides)
    response = client.post(f"{API}/connections", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def stored(tmp_path):
    return json.loads((tmp_path / "ai_connections.json").read_text(encoding="utf-8"))


def test_crud(client, tmp_path):
    conn = create_conn(client)
    assert len(conn["id"]) == 32
    assert conn["has_key"] is True
    assert conn["key_preview"] == "••••3456"
    assert conn["is_default"] is True
    assert conn["source"] == "user"
    assert conn["last_test"] is None

    listing = client.get(f"{API}/connections").json()
    assert listing["default_id"] == conn["id"]
    assert listing["connections"][0]["model"] == "m1"
    assert len(listing["presets"]) == 14
    assert client.get(f"{API}/presets").json()["presets"] == listing["presets"]

    changed = client.put(f"{API}/connections/{conn['id']}", json={"name": "改名", "model": "m2"})
    assert changed.status_code == 200
    assert changed.json()["name"] == "改名" and changed.json()["model"] == "m2"
    assert stored(tmp_path)["connections"][0]["name"] == "改名"

    removed = client.delete(f"{API}/connections/{conn['id']}")
    assert removed.status_code == 200 and removed.json() == {"ok": True}
    assert client.get(f"{API}/connections").json()["connections"] == []
    assert client.put(f"{API}/connections/{conn['id']}", json={"name": "x"}).status_code == 404
    assert client.delete(f"{API}/connections/{conn['id']}").status_code == 404


def test_empty_api_key_on_update_keeps_original(client, tmp_path):
    conn = create_conn(client)
    response = client.put(f"{API}/connections/{conn['id']}", json={"api_key": "", "name": "保留密钥"})
    assert response.status_code == 200
    assert response.json()["has_key"] is True
    assert response.json()["key_preview"] == "••••3456"
    assert stored(tmp_path)["connections"][0]["api_key"] == SECRET


def test_no_plaintext_secret_in_any_response(client, mock_httpx, tmp_path):
    conn = create_conn(client)

    def handler(request):
        if request.method == "POST":
            return httpx.Response(200, json={"choices": []})
        return httpx.Response(200, json={"data": [{"id": "m1"}]})

    mock_httpx(handler)
    responses = [
        client.post(f"{API}/connections", json={
            "name": "第二个", "protocol": "openai_compatible",
            "base_url": "https://api.example.com/v1", "api_key": SECRET, "model": "m1",
        }),
        client.get(f"{API}/connections"),
        client.put(f"{API}/connections/{conn['id']}", json={"api_key": SECRET}),
        client.post(f"{API}/connections/{conn['id']}/test", json={}),
        client.get(f"{API}/connections/{conn['id']}/models"),
        client.post(f"{API}/connections", json={
            "name": "非法", "protocol": "openai_compatible",
            "base_url": "ftp://api.example.com", "api_key": SECRET, "model": "m1",
        }),
        client.get(f"{API}/presets"),
    ]
    for response in responses:
        assert SECRET not in response.text
        assert "SECRET123456" not in response.text


def test_base_url_validation_and_credential_redaction(client, tmp_path):
    bad = client.post(f"{API}/connections", json={
        "name": "非法协议地址", "protocol": "openai_compatible",
        "base_url": "ftp://example.com", "model": "m1",
    })
    assert bad.status_code == 400 and bad.json()["detail"] == "invalid_base_url"

    bad_scheme = client.post(f"{API}/connections", json={
        "name": "空地址", "protocol": "openai_compatible", "model": "m1",
    })
    assert bad_scheme.status_code == 400 and bad_scheme.json()["detail"] == "invalid_base_url"

    conn = create_conn(client, base_url="https://user:pass@api.example.com/v1")
    assert conn["base_url"] == "https://***@api.example.com/v1"
    listing = client.get(f"{API}/connections").json()
    assert listing["connections"][0]["base_url"] == "https://***@api.example.com/v1"
    assert "pass@" not in listing["connections"][0]["base_url"]
    assert ai_connections.resolve(conn["id"]).base_url == "https://user:pass@api.example.com/v1"


def test_connection_limit(client):
    for index in range(20):
        assert create_conn(client, name=f"c{index}")["id"]
    rejected = client.post(f"{API}/connections", json={
        "name": "超限", "protocol": "openai_compatible",
        "base_url": "https://api.example.com/v1", "model": "m1",
    })
    assert rejected.status_code == 400 and rejected.json()["detail"] == "too_many_connections"
    assert len(client.get(f"{API}/connections").json()["connections"]) == 20


def test_env_connection_is_read_only(client, monkeypatch, mock_httpx, tmp_path):
    user = create_conn(client)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-env-SECRETENV99")
    listing = client.get(f"{API}/connections").json()
    assert [c["id"] for c in listing["connections"]] == [user["id"], "env-anthropic"]
    env = listing["connections"][1]
    assert env["name"] == "ANTHROPIC_API_KEY" and env["source"] == "env"
    assert env["protocol"] == "anthropic" and env["base_url"] is None
    assert env["model"] == "claude-opus-5-5" and env["has_key"] is True
    assert env["key_preview"] == "••••NV99"

    forbidden = client.put(f"{API}/connections/env-anthropic", json={"name": "x"})
    assert forbidden.status_code == 403 and forbidden.json()["detail"] == "read_only"
    forbidden = client.delete(f"{API}/connections/env-anthropic")
    assert forbidden.status_code == 403 and forbidden.json()["detail"] == "read_only"

    client.post(f"{API}/connections/env-anthropic/default")
    assert ai_connections.default_id() == "env-anthropic"
    assert client.get(f"{API}/connections").json()["default_id"] == "env-anthropic"

    fake = FakeAnthropic()
    monkeypatch.setattr(ai_connections, "_anthropic_client", lambda resolved: fake)
    tested = client.post(f"{API}/connections/env-anthropic/test", json={})
    assert tested.status_code == 200 and tested.json()["code"] == "ok"
    assert ai_connections._ENV_LAST_TEST["code"] == "ok"

    fake.models = FakeModels([SimpleNamespace(id="claude-x", display_name="Claude X")])
    models = client.get(f"{API}/connections/env-anthropic/models")
    assert models.status_code == 200 and models.json()["models"][0]["id"] == "claude-x"

    on_disk_text = (tmp_path / "ai_connections.json").read_text(encoding="utf-8")
    on_disk = json.loads(on_disk_text)
    assert all(c["id"] != "env-anthropic" for c in on_disk["connections"])
    assert "SECRETENV99" not in on_disk_text


def test_set_default_and_fallback(client):
    first = create_conn(client, name="first")
    second = create_conn(client, name="second")
    assert ai_connections.default_id() == first["id"]
    assert client.post(f"{API}/connections/{second['id']}/default").json() == {"ok": True}
    assert ai_connections.default_id() == second["id"]
    flags = [c["is_default"] for c in client.get(f"{API}/connections").json()["connections"]]
    assert flags == [False, True]
    assert client.delete(f"{API}/connections/{second['id']}").status_code == 200
    assert ai_connections.default_id() == first["id"]
    assert client.post(f"{API}/connections/missing/default").status_code == 404


@pytest.mark.parametrize("status, body, code, tools", [
    (200, {"choices": []}, "ok", True),
    (401, {"error": "bad key"}, "auth_failed", None),
    (404, {"error": "model missing"}, "not_found", None),
    (429, {"error": "slow down"}, "rate_limited", None),
    (400, {"error": "tools not supported"}, "no_tools", False),
    (400, {"error": "bad model"}, "upstream_error", None),
    (500, {"error": "oops"}, "upstream_error", None),
])
def test_openai_test_status_codes(client, mock_httpx, tmp_path, status, body, code, tools):
    conn = create_conn(client)
    mock_httpx(lambda request: httpx.Response(status, json=body))
    response = client.post(f"{API}/connections/{conn['id']}/test", json={"model": "m2"})
    assert response.status_code == 200
    result = response.json()
    assert result["code"] == code and result["ok"] == (code == "ok")
    assert result["tools_supported"] == tools
    assert isinstance(result["latency_ms"], int) and isinstance(result["checked_at"], (int, float))
    assert stored(tmp_path)["connections"][0]["last_test"]["code"] == code
    assert stored(tmp_path)["connections"][0]["last_test"]["tools_supported"] == tools


@pytest.mark.parametrize("error, code", [
    (httpx.TimeoutException("timeout"), "timeout"),
    (httpx.ConnectError("unreachable"), "network"),
])
def test_openai_test_exceptions(client, mock_httpx, error, code):
    conn = create_conn(client)

    def handler(request):
        raise error

    mock_httpx(handler)
    response = client.post(f"{API}/connections/{conn['id']}/test", json={})
    assert response.status_code == 200 and response.json()["code"] == code
    assert response.json()["tools_supported"] is None


def test_openai_test_bad_json(client, mock_httpx):
    conn = create_conn(client)
    mock_httpx(lambda request: httpx.Response(200, text="not json"))
    response = client.post(f"{API}/connections/{conn['id']}/test", json={})
    assert response.status_code == 200 and response.json()["code"] == "bad_response"


def test_anthropic_test_success_and_error_mapping(client, monkeypatch):
    conn = create_conn(client, protocol="anthropic", base_url=None, model="claude-opus-5-5")
    fake = FakeAnthropic()
    monkeypatch.setattr(ai_connections, "_anthropic_client", lambda resolved: fake)
    response = client.post(f"{API}/connections/{conn['id']}/test", json={})
    assert response.status_code == 200 and response.json()["code"] == "ok"
    call = fake.messages.calls[0]
    assert call["model"] == "claude-opus-5-5" and call["max_tokens"] == 16
    assert call["messages"] == [{"role": "user", "content": "ping"}]
    assert call["tools"][0]["name"] == "ggip_ping"

    cases = [
        (anthropic.AuthenticationError, 401, "auth_failed"),
        (anthropic.PermissionDeniedError, 403, "auth_failed"),
        (anthropic.NotFoundError, 404, "not_found"),
        (anthropic.RateLimitError, 429, "rate_limited"),
        (anthropic.APITimeoutError, 408, "timeout"),
        (anthropic.APIConnectionError, 500, "network"),
        (anthropic.BadRequestError, 400, "no_tools"),
        (anthropic.APIStatusError, 503, "upstream_error"),
    ]
    for cls, status, expected in cases:
        message = "tools are not allowed" if cls is anthropic.BadRequestError else "bad"
        fake.messages.error = anthropic_error(cls, status, message)
        response = client.post(f"{API}/connections/{conn['id']}/test", json={})
        assert response.status_code == 200, response.text
        assert response.json()["code"] == expected, cls


@pytest.mark.parametrize("payload, ids", [
    ({"data": [{"id": "gpt-4o", "name": "GPT", "created": 123, "context_length": 128000},
               {"id": "text-embedding-3-large"}]}, ["gpt-4o", "text-embedding-3-large"]),
    ({"models": [{"id": "kimi-k2.6", "display_name": "Kimi", "created_at": 456,
                  "context_window": 200000}]}, ["kimi-k2.6"]),
])
def test_list_models_two_response_shapes(client, mock_httpx, payload, ids):
    conn = create_conn(client, preset_id="deepseek")
    mock_httpx(lambda request: httpx.Response(200, json=payload))
    response = client.get(f"{API}/connections/{conn['id']}/models")
    assert response.status_code == 200
    data = response.json()
    assert [m["id"] for m in data["models"]] == ids
    assert data["recommended"] == ["deepseek-v4-pro", "deepseek-v4-flash"]
    assert data["cached"] is False and data["error_code"] is None


def test_list_models_kind_and_fields(client, mock_httpx):
    conn = create_conn(client)
    mock_httpx(lambda request: httpx.Response(200, json={"data": [
        {"id": "claude-opus-5-5", "display_name": "Claude", "created": 123, "context_length": 100},
        {"id": "whisper-1"},
        {"id": "dall-e-3"},
        {"id": "text-embedding-3-large"},
        {"id": "rerank-v1"},
        {"id": "moderation-latest"},
    ]}))
    models = client.get(f"{API}/connections/{conn['id']}/models").json()["models"]
    kinds = {m["id"]: m["kind"] for m in models}
    assert kinds == {
        "claude-opus-5-5": "chat", "whisper-1": "other", "dall-e-3": "other",
        "text-embedding-3-large": "other", "rerank-v1": "other", "moderation-latest": "other",
    }
    first = models[0]
    assert first["display_name"] == "Claude" and first["created"] == 123
    assert first["context_length"] == 100


def test_list_models_cache_and_refresh(client, mock_httpx):
    conn = create_conn(client)
    calls = []

    def handler(request):
        calls.append(request.url.path)
        return httpx.Response(200, json={"data": [{"id": "m1"}]})

    mock_httpx(handler)
    first = client.get(f"{API}/connections/{conn['id']}/models").json()
    second = client.get(f"{API}/connections/{conn['id']}/models").json()
    refreshed = client.get(f"{API}/connections/{conn['id']}/models?refresh=true").json()
    assert first["cached"] is False and second["cached"] is True
    assert refreshed["cached"] is False and len(calls) == 2
    assert first["models"] == second["models"] == refreshed["models"]


@pytest.mark.parametrize("status, code", [(401, "auth_failed"), (429, "rate_limited"), (500, "upstream_error")])
def test_list_models_failure_fallback(client, mock_httpx, status, code):
    conn = create_conn(client, preset_id="deepseek")
    mock_httpx(lambda request: httpx.Response(status, json={"error": "bad"}))
    response = client.get(f"{API}/connections/{conn['id']}/models")
    assert response.status_code == 200
    assert response.json() == {
        "models": [], "recommended": ["deepseek-v4-pro", "deepseek-v4-flash"],
        "cached": False, "error_code": code,
    }


def test_list_models_oversized_response(client, mock_httpx):
    conn = create_conn(client)
    huge = "x" * (ai_connections.MAX_MODELS_BYTES + 10)
    mock_httpx(lambda request: httpx.Response(200, json={"data": [{"id": "m1", "name": huge}]}))
    response = client.get(f"{API}/connections/{conn['id']}/models")
    assert response.status_code == 200 and response.json()["error_code"] == "bad_response"


def test_list_models_anthropic(client, monkeypatch):
    conn = create_conn(client, protocol="anthropic", base_url=None, model="claude-opus-5-5")
    items = [
        SimpleNamespace(id="claude-sonnet-5-5", display_name="Sonnet",
                        created_at=datetime(2026, 1, 2, tzinfo=timezone.utc)),
        {"id": "claude-embedding", "created_at": "2026-01-02T00:00:00Z"},
    ]
    monkeypatch.setattr(
        ai_connections, "_anthropic_client",
        lambda resolved: FakeAnthropic(models=FakeModels(items)),
    )
    response = client.get(f"{API}/connections/{conn['id']}/models")
    assert response.status_code == 200
    models = response.json()["models"]
    assert [m["id"] for m in models] == ["claude-sonnet-5-5", "claude-embedding"]
    assert models[0]["kind"] == "chat" and models[0]["display_name"] == "Sonnet"
    assert models[0]["created"] == int(datetime(2026, 1, 2, tzinfo=timezone.utc).timestamp())
    assert models[1]["kind"] == "other" and "created" in models[1]


def test_missing_connection_errors(client):
    assert client.post(f"{API}/connections/missing/test", json={}).status_code == 404
    models = client.get(f"{API}/connections/missing/models")
    assert models.status_code == 404 and models.json()["detail"] == "not_found"


def test_preset_file_contract():
    presets = json.loads(ai_connections.PRESETS_PATH.read_text(encoding="utf-8"))["presets"]
    expected_models = {
        "anthropic": ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
        "openai": [], "deepseek": ["deepseek-v4-pro", "deepseek-v4-flash"],
        "dashscope": ["qwen3.7-max", "qwen3.7-plus", "qwen3.8-flash"],
        "moonshot": ["kimi-k2.6"], "zhipu": ["glm-4.6", "glm-4.5-air"],
        "ark": [], "siliconflow": [], "openrouter": [], "gemini": [], "groq": [],
        "ollama": [], "lmstudio": [], "custom": [],
    }
    assert {p["id"] for p in presets} == set(expected_models)
    fields = {
        "id", "name", "protocol", "base_url", "requires_key", "local", "key_url",
        "note_id", "models", "supports_model_list", "verified_source", "verified_at",
    }
    for preset in presets:
        assert set(preset) == fields
        assert preset["protocol"] in ("anthropic", "openai_compatible")
        assert preset["base_url"] is None or preset["base_url"].startswith(("http://", "https://"))
        assert isinstance(preset["supports_model_list"], bool)
        assert preset["verified_at"] is None
        assert (preset["verified_source"] is None) == (preset["id"] == "custom")
        assert (preset["note_id"] == "presetArkEndpoint") == (preset["id"] == "ark")
        assert preset["key_url"] == preset["verified_source"]
        assert [m["id"] for m in preset["models"]] == expected_models[preset["id"]]
        assert sum(1 for m in preset["models"] if m.get("default")) <= 1
        for model in preset["models"]:
            assert set(model) in (
                {"id", "label", "tags", "tools"},
                {"id", "label", "tags", "tools", "default"},
            )
            assert model["label"] == model["id"]
            assert all(tag in ("recommended", "balanced", "fast") for tag in model["tags"])
            assert model["tools"] is True


def test_list_models_cache_invalidated_on_update(client, mock_httpx):
    conn = create_conn(client)
    mock_httpx(lambda request: httpx.Response(200, json={"data": [{"id": "m1"}]}))
    client.get(f"{API}/connections/{conn['id']}/models")
    client.put(f"{API}/connections/{conn['id']}", json={"base_url": "https://other.example/v1"})
    mock_httpx(lambda request: httpx.Response(200, json={"data": [{"id": "m2"}]}))
    after = client.get(f"{API}/connections/{conn['id']}/models").json()
    assert after["cached"] is False and [m["id"] for m in after["models"]] == ["m2"]
