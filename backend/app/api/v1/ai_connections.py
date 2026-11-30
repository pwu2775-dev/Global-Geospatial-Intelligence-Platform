"""AI 模型连接的 HTTP 接口：增删改查、默认连接、连通性测试与在线模型列表。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services import ai_connections

router = APIRouter(prefix="/agent", tags=["agent"])


class ConnectionBody(BaseModel):
    name: str | None = None
    protocol: str | None = None
    base_url: str | None = None
    api_key: str | None = None
    model: str | None = None
    preset_id: str | None = None


class TestBody(BaseModel):
    model: str | None = None


def _translate(exc: Exception) -> HTTPException:
    if isinstance(exc, PermissionError):
        return HTTPException(403, "read_only")
    if isinstance(exc, KeyError):
        return HTTPException(404, "not_found")
    return HTTPException(400, str(exc) or "invalid_request")


@router.get("/connections")
async def get_connections():
    return ai_connections.list_view()


@router.post("/connections")
async def post_connection(body: ConnectionBody):
    try:
        return ai_connections.create(body.model_dump(exclude_none=True))
    except (ValueError, KeyError, PermissionError) as exc:
        raise _translate(exc) from None


@router.put("/connections/{conn_id}")
async def put_connection(conn_id: str, body: ConnectionBody):
    try:
        return ai_connections.update(conn_id, body.model_dump(exclude_none=True))
    except (ValueError, KeyError, PermissionError) as exc:
        raise _translate(exc) from None


@router.delete("/connections/{conn_id}")
async def delete_connection(conn_id: str):
    try:
        ai_connections.delete(conn_id)
    except (ValueError, KeyError, PermissionError) as exc:
        raise _translate(exc) from None
    return {"ok": True}


@router.post("/connections/{conn_id}/default")
async def post_default(conn_id: str):
    try:
        ai_connections.set_default(conn_id)
    except (ValueError, KeyError, PermissionError) as exc:
        raise _translate(exc) from None
    return {"ok": True}


@router.post("/connections/{conn_id}/test")
async def post_test(conn_id: str, body: TestBody | None = None):
    try:
        return await ai_connections.test_connection(conn_id, body.model if body else None)
    except (ValueError, KeyError, PermissionError) as exc:
        raise _translate(exc) from None


@router.get("/connections/{conn_id}/models")
async def get_models(conn_id: str, refresh: bool = False):
    try:
        return await ai_connections.list_models(conn_id, refresh)
    except (ValueError, KeyError, PermissionError) as exc:
        raise _translate(exc) from None


@router.get("/presets")
async def get_presets():
    return {"presets": ai_connections.load_presets()}
