"""EUROCONTROL 欧洲机场每日运行量（公开 CSV，免密钥）。

**口径提醒**：IFR 起降量只有部分机场提供（实测 2026 年 95 / 377 座），其余机场上游只有
总量。接口把 `airports_with_ifr` 与 `ifr_note` 一并下发，前端必须如实展示，
不得把空 IFR 当成 0、也不得让读者以为每个机场都有 IFR 口径。
"""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.api.v1._errors import client_error, upstream_error
from app.services import eurocontrol, local_data

router = APIRouter(prefix="/eurocontrol", tags=["eurocontrol"])

ATTRIBUTION = "EUROCONTROL（欧洲航空安全组织）Aviation Intelligence Portal 公开 CSV"


@router.get("/years")
async def years():
    """可用年份，以及其中已下载到本地的年份（列表页据此提示"可下载以加速"）。"""
    available = eurocontrol.available_years()
    local: list[int] = []
    for year in available:
        try:
            if local_data.local_file_or_none(eurocontrol.local_dataset_id(year)) is not None:
                local.append(year)
        except (KeyError, ValueError, OSError):
            # 该年份本就没登记成数据集（只有最近两年登记了），跳过即可
            continue
    return {
        "years": available,
        "local_years": local,
        "min_year": eurocontrol.MIN_YEAR,
        "max_year": eurocontrol.MAX_YEAR,
        "attribution": ATTRIBUTION,
    }


@router.get("/traffic")
async def traffic(
    year: int = Query(eurocontrol.MAX_YEAR),
    start: str = Query("", max_length=10),
    end: str = Query("", max_length=10),
    top: int = Query(20, ge=1, le=100),
):
    """某年欧洲机场每日运行量汇总；`start`/`end` 为 `YYYY-MM-DD` 闭区间过滤。"""
    if not (eurocontrol.MIN_YEAR <= year <= eurocontrol.MAX_YEAR):
        # 年份非法是调用方参数问题 → 400（此前 200 + error 字段，审查报告 2.21）
        return client_error({"rows": 0, "range": None, "days": 0, "airports_total": 0,
                             "airports_with_ifr": 0, "ifr_note": "", "totals": {}, "daily": [], "airports": [],
                             "error": f"年份需在 {eurocontrol.MIN_YEAR}–{eurocontrol.MAX_YEAR} 之间",
                             "attribution": ATTRIBUTION})
    try:
        rows, meta = await eurocontrol.load_year(year)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"EUROCONTROL 不可用: {exc}", "attribution": ATTRIBUTION})
    summary = eurocontrol.summarize(rows, start=start or None, end=end or None, top=top)
    return {
        **summary,
        "requested": {"year": year, "start": start or None, "end": end or None, "top": top},
        "meta": meta,
        "attribution": ATTRIBUTION,
    }
