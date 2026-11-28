"""ATC(空中交通管制)信息聚合：
 - LiveATC 实时音频频道：网站受 Cloudflare 保护无法抓取，但音频流服务器(d.liveatc.net)可直连，
   故通过并发探测常见 mount 命名(icao_twr/gnd/app/atis...)发现可播放的实时音频频道。
 - VATSIM 在线管制席位：公开 JSON(呼号/频率/席位/ATIS 文本)，可全局检索。
"""

from __future__ import annotations

import asyncio
import time

from app.core.bounded_cache import BoundedLRUCache
import httpx
from fastapi import APIRouter, Query

router = APIRouter(prefix="/atc", tags=["atc"])

_UA = {"User-Agent": "Mozilla/5.0 (compatible; GGIP/1.0)"}
# 键含用户输入 icao（atc:ap:{icao}）→ 必须封顶；条目小，256 条，max_age 取读取 TTL 上界
_cache = BoundedLRUCache(256, max_age=86400)

_LIVEATC = "https://d.liveatc.net/"
# 常见 mount 后缀 → 中文席位标签
POS_ZH = {
    "atis": "ATIS 通播", "del": "放行许可", "clnc": "放行许可", "gnd": "地面", "gnd2": "地面(2)",
    "twr": "塔台", "twr2": "塔台(2)", "app": "进近", "dep": "离场", "ctr": "区域管制",
    "ramp": "机坪", "ops": "运行",
}
SUFFIXES = ["atis", "del", "clnc", "gnd", "gnd2", "twr", "twr2", "app", "dep", "ctr", "ramp"]


async def _probe(client: httpx.AsyncClient, icao: str, suf: str):
    """探测某 mount 是否为在线音频流（只读响应头，不下载音频）。"""
    mount = f"{icao}_{suf}"
    url = _LIVEATC + mount
    try:
        async with client.stream("GET", url) as r:
            ct = (r.headers.get("content-type") or "").lower()
            if r.status_code == 200 and "audio" in ct:
                return {"mount": mount, "position": suf, "name": POS_ZH.get(suf, suf.upper()), "url": url}
    except httpx.HTTPError:
        pass
    return None


@router.get("/airport")
async def atc_airport(icao: str = Query(..., max_length=6)):
    """某机场可用的 LiveATC 实时音频频道（并发探测常见 mount，返回可直接播放的 mp3 流地址）。"""
    ic = "".join(ch for ch in icao if ch.isalnum()).lower()
    if not ic:
        return {"icao": icao.upper(), "feeds": []}
    key = f"atc:ap:{ic}"; now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 300:
        return hit[1]
    try:
        async with httpx.AsyncClient(timeout=9, follow_redirects=True, headers=_UA) as client:
            results = await asyncio.gather(*[_probe(client, ic, s) for s in SUFFIXES])
    except Exception:  # noqa: BLE001
        results = []
    feeds = [r for r in results if r]
    out = {"icao": ic.upper(), "feeds": feeds, "source": "LiveATC"}
    _cache[key] = (now, out)
    return out


_FAC = {0: "观察员", 1: "飞行服务", 2: "放行", 3: "地面", 4: "塔台", 5: "进近/离场", 6: "区域管制"}


def _atis_text(v: dict) -> str:
    t = v.get("text_atis")
    return " ".join(t) if isinstance(t, list) else (t or "")


@router.get("/vatsim")
async def atc_vatsim(q: str = Query("", max_length=40)):
    """VATSIM 在线管制席位（呼号/频率/席位/ATIS 文本），支持按呼号/名称/频率/ATIS 检索。"""
    key = "atc:vatsim"; now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 30:
        positions = hit[1]  # type: ignore[assignment]
    else:
        try:
            async with httpx.AsyncClient(timeout=20, headers=_UA) as c:
                r = await c.get("https://data.vatsim.net/v3/vatsim-data.json")
                r.raise_for_status()
                j = r.json()
        except (httpx.HTTPError, ValueError):
            return {"positions": [], "total": 0}
        positions = []
        for ctl in j.get("controllers", []):
            freq = ctl.get("frequency") or ""
            if not freq or freq.startswith("199."):   # 199.998 = 未实际提供管制
                continue
            positions.append({
                "callsign": ctl.get("callsign"), "frequency": freq,
                "label": _FAC.get(ctl.get("facility"), ""), "facility": ctl.get("facility"), "name": ctl.get("name"),
                "atis": _atis_text(ctl), "kind": "ctrl", "logon": ctl.get("logon_time"),
            })
        for a in j.get("atis", []):
            freq = a.get("frequency") or ""
            positions.append({
                "callsign": a.get("callsign"),
                "frequency": "" if freq.startswith("199.") else freq,
                "label": "ATIS", "name": a.get("name"), "atis": _atis_text(a),
                "kind": "atis", "logon": a.get("logon_time"),
            })
        positions.sort(key=lambda x: x["callsign"] or "")
        _cache[key] = (now, positions)

    total = len(positions)
    if q:
        ql = q.lower().strip()
        positions = [p for p in positions if ql in (p["callsign"] or "").lower()
                     or ql in (p["name"] or "").lower() or ql in (p["frequency"] or "")
                     or ql in (p["atis"] or "").lower()]
    return {"positions": positions[:250], "total": total}
