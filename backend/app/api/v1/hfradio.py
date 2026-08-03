"""HF 短波接收站网络（KiwiSDR）。

KiwiSDR 是全球分布的开放短波接收机网络（~800 台在线），任何人可远程调谐 0-30MHz。
数据来自社区聚合列表 rx.linkfanel.net（由 kiwisdr.com/public 自动生成，无需密钥）。

注意：KiwiSDR 的音频经由各接收站自身的 WebSocket 客户端（OpenWebRX 协议）传输，
      **不提供普通 HTTP 音频流**，因此无法接入本平台的内置播放器。
      本模块提供接收站位置/状态与"调谐直达链接"，点击在新标签页打开该站客户端并自动落到指定频率。
"""

from __future__ import annotations

import json
import re
import time

import httpx
from fastapi import APIRouter, Query

router = APIRouter(prefix="/hf", tags=["hf"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}

# 社区聚合列表（dyatlov 地图同源），JS 文件内含 `var kiwisdr_com = [...]`
_KIWI_LIST = "http://rx.linkfanel.net/kiwisdr_com.js"

_GPS_RE = re.compile(r"\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)")


def _parse_kiwi_js(text: str) -> list[dict]:
    """从 JS 文件中提取接收站数组（含 JS 风格尾随逗号，需清理后再按 JSON 解析）。"""
    i = text.find("[")
    j = text.rfind("]")
    if i < 0 or j <= i:
        return []
    body = re.sub(r",\s*$", "", text[i:j])
    try:
        arr = json.loads(body + "]")
    except ValueError:
        return []
    return arr if isinstance(arr, list) else []


def _num(v, default=0) -> int:
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return default


def _norm_rx(r: dict) -> dict | None:
    """KiwiSDR 条目 → 规范化（无坐标或已离线的丢弃）。"""
    if r.get("offline") == "yes" or r.get("status") != "active":
        return None
    m = _GPS_RE.search(r.get("gps") or "")
    if not m:
        return None
    lat, lon = float(m.group(1)), float(m.group(2))
    if not (-90 <= lat <= 90) or not (-180 <= lon <= 180) or (lat == 0 and lon == 0):
        return None
    url = (r.get("url") or "").strip()
    if not url.startswith("http"):
        return None
    users, umax = _num(r.get("users")), _num(r.get("users_max"))
    # snr 形如 "39,39"（全频段,HF 段），取后者更能代表短波接收质量
    snr = 0
    parts = (r.get("snr") or "").split(",")
    if parts:
        snr = _num(parts[-1])
    # bands 形如 "0-30000000"（Hz）
    lo, hi = 0, 30_000_000
    bm = re.match(r"(\d+)\s*-\s*(\d+)", r.get("bands") or "")
    if bm:
        lo, hi = int(bm.group(1)), int(bm.group(2))
    return {
        "id": r.get("id"),
        "name": (r.get("name") or "").strip() or "KiwiSDR",
        "loc": (r.get("loc") or "").strip(),
        "lat": lat,
        "lon": lon,
        "grid": r.get("grid"),
        "asl": _num(r.get("asl")),
        "antenna": (r.get("antenna") or "").strip(),
        "users": users,
        "users_max": umax,
        # 满员时无法接入，前端据此变色/提示
        "full": umax > 0 and users >= umax,
        "snr": snr,
        "band_lo_khz": lo // 1000,
        "band_hi_khz": hi // 1000,
        "url": url,
    }


async def _receivers() -> list[dict]:
    key, now = "hf:rx", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 600:      # 10 分钟（占用人数变化较快）
        return hit[1]  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as c:
            r = await c.get(_KIWI_LIST)
            r.raise_for_status()
            text = r.text
    except httpx.HTTPError:
        stale = _cache.get(key)
        return stale[1] if stale else []  # type: ignore[return-value]
    out = [x for x in (_norm_rx(r) for r in _parse_kiwi_js(text)) if x]
    _cache[key] = (now, out)
    return out


@router.get("/receivers")
async def hf_receivers(
    q: str = Query("", max_length=80),
    available_only: bool = Query(False, description="仅返回未满员的接收站"),
    limit: int = Query(900, ge=1, le=2000),
):
    """全球在线 KiwiSDR 短波接收站（含坐标，用于地图图层与侧栏列表）。"""
    rx = await _receivers()
    if q:
        ql = q.lower()
        rx = [r for r in rx if ql in r["name"].lower() or ql in (r["loc"] or "").lower()
              or ql in (r["grid"] or "").lower()]
    if available_only:
        rx = [r for r in rx if not r["full"]]
    # 空闲优先、信噪比次之，便于用户挑到能连上的好站
    rx = sorted(rx, key=lambda r: (r["full"], -r["snr"]))
    return {"receivers": rx[:limit], "total": len(rx), "source": "KiwiSDR / rx.linkfanel.net"}


@router.get("/nearby")
async def hf_nearby(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    limit: int = Query(20, ge=1, le=100),
):
    """就近的短波接收站（点击地图位置 → 附近可用接收机）。"""
    import math
    rx = await _receivers()
    out = []
    for r in rx:
        dlat = math.radians(r["lat"] - lat)
        dlon = math.radians(r["lon"] - lon)
        a = (math.sin(dlat / 2) ** 2
             + math.cos(math.radians(lat)) * math.cos(math.radians(r["lat"])) * math.sin(dlon / 2) ** 2)
        out.append({**r, "distance_km": round(6371 * 2 * math.asin(min(1, math.sqrt(a))), 1)})
    out.sort(key=lambda r: r["distance_km"])
    return {"receivers": out[:limit]}


# ── HF 频率速查表（真实通用频率，用于"选频段 → 选接收站"的调谐流程）──────────
# freq 单位 kHz；mode: am / usb / lsb / cw
BANDS: list[dict] = [
    {"group": "标准时间信号", "items": [
        {"name": "WWV 科罗拉多 (美国标准时间)", "freq": 10000, "mode": "am"},
        {"name": "WWV 科罗拉多", "freq": 5000, "mode": "am"},
        {"name": "WWV 科罗拉多", "freq": 15000, "mode": "am"},
        {"name": "WWVH 夏威夷", "freq": 2500, "mode": "am"},
        {"name": "CHU 加拿大", "freq": 7850, "mode": "usb"},
        {"name": "BPM 中国 (西安)", "freq": 10000, "mode": "am"},
    ]},
    {"group": "国际广播 (米波段)", "items": [
        {"name": "49 米波段", "freq": 6000, "mode": "am"},
        {"name": "41 米波段", "freq": 7300, "mode": "am"},
        {"name": "31 米波段", "freq": 9600, "mode": "am"},
        {"name": "25 米波段", "freq": 11800, "mode": "am"},
        {"name": "19 米波段", "freq": 15300, "mode": "am"},
        {"name": "16 米波段", "freq": 17600, "mode": "am"},
        {"name": "13 米波段", "freq": 21600, "mode": "am"},
    ]},
    {"group": "航空 HF (远洋管制)", "items": [
        {"name": "北大西洋 NAT-A", "freq": 8906, "mode": "usb"},
        {"name": "北大西洋 NAT-B", "freq": 5616, "mode": "usb"},
        {"name": "北大西洋 NAT-D", "freq": 8864, "mode": "usb"},
        {"name": "太平洋 CEP", "freq": 8843, "mode": "usb"},
        {"name": "HFGCS 美军全球指挥", "freq": 11175, "mode": "usb"},
        {"name": "VOLMET 气象通播", "freq": 8828, "mode": "usb"},
    ]},
    {"group": "海事 HF", "items": [
        {"name": "GMDSS 遇险 4MHz", "freq": 4125, "mode": "usb"},
        {"name": "GMDSS 遇险 6MHz", "freq": 6215, "mode": "usb"},
        {"name": "GMDSS 遇险 8MHz", "freq": 8291, "mode": "usb"},
        {"name": "GMDSS 遇险 12MHz", "freq": 12290, "mode": "usb"},
        {"name": "GMDSS 遇险 16MHz", "freq": 16420, "mode": "usb"},
    ]},
    {"group": "业余无线电", "items": [
        {"name": "160 米段", "freq": 1840, "mode": "lsb"},
        {"name": "80 米段", "freq": 3573, "mode": "lsb"},
        {"name": "40 米段", "freq": 7074, "mode": "lsb"},
        {"name": "20 米段", "freq": 14074, "mode": "usb"},
        {"name": "15 米段", "freq": 21074, "mode": "usb"},
        {"name": "10 米段", "freq": 28074, "mode": "usb"},
    ]},
    {"group": "特殊信号", "items": [
        {"name": "UVB-76 “嗡嗡台” (俄)", "freq": 4625, "mode": "am"},
        {"name": "数字电台 (数字读数台)", "freq": 6840, "mode": "usb"},
        {"name": "DRM 数字广播", "freq": 9790, "mode": "am"},
        {"name": "NAVTEX 航行警告", "freq": 518, "mode": "usb"},
    ]},
]


@router.get("/bands")
async def hf_bands():
    """HF 常用频率速查表（选定频率后配合接收站生成调谐链接）。"""
    return {"bands": BANDS}
