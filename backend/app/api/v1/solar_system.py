"""日心 ICRF 太阳系几何坐标：DE440 原型。"""
import asyncio
import json
import re
import time
import weakref
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, HTTPException, Query
from app.services.ephemeris import _get_kernel, _resolve

router = APIRouter(prefix="/solar-system", tags=["solar-system"])


def _timescale():
    """skyfield 是可选依赖：不能在模块顶层 import，否则缺包时整个 /space 路由
    都会在启动时炸掉，而不是只让太阳系功能降级。"""
    try:
        from skyfield.api import load
    except ImportError as exc:  # pragma: no cover - requirements 已声明
        raise HTTPException(503, "skyfield 未安装，太阳系星历计算不可用") from exc
    return load.timescale(builtin=True)


BODIES = [(1,199,"水星"),(2,299,"金星"),(3,399,"地球"),(3,301,"月球"),(4,499,"火星"),(5,599,"木星"),(6,699,"土星"),(7,799,"天王星"),(8,899,"海王星")]

@router.get("/positions")
def positions(at: datetime = Query(...)):
    if at.tzinfo is None:
        raise HTTPException(422, "时间必须带时区")
    at = at.astimezone(timezone.utc)
    if not 1850 <= at.year <= 2149:
        raise HTTPException(422, "时间超出星历范围（1850–2149）")
    eph = _get_kernel()
    t = _timescale().from_datetime(at)
    sun = eph[10].at(t).position.au
    bodies = []
    for bary, center, name in BODIES:
        body, kind = _resolve(eph, center, bary)
        xyz = (body.at(t).position.au - sun).tolist()
        bodies.append({"id": center, "name": name, "position_au": xyz, "center": kind})
    return {"time":at.isoformat(), "frame":"ICRF", "origin":"Sun", "unit":"AU", "source":"JPL DE440", "bodies":bodies}

CRAFT = [(-31, "旅行者 1 号"), (-32, "旅行者 2 号"), (-98, "新视野号"), (-23, "先驱者 10 号"), (-24, "先驱者 11 号"),
         (-61, "朱诺号"), (-96, "帕克太阳探测器"), (-255, "Psyche 探测器"), (-49, "露西号"), (-28, "JUICE"),
         (-159, "欧罗巴快船"), (-64, "OSIRIS-APEX"), (-170, "詹姆斯·韦布望远镜"), (-121, "贝皮可伦坡号"), (-144, "太阳轨道器"), (-211, "南希·格雷丝·罗曼太空望远镜"),
         (-21, "太阳和日球层探测器 SOHO"), (-78, "深空气候观测台 DSCOVR"), (-8, "风号 Wind"), (-92, "先进成分探测器 ACE"), (-43, "星际测绘与加速探测器 IMAP"), (-680, "欧几里得空间望远镜")]
AU_KM = 149597870.7
_HORIZONS_CACHE: dict[str, tuple[float, dict]] = {}
# 按「事件循环 + 缓存键」隔离锁，而不是模块级单锁 asyncio.Lock：
# ① 单锁一旦在某个事件循环里发生过争用就会绑定到那个循环，uvicorn --reload、
#    pytest 每个用例新循环等场景再 acquire 会抛 "is bound to a different event loop"；
# ② 单锁把 /close-approaches 和 Horizons 请求串在一起，一次 20s 上游抖动会
#    连带拖住不相干的面板请求。按 key 分锁后只合并「同一参数的重复请求」。
_LOOP_LOCKS: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, dict[str, asyncio.Lock]]" = weakref.WeakKeyDictionary()
_JPL_HEADERS = {"User-Agent": "GGIP/1.0 (+https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform/issues)"}


def _lock_for(key: str) -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    locks = _LOOP_LOCKS.get(loop)
    if locks is None:
        locks = {}
        _LOOP_LOCKS[loop] = locks
    lock = locks.get(key)
    if lock is None:
        if len(locks) >= 128:
            locks.pop(next(iter(locks)), None)
        lock = asyncio.Lock()
        locks[key] = lock
    return lock


def _cache_get(key: str, ttl: int) -> dict | None:
    cached = _HORIZONS_CACHE.get(key)
    return cached[1] if cached and time.monotonic() - cached[0] < ttl else None


def _cache_put(key: str, result: dict) -> dict:
    if len(_HORIZONS_CACHE) >= 128:
        _HORIZONS_CACHE.pop(next(iter(_HORIZONS_CACHE)), None)
    _HORIZONS_CACHE[key] = (time.monotonic(), result)
    return result


@router.get("/close-approaches")
async def close_approaches(kind: str = Query("all", pattern="^(all|comet)$")):
    """JPL 近期接近地球的预测事件；按官方字段名解析并保留不确定性。"""
    key = f"cad:{kind}"
    async with _lock_for(key):
        cached = _cache_get(key, 3600)
        if cached is not None:
            return cached
        params = {"date-min": "now", "date-max": "+60", "dist-max": "0.05", "limit": "20", "fullname": "true"}
        if kind == "comet":
            params.update({"kind": "c", "neo": "false"})
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=_JPL_HEADERS) as client:
                response = await client.get("https://ssd-api.jpl.nasa.gov/cad.api", params=params)
                response.raise_for_status()
                payload = response.json()
            if payload.get("signature", {}).get("version") != "1.5":
                raise ValueError("unsupported CAD API version")
            fields, rows = payload.get("fields", []), payload.get("data") or []
            # JPL 在「零结果」时只回 {signature, total:0, count:0}，没有 fields/data。
            # 这是正常结果而非上游故障：前端已有「该范围内暂无返回记录」的空态。
            if rows and not {"des", "cd", "dist", "dist_min", "dist_max"}.issubset(fields):
                raise ValueError("missing CAD fields")
            records = [dict(zip(fields, row, strict=True)) for row in rows]
            result = {"source": "JPL CNEOS CAD", "checked_at": datetime.now(timezone.utc).isoformat(), "total": payload.get("total", len(records)), "items": records, "note": "未来60天、距地球0.05 AU内的预测接近事件；距离与时间存在不确定性，不代表撞击。"}
            return _cache_put(key, result)
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            raise HTTPException(503, "JPL 接近事件暂不可用") from None

async def _craft(client: httpx.AsyncClient, craft_id: int | str, name: str, at: datetime):
    start = at.strftime("%Y-%m-%d %H:%M")
    stop = (at + timedelta(minutes=1)).strftime("%Y-%m-%d %H:%M")
    params = {"format":"json", "COMMAND":f"'{craft_id}'", "EPHEM_TYPE":"'VECTORS'", "CENTER":"'500@10'", "START_TIME":f"'{start}'", "STOP_TIME":f"'{stop}'", "STEP_SIZE":"'1m'", "REF_PLANE":"'FRAME'", "TIME_TYPE":"'UT'"}
    try:
        response = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params=params)
        response.raise_for_status()
        payload = response.json()
        if payload.get("signature", {}).get("version") != "1.2":
            raise ValueError("unsupported Horizons API version")
        result = payload.get("result", "")
        section = result.split("$$SOE", 1)[1].split("$$EOE", 1)[0]
        match = re.search(r"\bX\s*=\s*([+\-\d.E]+)\s+Y\s*=\s*([+\-\d.E]+)\s+Z\s*=\s*([+\-\d.E]+)", section)
        if not match:
            raise ValueError("missing vector")
        return {"id":craft_id,"name":name,"status":"ok","position_au":[float(v)/AU_KM for v in match.groups()]}
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        return {"id":craft_id,"name":name,"status":"unavailable","position_au":None}


@router.get("/small-body")
async def small_body(at: datetime = Query(...), designation: str = Query(..., min_length=1, max_length=40)):
    if not re.fullmatch(r"[A-Za-z0-9 /()_.-]+", designation):
        raise HTTPException(422, "无效的小天体编号")
    if at.tzinfo is None or not 1850 <= at.year <= 2149:
        raise HTTPException(422, "时间必须带时区且在支持范围内")
    at = at.astimezone(timezone.utc).replace(second=0, microsecond=0)
    key = f"small:{designation}:{at.isoformat()}"
    async with _lock_for(key):
        cached = _cache_get(key, 600)
        if cached is not None:
            return cached
        async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=_JPL_HEADERS) as client:
            item = await _craft(client, f"{designation};", designation, at)
        if item["status"] != "ok":
            raise HTTPException(503, "该目标在所选时间的星历不可用或存在同名歧义")
        result = {"source": "JPL Horizons", "time": at.isoformat(), "frame": "ICRF", "origin": "Sun", "body": item}
        return _cache_put(key, result)

@router.get("/spacecraft")
async def spacecraft(at: datetime = Query(...)):
    if at.tzinfo is None:
        raise HTTPException(422, "时间必须带时区")
    at = at.astimezone(timezone.utc).replace(second=0, microsecond=0)
    if not 1850 <= at.year <= 2149:
        raise HTTPException(422, "时间超出支持范围")
    key = at.isoformat()
    async with _lock_for(key):
        cached = _cache_get(key, 600)
        if cached is not None:
            return cached
        # 三台探测器互不依赖，并发查询；串行时最坏 3×20s 会超过前端 30s 超时。
        async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=_JPL_HEADERS) as client:
            items = list(await asyncio.gather(*(_craft(client, craft_id, name, at) for craft_id, name in CRAFT[:3])))  # 旧接口保持三台；连续位置走 /spacecraft-positions
        result = {"time":key,"origin":"Sun","frame":"ICRF","source":"JPL Horizons","note":"星历计算或预测，不是实时遥测；任务覆盖范围不同。", "spacecraft":items}
        if all(item["status"] == "ok" for item in items):
            return _cache_put(key, result)
        return result


# 周期仅用于决定采样窗口；每个采样点均从 DE440 计算，不用圆形或开普勒近似。
PERIOD_DAYS = {199: 88, 299: 225, 399: 366, 499: 687, 599: 4333, 699: 10759, 799: 30687, 899: 60190}

@router.get("/orbits")
def orbits(at: datetime = Query(...)):
    if at.tzinfo is None:
        raise HTTPException(422, "时间必须带时区")
    at = at.astimezone(timezone.utc)
    if not 1850 <= at.year <= 2149:
        raise HTTPException(422, "时间超出星历范围")
    eph = _get_kernel()
    ts = _timescale()
    end = ts.from_datetime(at).tt
    lower = ts.from_datetime(datetime(1850, 1, 1, tzinfo=timezone.utc)).tt
    sun = eph[10]
    results = []
    for bary, center, name in BODIES:
        if center not in PERIOD_DAYS:
            continue
        start = max(lower, end - PERIOD_DAYS[center])
        dates = [start + (end - start) * i / 511 for i in range(512)]
        t = ts.tt_jd(dates)
        body, kind = _resolve(eph, center, bary)
        xyz = (body.at(t).position.au - sun.at(t).position.au).T.tolist()
        results.append({"id": center, "name": name, "center": kind, "points_au": xyz, "partial": bool(start > end - PERIOD_DAYS[center])})
    # 月球绕地球一周（恒星月 27.32 天）的地心轨迹，同样逐点取自 DE440；前端把它画在地球当前位置上。
    moon_start = max(lower, end - 27.3217)
    moon_dates = [moon_start + (end - moon_start) * i / 255 for i in range(256)]
    mt = ts.tt_jd(moon_dates)
    moon_body, _ = _resolve(eph, 301, 3)
    earth_body, _ = _resolve(eph, 399, 3)
    moon_xyz = (moon_body.at(mt).position.au - earth_body.at(mt).position.au).T.tolist()
    return {"source": "JPL DE440", "frame": "ICRF", "origin": "Sun", "time": at.isoformat(), "orbits": results, "moon_orbit": {"id": 301, "name": "月球", "center": 399, "points_au": moon_xyz}, "note": "轨迹为截至所选时刻的历史采样，非固定椭圆；月球轨道为相对地球的地心轨迹。"}


@router.get("/spacecraft/{craft_id}/trajectory")
async def spacecraft_trajectory(craft_id: int, at: datetime = Query(...)):
    if craft_id not in dict(CRAFT):
        raise HTTPException(404, "未知航天器")
    if at.tzinfo is None:
        raise HTTPException(422, "时间必须带时区")
    at = at.astimezone(timezone.utc).replace(second=0, microsecond=0)
    if not 1852 <= at.year <= 2149:
        raise HTTPException(422, "时间超出支持范围")
    start = at - timedelta(days=730)
    stop = at + timedelta(minutes=1)
    params = {"format": "json", "COMMAND": f"'{craft_id}'", "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@10'", "START_TIME": f"'{start:%Y-%m-%d %H:%M}'", "STOP_TIME": f"'{stop:%Y-%m-%d %H:%M}'", "STEP_SIZE": "'30d'", "REF_PLANE": "'FRAME'", "TIME_TYPE": "'UT'"}
    key = f"trajectory:{craft_id}:{at.isoformat()}"
    async with _lock_for(key):
        cached = _cache_get(key, 600)
        if cached is not None:
            return cached
        try:
            async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=_JPL_HEADERS) as client:
                response = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params=params)
                response.raise_for_status()
                payload = response.json()
            if payload.get("signature", {}).get("version") != "1.2":
                raise ValueError("unsupported Horizons API version")
            section = payload.get("result", "").split("$$SOE", 1)[1].split("$$EOE", 1)[0]
            vectors = re.findall(r"\bX\s*=\s*([+\-\d.E]+)\s+Y\s*=\s*([+\-\d.E]+)\s+Z\s*=\s*([+\-\d.E]+)", section)
            if len(vectors) < 2:
                raise ValueError("missing trajectory")
            result = {"id": craft_id, "source": "JPL Horizons", "frame": "ICRF", "origin": "Sun", "start": start.isoformat(), "end": at.isoformat(), "step_days": 30, "points_au": [[float(v) / AU_KM for v in xyz] for xyz in vectors], "note": "过去两年采样，轨迹可能含预测，并非遥测。"}
            return _cache_put(key, result)
        except (httpx.HTTPError, ValueError, IndexError, TypeError):
            raise HTTPException(503, "该航天器在所选时段的轨迹不可用") from None


# ── 完整任务航线：发射 → 当前 → 预测（JPL Horizons，单次请求、均匀步长）────────────────────
# 发射日（UTC，Horizons 星历起点会略晚）、向后预测的年数、最大步长（天；快绕行任务要密一些避免折线感）。
ROUTE_PLAN = {
    -31: ("1977-09-06", 80, 20), -32: ("1977-08-21", 80, 20), -98: ("2006-01-20", 40, 10), -23: ("1972-03-04", 40, 20), -24: ("1973-04-07", 40, 20),
    -61: ("2011-08-06", 4, 4), -96: ("2018-08-13", 8, 1), -255: ("2023-10-14", 8, 3), -49: ("2021-10-17", 15, 6), -28: ("2023-04-15", 14, 4),
    -159: ("2024-10-15", 9, 4), -64: ("2016-09-09", 8, 6), -170: ("2021-12-26", 10, 2), -121: ("2018-10-21", 2, 1), -144: ("2020-02-11", 10, 2), -211: ("2026-08-31", 3, 1),
}
_MONTHS = {m: i + 1 for i, m in enumerate(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"])}


def _coverage_limit(text: str, which: str) -> datetime | None:
    """Horizons 报「No ephemeris for target ... after/prior to A.D. YYYY-MON-DD」时解析出星历边界。"""
    m = re.search(rf"No ephemeris for target[^\n]*{which} A\.D\. (\d{{4}})-([A-Z]{{3}})-(\d{{2}})", text)
    if not m:
        return None
    return datetime(int(m.group(1)), _MONTHS[m.group(2)], int(m.group(3)), tzinfo=timezone.utc)


def _coverage_edge(text: str, which: str) -> datetime | None:
    """同 _coverage_limit，但保留时分（JWST 这类任务的星历从发射当天某一分钟才开始）；TDB 与 UT 差约 69 秒，调用方再留余量。"""
    m = re.search(rf"No ephemeris for target[^\n]*{which} A\.D\. (\d{{4}})-([A-Z]{{3}})-(\d{{2}})(?: (\d{{2}}):(\d{{2}}))?", text)
    if not m:
        return None
    return datetime(int(m.group(1)), _MONTHS[m.group(2)], int(m.group(3)), int(m.group(4) or 0), int(m.group(5) or 0), tzinfo=timezone.utc)


@router.get("/spacecraft/{craft_id}/route")
async def spacecraft_route(craft_id: int):
    plan = ROUTE_PLAN.get(craft_id)
    if plan is None:
        raise HTTPException(404, "未知航天器")
    launch_s, future_years, max_step_days = plan
    key = f"route:{craft_id}"
    async with _lock_for(key):
        cached = _cache_get(key, 6 * 3600)
        if cached is not None:
            return cached
        now = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        start = datetime.fromisoformat(launch_s).replace(tzinfo=timezone.utc)
        stop = now + timedelta(days=int(365.25 * future_years))
        async with httpx.AsyncClient(timeout=40, follow_redirects=True, headers=_JPL_HEADERS) as client:
            for _ in range(4):
                span_days = max(2.0, (stop - start).total_seconds() / 86400)
                steps = int(min(2400, max(300, span_days / max_step_days)))
                params = {"format": "json", "COMMAND": f"'{craft_id}'", "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@10'", "START_TIME": f"'{start:%Y-%m-%d %H:%M}'",
                          "STOP_TIME": f"'{stop:%Y-%m-%d %H:%M}'", "STEP_SIZE": f"'{steps}'", "REF_PLANE": "'FRAME'", "TIME_TYPE": "'UT'", "VEC_TABLE": "'1'"}
                try:
                    response = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params=params)
                    response.raise_for_status()
                    text = response.json().get("result", "")
                except (httpx.HTTPError, ValueError):
                    raise HTTPException(503, "该航天器的完整航线暂不可用（JPL Horizons）") from None
                after, prior = _coverage_limit(text, "after"), _coverage_limit(text, "prior to")
                if "$$SOE" in text:
                    break
                if after and after < stop:
                    stop = after - timedelta(days=1)
                elif prior and prior > start:
                    start = prior + timedelta(days=1)
                else:
                    raise HTTPException(503, "该航天器在所选时段没有可用星历")
            else:
                raise HTTPException(503, "该航天器的完整航线暂不可用")
        section = text.split("$$SOE", 1)[1].split("$$EOE", 1)[0]
        vectors = re.findall(r"X\s*=\s*([+\-\d.E]+)\s+Y\s*=\s*([+\-\d.E]+)\s+Z\s*=\s*([+\-\d.E]+)", section)
        if len(vectors) < 2:
            raise HTTPException(503, "该航天器的完整航线暂不可用")
        step_ms = int((stop - start).total_seconds() * 1000 / (len(vectors) - 1))
        result = {"id": craft_id, "source": "JPL Horizons", "frame": "ICRF", "origin": "Sun", "t0_ms": int(start.timestamp() * 1000), "step_ms": step_ms,
                  "launch": launch_s, "points_au": [[round(float(v) / AU_KM, 6) for v in xyz] for xyz in vectors],
                  "note": "发射至今为星历重建值；当前时刻之后为计划预测，机动、延寿与退役可能使其改变，并非遥测。"}
        return _cache_put(key, result)


# ── P3：统一目录、目标详情、预计算轨迹缓存 ────────────────────────────────────
from app.services import solar_catalog as sc


@router.get("/catalog")
def catalog():
    """目标目录：优先读「本地数据」面板管理的副本，缺失时用内置事实表（断网可用）。"""
    data = sc.read_catalog()
    return {**data, "note": "位置仅对带 DE440/Horizons 标识的目标可用；其余为目录条目，不提供编造坐标。"}


# 绕行星运行的任务按行星取根数（日心根数对它们没有意义）：朱诺号绕木星。
_ELEMENT_CENTER = {-61: (599, "木星")}


@router.get("/spacecraft/{craft_id}/orbit-elements")
async def spacecraft_orbit_elements(craft_id: int):
    """航天器的日心瞬时轨道根数（Horizons ELEMENTS，黄道面参考）：倾角、偏心率、半长轴。
    逃逸轨迹（旅行者等）偏心率 > 1，半长轴为负，原样给出。"""
    if craft_id not in {c[0] for c in CRAFT}:
        raise HTTPException(404, "未知航天器")
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    key = f"elements2:{craft_id}:{now:%Y%m%d%H}"
    async with _lock_for(key):
        cached = _cache_get(key, 6 * 3600)
        if cached is not None:
            return cached
        center_id, center_name = _ELEMENT_CENTER.get(craft_id, (10, "太阳"))
        params = {"format": "json", "COMMAND": f"'{craft_id}'", "CENTER": f"'500@{center_id}'", "EPHEM_TYPE": "ELEMENTS", "REF_PLANE": "'ECLIPTIC'",
                  "START_TIME": f"'{now:%Y-%m-%d %H:%M}'", "STOP_TIME": f"'{now + timedelta(hours=2):%Y-%m-%d %H:%M}'", "STEP_SIZE": "'1h'", "CSV_FORMAT": "YES"}
        row: list[str] | None = None
        async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=_JPL_HEADERS) as client:
            for attempt in range(3):
                try:
                    r = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params=params)
                    text = r.json().get("result", "")
                    start, stop = text.find("$$SOE"), text.find("$$EOE")
                    if start >= 0 and stop > start:
                        lines = text[start + 5:stop].strip().splitlines()
                        if not lines or not lines[0].strip():
                            continue    # 数据段为空：按本次失败走重试，别 IndexError 打穿循环
                        row = [c.strip() for c in lines[0].split(",")]
                        break
                except (httpx.HTTPError, ValueError, IndexError):
                    pass
                await asyncio.sleep(1.5 * (attempt + 1))
        if row is None or len(row) < 14:
            raise HTTPException(503, "该航天器的轨道根数暂不可用（JPL Horizons）")
        try:
            result = {"id": craft_id, "source": f"JPL Horizons（{center_name}心瞬时根数）", "ref_plane": f"黄道面（J2000），以{center_name}为中心", "center": center_name, "epoch": row[1].replace("A.D. ", ""),
                      "eccentricity": float(row[2]), "inclination_deg": float(row[4]), "semi_major_axis_au": float(row[11]) / AU_KM}
        except ValueError:
            raise HTTPException(503, "该航天器的轨道根数暂不可用") from None
        return _cache_put(key, result)


@router.get("/bodies/{body_id}")
def body_detail(body_id: str):
    return sc.body_detail(body_id)


@router.get("/assets")
def assets_manifest():
    """P4 可选贴图 / glTF 资产清单：缺失项由前端程序化生成，不阻断功能。"""
    return sc.asset_manifest()


@router.get("/terrain/{body}/meta")
def terrain_meta(body: str):
    """高程网格说明。文件由 body_dem 从 LOLA / MOLA 数值产品生成，不在资产白名单里。"""
    grid, meta = _terrain_paths(body)
    if not grid.is_file() or not meta.is_file():
        raise HTTPException(404, "高程网格尚未生成")
    return json.loads(meta.read_text(encoding="utf-8"))


@router.get("/terrain/{body}")
def terrain_grid(body: str):
    """小端 float32 高程网格。只接受 moon / mars，路径不能穿越。"""
    from fastapi.responses import FileResponse
    grid, _meta = _terrain_paths(body)
    if not grid.is_file():
        raise HTTPException(404, "高程网格尚未生成")
    return FileResponse(grid, media_type="application/octet-stream", filename=grid.name)


def _terrain_paths(body: str):
    from app.services.body_dem import terrain_files
    try:
        return terrain_files(body)
    except KeyError:
        raise HTTPException(404, "没有该天体的高程") from None


@router.get("/assets-file")
def asset_file(name: str = Query(..., min_length=1, max_length=120)):
    """按白名单提供 data/local/solar/ 下的贴图 / glTF 文件。
    只接受与资产清单逐条匹配的文件名，路径无法穿越；缺失返回 404，前端降级程序化纹理。"""
    from fastapi.responses import FileResponse
    if "/" in name or "\\" in name or ".." in name:
        raise HTTPException(422, "无效的资产文件名")
    item = next((i for i in sc.asset_manifest()["items"] if i["file"].rsplit("/", 1)[-1] == name), None)
    if item is None:
        raise HTTPException(404, "未登记的资产文件")
    path = sc.DATA_DIR / item["file"]
    if not path.is_file():
        raise HTTPException(404, "资产文件不存在，可放入 data/local/solar/ 后刷新")
    media = "image/png" if name.endswith(".png") else "image/jpeg" if name.endswith((".jpg", ".jpeg")) else "model/gltf-binary"
    return FileResponse(path, media_type=media)


@router.get("/tracks")
def tracks(at: datetime = Query(...), ids: str = Query("199,399,499,699"), days: int = Query(30, ge=2, le=365), step_days: int = Query(1, ge=1, le=30)):
    """行星轨迹：本地 DE440 现算并可按参数缓存；用于播放期间的连续位置。"""
    if at.tzinfo is None:
        raise HTTPException(422, "时间必须带时区")
    at = at.astimezone(timezone.utc)
    result: dict[str, dict] = {}
    for raw in ids.split(","):
        raw = raw.strip()
        if not raw:
            continue
        try:
            center_id = int(raw)
        except ValueError:
            result[raw] = {"available": False, "reason": "仅行星数字 ID 支持 DE440 轨迹"}
            continue
        key = f"planet:{center_id}:{at.strftime('%Y-%m-%d')}:{days}:{step_days}"
        cached = sc.cached_trajectory(key)
        if cached is None:
            try:
                cached = sc.planet_track(center_id, at, days, step_days)
            except Exception as exc:  # noqa: BLE001 - 星历缺失/计算失败均降级
                result[raw] = {"available": False, "reason": f"DE440 不可用: {exc}"}
                continue
            if cached:
                sc.cache_trajectory(key, cached)
        result[raw] = {"available": bool(cached), "track": cached} if cached else {"available": False}
    sc.flush_trajectory()   # 本端点在 worker 线程里跑，同步落盘即可（写盘合并见 2.34）
    return {"time": at.isoformat(), "source": "JPL DE440（本地计算后写盘缓存）", "tracks": result}


async def _horizons_window(client: httpx.AsyncClient, craft_id: int, start: datetime, stop: datetime, step_days: int = 1) -> tuple[list[list[float]], datetime]:
    """取一段真实 Horizons 矢量（用于写盘缓存 + 前端插值）。返回 (采样点, 实际起点)：
    窗口越过星历覆盖边界时会把起点 / 终点收进覆盖范围，调用方必须按「实际起点」做插值。"""
    for _attempt in range(3):
        params = {"format": "json", "COMMAND": f"'{craft_id}'", "EPHEM_TYPE": "'VECTORS'",
                  "CENTER": "'500@10'", "START_TIME": f"'{start:%Y-%m-%d %H:%M}'",
                  "STOP_TIME": f"'{stop:%Y-%m-%d %H:%M}'", "STEP_SIZE": f"'{step_days}d'",
                  "REF_PLANE": "'FRAME'", "TIME_TYPE": "'UT'"}
        response = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params=params)
        response.raise_for_status()
        payload = response.json()
        if payload.get("signature", {}).get("version") != "1.2":
            raise ValueError("unsupported Horizons API version")
        text = payload.get("result", "")
        if "$$SOE" in text:
            break
        # 窗口超出星历覆盖（如 SOHO / DSCOVR / IMAP 只算到未来几周）：把终点收到覆盖边界再取一次。
        after = _coverage_limit(text, "after")
        if after and after < stop:
            stop = after - timedelta(days=1)
            continue
        # 窗口早于星历起点（如发射后头一个月的窗口 / 刚发射的任务）：把起点推到覆盖开始后，再取一次。
        prior = _coverage_edge(text, "prior to")
        if prior and prior > start:
            start = prior + timedelta(minutes=2)
            continue
        raise ValueError("no ephemeris")
    section = text.split("$$SOE", 1)[1].split("$$EOE", 1)[0]
    vectors = re.findall(r"X\s*=\s*([+\-\d.E]+)\s+Y\s*=\s*([+\-\d.E]+)\s+Z\s*=\s*([+\-\d.E]+)", section)
    if len(vectors) < 2:
        raise ValueError("missing trajectory")
    return [[float(v) / AU_KM for v in xyz] for xyz in vectors], start


@router.get("/spacecraft-positions")
async def spacecraft_positions(at: datetime = Query(...)):
    """播放期间的连续航天器位置：按天预取 ±30 天真实 Horizons 轨迹并写盘缓存，
    之后每次调用只在本地插值，不再打上游；缓存缺失且上游不可用时逐台标记 unavailable。"""
    if at.tzinfo is None:
        raise HTTPException(422, "时间必须带时区")
    at = at.astimezone(timezone.utc).replace(second=0, microsecond=0)
    # 按月对齐窗口：月初前 15 天 ~ 月末后 15 天，共约 61 个日采样；
    # 同一个月内任意模拟时刻都落在窗口内，播放时不再逐日打上游。
    month_start = datetime(at.year, at.month, 1, tzinfo=timezone.utc)
    window_start = month_start - timedelta(days=15)
    window_stop = window_start + timedelta(days=75)
    step_days = 1
    result: dict[str, dict] = {}
    missing: list[tuple[int, str]] = []
    for craft_id, name in CRAFT:
        key = sc.trajectory_key(craft_id, at, 30, step_days)
        cached = sc.cached_trajectory(key)
        if cached is None:
            missing.append((craft_id, name))
            continue
        points = cached.get("points_au") or []
        # Horizons 的采样起点按请求窗口计算，缓存里一并记录，避免出站后外推。
        start = datetime.fromisoformat(cached["start"]).astimezone(timezone.utc) if cached.get("start") else window_start
        pos = sc.interpolate_track(points, start, cached.get("step_days", step_days), at)
        result[str(craft_id)] = {"id": craft_id, "name": name,
                                 "available": pos is not None, "position_au": pos,
                                 "source": "JPL Horizons（本地缓存插值）"}
    # 负缓存：该月窗口取不到的任务 30 分钟内不再打上游，避免播放期每次采样都重试。
    month = at.strftime("%Y-%m")
    pending = []
    for craft_id, name in missing:
        if _cache_get(f"sc-miss:{craft_id}:{month}", 1800) is not None:
            result[str(craft_id)] = {"id": craft_id, "name": name, "available": False, "reason": "该时段无可用星历"}
        else:
            pending.append((craft_id, name))
    if pending:
        async with _lock_for("sc-window:" + month):
            gate = asyncio.Semaphore(2)  # Horizons 对并发敏感，限制为 2 路

            async def fetch(client: httpx.AsyncClient, craft_id: int, name: str) -> None:
                key = sc.trajectory_key(craft_id, at, 30, step_days)
                cached = sc.cached_trajectory(key)
                pts = cached.get("points_au") if cached else None
                if pts is None:
                    async with gate:
                        pts = None
                        track_start = window_start
                        for attempt in range(3):  # Horizons 偶发 503：退避重试，免得一次失败让该任务整月（30 分钟负缓存）消失
                            try:
                                pts, track_start = await _horizons_window(client, craft_id, window_start, window_stop, step_days)
                                break
                            except (httpx.HTTPError, ValueError, IndexError, TypeError):
                                await asyncio.sleep(1.5 * (attempt + 1))
                        if pts is None:
                            _cache_put(f"sc-miss:{craft_id}:{month}", {"miss": True})
                            result[str(craft_id)] = {"id": craft_id, "name": name, "available": False,
                                                     "reason": "该时段无可用星历"}
                            return
                    sc.cache_trajectory(key, {"id": craft_id, "name": name, "start": track_start.isoformat(),
                                              "step_days": step_days, "points_au": pts, "source": "JPL Horizons"})
                    cached_start = track_start
                else:
                    cached_start = datetime.fromisoformat(cached["start"]).astimezone(timezone.utc) if cached.get("start") else window_start
                pos = sc.interpolate_track(pts, cached_start, step_days, at)
                result[str(craft_id)] = {"id": craft_id, "name": name, "available": pos is not None,
                                         "position_au": pos, "source": "JPL Horizons（本地缓存插值）"}

            async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=_JPL_HEADERS) as client:
                await asyncio.gather(*(fetch(client, craft_id, name) for craft_id, name in pending))
        # 22 台逐台 cache_trajectory 的写盘是合并窗口制（审查 2.34），批次结束补落盘
        await asyncio.to_thread(sc.flush_trajectory)
    order = {craft_id: i for i, (craft_id, _n) in enumerate(CRAFT)}
    result = dict(sorted(result.items(), key=lambda kv: order.get(int(kv[0]), 99)))
    return {"time": at.isoformat(), "origin": "Sun", "frame": "ICRF",
            "note": "位置为星历/预测，非实时遥测；插值只在已缓存的真实采样窗口内进行。",
            "spacecraft": list(result.values())}


# ── 月球 / 火星轨道器：星下点实时位置 ──
# Horizons 的 OBSERVER 表以航天器为观测中心、天体为目标，ObsSub-LON/LAT 即「星下点」（天体固连系，东经为正），
# delta 是航天器到天体中心的距离。一次请求取 ±窗口的逐分钟样本，前端按本机时钟在样本间插值。
ORBITERS = {
    # (Horizons id, 名称, 机构, 轨道周期 h)。周期决定取样窗口：要画出完整一圈，窗口必须长于一个周期。
    "moon": {"radius_km": 1737.4, "target": "301", "craft": [
        (-85, "月球勘测轨道器 LRO", "NASA", 2.0), (-155, "Danuri / KPLO", "KARI", 2.0), (-152, "月船二号轨道器", "ISRO", 2.0), (-1176, "CAPSTONE", "NASA", 156.0)]},
    "mars": {"radius_km": 3389.5, "target": "499", "craft": [
        (-74, "火星勘测轨道器 MRO", "NASA", 1.9), (-202, "MAVEN", "NASA", 4.6), (-53, "火星奥德赛", "NASA", 2.0), (-41, "火星快车", "ESA", 7.6),
        (-143, "ExoMars 微量气体轨道器", "ESA/Roscosmos", 2.0), (-62, "希望号 EMM", "UAE/MBRSC", 55.0)]},
}
_ORBITER_WINDOW_MIN = 120  # 取 [now-60, now+60] 分钟，逐分钟


def _parse_subpoints(text: str) -> list[list[float]]:
    """$$SOE..$$EOE 之间的 CSV → [[unix_s, lon(-180..180), lat, delta_au], ...]。"""
    start, stop = text.find("$$SOE"), text.find("$$EOE")
    if start < 0 or stop < 0:
        return []
    rows = []
    for line in text[start + 5:stop].strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 7:
            continue
        try:
            when = datetime.strptime(parts[0], "%Y-%b-%d %H:%M").replace(tzinfo=timezone.utc)
            lon, lat, delta = float(parts[3]), float(parts[4]), float(parts[5])
        except ValueError:
            continue
        rows.append([when.timestamp(), ((lon + 180) % 360) - 180, lat, delta])
    return rows


def _parse_inertial(text: str) -> list[list[float]]:
    """VECTORS CSV（KM-S，UT）→ [[unix_s, x, y, z, vx, vy, vz], ...]，相对天体质心的 ICRF 位置（km）与速度（km/s）。"""
    start, stop = text.find("$$SOE"), text.find("$$EOE")
    if start < 0 or stop < 0:
        return []
    rows = []
    for line in text[start + 5:stop].strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 8:
            continue
        try:
            jd = float(parts[0])
            x, y, z, vx, vy, vz = (float(v) for v in parts[2:8])
        except ValueError:
            continue
        rows.append([round((jd - 2440587.5) * 86400), round(x, 3), round(y, 3), round(z, 3), round(vx, 6), round(vy, 6), round(vz, 6)])
    return rows


@router.get("/orbiters/{body}")
async def orbiters(body: str):
    spec = ORBITERS.get(body)
    if spec is None:
        raise HTTPException(404, "仅支持 moon / mars")
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    anchor = now.replace(minute=(now.minute // 30) * 30)  # 半小时对齐，窗口缓存复用
    key = f"orb4:{body}:{anchor.isoformat()}"
    async with _lock_for(key):
        cached = _cache_get(key, 1500)
        if cached is not None:
            return cached
        gate = asyncio.Semaphore(2)
        items: list[dict] = []

        async def fetch(client: httpx.AsyncClient, craft_id: int, name: str, agency: str, period_h: float) -> None:
            # 窗口 = max(8h, 1.15 个周期)，以 anchor 居中并向后多留 1 小时（前端 25 分钟刷新一次）；
            # 样本数控制在约 480 点：周期短的 2 分钟一个，长周期的按比例放宽。
            span_h = max(8.0, period_h * 1.15)
            start = anchor - timedelta(hours=span_h / 2)
            stop = anchor + timedelta(hours=span_h / 2 + 1)
            step_min = max(2, round((span_h + 1) * 60 / 480))
            async with gate:
                rows = []
                for attempt in range(3):  # Horizons 偶发 503 / 限流：短暂退避重试，免得一次失败让整份结果缓存 25 分钟都缺这颗
                    try:
                        r = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params={
                            "format": "json", "COMMAND": f"'{spec['target']}'", "CENTER": f"'500@{craft_id}'", "MAKE_EPHEM": "YES", "EPHEM_TYPE": "OBSERVER",
                            "START_TIME": f"'{start:%Y-%m-%d %H:%M}'", "STOP_TIME": f"'{stop:%Y-%m-%d %H:%M}'", "STEP_SIZE": f"'{step_min} m'",
                            "QUANTITIES": "'14,20'", "CSV_FORMAT": "YES", "ANG_FORMAT": "DEG"})
                        rows = _parse_subpoints(r.json().get("result", ""))
                    except Exception:
                        rows = []
                    if len(rows) >= 10:
                        break
                    await asyncio.sleep(1.5 * (attempt + 1))
            if len(rows) < 10:
                items.append({"id": craft_id, "name": name, "agency": agency, "available": False})
                return
            samples = [[round(t), round(lon, 4), round(lat, 4), round(delta * AU_KM - spec["radius_km"], 2)] for t, lon, lat, delta in rows]
            # 同一时间窗的天体质心惯性系（ICRF）向量，供太阳系全景把轨道器画在行星周围；失败时只缺这一项，表面模式不受影响。
            inertial: list[list[float]] = []
            async with gate:
                for attempt in range(3):
                    try:
                        rv = await client.get("https://ssd.jpl.nasa.gov/api/horizons.api", params={
                            "format": "json", "COMMAND": f"'{craft_id}'", "CENTER": f"'500@{spec['target']}'", "MAKE_EPHEM": "YES", "EPHEM_TYPE": "VECTORS",
                            "START_TIME": f"'{start:%Y-%m-%d %H:%M}'", "STOP_TIME": f"'{stop:%Y-%m-%d %H:%M}'", "STEP_SIZE": f"'{step_min} m'",
                            "REF_PLANE": "'FRAME'", "TIME_TYPE": "'UT'", "VEC_TABLE": "'2'", "CSV_FORMAT": "YES", "OUT_UNITS": "'KM-S'"})
                        inertial = _parse_inertial(rv.json().get("result", ""))
                    except Exception:
                        inertial = []
                    if len(inertial) >= 10:
                        break
                    await asyncio.sleep(1.5 * (attempt + 1))
            item = {"id": craft_id, "name": name, "agency": agency, "available": True, "period_h": period_h, "samples": samples}
            if len(inertial) >= 10:
                item["inertial"] = inertial
            items.append(item)

        async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=_JPL_HEADERS) as client:
            await asyncio.gather(*(fetch(client, *c) for c in spec["craft"]))
        items.sort(key=lambda x: x["id"], reverse=True)
        result = {"body": body, "source": "JPL Horizons（星下点逐分钟样本）", "radius_km": spec["radius_km"], "orbiters": items,
                  "note": "星历计算值，非遥测；部分任务（含中国的天问一号、鹊桥）未收录于 Horizons。"}
        if any(i["available"] for i in items):
            return _cache_put(key, result)
        return result


# ── 地球轨道主要卫星 / 空间站（TLE，前端 SGP4 传播）──
# NASA Eyes 只收西方任务；这里按真实 NORAD 编号补上中国、俄罗斯、欧洲、印度的主要平台。导航星座（GPS/北斗/GLONASS/伽利略）不收。
# (NORAD, 中文名, 英文名, 机构, 国家, 类别, 模型文件)；模型缺失的平台前端用默认标记。
EARTH_SATS = [
    (25544, "国际空间站", "ISS", "NASA / Roscosmos / ESA / JAXA / CSA", "国际", "station", "iss"),
    (48274, "中国空间站（天宫）", "Tiangong (CSS)", "CMSA", "中国", "station", None),
    (20580, "哈勃空间望远镜", "Hubble Space Telescope", "NASA / ESA", "美国", "observatory", "hubble"),
    (25867, "钱德拉 X 射线天文台", "Chandra X-ray Observatory", "NASA", "美国", "observatory", "chandra"),
    (43435, "凌日系外行星巡天卫星 TESS", "TESS", "NASA", "美国", "observatory", "tess"),
    (38358, "核光谱望远镜阵 NuSTAR", "NuSTAR", "NASA", "美国", "observatory", "nustar"),
    (49954, "成像 X 射线偏振探测器 IXPE", "IXPE", "NASA / ASI", "美国", "observatory", "ixpe"),
    (33053, "费米伽马射线空间望远镜", "Fermi", "NASA", "美国", "observatory", None),
    (25989, "XMM-牛顿", "XMM-Newton", "ESA", "欧洲", "observatory", None),
    (36395, "太阳动力学天文台 SDO", "Solar Dynamics Observatory", "NASA", "美国", "observatory", "sdo"),
    (25994, "Terra 地球观测卫星", "Terra", "NASA", "美国", "earth", "terra"),
    (27424, "Aqua 地球观测卫星", "Aqua", "NASA", "美国", "earth", "aqua"),
    (28376, "Aura 大气化学卫星", "Aura", "NASA", "美国", "earth", "aura"),
    (39084, "陆地卫星 8 号 Landsat 8", "Landsat 8", "NASA / USGS", "美国", "earth", "landsat8"),
    (49260, "陆地卫星 9 号 Landsat 9", "Landsat 9", "NASA / USGS", "美国", "earth", "landsat9"),
    (37849, "Suomi NPP 极轨气象卫星", "Suomi NPP", "NASA / NOAA", "美国", "weather", "npp"),
    (43013, "NOAA-20 极轨气象卫星", "NOAA-20 (JPSS-1)", "NOAA", "美国", "weather", "noaa20"),
    (39574, "全球降水测量核心卫星 GPM", "GPM Core Observatory", "NASA / JAXA", "美国", "earth", "gpm"),
    (54754, "地表水与海洋地形卫星 SWOT", "SWOT", "NASA / CNES", "美国", "earth", "swot"),
    (43613, "冰、云和陆地高程卫星 ICESat-2", "ICESat-2", "NASA", "美国", "earth", "icesat2"),
    (46984, "哨兵-6 迈克尔·弗雷利希", "Sentinel-6 Michael Freilich", "ESA / NASA / EUMETSAT", "欧洲", "earth", "sentinel6"),
    (40930, "AstroSat 多波段天文卫星", "AstroSat", "ISRO", "印度", "observatory", None),
    (41173, "悟空号暗物质粒子探测卫星", "DAMPE (Wukong)", "CAS", "中国", "observatory", None),
    (42758, "慧眼硬 X 射线调制望远镜", "Insight-HXMT", "CAS / CNSA", "中国", "observatory", None),
    (41731, "墨子号量子科学实验卫星", "Micius (QUESS)", "CAS", "中国", "science", None),
    (43010, "风云三号 D 星", "Fengyun-3D", "CMA / CNSA", "中国", "weather", None),
    (41882, "风云四号 A 星（静止轨道）", "Fengyun-4A", "CMA / CNSA", "中国", "weather", None),
    # 中国民用遥感 / 海洋 / 气象（编号已用 TLE 源按名称核对；无开放授权三维模型，前端用默认标记）
    (39150, "高分一号", "Gaofen-1", "CNSA", "中国", "earth", None),
    (43259, "高分一号 02 星", "Gaofen-1 02", "CNSA", "中国", "earth", None),
    (43260, "高分一号 03 星", "Gaofen-1 03", "CNSA", "中国", "earth", None),
    (43262, "高分一号 04 星", "Gaofen-1 04", "CNSA", "中国", "earth", None),
    (40118, "高分二号", "Gaofen-2", "CNSA", "中国", "earth", None),
    (41727, "高分三号（C 波段 SAR）", "Gaofen-3", "CNSA", "中国", "earth", None),
    (41194, "高分四号（静止轨道）", "Gaofen-4", "CNSA", "中国", "earth", None),
    (43461, "高分五号", "Gaofen-5 01", "CNSA", "中国", "earth", None),
    (54640, "高分五号 01A", "Gaofen-5 01A", "CNSA", "中国", "earth", None),
    (43484, "高分六号", "Gaofen-6", "CNSA", "中国", "earth", None),
    (44703, "高分七号（立体测绘）", "Gaofen-7", "CNSA", "中国", "earth", None),
    # 以下编号取自「自然资源卫星遥感云服务平台」轨道预测页的卫星目录，再用 TLE 源按名称核对
    (49495, "高分三号 02 星（C 波段 SAR）", "Gaofen-3 02", "CNSA", "中国", "earth", None),
    (52200, "高分三号 03 星（C 波段 SAR）", "Gaofen-3 03", "CNSA", "中国", "earth", None),
    (49122, "高分五号 02 星", "Gaofen-5 02", "CNSA", "中国", "earth", None),
    (45856, "高分多模综合成像卫星", "Gaofen Duomo (GFDM)", "CNSA", "中国", "earth", None),
    (51284, "陆地探测一号 01 组 A 星（L 波段 SAR）", "LuTan-1 01A", "MNR / CNSA", "中国", "earth", None),
    (51822, "陆地探测一号 01 组 B 星（L 波段 SAR）", "LuTan-1 01B", "MNR / CNSA", "中国", "earth", None),
    (43099, "高景一号 03 星", "SuperView-1 03", "Siwei (商业)", "中国", "earth", None),
    (59510, "高景二号 01 星", "SuperView Neo-3 01", "Siwei (商业)", "中国", "earth", None),
    (41556, "资源三号 02 星", "ZiYuan-3 02", "MNR / CNSA", "中国", "earth", None),
    (45939, "资源三号 03 星", "ZiYuan-3 03", "MNR / CNSA", "中国", "earth", None),
    (67131, "资源三号 04 星", "ZiYuan-3 04", "MNR / CNSA", "中国", "earth", None),
    (44528, "资源一号 02D", "ZiYuan-1 02D", "MNR / CNSA", "中国", "earth", None),
    (50465, "资源一号 02E", "ZiYuan-1 02E", "MNR / CNSA", "中国", "earth", None),
    (40336, "中巴地球资源卫星 04 星", "CBERS-4", "CAST / INPE", "中国", "earth", None),
    (44883, "中巴地球资源卫星 04A 星", "CBERS-4A", "CAST / INPE", "中国", "earth", None),
    (43609, "海洋一号 C", "Haiyang-1C", "MNR / CNSA", "中国", "earth", None),
    (45721, "海洋一号 D", "Haiyang-1D", "MNR / CNSA", "中国", "earth", None),
    (43655, "海洋二号 B", "Haiyang-2B", "MNR / CNSA", "中国", "earth", None),
    (46469, "海洋二号 C", "Haiyang-2C", "MNR / CNSA", "中国", "earth", None),
    (48621, "海洋二号 D", "Haiyang-2D", "MNR / CNSA", "中国", "earth", None),
    (43194, "张衡一号（电磁监测）", "Zhangheng-1 (CSES)", "CNSA / ASI", "中国", "science", None),
    (49008, "风云三号 E 星（晨昏轨道）", "Fengyun-3E", "CMA / CNSA", "中国", "weather", None),
    (57490, "风云三号 F 星", "Fengyun-3F", "CMA / CNSA", "中国", "weather", None),
    (56232, "风云三号 G 星（降水）", "Fengyun-3G", "CMA / CNSA", "中国", "weather", None),
    (48808, "风云四号 B 星（静止轨道）", "Fengyun-4B", "CMA / CNSA", "中国", "weather", None),
    # 日本 JAXA / JMA（编号已按名称核对；JAXA 无开放授权三维模型，默认标记）
    (39766, "大地二号 ALOS-2（L 波段 SAR）", "ALOS-2 (Daichi-2)", "JAXA", "日本", "earth", None),
    (60182, "大地四号 ALOS-4（L 波段 SAR）", "ALOS-4 (Daichi-4)", "JAXA", "日本", "earth", None),
    (38337, "水滴号 GCOM-W1", "GCOM-W1 (Shizuku)", "JAXA", "日本", "earth", None),
    (43065, "色彩号 GCOM-C", "GCOM-C (Shikisai)", "JAXA", "日本", "earth", None),
    (33492, "指甲号 GOSAT", "GOSAT (Ibuki)", "JAXA / MOE / NIES", "日本", "earth", None),
    (43672, "指甲二号 GOSAT-2", "GOSAT-2 (Ibuki-2)", "JAXA / MOE / NIES", "日本", "earth", None),
    (64694, "GOSAT-GW", "GOSAT-GW (Ibuki GW)", "JAXA / MOE / NIES", "日本", "earth", None),
    (40267, "向日葵 8 号（静止轨道）", "Himawari-8", "JMA", "日本", "weather", None),
    (41836, "向日葵 9 号（静止轨道）", "Himawari-9", "JMA", "日本", "weather", None),
    (57800, "XRISM X 射线成像分光卫星", "XRISM", "JAXA / NASA", "日本", "observatory", None),
    (57166, "流星-M 2-3 号", "Meteor-M No.2-3", "Roscosmos", "俄罗斯", "weather", None),
    (41105, "电子-L 2 号（静止轨道）", "Elektro-L No.2", "Roscosmos", "俄罗斯", "weather", None),
    (47719, "北极-M 1 号（大椭圆轨道）", "Arktika-M No.1", "Roscosmos", "俄罗斯", "weather", None),
]
_EARTH_TLE_FILE = sc.DATA_DIR / "earth_satellite_tles.json"
_EARTH_TLE_TTL = 6 * 3600
_earth_tle_mem: dict = {"at": 0.0, "tles": {}}
# 单飞锁用 _lock_for（按事件循环+键隔离，见文件头 _LOOP_LOCKS 注释）：
# 模块级 asyncio.Lock 会绑定首个使用它的循环，--reload/pytest 多循环会炸（审查 2.37）


def _load_earth_tle_disk() -> dict[int, tuple[str, str, str]]:
    try:
        raw = json.loads(_EARTH_TLE_FILE.read_text(encoding="utf-8"))
        return {int(k): (v[0], v[1], v[2]) for k, v in raw.get("tles", {}).items()}
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return {}


async def _fetch_tle_one(client: httpx.AsyncClient, gate: asyncio.Semaphore, norad: int) -> tuple[int, tuple[str, str, str] | None]:
    """逐颗取最新 TLE。Celestrak 在部分网络下会长时间连不上，这里用 tle.ivanstanojevic.me（同源 NORAD 数据的公开 JSON 接口）。"""
    async with gate:
        for _attempt in range(2):
            try:
                r = await client.get(f"https://tle.ivanstanojevic.me/api/tle/{norad}")
                if r.status_code == 200:
                    d = r.json()
                    l1, l2 = str(d.get("line1", "")), str(d.get("line2", ""))
                    if l1.startswith("1 ") and l2.startswith("2 "):
                        return norad, (str(d.get("name", norad)), l1, l2)
                elif r.status_code == 404:
                    return norad, None
            except (httpx.HTTPError, ValueError):
                pass
            await asyncio.sleep(0.8)
    return norad, None


async def _earth_tles() -> tuple[dict[int, tuple[str, str, str]], str]:
    """内存 → 上游刷新 → 磁盘快照 三级：上游慢或不通时仍立即给出最近一次成功的 TLE，不让前端等到超时。"""
    now = time.time()
    if _earth_tle_mem["tles"] and now - _earth_tle_mem["at"] < _EARTH_TLE_TTL:
        return _earth_tle_mem["tles"], "cache"
    async with _lock_for("earth-tle"):
        if _earth_tle_mem["tles"] and time.time() - _earth_tle_mem["at"] < _EARTH_TLE_TTL:
            return _earth_tle_mem["tles"], "cache"
        stale = _earth_tle_mem["tles"] or _load_earth_tle_disk()
        gate = asyncio.Semaphore(8)
        try:
            async with httpx.AsyncClient(timeout=10, follow_redirects=True, headers={"User-Agent": "GGIP/1.0"}) as client:
                rows = await asyncio.wait_for(asyncio.gather(*(_fetch_tle_one(client, gate, row[0]) for row in EARTH_SATS)), timeout=70)
        except (asyncio.TimeoutError, httpx.HTTPError):
            rows = []
        fresh = {n: t for n, t in rows if t}
        if len(fresh) >= 5:
            merged = {**stale, **fresh}  # 个别卫星这次没取到时沿用上次的
            _earth_tle_mem.update({"at": time.time(), "tles": merged})
            try:
                sc.DATA_DIR.mkdir(parents=True, exist_ok=True)
                _EARTH_TLE_FILE.write_text(json.dumps({"fetched_at": datetime.now(timezone.utc).isoformat(), "tles": {str(k): list(v) for k, v in merged.items()}}, ensure_ascii=False), encoding="utf-8")
            except OSError:
                pass
            return merged, "live"
        if stale:
            _earth_tle_mem.update({"at": time.time() - _EARTH_TLE_TTL + 600, "tles": stale})  # 10 分钟后再试上游
            return stale, "stale"
        return {}, "none"


@router.get("/earth-satellites")
async def earth_satellites():
    """地球轨道主要卫星与空间站的最新 TLE；位置由前端 SGP4 传播。上游不通时用磁盘上最近一次成功的快照。"""
    found, state = await _earth_tles()
    items = []
    for norad, zh, en, agency, country, kind, model in EARTH_SATS:
        tle = found.get(norad)
        if not tle:
            continue
        items.append({"norad": norad, "name": zh, "en": en, "agency": agency, "country": country, "kind": kind, "model": model, "tle": [tle[1], tle[2]]})
    notes = {"live": "已从上游取得最新两行根数。", "cache": "两行根数来自 6 小时内的缓存。", "stale": "上游暂时不可达，使用最近一次成功获取的两行根数（精度随老化下降）。", "none": "上游不可达且没有本地快照，暂无卫星数据。"}
    return {"source": "NORAD 两行根数（Celestrak 同源数据）", "state": state, "count": len(items), "satellites": items,
            "note": notes[state] + " 精度约公里级；导航星座与巨型星座不收录。"}
