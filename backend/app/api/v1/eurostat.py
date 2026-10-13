"""Eurostat（欧盟统计局）航空与海运官方统计端点，免密钥 JSON-stat。

口径（务必原样告知前端）：海运季度/年度数据滞后约 10/16 个月，非实时。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import eurostat

router = APIRouter(prefix="/eurostat", tags=["eurostat"])


@router.get("/airport")
async def airport(airport: str, kind: str = "passengers", frequency: str = "M"):
    try:
        return await eurostat.airport_statistics(airport, kind, frequency)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"Eurostat 机场统计不可用：{exc}"})


@router.get("/port")
async def port(port: str, kind: str = "containers", period_end: int = 2026):
    try:
        return await eurostat.port_statistics(port, kind, period_end)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"Eurostat 港口统计不可用：{exc}"})


@router.get("/maritime-goods")
async def maritime_goods(
    country: str | None = Query(None, description="国家或港口代码 rep_mar，如 DE / BE_0BE001；不传则返回所有实体"),
    direct: str = Query("TOTAL", description="货流方向：IN / OUT / TOTAL"),
):
    """海运货物吞吐（mar_go_aa，单位千吨）。"""
    try:
        return await eurostat.maritime_goods(country=country, series=direct)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"Eurostat 海运数据不可用：{exc}",
                               "dataset": "mar_go_aa"})


@router.get("/aviation")
async def aviation(
    country: str = Query(..., description="geo 国家代码（必填，避免拉取 50MB 全量），如 DE"),
    kind: str = Query("passengers", description="passengers（旅客）或 freight（货运）"),
):
    """航空旅客/货运量（avia_paoc / avia_gooc，年平均口径）。"""
    try:
        return await eurostat.aviation_movements(country=country, kind=kind)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"Eurostat 航空数据不可用：{exc}"})
