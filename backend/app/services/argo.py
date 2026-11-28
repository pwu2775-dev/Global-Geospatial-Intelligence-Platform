"""Argo 海洋剖面浮标服务——全球活跃浮标的位置与温度/盐度剖面。

Argo 是全球海洋观测计划，约 4000 个自动浮标在上升阶段回传温度/盐度/压力剖面。
免密钥。取数路径（本机 httpx 实测）：

1. **首选 ERDDAP（EMODnet Physics）**
   ``https://erddap.emodnet-physics.eu/erddap/tabledap/ArgoFloats``
   —— 聚合的 Argo 全量观测表，含 ``latitude/longitude/time/platform_number/data_center``
   与 ``pres/temp/psal``。实测：

   - ``.csv?platform_number,latitude,longitude,time,data_center&time>=2026-09-20`` → **200**（约 9936 行 / 18 s）
   - ``.csv?...&platform_number="1901514"&time>=2026-06-01`` → **200**（含 pres/temp/psal 剖面）

   *注*：任务书提到的 ``erddap.ifremer.fr`` **没有** ArgoFloats tabledap 数据集
   （其 ``/erddap/info/index.json`` 只有 55 个数据集，唯一与 Argo 相关的 ``OACP-Argo-Global``
   是 griddap，不是目标；直接请求 ``tabledap/ArgoFloats`` 会挂起）。故改用 EMODnet 的 ERDDAP。
   ``orderByLimit``/``orderByMax=`` 在该 ERDDAP 上均报 400，故由本服务在本地分组取最新。

2. **备用：GDAC 本地索引**
   ``https://data-argo.ifremer.fr/ar_index_global_prof.txt``（实测 200，**约 317 MB**）。
   仅在 ERDDAP 不可达时降级；**只下载一次**并缓存到 ``backend/data/local/``，之后只读本地索引。

诚实口径（必须原样告知用户）：

- Argo 浮标**只在上浮阶段**回传（约每 10 天一个剖面），因此数据**有延迟**；
- 返回的坐标是**剖面（上浮）时刻位置的近似**，**不是实时船位**；
- ERDDAP 路径下 ``ocean``（海盆）由坐标**粗略归类**，仅为近似；GDAC 索引则用其自带的海盆码；
- ``temp``/``psal``/``pres`` 缺失一律 ``None``，绝不写 0。
- GDAC 索引本地缺失且上游不可达 → **抛异常**，不返回空列表冒充「没有浮标」。
"""

from __future__ import annotations

import asyncio
import csv
import io
import math
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import httpx
from app.core.bounded_cache import BoundedLRUCache
from app.paths import DATA_DIR

ERDDAP_BASE = "https://erddap.emodnet-physics.eu/erddap"
ERDDAP_DATASET = "ArgoFloats"
GDAC_INDEX_URL = "https://data-argo.ifremer.fr/ar_index_global_prof.txt"
LOCAL_INDEX = DATA_DIR / "local" / "argo_index_global_prof.txt"

ATTRIBUTION = "Argo 全球海洋观测计划（Argo Program）· 经 EMODnet Physics / Ifremer GDAC 分发 · 数据开放"

NOTE = (
    "Argo 浮标仅在**上浮阶段**才回传剖面（约每 10 天一次），因此数据**有延迟**；"
    "坐标为剖面（上浮）时刻位置的**近似**，**不是实时船位**；温/盐为**按深度的实测剖面**。"
)

UA = {"User-Agent": "GGIP/1.0"}

FLOATS_TTL = 3600.0
PROFILES_TTL = 3600.0
WINDOW_DAYS = 40          # floats：只取最近 40 天的位置（覆盖 ~4 个上浮周期）
PROFILE_WINDOW_DAYS = 120  # float_profiles：只取最近 120 天的剖面
MAX_PROFILES = 5          # float_profiles：最多返回最近 5 个剖面

_OCEAN_CODE = {"A": "Atlantic", "P": "Pacific", "I": "Indian",
               "S": "Southern", "AR": "Arctic", "C": "Arctic"}

_cache = BoundedLRUCache(256)   # 坐标/浮标参数全在键 → 封顶；到期时刻形态，不传 max_age


def reset_cache() -> None:
    """清空内存缓存（测试用）。已下载的 GDAC 本地索引不删除。"""
    _cache.clear()


def _num(value: object) -> float | None:
    """转 float；缺失 / 空串 / 非数字 → ``None``。0 与负值照常保留。

    ERDDAP 的缺失值会写成 ``NaN``，``float("NaN")`` 会成功产出 nan（不抛异常），
    导致后续 JSON 序列化报 ``Out of range float``——务必把 nan/inf 也视为缺失。
    """
    if value is None or isinstance(value, bool):
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        result = float(text)
    except (TypeError, ValueError):
        return None
    if math.isnan(result) or math.isinf(result):
        return None
    return result


# ── GDAC 剖面索引 ────────────────────────────────────────────────────────────

_WMO_RE = re.compile(r"^[A-Za-z]*(\d{5,})")


def _wmo_from_path(path: str) -> str | None:
    """从 ``aoml/13857/profiles/D13857_001.nc`` 提取 WMO 号 ``13857``。"""
    parts = [p for p in path.split("/") if p]
    for part in parts[1:2]:  # 目录结构的第 2 段就是 WMO
        if part.isdigit():
            return part
    name = parts[-1] if parts else ""
    match = _WMO_RE.match(name)
    return match.group(1) if match else None


def _index_record(row: dict) -> dict | None:
    """GDAC 索引一行的列字典 → 记录；无 ``file`` 则丢弃。"""
    path = (row.get("file") or "").strip()
    if not path:
        return None
    return {
        "file": path,
        "wmo": _wmo_from_path(path),
        "date": (row.get("date") or "").strip() or None,
        "lat": _num(row.get("latitude")),
        "lon": _num(row.get("longitude")),
        "ocean": (row.get("ocean") or "").strip() or None,
        "profiler_type": (row.get("profiler_type") or "").strip() or None,
        "institution": (row.get("institution") or "").strip() or None,
        "date_update": (row.get("date_update") or "").strip() or None,
    }


def parse_index(csv_text: str) -> list[dict]:
    """GDAC ``ar_index_global_prof.txt`` 文本 → 浮标-剖面记录列表。纯函数，无 IO。

    该文件是**逗号分隔**的 CSV：``#`` 注释行 + 表头
    ``file,date,latitude,longitude,ocean,profiler_type,institution,date_update`` + 数据行。
    用 ``csv`` 模块解析（``file`` 等字段本身不含逗号，但注释行可能含逗号，故先按行判断 ``#``）。
    """
    out: list[dict] = []
    header: list[str] | None = None
    for fields in csv.reader(io.StringIO(csv_text)):
        if not fields:
            continue
        if fields[0].startswith("#"):
            continue
        if header is None:
            header = [c.strip() for c in fields]
            continue
        record = _index_record(dict(zip(header, fields, strict=False)))
        if record is not None:
            out.append(record)
    return out


def _gdac_date(raw: str | None) -> str | None:
    """``19970729200300`` → ``1997-07-29T20:30:00Z``；无法解析则原样返回。"""
    if not raw:
        return None
    text = str(raw).strip()
    if len(text) >= 14 and text[:14].isdigit():
        return (f"{text[0:4]}-{text[4:6]}-{text[6:8]}T"
                f"{text[8:10]}:{text[10:12]}:{text[12:14]}Z")
    return text or None


# ── ERDDAP CSV ──────────────────────────────────────────────────────────────


def parse_erddap_csv(text: str) -> list[dict]:
    """ERDDAP ``.csv`` → 行字典列表。纯函数，无 IO。

    ERDDAP 的 CSV 有**两行表头**：变量名 + 单位（单位行首列通常为空），本函数自动跳过单位行。
    """
    rows = list(csv.reader(io.StringIO(text)))
    if not rows:
        return []
    header = [c.strip() for c in rows[0]]
    data = rows[1:]
    if data and (not data[0] or not data[0][0].strip()):
        data = data[1:]  # 单位行
    out: list[dict] = []
    for fields in data:
        if not fields:
            continue
        out.append(dict(zip(header, fields, strict=False)))
    return out


# ── 位置/剖面整理 ────────────────────────────────────────────────────────────


def _ocean_basin(lat: float | None, lon: float | None) -> str | None:
    """由坐标**粗略**归类海盆（ERDDAP 无海盆列）。近似值，仅供检索。"""
    if lat is None or lon is None:
        return None
    if lat < -60:
        return "Southern"
    if lat > 66:
        return "Arctic"
    norm = ((lon + 180) % 360) - 180
    if -70 <= norm <= 20:
        return "Atlantic"
    if 20 < norm <= 147:
        return "Indian"
    return "Pacific"


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(a)))


def _region_ok(item: dict, lat: float | None, lon: float | None,
               radius_km: float | None, ocean: str | None) -> bool:
    """按海盆（不区分大小写）与半径过滤浮标当前坐标。"""
    if ocean is not None:
        item_ocean = (item.get("ocean") or "").lower()
        if item_ocean != ocean.lower():
            return False
    if radius_km is not None and lat is not None and lon is not None:
        if item.get("lat") is None or item.get("lon") is None:
            return False
        if _haversine_km(float(lat), float(lon), item["lat"], item["lon"]) > float(radius_km):
            return False
    return True


def _latest_floats_from_erddap(rows: list[dict]) -> dict[str, dict]:
    """ERDDAP 行 → ``{wmo: 最新位置记录}``（同浮标取 dateTime 最大的一条）。"""
    latest: dict[str, dict] = {}
    for row in rows:
        wmo = (row.get("platform_number") or "").strip()
        date = (row.get("time") or "").strip()
        if not wmo or not date:
            continue
        if wmo in latest and date <= (latest[wmo]["last_date"] or ""):
            continue
        lat = _num(row.get("latitude"))
        lon = _num(row.get("longitude"))
        latest[wmo] = {
            "wmo": wmo,
            "lat": lat,
            "lon": lon,
            "ocean": _ocean_basin(lat, lon),
            "last_date": date,
            "institution": (row.get("data_center") or "").strip() or None,
        }
    return latest


def _group_profiles(rows: list[dict]) -> list[dict]:
    """ERDDAP 行 → 剖面列表（同 ``time`` 归为一个剖面，按深度排序）。"""
    groups: dict[str, dict] = {}
    for row in rows:
        date = (row.get("time") or "").strip()
        if not date:
            continue
        profile = groups.setdefault(date, {
            "dateTime": date,
            "lat": _num(row.get("latitude")),
            "lon": _num(row.get("longitude")),
            "points": [],
        })
        profile["points"].append({
            "pres": _num(row.get("pres")),
            "temp": _num(row.get("temp")),
            "psal": _num(row.get("psal")),
        })
    ordered = sorted(groups.values(), key=lambda p: p["dateTime"])
    for profile in ordered:
        # pres=None 的点排最后；`pt["pres"]` 直接排会在同剖面 ≥2 个缺失值时
        # None<None 抛 TypeError（ERDDAP 缺失值写 NaN、_num 转 None，现实形态）
        profile["points"].sort(key=lambda pt: (pt["pres"] is None, pt["pres"] or 0.0))
    return ordered[-MAX_PROFILES:]


# ── 上游取数 ────────────────────────────────────────────────────────────────


async def _get_text(url: str) -> str:
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
        response = await client.get(url, headers=UA)
        response.raise_for_status()
        return response.text


async def _erddap_floats(*, lat: float | None, lon: float | None,
                         radius_km: float | None, ocean: str | None) -> dict:
    since = (datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)).strftime("%Y-%m-%d")
    query = f"platform_number,latitude,longitude,time,data_center&time%3E={since}"
    url = f"{ERDDAP_BASE}/tabledap/{ERDDAP_DATASET}.csv?{query}"
    text = await _get_text(url)
    latest = _latest_floats_from_erddap(parse_erddap_csv(text))
    items = [item for item in latest.values()
             if _region_ok(item, lat, lon, radius_km, ocean)]
    items.sort(key=lambda item: item["wmo"])
    return {
        "count": len(items),
        "floats": items,
        "source": "ERDDAP (EMODnet Physics) ArgoFloats",
        "attribution": ATTRIBUTION,
        "note": NOTE + " 海盆(ocean)由坐标粗略归类，仅为近似。",
    }


async def _download_index(path: Path) -> None:
    """把 GDAC 全量剖面索引**流式**下载到本地（首次约 317 MB），原子改名。失败抛异常。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    async with httpx.AsyncClient(timeout=300, follow_redirects=True) as client:
        async with client.stream("GET", GDAC_INDEX_URL, headers=UA) as response:
            response.raise_for_status()
            with part.open("wb") as handle:
                async for chunk in response.aiter_bytes():
                    handle.write(chunk)
    part.replace(path)


async def _gdac_floats(*, lat: float | None, lon: float | None,
                       radius_km: float | None, ocean: str | None) -> dict:
    """降级路径：读本地 GDAC 剖面索引（缺失则下载一次），取每浮标最新位置。"""
    if not LOCAL_INDEX.exists():
        await _download_index(LOCAL_INDEX)
    text = await asyncio.to_thread(LOCAL_INDEX.read_text, "utf-8", "replace")
    # ~300 万行 CSV 全量解析是几十秒级 CPU 活，必须挪线程——否则每次冷请求都会
    # 把事件循环整个占死（审查报告 2.29）
    records = await asyncio.to_thread(parse_index, text)
    latest: dict[str, dict] = {}
    for record in records:
        wmo = record.get("wmo")
        if not wmo:
            continue
        date = record.get("date") or ""
        if wmo in latest and date <= (latest[wmo]["date"] or ""):
            continue
        latest[wmo] = record
    items = []
    for record in latest.values():
        item = {
            "wmo": record["wmo"],
            "lat": record.get("lat"),
            "lon": record.get("lon"),
            "ocean": _OCEAN_CODE.get((record.get("ocean") or "").upper(), record.get("ocean")),
            "last_date": _gdac_date(record.get("date")),
            "institution": record.get("institution"),
        }
        if _region_ok(item, lat, lon, radius_km, ocean):
            items.append(item)
    items.sort(key=lambda item: item["wmo"])
    return {
        "count": len(items),
        "floats": items,
        "source": "GDAC 本地剖面索引",
        "attribution": ATTRIBUTION,
        "note": NOTE + " 数据来自本地缓存的 GDAC 剖面索引（ERDDAP 不可达时降级）。",
    }


# ── 公开接口 ────────────────────────────────────────────────────────────────


async def floats(*, lat: float | None = None, lon: float | None = None,
                 radius_km: float | None = None, ocean: str | None = None) -> dict:
    """活跃浮标的**最新位置**；可选按经纬度半径、海盆过滤。按参数缓存 1 小时。

    优先走 ERDDAP；ERDDAP 不可达时降级到 GDAC 本地索引。两条路径签名与返回结构一致。
    """
    key = ("floats", lat, lon, radius_km, None if ocean is None else ocean.lower())
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    try:
        out = await _erddap_floats(lat=lat, lon=lon, radius_km=radius_km, ocean=ocean)
    except httpx.HTTPError:
        out = await _gdac_floats(lat=lat, lon=lon, radius_km=radius_km, ocean=ocean)
    _cache[key] = (time.time() + FLOATS_TTL, out)
    return out


async def float_profiles(wmo: str) -> dict:
    """单浮标**最近**的温/盐剖面（最近 ``PROFILE_WINDOW_DAYS`` 天内、最多 ``MAX_PROFILES`` 个）。

    温/盐剖面只有 ERDDAP 路径提供（GDAC 索引只有坐标，无测量值），故 ERDDAP 失败时抛异常。
    """
    key = ("profiles", str(wmo))
    hit = _cache.get(key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    since = (datetime.now(timezone.utc) - timedelta(days=PROFILE_WINDOW_DAYS)).strftime("%Y-%m-%d")
    fields = "platform_number,time,latitude,longitude,pres,temp,psal"
    constraint = quote(f'"{wmo}"')
    url = f"{ERDDAP_BASE}/tabledap/{ERDDAP_DATASET}.csv?{fields}&platform_number={constraint}&time%3E={since}"
    text = await _get_text(url)
    profiles = _group_profiles(parse_erddap_csv(text))
    out = {
        "wmo": str(wmo),
        "count": len(profiles),
        "profiles": profiles,
        "attribution": ATTRIBUTION,
        "note": NOTE + f" 仅返回最近 {PROFILE_WINDOW_DAYS} 天、最多 {MAX_PROFILES} 个剖面。",
    }
    _cache[key] = (time.time() + PROFILES_TTL, out)
    return out
