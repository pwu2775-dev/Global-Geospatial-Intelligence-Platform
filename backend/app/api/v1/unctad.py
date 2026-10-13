"""UNCTADstat 班轮航运连通性指数端点，免密钥 OData 接口。

LSCI = 经济体班轮航运连通性指数；PLSCI = 港口班轮航运连通性指数。
基准口径：全系列以 **2023 Q1 = 100** 缩放（官方口径，务必原样告知前端）。
国家用 UN M49 数字码，港口用 UNCTAD 港口码（如 AEAJM）。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Query, HTTPException

from app.api.v1._errors import upstream_error
from app.services import unctad

router = APIRouter(prefix="/unctad", tags=["unctad"])


async def _run(coro, label: str):
    try:
        return await coro
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"UNCTAD {label} 数据不可用：{exc}"})
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None


@router.get("/transport")
async def transport(country: str, kind: str = "fleet", metric: str = "ships"):
    return await _run(unctad.transport_statistics(country, kind, metric), "船队/在港统计")


@router.get("/lsci")
async def lsci(country: str | None = Query(None, description="经济体 UN M49 数字码，如 008（阿尔巴尼亚）；不传返回全部经济体")):
    """经济体班轮航运连通性指数（US.LSCI，季度，2023 Q1 = 100）。"""
    return await _run(unctad.fetch_lsci(country=country), "LSCI")


@router.get("/plsci")
async def plsci(port: str | None = Query(None, description="港口代码，如 AEAJM；不传返回全部港口")):
    """港口班轮航运连通性指数（US.PLSCI，季度，2023 Q1 = 100）。"""
    return await _run(unctad.fetch_plsci(port=port), "PLSCI")
