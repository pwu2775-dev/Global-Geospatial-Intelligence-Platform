"""月球 / 火星重力场网格（自由空气异常、大地水准面），由 PDS 球谐系数计算。"""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.v1._errors import client_error, upstream_error
from app.services import gravity as g

router = APIRouter(prefix="/space/solar-system/gravity", tags=["space"])


@router.get("/{body}")
async def gravity_grid(body: str, kind: str = Query("freeair")):
    if body not in g.MODELS or kind not in ("freeair", "geoid"):
        return client_error({"error": "body 须为 moon / mars，kind 须为 freeair / geoid"})
    try:
        return await g.grid(body, kind)
    except g.GravityError as exc:
        return upstream_error({"error": f"重力场暂不可用：{exc}"})
