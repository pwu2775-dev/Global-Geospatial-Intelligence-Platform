"""火星沙尘专题（LMD 逐日重建图 + 气候情景）。服务逻辑见 app/services/mars_dust.py。"""
from fastapi import APIRouter, HTTPException, Query

from app.services import mars_dust as md

router = APIRouter(prefix="/solar-system/mars/dust", tags=["mars-dust"])


def _upstream(exc: md.DustError) -> HTTPException:
    return HTTPException(502, str(exc))


@router.get("/meta")
async def dust_meta():
    """覆盖范围、署名信息、已缓存的火星年，以及 669 个火星日对应的 Ls（前端据此把模拟时间换算成火星日序号）。"""
    try:
        s = await md.load_scenarios()
    except md.DustError as exc:
        raise _upstream(exc) from exc
    return md.meta([round(float(x), 3) for x in s["ls"]])


@router.get("/map")
async def dust_map(
    soy: int = Query(..., ge=1, le=md.SOLS, description="年内火星日序号 1–669"),
    my: int | None = Query(None, ge=md.MY_MIN, le=md.MY_MAX, description="火星年（逐日重建图）"),
    scenario: str | None = Query(None, pattern="^(clim|cold|warm)$", description="气候情景；与 my 二选一"),
):
    """某火星日的全球沙尘图（τ×1000 的 uint16 小端 base64，自南向北、自西向东）。
    给 my 取逐日重建图（120×60，首次取某火星年需下载约 57 MB，可能要几十秒）；给 scenario 取气候情景（72×36）。"""
    if (my is None) == (scenario is None):
        raise HTTPException(422, "my 与 scenario 必须二选一")
    try:
        if my is not None:
            return md.map_payload(await md.load_my(my), my, soy)
        return md.scenario_map_payload(await md.load_scenarios(), scenario, soy)
    except md.DustError as exc:
        raise _upstream(exc) from exc


@router.get("/series")
async def dust_series(
    lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-360, le=360),
    my: str = Query("", description="逗号分隔的火星年，最多 4 个；留空只返回气候情景"),
):
    """某点的沙尘季节曲线：气候 / 冷 / 暖三套情景 + 指定火星年的重建值与可靠度。"""
    years: list[int] = []
    for part in [p.strip() for p in my.split(",") if p.strip()]:
        if not part.isdigit() or not md.MY_MIN <= int(part) <= md.MY_MAX:
            raise HTTPException(422, f"火星年应为 {md.MY_MIN}–{md.MY_MAX} 的整数：{part}")
        if int(part) not in years:
            years.append(int(part))
    if len(years) > md.MAX_SERIES_YEARS:
        raise HTTPException(422, f"一次最多取 {md.MAX_SERIES_YEARS} 个火星年")
    try:
        s = await md.load_scenarios()
        out = {}
        for y in years:
            z = await md.load_my(y)
            out[str(y)] = {"tau": md.series_at(z, lat, lon), "rel": md.rel_at(z, lat, lon)}
    except md.DustError as exc:
        raise _upstream(exc) from exc
    return {
        "lat": lat, "lon": lon, "sols": md.SOLS,
        "ls": [round(float(x), 3) for x in s["ls"]],
        "scenarios": md.scenario_series(s, lat, lon),
        "years": out, "source": md.SOURCE,
    }
