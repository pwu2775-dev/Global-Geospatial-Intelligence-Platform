"""MET Norway Sunrise 3.0 —— 官方日月事件（免密钥，CC BY 4.0 / NLOD）。

背景（2026-11-09）：分析面板的 `utils/astronomy.ts` 已有纯本地历算的月相、月照
曲线与晨昏蒙影（±2 分钟级），但**没有**：月出/月落时间与方位角、月亮中天高度、
官方月相角、太阳/月亮中天与子夜、以及极昼极夜下「事件不存在」的权威判定。
Open-Meteo 虽提供 daily 的 moonrise/moonset/moon_phase，却没有方位角、中天高度、
可见性与 JPL 星历级的月相角；MET Norway 的 Sunrise 3.0 免密钥、全球覆盖，正好补齐。

合规：必须带可识别 User-Agent（含邮箱 / 分号会被 WAF 403）；坐标截断 4 位小数；
相同请求按官方要求不密于每 3 小时（北欧 30 分钟），故缓存 3 小时；按 CC BY 4.0 署名。
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any

import httpx

logger = logging.getLogger(__name__)

_BASE = "https://api.met.no/weatherapi/sunrise/3.0"
_SUN_URL = f"{_BASE}/sun"
_MOON_URL = f"{_BASE}/moon"
_HEADERS = {"User-Agent": "GGIP/1.0 (https://ggip.local)", "Accept": "application/json"}
_TIMEOUT_S = 12.0
CACHE_TTL_S = 10800  # 3 小时：MET 对非北欧区域要求相同请求不密于每 3 小时

_PHASE_NAMES = ("新月", "娥眉月", "上弦月", "盈凸月", "满月", "亏凸月", "下弦月", "残月")
_ATTRIBUTION = "© MET Norway / Yr（Sunrise 3.0，CC BY 4.0 / NLOD）"

_cache: dict[str, tuple[float, dict]] = {}


def _num(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _event(raw: Any) -> dict | None:
    """把 GeoJSON 里的 {time, azimuth, disc_centre_elevation, visible} 归一化。"""
    if not isinstance(raw, dict) or not raw.get("time"):
        return None
    visible = raw.get("visible")
    return {
        "time": raw.get("time"),
        "azimuth": _num(raw.get("azimuth")),
        "elevation": _num(raw.get("disc_centre_elevation")),
        "visible": visible if isinstance(visible, bool) else None,
    }


def _phase_name(deg: float | None) -> str | None:
    """moonphase 是 0–360° 的月相角：0 新月、90 上弦、180 满月、270 下弦。"""
    if deg is None:
        return None
    return _PHASE_NAMES[int(((deg + 22.5) % 360) // 45)]


async def _get_json(url: str, *, params: dict | None = None, headers: dict | None = None) -> dict:
    """独立成函数便于测试注入假上游。"""
    async with httpx.AsyncClient(timeout=_TIMEOUT_S, follow_redirects=True) as client:
        resp = await client.get(url, params=params, headers=headers)
        resp.raise_for_status()
        return resp.json()


def _cache_key(lat: float, lon: float, date: str, offset: str) -> str:
    return f"{lat:.2f}:{lon:.2f}:{date}:{offset}"


def _failure(lat: float, lon: float, date: str, offset: str, note: str) -> dict:
    return {
        "lat": lat, "lon": lon, "date": date, "offset": offset,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "status": "error", "note": note, "sun": None, "moon": None,
        "attribution": _ATTRIBUTION,
        "notes": ["官方日月事件暂时不可用；本地天文历算仍可正常使用"],
    }


async def fetch_astronomy(
    lat: float, lon: float, *, date: str | None = None, offset: str | None = None
) -> dict:
    """取当日太阳与月亮事件；单侧失败不影响另一侧，端点始终返回 200。"""
    day = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    off = offset or "+00:00"
    ck = _cache_key(lat, lon, day, off)
    hit = _cache.get(ck)
    if hit and time.time() - hit[0] <= CACHE_TTL_S:
        return hit[1]
    if hit:
        _cache.pop(ck, None)

    params = {"lat": f"{lat:.4f}", "lon": f"{lon:.4f}", "date": day, "offset": off}
    results = await asyncio.gather(
        *(_get_json(url, params=params, headers=_HEADERS) for url in (_SUN_URL, _MOON_URL)),
        return_exceptions=True,
    )
    sun_raw, moon_raw = results
    sun_err = isinstance(sun_raw, BaseException)
    moon_err = isinstance(moon_raw, BaseException)
    if sun_err:
        logger.warning("MET Norway 太阳事件读取失败: %s", sun_raw)
    if moon_err:
        logger.warning("MET Norway 月亮事件读取失败: %s", moon_raw)
    if sun_err and moon_err:
        return _failure(lat, lon, day, off, "MET Norway 日月事件均不可用")

    sun_props = (sun_raw.get("properties") or {}) if isinstance(sun_raw, dict) else {}
    moon_props = (moon_raw.get("properties") or {}) if isinstance(moon_raw, dict) else {}
    sun = None
    if not sun_err:
        sun = {k: _event(sun_props.get(k)) for k in
               ("sunrise", "sunset", "solarnoon", "solarmidnight")}
    moon = None
    if not moon_err:
        phase = _num(moon_props.get("moonphase"))
        moon = {
            **{k: _event(moon_props.get(k)) for k in
               ("moonrise", "moonset", "high_moon", "low_moon")},
            "phase_deg": phase,
            "phase_name": _phase_name(phase),
        }

    payload = {
        "lat": lat, "lon": lon, "date": day, "offset": off,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "status": "ok" if not (sun_err or moon_err) else "partial",
        "note": "" if not (sun_err or moon_err) else "日月事件有一侧不可用，另一侧仍为官方数据",
        "sun": sun, "moon": moon,
        "attribution": _ATTRIBUTION,
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "notes": [
            "月出月落、方位角、中天高度与月相角来自 MET Norway JPL 星历，非本地近似历算",
            "极昼/极夜地区某些事件可能为 null（当天不发生），属正常现象",
            "时间按请求的 UTC 偏移返回，请以官方发布为准",
        ],
    }
    _cache[ck] = (time.time(), payload)
    if len(_cache) > 256:
        _cache.pop(min(_cache, key=lambda k: _cache[k][0]), None)
    return payload
