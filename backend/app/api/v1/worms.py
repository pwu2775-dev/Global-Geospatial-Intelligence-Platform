"""WoRMS（世界海洋物种名录）端点：海洋分类权威状态查询（OBIS 学名后端）。

诚实口径：海洋名录不覆盖陆生全域；unaccepted（异名）时 valid_name 是现行有效
学名；按名检索是 like 模糊匹配（match_type 原样带回）。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import worms

router = APIRouter(prefix="/worms", tags=["worms"])


@router.get("/aphia/{aphia_id}")
async def aphia_record(aphia_id: int):
    """按 AphiaID 取 WoRMS 权威记录（含接受名/异名状态）。"""
    try:
        return await worms.aphia(aphia_id)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"WoRMS 记录不可用：{exc}"})


@router.get("/match")
async def match(
    name: str = Query(..., min_length=1, description="学名（like 模糊匹配）"),
    marine_only: bool = Query(True, description="仅海洋类群"),
):
    """按学名检索 WoRMS（零匹配是正常空，like 模糊匹配如实标注）。"""
    try:
        return await worms.match(name, marine_only=marine_only)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"WoRMS 名称匹配不可用：{exc}"})
