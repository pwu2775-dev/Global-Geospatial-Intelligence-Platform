"""AI 新闻简报接口：POST /agent/briefs/world、POST /agent/briefs/country。

只在用户点击时调用；失败返回稳定错误码（400 no_connection / 502 带 code），前端查三语目录。
"""

from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.services import ai_briefs
from app.services.agent_chat.providers import ProviderError

router = APIRouter(prefix="/agent/briefs", tags=["agent"])

_ISO2 = re.compile(r"^[A-Z]{2}$")
_LANGS = {"zh-CN", "en", "ja"}


class BriefBody(BaseModel):
    lang: str = "zh-CN"
    refresh: bool = False
    connection_id: str | None = None
    model: str | None = None
    country: str | None = None


def _error(exc: ProviderError) -> JSONResponse:
    status = 400 if exc.code == "no_connection" else 502
    return JSONResponse(status_code=status, content={"error": exc.code, "retryable": exc.retryable})


async def _run(kind: str, body: BriefBody) -> Any:
    lang = body.lang if body.lang in _LANGS else "zh-CN"
    if body.model is not None and (not body.model.strip() or len(body.model) > 120):
        raise HTTPException(400, "invalid_model")
    try:
        return await ai_briefs.generate(kind, lang=lang, country=body.country, connection_id=body.connection_id,
                                        model=body.model, refresh=body.refresh)
    except ProviderError as exc:
        return _error(exc)
    except ValueError:
        raise HTTPException(400, "bad_request") from None


@router.post("/world")
async def world_brief(body: BriefBody) -> Any:
    return await _run("world", body)


@router.post("/country")
async def country_brief(body: BriefBody) -> Any:
    country = (body.country or "").upper()
    if not _ISO2.match(country):
        raise HTTPException(400, "invalid_country")
    body.country = country
    return await _run("country", body)
