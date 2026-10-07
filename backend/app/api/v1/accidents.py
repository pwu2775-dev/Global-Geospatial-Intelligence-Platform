"""航空事故 / 海难（含遇难人数）记录图层 API（数据源与覆盖范围见 app/services/accidents.py）。"""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1._errors import upstream_error
from app.services import accidents as svc

router = APIRouter(prefix="/osint/accidents", tags=["osint"])


async def _collection(kind: str):
    try:
        feats, stale = await svc.get_features(kind)
    except Exception as exc:  # noqa: BLE001
        return upstream_error({"type": "FeatureCollection", "features": [], "error": f"数据源不可用: {exc}"})
    return {"type": "FeatureCollection", "features": feats, "stale": stale, "count": len(feats),
            "attribution": svc.ATTRIBUTION, "source": "Wikidata", "coverage": "notable-only"}


@router.get("/aviation")
async def aviation():
    """航空事故记录（有坐标的知名事故，含事发日期与遇难人数）。"""
    return await _collection("aviation")


@router.get("/maritime")
async def maritime():
    """海难记录（有坐标的知名海事灾难/沉船事件，含事发日期与遇难人数）。"""
    return await _collection("maritime")
