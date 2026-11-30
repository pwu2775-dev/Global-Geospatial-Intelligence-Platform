"""MCP 地图聚焦通道测试：状态必须可恢复、可广播，且不能把不可信标注直接放行。"""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


class _MemoryRedis:
    """不依赖本机 Redis 服务，仍覆盖单键状态与 pub/sub 两条在线路径。"""

    def __init__(self) -> None:
        self.values: dict[str, str] = {}
        self.published: list[tuple[str, str]] = []

    async def set(self, key: str, value: str) -> bool:
        self.values[key] = value
        return True

    async def get(self, key: str) -> str | None:
        return self.values.get(key)

    async def delete(self, key: str) -> int:
        return int(self.values.pop(key, None) is not None)

    async def publish(self, channel: str, value: str) -> int:
        self.published.append((channel, value))
        return 1


class _OfflineRedis:
    """聚焦状态直接决定用户是否能看到研判，因此断线不能伪装成成功。"""

    async def set(self, _key: str, _value: str) -> bool:
        raise ConnectionError("Redis 未连接")

    async def get(self, _key: str) -> str | None:
        raise ConnectionError("Redis 未连接")

    async def delete(self, _key: str) -> int:
        raise ConnectionError("Redis 未连接")

    async def publish(self, _channel: str, _value: str) -> int:
        raise ConnectionError("Redis 未连接")


@pytest.fixture
def online_client(monkeypatch: pytest.MonkeyPatch):
    from app.api.v1 import mcp_focus as module

    redis = _MemoryRedis()
    monkeypatch.setattr(module, "redis_client", redis)
    return TestClient(create_app()), redis, module


@pytest.fixture
def offline_client(monkeypatch: pytest.MonkeyPatch):
    from app.api.v1 import mcp_focus as module

    monkeypatch.setattr(module, "redis_client", _OfflineRedis())
    return TestClient(create_app())


def _focus_payload(**overrides):
    payload = {
        "bbox": [116.2, 39.7, 116.6, 40.0],
        "zoom": 9.5,
        "layers": ["osint.conflicts", "osint.firms"],
        "annotations": {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [116.4, 39.9]},
                    "properties": {"label": "关注区域"},
                }
            ],
        },
        "note": "查看 ggip_mcp_visible_token 的风险要素",
        "token_name": "研判 ggip_mcp_secret_token",
    }
    payload.update(overrides)
    return payload


def test_post_then_get_round_trip_persists_latest_focus_and_trust(online_client):
    client, redis, module = online_client

    posted = client.post("/api/v1/mcp/focus", json=_focus_payload())

    assert posted.status_code == 200
    focus = posted.json()["focus"]
    assert focus["bbox"] == [116.2, 39.7, 116.6, 40.0]
    assert focus["trust"] == "agent_generated"
    assert "ggip_mcp_secret_token" not in json.dumps(focus, ensure_ascii=False)
    assert focus["token_name"] == "研判 [已脱敏令牌]"
    assert focus["note"] == "查看 [已脱敏令牌] 的风险要素"

    fetched = client.get("/api/v1/mcp/focus")

    assert fetched.status_code == 200
    assert fetched.json()["focus"] == focus
    stored = json.loads(redis.values[module.FOCUS_KEY])
    assert stored["trust"] == "agent_generated"


def test_post_accepts_center_without_bbox(online_client):
    client, _redis, _module = online_client

    response = client.post(
        "/api/v1/mcp/focus",
        json=_focus_payload(bbox=None, center=[121.47, 31.23], annotations=None),
    )

    assert response.status_code == 200
    focus = response.json()["focus"]
    assert focus["center"] == [121.47, 31.23]
    assert "bbox" not in focus


def test_post_rejects_missing_bbox_and_center(online_client):
    client, _redis, _module = online_client

    response = client.post("/api/v1/mcp/focus", json=_focus_payload(bbox=None, annotations=None))

    assert response.status_code == 400
    assert "bbox 或 center" in response.json()["detail"]


def test_post_rejects_out_of_range_longitude(online_client):
    client, _redis, _module = online_client

    response = client.post(
        "/api/v1/mcp/focus",
        json=_focus_payload(center=None, bbox=[181, 39, 182, 40], annotations=None),
    )

    assert response.status_code == 400
    assert "bbox" in response.json()["detail"]
    assert "经度" in response.json()["detail"]


def test_post_rejects_invalid_zoom(online_client):
    client, _redis, _module = online_client

    response = client.post("/api/v1/mcp/focus", json=_focus_payload(zoom=24.1, annotations=None))

    assert response.status_code == 400
    assert "zoom" in response.json()["detail"]


def test_post_rejects_annotations_that_are_not_a_feature_collection(online_client):
    client, _redis, _module = online_client

    response = client.post(
        "/api/v1/mcp/focus",
        json=_focus_payload(annotations={"type": "Feature", "features": []}),
    )

    assert response.status_code == 400
    assert "FeatureCollection" in response.json()["detail"]


def test_post_rejects_oversized_annotations(online_client):
    client, _redis, module = online_client
    too_large_text = "标" * (module.MAX_ANNOTATIONS_BYTES // len("标".encode("utf-8")) + 1)
    annotations = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [116.4, 39.9]},
                "properties": {"label": too_large_text},
            }
        ],
    }

    response = client.post("/api/v1/mcp/focus", json=_focus_payload(annotations=annotations))

    assert response.status_code == 400
    assert "1 MB" in response.json()["detail"]


def test_delete_clears_focus_and_broadcasts_clear_signal(online_client):
    client, redis, module = online_client
    assert client.post("/api/v1/mcp/focus", json=_focus_payload()).status_code == 200

    deleted = client.delete("/api/v1/mcp/focus")

    assert deleted.status_code == 200
    assert deleted.json() == {"cleared": True}
    assert client.get("/api/v1/mcp/focus").json() == {"focus": None}
    assert json.loads(redis.published[-1][1]) == {"focus": None}
    assert redis.published[-1][0] == module.FOCUS_CHANNEL


def test_post_publishes_focus_to_focus_channel(online_client):
    client, redis, module = online_client

    response = client.post("/api/v1/mcp/focus", json=_focus_payload())

    assert response.status_code == 200
    assert redis.published[0][0] == module.FOCUS_CHANNEL
    assert json.loads(redis.published[0][1]) == response.json()["focus"]


def test_post_falls_back_to_local_channel_when_redis_is_offline(offline_client, monkeypatch):
    """没装 Redis（桌面版 / 本机开发）时聚焦改走进程内通道：直接广播给地图，不再 503。"""
    from app.api.v1 import mcp_focus as module

    sent: list[tuple[str, str]] = []

    async def fake_broadcast(channel, message):
        sent.append((channel, message))

    from app.api import websocket as ws_module
    monkeypatch.setattr(ws_module.manager, "broadcast", fake_broadcast)
    monkeypatch.setattr(module, "_LOCAL_FOCUS", None)

    response = offline_client.post("/api/v1/mcp/focus", json=_focus_payload())

    assert response.status_code == 200 and response.json()["channel"] == "local"
    assert sent and sent[0][0] == module.FOCUS_CHANNEL
    assert json.loads(sent[0][1]) == response.json()["focus"]
    # 面板初次打开恢复：GET 从进程内拿到同一条
    assert offline_client.get("/api/v1/mcp/focus").json()["focus"] == response.json()["focus"]
    # 清除也走本地广播
    assert offline_client.delete("/api/v1/mcp/focus").json() == {"cleared": True}
    assert json.loads(sent[-1][1]) == {"focus": None}
    assert offline_client.get("/api/v1/mcp/focus").json() == {"focus": None}
