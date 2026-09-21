"""本地 IBTrACS 历史台风查询 API。"""

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse

from app.services import ibtracs, local_data

router = APIRouter(prefix="/typhoons/history", tags=["typhoon-history"])


def _database():
    path = local_data.local_path("ibtracs")
    if not path.exists():
        return None
    return path


def _missing():
    return JSONResponse(status_code=409, content={"detail": "历史台风数据库尚未下载", "code": "local_data_missing", "dataset": "ibtracs"})


@router.get("/status")
async def status():
    meta = local_data.read_meta("ibtracs") or {}
    return ibtracs.status(local_data.local_path("ibtracs"), meta.get("built_at"))


@router.get("/search")
async def search(q: str | None = None, year_from: int | None = None, year_to: int | None = None,
                 basin: str | None = None, min_wind_kt: int | None = None, min_sshs: int | None = None,
                 sort: str = "intensity", limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    path = _database()
    if path is None:
        return _missing()
    if basin and basin not in {"WP", "EP", "NA", "NI", "SI", "SP", "SA"}:
        raise HTTPException(status_code=422, detail="invalid basin")
    if sort not in {"intensity", "recent", "name"}:
        raise HTTPException(status_code=422, detail="invalid sort")
    return ibtracs.search(path, q, year_from, year_to, basin, min_wind_kt, min_sshs, sort, limit, offset)


@router.get("/seasons")
async def seasons():
    path = _database()
    return _missing() if path is None else ibtracs.seasons(path)


@router.get("/{sid}")
async def detail(sid: str):
    path = _database()
    if path is None:
        return _missing()
    result = ibtracs.get_storm(path, sid)
    if result is None:
        raise HTTPException(status_code=404, detail="storm not found")
    return result
