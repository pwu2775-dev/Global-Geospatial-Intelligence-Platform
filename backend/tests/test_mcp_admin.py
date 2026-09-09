"""MCP 管理接口测试：令牌明文只能在签发时出现，审计日志不能阻断工具调用。"""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


class _OfflineRedis:
    """用始终断开的 Redis 验证审计辅助能力不会变成调用链的单点故障。"""

    async def lrange(self, _key: str, _start: int, _end: int) -> list[str]:
        raise ConnectionError("Redis 未连接")

    async def lpush(self, _key: str, _value: str) -> int:
        raise ConnectionError("Redis 未连接")

    async def ltrim(self, _key: str, _start: int, _end: int) -> bool:
        raise ConnectionError("Redis 未连接")

    async def publish(self, _channel: str, _value: str) -> int:
        raise ConnectionError("Redis 未连接")


@pytest.fixture
def mcp_admin(monkeypatch: pytest.MonkeyPatch, tmp_path):
    """每例独立替换令牌表，防止测试触碰真实 MCP 访问边界。"""
    from app.api.v1 import mcp_admin as module
    from mcp_server.tokens import TokenStore

    monkeypatch.setattr(module, "token_store", TokenStore(tmp_path / "mcp_tokens.json"))
    monkeypatch.setattr(module, "redis_client", _OfflineRedis())
    return module


@pytest.fixture
def client(mcp_admin):
    """不启动 lifespan，测试只覆盖管理路由而不依赖外部基础设施。"""
    return TestClient(create_app())


def test_mint_list_revoke_token_without_revealing_plaintext(client: TestClient):
    created = client.post(
        "/api/v1/mcp/tokens",
        json={"name": "态势研判 Agent", "groups": ["discovery", "fetch"]},
    )

    assert created.status_code == 200
    created_payload = created.json()
    plaintext = created_payload["token"]
    assert plaintext.startswith("ggip_mcp_")
    assert "不会再次显示" in created_payload["plain_text_notice"]

    listed = client.get("/api/v1/mcp/tokens")

    assert listed.status_code == 200
    listed_payload = listed.json()
    assert plaintext not in json.dumps(listed_payload, ensure_ascii=False)
    token = listed_payload["tokens"][0]
    assert token["name"] == "态势研判 Agent"
    assert token["groups"] == ["discovery", "fetch"]
    assert token["revoked"] is False
    assert token["preview"] != plaintext
    recon = next(group for group in listed_payload["tool_groups"] if group["id"] == "recon")
    assert "主动探测" in recon["description"]
    assert "默认不应授予" in recon["description"]

    revoked = client.delete(f"/api/v1/mcp/tokens/{token['id']}")

    assert revoked.status_code == 200
    assert revoked.json() == {"id": token["id"], "revoked": True}
    assert client.get("/api/v1/mcp/tokens").json()["tokens"][0]["revoked"] is True


def test_mint_rejects_unknown_tool_group(client: TestClient):
    response = client.post(
        "/api/v1/mcp/tokens",
        json={"name": "测试", "groups": ["discovery", "unknown"]},
    )

    assert response.status_code == 400
    assert "非法工具组" in response.json()["detail"]


def test_mint_rejects_blank_name(client: TestClient):
    response = client.post(
        "/api/v1/mcp/tokens",
        json={"name": "   ", "groups": ["discovery"]},
    )

    assert response.status_code == 400
    assert "不能为空白" in response.json()["detail"]


def test_revoke_missing_token_returns_not_found(client: TestClient):
    response = client.delete("/api/v1/mcp/tokens/not-found")

    assert response.status_code == 404
    assert "不存在" in response.json()["detail"]


def test_get_calls_marks_logs_unavailable_when_redis_is_offline(client: TestClient):
    response = client.get("/api/v1/mcp/calls")

    assert response.status_code == 200
    assert response.json() == {
        "calls": [],
        "logs_available": False,
        "message": "日志不可用：Redis 未连接",
    }


def test_post_call_succeeds_when_redis_is_offline(client: TestClient):
    response = client.post(
        "/api/v1/mcp/calls",
        json={
            "token_name": "态势研判 Agent",
            "tool_name": "ggip_get_features",
            "layer_id": "osint.datacenters",
            "bbox": [116.2, 39.7, 116.6, 40.0],
            "duration_ms": 27.5,
            "count": 12,
            "truncated": False,
            "error": False,
            "error_type": None,
        },
    )

    assert response.status_code == 200
    assert response.json() == {"accepted": True}


class _MemoryRedis:
    """内存版 Redis，用来覆盖**在线**路径。

    本机没有 Redis 服务，而离线路径的测试只能证明"挂了不会炸"，证明不了"没挂时
    真的记下来了"——面板的整个日志功能都压在这条路上，不能只测降级分支。
    """

    def __init__(self) -> None:
        self.lists: dict[str, list[str]] = {}
        self.published: list[tuple[str, str]] = []

    async def lpush(self, key: str, value: str) -> int:
        self.lists.setdefault(key, []).insert(0, value)
        return len(self.lists[key])

    async def ltrim(self, key: str, start: int, end: int) -> bool:
        self.lists[key] = self.lists.get(key, [])[start : end + 1]
        return True

    async def publish(self, channel: str, value: str) -> int:
        self.published.append((channel, value))
        return 1

    async def lrange(self, key: str, start: int, end: int) -> list[str]:
        return self.lists.get(key, [])[start : end + 1]


@pytest.fixture
def online_client(mcp_admin, monkeypatch: pytest.MonkeyPatch):
    redis = _MemoryRedis()
    monkeypatch.setattr(mcp_admin, "redis_client", redis)
    return TestClient(create_app()), redis, mcp_admin


def test_recorded_call_is_persisted_listed_and_published(online_client):
    client, redis, module = online_client

    entry = {
        "token_name": "研判 Agent",
        "tool_name": "ggip_get_features",
        "layer_id": "osint.datacenters",
        "bbox": [116.0, 39.5, 116.5, 40.0],
        "duration_ms": 312.5,
        "count": 128,
        "truncated": True,
        "error": False,
    }
    assert client.post("/api/v1/mcp/calls", json=entry).json() == {"accepted": True}

    listed = client.get("/api/v1/mcp/calls").json()

    assert listed["logs_available"] is True
    assert len(listed["calls"]) == 1
    recorded = listed["calls"][0]
    assert recorded["tool_name"] == "ggip_get_features"
    assert recorded["layer_id"] == "osint.datacenters"
    assert recorded["bbox"] == [116.0, 39.5, 116.5, 40.0]
    assert recorded["truncated"] is True
    # 面板的实时滚动靠这条 publish；只写进列表不广播，面板就得靠轮询才看得到。
    assert redis.published and redis.published[0][0] == module.CALL_LOG_CHANNEL


def test_calls_are_returned_newest_first(online_client):
    client, _redis, _module = online_client

    for name in ("first", "second", "third"):
        client.post("/api/v1/mcp/calls", json={"token_name": "t", "tool_name": name})

    names = [call["tool_name"] for call in client.get("/api/v1/mcp/calls").json()["calls"]]

    assert names == ["third", "second", "first"]


def test_call_log_is_capped_at_max_length(online_client):
    """定长列表是为了限制 Redis 内存与单次读取延迟；没有 LTRIM 它会无限增长。"""
    client, redis, module = online_client

    for index in range(module.CALL_LOG_MAX_LENGTH + 25):
        client.post("/api/v1/mcp/calls", json={"token_name": "t", "tool_name": f"call-{index}"})

    assert len(redis.lists[module.CALL_LOG_KEY]) == module.CALL_LOG_MAX_LENGTH


def test_corrupt_entries_are_skipped_without_hiding_the_rest(online_client):
    """审计列表里混进一条坏数据，不应让整个面板日志变成空白。"""
    client, redis, module = online_client

    client.post("/api/v1/mcp/calls", json={"token_name": "t", "tool_name": "good"})
    redis.lists[module.CALL_LOG_KEY].insert(0, "{ 这不是合法 JSON")

    calls = client.get("/api/v1/mcp/calls").json()["calls"]

    assert [call["tool_name"] for call in calls] == ["good"]
