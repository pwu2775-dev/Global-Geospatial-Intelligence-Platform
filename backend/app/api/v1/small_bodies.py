"""小行星带 / 柯伊伯带 / 奥尔特云（长周期彗星）统计与场景样本，来自 JPL SBDB。"""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1._errors import upstream_error
from app.services import small_bodies as sb

router = APIRouter(prefix="/space/solar-system/belts", tags=["space"])


@router.get("")
async def belts():
    try:
        return await sb.belts()
    except sb.BeltsError as exc:
        return upstream_error({"error": f"小天体带数据暂不可用：{exc}"})
