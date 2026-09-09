"""WebSocket endpoints for real-time data streaming."""

from __future__ import annotations

import asyncio
import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.redis import redis_client

logger = logging.getLogger(__name__)

ws_router = APIRouter(prefix="/ws")


class ConnectionManager:
    """Manages WebSocket connections and broadcasting."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = {}

    async def connect(self, channel: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.setdefault(channel, set()).add(websocket)
        logger.info(
            "WebSocket connected to %s (%d total)",
            channel,
            len(self._connections[channel]),
        )

    def disconnect(self, channel: str, websocket: WebSocket) -> None:
        if channel in self._connections:
            self._connections[channel].discard(websocket)
            if not self._connections[channel]:
                del self._connections[channel]
        logger.info("WebSocket disconnected from %s", channel)

    async def broadcast(self, channel: str, message: str) -> None:
        """Send a message to all connections on a channel."""
        connections = self._connections.get(channel, set())
        if not connections:
            return

        dead: list[WebSocket] = []
        for ws in connections:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)

        for ws in dead:
            self.disconnect(channel, ws)


manager = ConnectionManager()


async def redis_listener(channel: str) -> None:
    """Listen to Redis pub/sub and broadcast to WebSocket clients."""
    pubsub = redis_client.pubsub()
    await pubsub.subscribe(channel)

    try:
        async for message in pubsub.listen():
            if message["type"] == "message":
                await manager.broadcast(channel, message["data"])
    except asyncio.CancelledError:
        pass
    finally:
        await pubsub.unsubscribe(channel)


# Start Redis listeners
_listener_tasks: list[asyncio.Task] = []


async def start_listeners() -> None:
    """Start Redis pub/sub listeners for WebSocket channels."""
    # mcp:calls 由 /api/v1/mcp/calls 上报（见 mcp_admin.py），供"智能体"面板
    # 实时滚动显示 Agent 正在调用哪些工具、看的是哪片区域。
    channels = ["aircraft:update", "weather:update", "mcp:calls", "mcp:focus"]
    for channel in channels:
        task = asyncio.create_task(redis_listener(channel))
        _listener_tasks.append(task)


@ws_router.websocket("/aircraft/live")
async def aircraft_live(websocket: WebSocket) -> None:
    """WebSocket endpoint for live aircraft position updates."""
    await manager.connect("aircraft:update", websocket)
    try:
        # Send initial connection confirmation
        await websocket.send_text(
            json.dumps({"type": "connected", "channel": "aircraft:update"})
        )
        # Keep connection alive, receiving pings
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        manager.disconnect("aircraft:update", websocket)
    except Exception:
        manager.disconnect("aircraft:update", websocket)


@ws_router.websocket("/mcp/calls")
async def mcp_calls(websocket: WebSocket) -> None:
    """「智能体」面板的实时调用日志推送。

    面板同时会用 GET /api/v1/mcp/calls 拉取历史（Redis 定长列表），本通道只负责
    增量——这样面板刚打开时不会是空白，也不必为了看新日志而轮询。
    """
    await manager.connect("mcp:calls", websocket)
    try:
        await websocket.send_text(json.dumps({"type": "connected", "channel": "mcp:calls"}))
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        manager.disconnect("mcp:calls", websocket)
    except Exception:
        manager.disconnect("mcp:calls", websocket)


@ws_router.websocket("/mcp/focus")
async def mcp_focus(websocket: WebSocket) -> None:
    """把 Agent 的最新聚焦状态增量推给地图，避免面板只能依赖轮询。"""
    await manager.connect("mcp:focus", websocket)
    try:
        await websocket.send_text(json.dumps({"type": "connected", "channel": "mcp:focus"}))
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        manager.disconnect("mcp:focus", websocket)
    except Exception:
        manager.disconnect("mcp:focus", websocket)


@ws_router.websocket("/weather/updates")
async def weather_updates(websocket: WebSocket) -> None:
    """WebSocket endpoint for weather data updates."""
    await manager.connect("weather:update", websocket)
    try:
        await websocket.send_text(
            json.dumps({"type": "connected", "channel": "weather:update"})
        )
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        manager.disconnect("weather:update", websocket)
    except Exception:
        manager.disconnect("weather:update", websocket)
