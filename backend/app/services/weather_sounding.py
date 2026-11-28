"""模式探空预报（Skew-T log-P）—— 服务层。

给点位天气侧栏加一张类 windy.com 的探空图：地面 + 19 个标准等压面
（1000→30 hPa）的温度/露点/风速风向/位势高度剖面，前端画 Skew-T log-P 图。

数据源：Open-Meteo Forecast API 的 `current`（地面此刻实况）+ `hourly` 逐等压面
（`temperature_{p}hPa` / `relative_humidity_{p}hPa` / `wind_speed_{p}hPa` /
`wind_direction_{p}hPa` / `geopotential_height_{p}hPa`），一次请求同时拿两块——
`current.time` 精确到 15 分钟，`hourly.time` 是整点，取 `current.time` 所在整点在
`hourly.time` 里的下标即为"此刻"那一列，两者用的都是 `timezone=auto` 下的当地时间
字符串，不经过 `new Date()`，避免见过好几次的时区二次误判（见 weatherTime.ts 的教训）。

露点只有地面直接给（`dew_point_2m`），等压面只给了相对湿度，没有现成露点字段——
用 Magnus-Tetens 近似公式由温度+相对湿度反推，这是气象学教科书标准公式，不是拼凑。

诚实边界：不计算 LCL/CCL/CAPE 等衍生参数（windy 截图里的 "tcon/ccl/lcl" 一类数值）——
这些需要沿干/湿绝热线做完整气块抬升轨迹与环境曲线求交点，是明显更复杂的算法，做错了
比不做更糟；本版本只给温度/露点曲线 + 风羽两组直接数据，未来要加再另起。
"""

from __future__ import annotations

import math
import time
from datetime import datetime, timezone

from app.core.bounded_cache import BoundedLRUCache
import httpx

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

# 标准等压面（hPa），高到低排（1000 地面附近 → 30 平流层低层），与 Open-Meteo
# 官方文档列出的可用等压面完全一致（已用真实请求逐一验证过，见开发记录）。
PRESSURE_LEVELS: list[int] = [
    1000, 975, 950, 925, 900, 850, 800, 700, 600, 500,
    400, 300, 250, 200, 150, 100, 70, 50, 30,
]

_CURRENT_UNITS = "temperature_2m,relative_humidity_2m,dew_point_2m,surface_pressure,wind_speed_10m,wind_direction_10m"

_TTL = 30 * 60  # 和地面实况同频；等压面预报场比地面观测更新更慢，30 分钟足够
_cache = BoundedLRUCache(256, max_age=_TTL)   # 点位键封顶（审查报告 2.20）


def dewpoint_c(temp_c: float | None, rh_pct: float | None) -> float | None:
    """Magnus-Tetens 近似：由温度(°C)+相对湿度(%)反推露点(°C)。"""
    if temp_c is None or rh_pct is None or rh_pct <= 0:
        return None
    a, b = 17.625, 243.04
    try:
        gamma = math.log(rh_pct / 100.0) + (a * temp_c) / (b + temp_c)
        return round((b * gamma) / (a - gamma), 1)
    except (ValueError, ZeroDivisionError):
        return None


def _hourly_params() -> str:
    fields = []
    for p in PRESSURE_LEVELS:
        fields += [
            f"temperature_{p}hPa",
            f"relative_humidity_{p}hPa",
            f"wind_speed_{p}hPa",
            f"wind_direction_{p}hPa",
            f"geopotential_height_{p}hPa",
        ]
    return ",".join(fields)


def _hour_key(iso_time: str) -> str:
    """'2026-09-23T20:30' -> '2026-09-23T20:00'（整点对齐，纯字符串切片，不经 Date）。"""
    return iso_time[:14] + "00" if len(iso_time) >= 16 else iso_time


async def fetch_sounding(lat: float, lon: float) -> dict:
    lat_r, lon_r = round(lat, 1), round(lon, 1)
    key = f"{lat_r}:{lon_r}"
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < _TTL:
        return hit[1]

    async with httpx.AsyncClient(timeout=25, headers={"User-Agent": "GGIP/1.0"}) as client:
        try:
            r = await client.get(FORECAST_URL, params={
                "latitude": lat_r, "longitude": lon_r,
                "current": _CURRENT_UNITS,
                "hourly": _hourly_params(),
                "forecast_days": 2,
                "timezone": "auto",
            })
            r.raise_for_status()
            payload = r.json()
        except Exception as exc:  # noqa: BLE001 — 上游任意失败都要降级为明确错误，不整体 500
            stale = _cache.get(key)
            if stale:
                return stale[1]
            return {
                "lat": lat, "lon": lon, "generated_at": _now_iso(),
                "surface": None, "levels": [],
                "source_name": "Open-Meteo Forecast API", "source_url": "https://open-meteo.com/",
                "note": f"探空数据请求失败：{str(exc)[:200]}",
            }

    current = payload.get("current") or {}
    hourly = payload.get("hourly") or {}
    times: list[str] = hourly.get("time") or []

    idx: int | None = None
    if current.get("time") and times:
        target = _hour_key(str(current["time"]))
        try:
            idx = times.index(target)
        except ValueError:
            idx = None

    def level_val(field: str) -> float | None:
        if idx is None:
            return None
        arr = hourly.get(field) or []
        if idx >= len(arr):
            return None
        v = arr[idx]
        return float(v) if v is not None else None

    notes: list[str] = []
    levels_out: list[dict] = []
    if idx is None:
        notes.append("未能对齐等压面数据到当前时次，等压面剖面缺失")
    else:
        for p in PRESSURE_LEVELS:
            t = level_val(f"temperature_{p}hPa")
            rh = level_val(f"relative_humidity_{p}hPa")
            h = level_val(f"geopotential_height_{p}hPa")
            ws = level_val(f"wind_speed_{p}hPa")
            wd = level_val(f"wind_direction_{p}hPa")
            if t is None or h is None:
                continue  # 该层数据不完整（常见于最高几层），跳过而非编造
            levels_out.append({
                "pressure_hpa": p,
                "height_m": round(h),
                "temp_c": t,
                "dewpoint_c": dewpoint_c(t, rh),
                "wind_speed_kmh": ws,
                "wind_dir_deg": wd,
            })

    surface = None
    if current:
        surface = {
            "pressure_hpa": current.get("surface_pressure"),
            "height_m": payload.get("elevation"),
            "temp_c": current.get("temperature_2m"),
            "dewpoint_c": current.get("dew_point_2m"),
            "wind_speed_kmh": current.get("wind_speed_10m"),
            "wind_dir_deg": current.get("wind_direction_10m"),
        }
    else:
        notes.append("地面实况缺失")

    if not levels_out:
        notes.append("等压面剖面数据不完整")

    result = {
        "lat": lat, "lon": lon,
        "generated_at": _now_iso(),
        "valid_time": current.get("time"),
        "surface": surface,
        "levels": levels_out,
        "source_name": "Open-Meteo Forecast API",
        "source_url": "https://open-meteo.com/",
        "note": "；".join(notes) if notes else None,
    }
    _cache[key] = (now, result)
    return result


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
