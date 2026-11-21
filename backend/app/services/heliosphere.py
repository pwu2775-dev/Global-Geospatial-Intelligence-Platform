"""日球层空间天气：给太阳系工作区的 CME 锥体、帕克螺旋、耀斑/SEP 源点与地球效应用。

数据：
  · NASA CCMC DONKI —— CME（最准分析 + WSA-ENLIL 逐目标到达预报）、耀斑、SEP、行星际激波 IPS；
    初步研究产品，CME 方向为 HEEQ 经纬度，经度误差可达 ±20°。DONKI 单次查询不得超过 60 天。
  · NASA OMNIWeb OMNI2 逐小时 —— 近地太阳风速与 Kp（与「太阳活动」工作区共用同一份年文件缓存）。
  · NOAA SWPC —— 最近约 1 天的 L1 实时太阳风、约 7 天的行星 Kp、7 天 GOES X 射线、当前 R/S/G 等级。
历史 X 射线（7 天以前）没有直接接口，按 DONKI 耀斑等级与起止/峰值时间重建近似曲线，并标 approx。
"""

from __future__ import annotations

import asyncio
import math
import re
import time
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from typing import Any

from app.services import solar

DONKI_START = datetime(2010, 1, 1, tzinfo=timezone.utc)
MAX_SPAN_DAYS = 60
ATTRIBUTION = "NASA CCMC DONKI · NASA OMNIWeb OMNI2 · NOAA SWPC"
NOTE = ("DONKI 分析为 NASA 标注的初步研究产品，CME 方向为 HEEQ 经纬度，经度误差可达 ±20°；"
        "关联事件来自目录，不等于已证实因果。")

_cache: OrderedDict[tuple, tuple[float, Any]] = OrderedDict()


async def _cached(key: tuple, ttl: float, build):
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < ttl:
        _cache.move_to_end(key)
        return hit[1]
    value = await build()
    _cache[key] = (time.monotonic(), value)
    while len(_cache) > 48:
        _cache.popitem(last=False)
    return value


def _iso(s: Any) -> str | None:
    """DONKI 的 '2024-05-10T12:14Z' → 带秒的 ISO（'2024-05-10T12:14:00Z'）；非法返回 None。"""
    if not isinstance(s, str) or not s:
        return None
    t = parse_time(s)
    return t.strftime("%Y-%m-%dT%H:%M:%SZ") if t else None


def parse_time(s: str) -> datetime | None:
    s = s.strip().replace("Z", "")
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(s[:19], fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


# ── 归一化 ────────────────────────────────────────────────────────────────────

def _linked(row: dict) -> list[str]:
    return [e["activityID"] for e in row.get("linkedEvents") or [] if e.get("activityID")]


def normalize_cme(row: dict) -> dict | None:
    ident = row.get("activityID")
    start = _iso(row.get("startTime"))
    if not ident or not start:
        return None
    analyses = row.get("cmeAnalyses") or []
    a = next((x for x in analyses if x.get("isMostAccurate")), analyses[-1] if analyses else {})
    lat, lon, half, speed = (solar.number(a.get(k)) for k in ("latitude", "longitude", "halfAngle", "speed"))
    t21 = _iso(a.get("time21_5"))
    geometry = None
    if None not in (lat, lon, half, speed) and t21 and speed > 0 and 0 < half < 90:
        geometry = {"lat": lat, "lon": lon, "half_angle": half, "speed": speed, "time21_5": t21}
    enlil = None
    for e in a.get("enlilList") or []:
        impacts = [
            {"location": i.get("location"), "arrival": _iso(i.get("arrivalTime")),
             "glancing": bool(i.get("isGlancingBlow")), "minor": bool(i.get("isMinorImpact"))}
            for i in e.get("impactList") or [] if i.get("location") and _iso(i.get("arrivalTime"))
        ]
        earth = _iso(e.get("estimatedShockArrivalTime"))
        if earth:
            impacts.insert(0, {"location": "Earth", "arrival": earth, "glancing": bool(e.get("isEarthGB")), "minor": False})
        kp = [solar.number(e.get(k)) for k in ("kp_18", "kp_90", "kp_135", "kp_180")]
        enlil = {"impacts": impacts, "kp_max": max([k for k in kp if k is not None], default=None),
                 "model_completion": _iso(e.get("modelCompletionTime")), "link": e.get("link")}
        break                                    # 只取该分析的第一条模拟（DONKI 的排序即提交顺序）
    return {
        "id": ident, "kind": "CME", "time": start, "geometry": geometry,
        "analysis_type": a.get("type"), "analysis_note": a.get("note") or None,
        "source_location": row.get("sourceLocation") or None, "active_region": row.get("activeRegionNum"),
        "enlil": enlil, "linked": _linked(row), "url": row.get("link"),
        "instruments": [i.get("displayName") for i in row.get("instruments") or [] if i.get("displayName")],
    }


def normalize_flare(row: dict) -> dict | None:
    ident, begin = row.get("flrID"), _iso(row.get("beginTime"))
    if not ident or not begin:
        return None
    return {"id": ident, "kind": "FLR", "time": begin, "peak": _iso(row.get("peakTime")), "end": _iso(row.get("endTime")),
            "class": row.get("classType") or None, "source_location": row.get("sourceLocation") or None,
            "active_region": row.get("activeRegionNum"), "linked": _linked(row), "url": row.get("link")}


def normalize_sep(row: dict) -> dict | None:
    ident, when = row.get("sepID"), _iso(row.get("eventTime"))
    if not ident or not when:
        return None
    return {"id": ident, "kind": "SEP", "time": when, "linked": _linked(row), "url": row.get("link"),
            "instruments": [i.get("displayName") for i in row.get("instruments") or [] if i.get("displayName")]}


def normalize_ips(row: dict) -> dict | None:
    ident, when = row.get("activityID"), _iso(row.get("eventTime"))
    if not ident or not when:
        return None
    return {"id": ident, "kind": "IPS", "time": when, "location": row.get("location") or None,
            "linked": _linked(row), "url": row.get("link"),
            "instruments": [i.get("displayName") for i in row.get("instruments") or [] if i.get("displayName")]}


_NORMALIZERS = {"CME": normalize_cme, "FLR": normalize_flare, "SEP": normalize_sep, "IPS": normalize_ips}


def link_chains(events: list[dict]) -> list[list[str]]:
    """按 linkedEvents 求连通分量（无向），每条链按时间排序；单个事件也算一条链。"""
    ids = {e["id"] for e in events}
    adj: dict[str, set[str]] = {i: set() for i in ids}
    for e in events:
        for o in e.get("linked", []):
            if o in ids:
                adj[e["id"]].add(o)
                adj[o].add(e["id"])
    when = {e["id"]: e["time"] for e in events}
    seen: set[str] = set()
    chains = []
    for e in sorted(events, key=lambda x: x["time"]):
        if e["id"] in seen:
            continue
        stack, comp = [e["id"]], []
        seen.add(e["id"])
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for n in adj[cur]:
                if n not in seen:
                    seen.add(n)
                    stack.append(n)
        chains.append(sorted(comp, key=lambda i: when[i]))
    return chains


def normalize_events(raw: dict[str, list]) -> dict:
    events: dict[str, dict] = {}
    for kind, rows in raw.items():
        for row in rows or []:
            if row.get("catalog") not in (None, "M2M_CATALOG", "SWRC_CATALOG"):
                continue
            ev = _NORMALIZERS[kind](row)
            if ev:
                events[ev["id"]] = ev
    ordered = sorted(events.values(), key=lambda e: e["time"])
    return {"events": ordered, "chains": link_chains(ordered)}


# ── X 射线 ────────────────────────────────────────────────────────────────────

def flare_class_flux(cls: str | None) -> float | None:
    """'X1.2' → 1.2e-4 W/m²（GOES 0.1–0.8 nm 峰值通量）。"""
    m = re.fullmatch(r"\s*([ABCMX])\s*(\d+(?:\.\d+)?)?\s*", cls or "")
    if not m:
        return None
    base = {"A": 1e-8, "B": 1e-7, "C": 1e-6, "M": 1e-5, "X": 1e-4}[m.group(1)]
    return base * float(m.group(2) or 1)


BACKGROUND_FLUX = 1e-6   # C1 量级的典型太阳活动期背景


def approx_xray(flares: list[dict], at: datetime) -> dict:
    """由耀斑目录重建 at 时刻的近似 X 射线通量：起止之间按对数线性升至峰值再回落；无耀斑时为背景值。"""
    best, src = BACKGROUND_FLUX, None
    for f in flares:
        peak_flux = flare_class_flux(f.get("class"))
        b, p = parse_time(f.get("time") or ""), parse_time(f.get("peak") or "")
        e = parse_time(f.get("end") or "")
        if not (peak_flux and b and p):
            continue
        e = e or p + (p - b) * 2
        if not (b <= at <= e):
            continue
        if at <= p:
            frac = 1.0 if p == b else (at - b) / (p - b)
        else:
            frac = 1.0 if e == p else 1 - (at - p) / (e - p)
        flux = 10 ** (math.log10(BACKGROUND_FLUX) + frac * (math.log10(peak_flux) - math.log10(BACKGROUND_FLUX)))
        if flux > best:
            best, src = flux, f.get("id")
    return {"flux": best, "approx": True, "flare": src}


# ── 太阳风 / Kp ───────────────────────────────────────────────────────────────

def parse_omni_hourly(text: str) -> list[dict]:
    """OMNI2 nx1 输出（vars 16,23,24,38,40 → Bz GSM, 质子密度, 风速, Kp×10, Dst）→ 逐小时记录。"""
    import html
    m = re.search(r"<pre>(.*?)</pre>", text, re.S | re.I)
    if m:
        text = html.unescape(m.group(1))
    rows = []
    for line in text.splitlines():
        cols = line.split()
        if len(cols) != 8:
            continue
        try:
            y, d, h = map(int, cols[:3])
            when = datetime(y, 1, 1, tzinfo=timezone.utc) + timedelta(days=d - 1, hours=h)
        except (ValueError, OverflowError):
            continue
        kp = solar.number(cols[6], 99)
        rows.append({"time": when.strftime("%Y-%m-%dT%H:%M:%SZ"), "bz": solar.number(cols[3], 999.9),
                     "density": solar.number(cols[4], 999.9), "speed": solar.number(cols[5], 9999),
                     "kp": kp / 10 if kp is not None else None, "source": "OMNI2"})
    return rows


def merge_conditions(omni: list[dict], swpc_wind: list[dict], swpc_kp: list[dict], start: datetime, end: datetime,
                     swpc_mag: list[dict] | None = None) -> list[dict]:
    """逐小时合并：OMNI 优先；OMNI 缺测的小时用 SWPC（风速/密度/Bz 取该小时均值，Kp 取覆盖该小时的 3 小时值）。
    风速与密度同源（等离子体仪），来源记在 speed_source；Bz 单独记 bz_source。"""
    hours: dict[str, dict] = {}
    t = start.replace(minute=0, second=0, microsecond=0)
    while t <= end:
        k = t.strftime("%Y-%m-%dT%H:%M:%SZ")
        hours[k] = {"time": k, "speed": None, "density": None, "bz": None, "kp": None,
                    "speed_source": None, "bz_source": None, "kp_source": None}
        t += timedelta(hours=1)
    for r in omni:
        h = hours.get(r["time"])
        if not h:
            continue
        if r.get("speed") is not None:
            h["speed"], h["speed_source"] = r["speed"], "OMNI2"
            h["density"] = r.get("density")
        if r.get("bz") is not None:
            h["bz"], h["bz_source"] = r["bz"], "OMNI2"
        if r.get("kp") is not None:
            h["kp"], h["kp_source"] = r["kp"], "OMNI2"

    def hourly(rows: list[dict], field: str) -> dict[str, float]:
        acc: dict[str, list[float]] = {}
        for r in rows:
            tt = parse_time(r.get("time_tag") or "")
            v = solar.number(r.get(field))
            if tt and v is not None and r.get("active") is not False:
                acc.setdefault(tt.strftime("%Y-%m-%dT%H:00:00Z"), []).append(v)
        return {k: round(sum(vs) / len(vs), 2) for k, vs in acc.items()}

    sp, dn, bz = hourly(swpc_wind, "proton_speed"), hourly(swpc_wind, "proton_density"), hourly(swpc_mag or [], "bz_gsm")
    for k, v in sp.items():
        h = hours.get(k)
        if h and h["speed"] is None:
            h["speed"], h["density"], h["speed_source"] = v, dn.get(k), "SWPC"
    for k, v in bz.items():
        h = hours.get(k)
        if h and h["bz"] is None:
            h["bz"], h["bz_source"] = v, "SWPC"
    for r in swpc_kp:
        tt = parse_time(r.get("time_tag") or "")
        kp = solar.number(r.get("Kp"))
        if not tt or kp is None:
            continue
        for i in range(3):
            h = hours.get((tt + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M:%SZ"))
            if h and h["kp"] is None:
                h["kp"], h["kp_source"] = kp, "SWPC"
    return list(hours.values())


# ── 上游编排 ──────────────────────────────────────────────────────────────────

def _check_range(start: datetime, end: datetime) -> None:
    if end <= start:
        raise ValueError("结束时间须晚于开始时间")
    if end - start > timedelta(days=MAX_SPAN_DAYS):
        raise ValueError(f"时间跨度不能超过 {MAX_SPAN_DAYS} 天（DONKI 限制）")


async def events(start: datetime, end: datetime) -> dict:
    _check_range(start, end)
    now = datetime.now(timezone.utc)
    if end < DONKI_START:
        return {"events": [], "chains": [], "start": start.isoformat(), "end": end.isoformat(),
                "note": "DONKI 从 2010 年开始，所选时段没有目录数据。", "attribution": ATTRIBUTION}
    s, e = max(start, DONKI_START), min(end, now)
    ttl = 600 if end >= now - timedelta(days=1) else 86400

    async def build():
        params = {"startDate": s.date().isoformat(), "endDate": e.date().isoformat()}
        kinds = ("CME", "FLR", "SEP", "IPS")
        res = await asyncio.gather(*(solar.fetch(f"{solar.DONKI}/{k}", params) for k in kinds))
        raw = {k: (r if isinstance(r, list) else []) for k, r in zip(kinds, res)}
        out = normalize_events(raw)
        out.update({"start": start.isoformat(), "end": end.isoformat(), "fetched_at": solar.stamp(),
                    "note": NOTE, "attribution": ATTRIBUTION})
        return out
    return await _cached(("events", s.date().isoformat(), e.date().isoformat()), ttl, build)


async def _omni_year(year: int) -> list[dict]:
    end = min(f"{year}1231", datetime.now(timezone.utc).strftime("%Y%m%d"))
    form = (f"activity=retrieve&res=hour&spacecraft=omni2&start_date={year}0101&end_date={end}"
            "&vars=16&vars=23&vars=24&vars=38&vars=40")
    text = await solar.cached(("omni_raw", year), 21600, lambda: solar.fetch(solar.OMNI, text=True, form=form))
    return parse_omni_hourly(text)


async def conditions(start: datetime, end: datetime) -> dict:
    _check_range(start, end)
    now = datetime.now(timezone.utc)
    errors: dict[str, str] = {}
    omni: list[dict] = []
    for y in range(start.year, end.year + 1):
        if y > now.year:
            break
        try:
            omni += await _omni_year(y)
        except Exception:  # noqa: BLE001
            errors[f"omni_{y}"] = "OMNI 年文件暂不可用"
    wind, kp, mag = [], [], []
    if end >= now - timedelta(days=8):
        try:
            wind = await _cached(("swpc_wind",), 300, lambda: solar.fetch(f"{solar.SWPC}/json/rtsw/rtsw_wind_1m.json"))
        except Exception:  # noqa: BLE001
            errors["swpc_wind"] = "SWPC 实时太阳风暂不可用"
        try:
            mag = await _cached(("swpc_mag",), 300, lambda: solar.fetch(f"{solar.SWPC}/json/rtsw/rtsw_mag_1m.json"))
        except Exception:  # noqa: BLE001
            errors["swpc_mag"] = "SWPC 实时磁场暂不可用"
        try:
            kp = await _cached(("swpc_kp",), 600, lambda: solar.fetch(f"{solar.SWPC}/products/noaa-planetary-k-index.json"))
        except Exception:  # noqa: BLE001
            errors["swpc_kp"] = "SWPC 行星 Kp 暂不可用"
    if not omni and not wind and not kp:
        raise ValueError("太阳风与 Kp 均不可用")
    rows = merge_conditions(omni, wind if isinstance(wind, list) else [], kp if isinstance(kp, list) else [], start, end,
                            mag if isinstance(mag, list) else [])
    return {"rows": rows, "errors": errors, "attribution": "NASA OMNIWeb OMNI2（近地逐小时）· NOAA SWPC（实时）",
            "note": "OMNI 已校时到近地；最近数日 OMNI 尚未发布时用 SWPC L1 实时值，两者口径略有不同。"}


async def xray(at: datetime) -> dict:
    now = datetime.now(timezone.utc)
    if now - timedelta(days=7) <= at <= now + timedelta(minutes=5):
        try:
            rows = await _cached(("swpc_xray",), 300, lambda: solar.fetch(f"{solar.SWPC}/json/goes/primary/xrays-7-day.json"))
            best, dt_best = None, None
            for r in rows:
                if r.get("energy") != "0.1-0.8nm":
                    continue
                tt = parse_time(r.get("time_tag") or "")
                f = solar.number(r.get("flux"))
                if tt and f and f > 0:
                    dt = abs((tt - at).total_seconds())
                    if dt_best is None or dt < dt_best:
                        best, dt_best = f, dt
            if best is not None and dt_best is not None and dt_best <= 600:
                return {"time": at.isoformat(), "flux": best, "approx": False, "flare": None,
                        "source": "NOAA SWPC GOES 0.1–0.8 nm（1 分钟）"}
        except Exception:  # noqa: BLE001
            pass
    if at < DONKI_START:
        return {"time": at.isoformat(), "flux": None, "approx": True, "flare": None, "source": "无数据（早于 DONKI）"}
    ev = await events(at - timedelta(days=1), at + timedelta(hours=6))
    flares = [e for e in ev["events"] if e["kind"] == "FLR"]
    return {"time": at.isoformat(), **approx_xray(flares, at),
            "source": "按 DONKI 耀斑等级与起止/峰值时间重建（近似）"}


async def scales() -> dict:
    """NOAA 当前 R/S/G 等级（键 "0" 为当前，"-1" 为过去 24 小时最大）。"""
    raw = await _cached(("swpc_scales",), 300, lambda: solar.fetch(f"{solar.SWPC}/products/noaa-scales.json"))

    def pick(block: dict | None) -> dict:
        block = block or {}
        return {k: (block.get(k) or {}).get("Scale") for k in ("R", "S", "G")}
    return {"current": pick(raw.get("0")), "past24h": pick(raw.get("-1")),
            "stamp": f'{(raw.get("0") or {}).get("DateStamp")}T{(raw.get("0") or {}).get("TimeStamp")}Z',
            "source": "NOAA SWPC Space Weather Scales"}
