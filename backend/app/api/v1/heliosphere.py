"""日球层空间天气接口（太阳系工作区 + 地球地图联动）。"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Query

from app.api.v1._errors import client_error, upstream_error
from app.services import heliosphere as svc

router = APIRouter(prefix="/space/solar-system/heliosphere", tags=["space"])


def _utc(t: datetime) -> datetime:
    return t.replace(tzinfo=timezone.utc) if t.tzinfo is None else t.astimezone(timezone.utc)


@router.get("/events")
async def events(start: datetime = Query(...), end: datetime = Query(...)):
    start, end = _utc(start), _utc(end)
    try:
        svc._check_range(start, end)
    except ValueError as exc:
        return client_error({"error": str(exc)})
    try:
        return await svc.events(start, end)
    except Exception:  # noqa: BLE001
        return upstream_error({"events": [], "chains": [], "error": "DONKI 暂不可用；不代表这段时间没有事件"})


@router.get("/conditions")
async def conditions(start: datetime = Query(...), end: datetime = Query(...)):
    start, end = _utc(start), _utc(end)
    try:
        svc._check_range(start, end)
    except ValueError as exc:
        return client_error({"error": str(exc)})
    try:
        return await svc.conditions(start, end)
    except Exception:  # noqa: BLE001
        return upstream_error({"rows": [], "error": "太阳风与 Kp 暂不可用"})


@router.get("/xray")
async def xray(at: datetime = Query(...)):
    try:
        return await svc.xray(_utc(at))
    except Exception:  # noqa: BLE001
        return upstream_error({"flux": None, "error": "X 射线通量暂不可用"})


@router.get("/scales")
async def scales():
    try:
        return await svc.scales()
    except Exception:  # noqa: BLE001
        return upstream_error({"current": None, "error": "NOAA 空间天气等级暂不可用"})
