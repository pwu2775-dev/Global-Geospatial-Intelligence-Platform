"""应用内智能体对话接口（契约见 docs/agent-chat-design.md §3）。

POST /agent/chat/sessions/{id}/messages 返回 text/event-stream：对话循环作为后台任务运行，
事件经队列推给响应流；客户端断开或调用 /stop 都会让循环停下。同一会话同一时间只跑一轮。
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.redact import redact_secrets
from app.services.agent_chat import loop as chat_loop
from app.services.agent_chat import sessions as store
from app.services.agent_chat.providers import ProviderError, make_provider
from app.services.agent_chat.tools_bridge import ToolsUnavailable, available_groups, get_bridge

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agent/chat", tags=["agent"])

_RUNNING: dict[str, asyncio.Event] = {}
MAX_TEXT_CHARS = 8000


class SettingsBody(BaseModel):
    connection_id: str | None = None
    model: str | None = None
    effort: str | None = None
    groups: list[str] | None = None


class CreateBody(BaseModel):
    connection_id: str | None = None
    model: str | None = None


class MessageBody(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_CHARS)
    lang: str = "zh-CN"
    tz: str | None = Field(None, max_length=64)            # IANA 时区名，如 Asia/Shanghai
    tz_offset_min: int | None = Field(None, ge=-840, le=840)  # 当地时间相对 UTC 的分钟数


def _connections() -> Any:
    from app.services import ai_connections

    return ai_connections


def _settings_view() -> dict[str, Any]:
    from app.services.agent_chat.tools_bridge import DEFAULT_IN_APP_GROUPS

    current = store.load_settings()
    if not current.get("connection_id"):
        try:
            current["connection_id"] = _connections().default_id()
        except Exception:  # noqa: BLE001 - 连接模块不可用时如实给空
            current["connection_id"] = None
    return {**current, "available_groups": available_groups(), "default_groups": list(DEFAULT_IN_APP_GROUPS)}


@router.get("/settings")
async def get_settings() -> dict[str, Any]:
    return _settings_view()


@router.put("/settings")
async def put_settings(body: SettingsBody) -> dict[str, Any]:
    update = body.model_dump(exclude_unset=True)
    try:
        store.save_settings(update)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    return _settings_view()


@router.get("/sessions")
async def list_sessions() -> dict[str, Any]:
    return {"sessions": store.list_sessions()}


@router.post("/sessions")
async def create_session(body: CreateBody) -> dict[str, Any]:
    settings = _settings_view()
    conn_id = body.connection_id or settings.get("connection_id")
    if not conn_id:
        raise HTTPException(400, "no_connection")
    try:
        resolved = _connections().resolve(conn_id)
    except KeyError:
        raise HTTPException(400, "no_connection") from None
    model = (body.model or (settings.get("model") if conn_id == settings.get("connection_id") else None)
             or resolved.model or "").strip()
    if not model or len(model) > 120:
        raise HTTPException(400, "invalid_model")
    session = store.create(connection_id=resolved.id, connection_name=resolved.name,
                           protocol=resolved.protocol, model=model)
    return store.meta(session)


@router.get("/sessions/{session_id}")
async def get_session(session_id: str) -> dict[str, Any]:
    try:
        session = store.load(session_id)
    except KeyError:
        raise HTTPException(404, "not_found") from None
    return {"session": {**store.meta(session), "messages": session.get("display") or []}}


@router.delete("/sessions/{session_id}")
async def delete_session(session_id: str) -> dict[str, Any]:
    if session_id in _RUNNING:
        raise HTTPException(409, "busy")
    try:
        store.delete(session_id)
    except KeyError:
        raise HTTPException(404, "not_found") from None
    return {"ok": True}


@router.post("/sessions/{session_id}/stop")
async def stop_session(session_id: str) -> dict[str, Any]:
    event = _RUNNING.get(session_id)
    if event is None:
        return {"stopped": False}
    event.set()
    return {"stopped": True}


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _backend_base_url(request: Request) -> str:
    """工具通过 HTTP 回调本后端：用实际监听的地址端口（桌面版端口是动态的），不信任 Host 头。"""
    server = request.scope.get("server")
    if server and server[0] and server[1]:
        host = "127.0.0.1" if server[0] in ("0.0.0.0", "::", "") else server[0]
        return f"http://{host}:{server[1]}/api/v1"
    return str(request.base_url).rstrip("/") + "/api/v1"


@router.post("/sessions/{session_id}/messages")
async def post_message(session_id: str, body: MessageBody, request: Request) -> StreamingResponse:
    try:
        session = store.load(session_id)
    except KeyError:
        raise HTTPException(404, "not_found") from None
    backend_url = _backend_base_url(request)

    async def stream() -> AsyncIterator[str]:
        if session_id in _RUNNING:
            yield _sse("error", {"code": "busy", "retryable": True})
            return
        stop = asyncio.Event()
        _RUNNING[session_id] = stop
        queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()

        async def emit(kind: str, data: dict[str, Any]) -> None:
            await queue.put((kind, data))

        task = asyncio.create_task(_run(session, body, backend_url, emit, stop))
        task.add_done_callback(lambda _t: queue.put_nowait(None))
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                yield _sse(*item)
        finally:
            # 客户端断开（生成器被关闭）时也要让循环停下并等它收尾保存
            stop.set()
            try:
                await asyncio.wait_for(asyncio.shield(task), timeout=30)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                task.cancel()
            except Exception:  # noqa: BLE001 - _run 自己处理并上报错误
                pass
            _RUNNING.pop(session_id, None)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


async def _run(session: dict[str, Any], body: MessageBody, backend_url: str, emit: Any, stop: asyncio.Event) -> None:
    """跑一条用户消息并保存会话；所有异常都转成 SSE error 事件，不让请求以 500 断开。"""
    import time

    settings = store.load_settings()
    state = chat_loop.TurnState()
    display = session.setdefault("display", [])
    display.append({"role": "user", "parts": [{"type": "text", "text": body.text}], "created_at": time.time()})
    assistant = {"role": "assistant", "parts": state.parts, "created_at": time.time()}
    display.append(assistant)
    if not session.get("title"):
        session["title"] = body.text.strip().splitlines()[0][:40]

    def save() -> None:
        try:
            store.save(session)
        except Exception:  # noqa: BLE001
            logger.warning("保存对话失败", exc_info=True)

    try:
        try:
            resolved = _connections().resolve(session["connection_id"])
        except KeyError:
            raise ProviderError("no_connection") from None
        provider = make_provider(resolved.protocol, api_key=resolved.api_key,
                                 base_url=resolved.base_url, model=session.get("model") or resolved.model)
        try:
            bridge = get_bridge(backend_url, tuple(settings.get("groups") or ()))
        except ToolsUnavailable:
            raise ProviderError("internal", detail="mcp_server unavailable") from None
        done = await chat_loop.run(
            provider=provider, tools=bridge, history=session.setdefault("native", []),
            text=body.text, lang=body.lang, effort=settings.get("effort") or "medium",
            emit=emit, stop=stop, state=state, on_progress=save,
            context=chat_loop.context_note(body.lang, body.tz, body.tz_offset_min),
        )
        await emit("done", done)
    except ProviderError as exc:
        state.add_notice(f"error:{exc.code}")
        logger.info("对话调用失败 code=%s detail=%s", exc.code, redact_secrets(exc.detail or ""))
        await emit("error", {"code": exc.code, "retryable": exc.retryable})
    except ValueError as exc:
        logger.info("对话参数错误：%s", redact_secrets(str(exc)))
        await emit("error", {"code": "bad_request", "retryable": False})
    except Exception:  # noqa: BLE001
        logger.exception("对话循环异常")
        await emit("error", {"code": "internal", "retryable": False})
    finally:
        save()
