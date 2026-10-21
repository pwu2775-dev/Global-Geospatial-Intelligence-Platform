"""Space / satellites — Celestrak TLE (orbital elements) by category.

Also: upcoming launch events (Launch Library 2, thespacedevs.com) — a real-time
schedule of who's launching what and when, distinct from the static launch-site
facility list in osint.py (/osint/launch-sites). LL2's free tier is strictly
rate-limited (documented ~15 req/15min without an API key), so the raw upstream
list is fetched once under a single cache key regardless of the caller's `days`
window and filtered in memory — never re-fetched per distinct `days` value.
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error

router = APIRouter(prefix="/space", tags=["space"])

_cache: dict[str, tuple[float, object]] = {}
_TTL = 6 * 3600  # TLEs update ~daily; cache 6h

_LL2_UPCOMING_URL = "https://ll.thespacedevs.com/2.2.0/launch/upcoming/"
_LL2_PREVIOUS_URL = "https://ll.thespacedevs.com/2.2.0/launch/previous/"
_LAUNCH_CACHE_KEY = "launches:raw"
_LAUNCH_PREVIOUS_CACHE_KEY = "launches:previous:raw"
_LAUNCH_TTL = 1800  # 30 分钟：LL2 免费层限流严格，同一批数据服务不同 days 请求
_launch_inflight: dict[str, "asyncio.Future[dict]"] = {}

# group -> (中文名, 数量上限 None=全部)
GROUPS: dict[str, tuple[str, int | None]] = {
    "stations": ("空间站", None),
    "weather": ("气象卫星", 80),
    "gnss": ("导航 GNSS", 140),
    "starlink": ("星链 Starlink", 500),
    "science": ("科学卫星", 100),
    "geo": ("地球同步", 120),
    "resource": ("对地观测", 100),
    "galileo": ("伽利略", 40),
    "beidou": ("北斗", 60),
}


async def _tle(group: str) -> list[tuple[str, str, str]]:
    now = time.time()
    if group in _cache and now - _cache[group][0] < _TTL:
        return _cache[group][1]  # type: ignore
    url = f"https://celestrak.org/NORAD/elements/gp.php?GROUP={group}&FORMAT=tle"
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.get(url, headers={"User-Agent": "GGIP/1.0"})
            r.raise_for_status()
            text = r.text
    except Exception:
        return _cache.get(group, (0, []))[1]  # stale or empty

    lines = [ln.rstrip() for ln in text.splitlines() if ln.strip()]
    sats: list[tuple[str, str, str]] = []
    i = 0
    while i + 2 < len(lines) + 1 and i + 2 <= len(lines):
        name = lines[i]
        l1 = lines[i + 1] if i + 1 < len(lines) else ""
        l2 = lines[i + 2] if i + 2 < len(lines) else ""
        if l1.startswith("1 ") and l2.startswith("2 "):
            sats.append((name.strip(), l1, l2))
            i += 3
        else:
            i += 1
    _cache[group] = (now, sats)
    return sats


@router.get("/satellites")
async def satellites(groups: str = Query("stations,gnss", description="逗号分隔的卫星类别")):
    """Return TLE sets for the requested satellite groups (for client-side SGP4)."""
    requested = [g.strip() for g in groups.split(",") if g.strip() in GROUPS]
    if not requested:
        requested = ["stations"]
    out = []
    for g in requested:
        label, cap = GROUPS[g]
        sats = await _tle(g)
        if cap:
            sats = sats[:cap]
        for name, l1, l2 in sats:
            norad = l1[2:7].strip() if len(l1) > 7 else ""
            out.append({"name": name, "norad": norad, "l1": l1, "l2": l2, "group": g, "groupName": label})
    return {"satellites": out, "count": len(out)}


@router.get("/groups")
async def groups():
    """Available satellite categories (id + 中文名)."""
    return {"groups": [{"id": g, "name": n} for g, (n, _) in GROUPS.items()]}


# ── 航天发射事件（Launch Library 2）────────────────────────────────────────────

def _launch_feature(item: dict) -> dict | None:
    pad = item.get("pad") or {}
    lat_raw, lon_raw = pad.get("latitude"), pad.get("longitude")
    try:
        lat, lon = float(lat_raw), float(lon_raw)
    except (TypeError, ValueError):
        return None
    status = item.get("status") or {}
    provider = item.get("launch_service_provider") or {}
    rocket = (item.get("rocket") or {}).get("configuration") or {}
    mission = item.get("mission") or {}
    location = pad.get("location") or {}
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {
            "id": item.get("id"),
            "name": item.get("name"),
            "net": item.get("net"),
            "status": status.get("name"),
            "status_abbrev": status.get("abbrev"),
            "provider": provider.get("name"),
            "rocket": rocket.get("full_name") or rocket.get("name"),
            "mission_name": mission.get("name"),
            "mission_type": mission.get("type"),
            "pad_name": pad.get("name"),
            "location": location.get("name"),
            # 任务图/火箭图，LL2 upcoming 与 previous 两个端点都带这个字段
            "image": item.get("image"),
        },
    }


async def _fetch_ll2_upcoming() -> dict:
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as c:
        r = await c.get(_LL2_UPCOMING_URL, params={"limit": 100, "mode": "normal"})
        r.raise_for_status()
        return r.json()


async def _fetch_ll2_previous() -> dict:
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": "GGIP/1.0"}) as c:
        r = await c.get(_LL2_PREVIOUS_URL, params={"limit": 50, "ordering": "-net", "mode": "normal"})
        r.raise_for_status()
        return r.json()


async def _load_launches() -> dict:
    data = await _fetch_ll2_upcoming()
    feats = [f for item in data.get("results") or [] if (f := _launch_feature(item))]
    return {"features": feats, "meta": {"count": len(feats), "source": "Launch Library 2 (The Space Devs)"}}


async def _load_previous_launches() -> dict:
    data = await _fetch_ll2_previous()
    feats = [f for item in data.get("results") or [] if (f := _launch_feature(item))]
    return {"features": feats, "meta": {"count": len(feats), "source": "Launch Library 2 (The Space Devs)"}}


async def _get_cached_launches(cache_key: str, loader) -> dict:
    """两路（upcoming/previous）共用的缓存+并发合流逻辑，独立缓存键互不影响。"""
    now = time.time()
    hit = _cache.get(cache_key)
    if hit and now - hit[0] < _LAUNCH_TTL:
        return hit[1]
    future = _launch_inflight.get(cache_key)
    if future is None:
        future = asyncio.ensure_future(loader())
        _launch_inflight[cache_key] = future
        future.add_done_callback(lambda _k=cache_key: _launch_inflight.pop(_k, None))
    res = await asyncio.shield(future)
    _cache[cache_key] = (time.time(), res)
    return res


@router.get("/launches")
async def launches(
    days: int = Query(14, ge=1, le=60, description="窗口(天)：kind=upcoming 时为未来窗口，kind=previous 时为回溯窗口"),
    kind: str = Query("upcoming", pattern="^(upcoming|previous)$", description="upcoming=即将发射，previous=历史发射"),
):
    """航天发射事件时间线(Launch Library 2)，kind=upcoming 即将发射 / kind=previous 历史发射。

    与 /osint/launch-sites（静态发射场设施清单）互补：这里是"谁、什么时候、
    从哪个发射台"的时间线，不是发射场本身的位置资料。上游免费层限流严格，
    upcoming/previous 各自的原始结果按独立缓存键保留 30 分钟，同一路不同 days
    请求共用同一份数据在内存里过滤，不会为每个 days 取值分别打一次上游。
    """
    cache_key = _LAUNCH_CACHE_KEY if kind == "upcoming" else _LAUNCH_PREVIOUS_CACHE_KEY
    loader = _load_launches if kind == "upcoming" else _load_previous_launches
    try:
        res = await _get_cached_launches(cache_key, loader)
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "Launch Library 2 (The Space Devs)",
                     "error": f"Launch Library 2 暂不可达: {exc}"}})

    now_utc = datetime.now(timezone.utc)
    cutoff = now_utc + timedelta(days=days) if kind == "upcoming" else now_utc - timedelta(days=days)
    feats = []
    for f in res["features"]:
        net = f["properties"].get("net")
        try:
            net_dt = datetime.fromisoformat(str(net).replace("Z", "+00:00"))
        except ValueError:
            continue
        in_window = net_dt <= cutoff if kind == "upcoming" else net_dt >= cutoff
        # previous 只回溯过去，避免上游把还没发生的发射也归进 previous 列表
        if kind == "previous" and net_dt > now_utc:
            continue
        if in_window:
            feats.append(f)
    return {"type": "FeatureCollection", "features": feats,
            "meta": {"count": len(feats), "days": days, "kind": kind, "source": "Launch Library 2 (The Space Devs)"}}


from app.api.v1.solar import router as solar_router
router.include_router(solar_router)
