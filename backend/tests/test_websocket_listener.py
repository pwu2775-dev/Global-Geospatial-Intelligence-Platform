"""Redis pub/sub 监听器的自愈重连测试。

回归背景：原实现只订阅一次。Redis 在本项目 lifespan 里是**可选**依赖，进程完全
可能先于它启动；一旦启动那一刻连不上，监听任务就当场结束，此后整个进程生命周期
内该频道的 WebSocket 推送永久失效——且没有任何提示，表现为"实时数据不动了"。
实测中正是如此：后端先于 Redis 启动，之后 Redis 起来，HTTP 拉取一切正常，
唯独 WebSocket 增量永远收不到。
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.api import websocket as ws


class _FailingThenWorkingPubSub:
    """前 N 次订阅失败，之后成功并推一条消息。"""

    def __init__(self, failures: int, message: dict) -> None:
        self._failures = failures
        self._message = message
        self.subscribe_attempts = 0
        self.closed = 0

    async def subscribe(self, channel: str) -> None:
        self.subscribe_attempts += 1
        if self.subscribe_attempts <= self._failures:
            raise ConnectionError("Redis 未连接")

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        self.closed += 1

    async def listen(self):
        yield self._message
        # 推完就挂起，模拟真实的长连接；由外部取消任务结束测试。
        await asyncio.Event().wait()


async def test_listener_reconnects_after_initial_subscribe_failure(monkeypatch: pytest.MonkeyPatch):
    pubsub = _FailingThenWorkingPubSub(
        failures=2, message={"type": "message", "data": '{"hello":"world"}'}
    )
    monkeypatch.setattr(ws.redis_client, "pubsub", lambda: pubsub)
    monkeypatch.setattr(ws, "_LISTENER_RETRY_S", 0.0)

    broadcast: list[tuple[str, str]] = []

    async def fake_broadcast(channel: str, message: str) -> None:
        broadcast.append((channel, message))

    monkeypatch.setattr(ws.manager, "broadcast", fake_broadcast)

    task = asyncio.create_task(ws.redis_listener("mcp:focus"))
    for _ in range(200):
        await asyncio.sleep(0)
        if broadcast:
            break
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass

    assert pubsub.subscribe_attempts >= 3, "订阅失败后必须重试，而不是任务直接结束"
    assert broadcast == [("mcp:focus", '{"hello":"world"}')]
    assert pubsub.closed == pubsub.subscribe_attempts


async def test_listener_stops_promptly_on_cancel(monkeypatch: pytest.MonkeyPatch):
    """取消后必须迅速结束，不能被重试循环困住而拖住进程关停。

    沿用原实现的约定：吞掉 CancelledError 后正常退出（lifespan 只是取消任务、
    不等待其抛出）。这里断言的是真正要紧的性质——加了重试循环之后，取消依然
    能在有限时间内结束，而不是在"失败→退避→重订阅"里空转。"""
    pubsub = _FailingThenWorkingPubSub(failures=99, message={"type": "subscribe", "data": 1})
    monkeypatch.setattr(ws.redis_client, "pubsub", lambda: pubsub)
    monkeypatch.setattr(ws, "_LISTENER_RETRY_S", 0.0)

    task = asyncio.create_task(ws.redis_listener("mcp:calls"))
    await asyncio.sleep(0)
    task.cancel()

    await asyncio.wait_for(asyncio.gather(task, return_exceptions=True), timeout=2.0)
    assert task.done()


async def test_broadcast_survives_connections_changing_during_send():
    manager = ws.ConnectionManager()
    sending = asyncio.Event()
    release = asyncio.Event()
    received = asyncio.Event()

    class SlowSocket:
        async def send_text(self, message):
            sending.set()
            await release.wait()

    class FastSocket:
        async def send_text(self, message):
            received.set()

    slow, fast = SlowSocket(), FastSocket()
    manager._connections["test"] = {slow, fast}
    broadcast = asyncio.create_task(manager.broadcast("test", "update"))
    try:
        await asyncio.wait_for(sending.wait(), timeout=1)
        manager.disconnect("test", slow)
        await asyncio.wait_for(received.wait(), timeout=0.2)
    finally:
        release.set()
        await broadcast
    assert manager._connections["test"] == {fast}


async def test_lifespan_starts_and_stops_listeners_even_without_redis(monkeypatch):
    from app import main

    stopped = []

    async def listener(channel):
        try:
            await asyncio.Future()
        finally:
            stopped.append(channel)

    listen = AsyncMock(side_effect=listener)
    ping = AsyncMock(side_effect=ConnectionError)
    monkeypatch.setattr(ws, "redis_listener", listen)
    monkeypatch.setattr(ws.redis_client, "ping", ping)
    for service in (main.ais_service, main.track_recorder):
        monkeypatch.setattr(service, "start", lambda: None)
        monkeypatch.setattr(service, "stop", AsyncMock())
    monkeypatch.setattr(main.lightning_service, "stop", AsyncMock())
    monkeypatch.setattr(main, "close_redis", AsyncMock())
    monkeypatch.setattr(main, "engine", SimpleNamespace(dispose=AsyncMock()))

    async with main.lifespan(main.app):
        await asyncio.sleep(0)
        assert listen.await_count == 4

    assert not ws._listener_tasks
    assert len(stopped) == 4
    main.close_redis.assert_awaited_once()
