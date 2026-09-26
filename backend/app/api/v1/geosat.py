"""静止卫星云图（NASA GIBS）——各图层最新可用时刻。瓦片由前端直连 GIBS。"""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1._errors import upstream_error
from app.services import geosat as svc

router = APIRouter(prefix="/weather/geosat", tags=["weather"])


@router.get("/latest")
async def latest():
    try:
        data, stale = await svc.get_latest()
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"latest": {}, "error": f"GIBS 不可用: {exc}"})
    return {"latest": data, "step_minutes": svc.STEP_MINUTES, "stale": stale, "attribution": svc.ATTRIBUTION}
