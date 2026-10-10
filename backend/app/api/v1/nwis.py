"""USGS NWIS 水文端点：美国实时水位/流量（实测，非模式）。

诚实口径：仅美国（USGS 全国水位网），不是全球；00065 水位是当地标尺读数，非绝对高程。
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, Query

from app.api.v1._errors import upstream_error
from app.services import nwis

router = APIRouter(prefix="/nwis", tags=["nwis"])


@router.get("/current")
async def current(
    sites: str = Query(..., description="站点号，逗号分隔，最多 10 个"),
    parameter: str = Query("00060", description="00060 流量 / 00065 水位 / 00010 水温 / 00045 降水 / 00400 pH"),
):
    """指定站点的最新瞬时观测值。"""
    try:
        return await nwis.current(sites=sites, parameter=parameter)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"NWIS 数据不可用：{exc}"})


@router.get("/sites")
async def sites(
    huc: str = Query(..., description="水文分区码 HUC，如 02070010"),
    parameter: str = Query("00060", description="参数码"),
):
    """按 HUC 水文分区拉取站点目录。"""
    try:
        return await nwis.sites_in_huc(huc=huc, parameter=parameter)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        return upstream_error({"error": f"NWIS 站点目录不可用：{exc}"})