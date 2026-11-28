"""台湾周边解放军活动图层 API（数据源与许可见 app/services/taiwan_adiz.py）。"""

from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Query

from app.api.v1._errors import client_error, upstream_error
from app.services import taiwan_adiz as svc

router = APIRouter(prefix="/osint/taiwan-adiz", tags=["osint"])


def _notice() -> dict:
    return {"attribution": svc.ATTRIBUTION, "derivative_note": svc.DERIVATIVE_NOTE, "caveat": "schematic",
            "positional_uncertainty_km": 60, "source_url": "https://air.mnd.gov.tw/EN/News/News_List.aspx?CID=214",
            "producer": "Median Monitor", "producer_url": svc.BASE}


@router.get("/meta")
async def meta():
    """可选日期范围 + 每日数字 + 署名/免责声明。"""
    try:
        days, stale = await svc.get_dataset(svc.URL_DAYS)
        rows = svc.days_list(days)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"error": f"数据源不可用: {exc}", "days": []})
    return {"min_date": rows[0]["date"] if rows else None, "max_date": rows[-1]["date"] if rows else None,
            "days": rows, "stale": stale, **_notice()}


@router.get("/reference")
async def reference():
    """防空识别区边界 / 海峡中线 / 推算的实际防空识别区。"""
    try:
        ref, stale = await svc.get_dataset(svc.URL_REFERENCE)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": f"数据源不可用: {exc}"})
    return {**ref, "stale": stale, **_notice()}


@router.get("/activity")
async def activity(start: str | None = Query(None, description="YYYY-MM-DD，缺省=最新一天"),
                   end: str | None = Query(None, description="YYYY-MM-DD，缺省=start")):
    """区间内的活动区域多边形/气球轨迹 + 区间合计。日期为**活动日**（06:00–次日06:00 UTC+8）。"""
    try:
        act, stale_a = await svc.get_dataset(svc.URL_ACTIVITY)
        days, stale_d = await svc.get_dataset(svc.URL_DAYS)
        rows = svc.days_list(days)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": f"数据源不可用: {exc}"})
    try:
        if start is None:
            s = e = dt.date.fromisoformat(rows[-1]["date"])
        else:
            s = svc.parse_date(start)
            e = svc.parse_date(end) if end else s
    except (ValueError, IndexError):
        return client_error({"type": "FeatureCollection", "features": [], "error": "日期无效，需为 YYYY-MM-DD"})
    if e < s:
        return client_error({"type": "FeatureCollection", "features": [], "error": "结束日期早于开始日期"})
    if (e - s).days + 1 > svc.MAX_SPAN_DAYS:
        return client_error({"type": "FeatureCollection", "features": [],
                             "error": f"区间过长，最多 {svc.MAX_SPAN_DAYS} 天"})
    fc = svc.select_activity(act, s, e)
    try:
        totals = svc.range_totals(rows, s, e)
    except (TypeError, ValueError) as exc:
        return upstream_error({"type": "FeatureCollection", "features": [],
                               "error": f"每日数据无法解析: {exc}"})
    return {**fc, "range": {"start": s.isoformat(), "end": e.isoformat()},
            "totals": totals, "stale": stale_a or stale_d, **_notice()}
