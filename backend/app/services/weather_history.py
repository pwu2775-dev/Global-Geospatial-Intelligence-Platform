"""点位历史气象参考图 —— 服务层。

契约见 docs/point-weather-history-design.md。
- Open-Meteo Archive API 拿 15 年基线 + 当年实测，Forecast API(forecast_days=16) 补
  当年最近几天到未来的预报尾巴；两者 daily 字段名完全一致，直接按日期拼接。
- 366 槽位对齐规则与 backend/app/services/climate.py 的 daily_by_year 完全一致
  （2 月 29 日固定占槽位 59，平年该槽位为 None）——直接复用 climate.slot_of/is_leap，
  不重新发明对齐逻辑。
- 任一上游请求失败：该部分降级为 None，在 note 里如实说明，不编数据、不整体 500。
- 服务端按 round(lat,1)/round(lon,1) 缓存：基线(15 年) TTL 24 小时，当年(含预报尾巴)
  TTL 30 分钟。写法仿照 backend/app/api/v1/weather.py 顶部的 _grid_cache/_wxloc_cache。
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone

import httpx

from app.core.bounded_cache import BoundedLRUCache, BoundedLockPool
from app.services.climate import is_leap, slot_of  # noqa: F401  (is_leap 供潜在扩展/测试引用)

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

SLOTS = 366

# 默认拉取的“最近完整年”窗口大小（不含当年）
DEFAULT_YEARS_BACK = 15
MAX_EXTRA_YEARS = 4

DAILY_VARS = (
    "temperature_2m_max,temperature_2m_min,precipitation_sum,"
    "relative_humidity_2m_mean,wind_speed_10m_max"
)

# 指标元数据：key -> (单位, 中文名, Open-Meteo daily 字段名)
METRICS: dict[str, dict[str, str]] = {
    "temp_max": {"unit": "°C", "name_zh": "每日最高气温", "field": "temperature_2m_max"},
    "temp_min": {"unit": "°C", "name_zh": "每日最低气温", "field": "temperature_2m_min"},
    "precipitation": {"unit": "mm", "name_zh": "每日降水量", "field": "precipitation_sum"},
    "humidity": {"unit": "%", "name_zh": "日均相对湿度", "field": "relative_humidity_2m_mean"},
    "wind": {"unit": "km/h", "name_zh": "每日最大风速", "field": "wind_speed_10m_max"},
}

# ── 服务端缓存（仿照 weather.py 的 _grid_cache/_wxloc_cache 写法：简单内存字典，不上 Redis）──
_BASELINE_TTL = 24 * 3600  # 历史数据几乎不变
_CURRENT_TTL = 30 * 60  # 含预报尾巴，更新更频繁

_baseline_cache = BoundedLRUCache(256, max_age=_BASELINE_TTL)
_current_cache = BoundedLRUCache(256, max_age=_CURRENT_TTL)
_extra_cache = BoundedLRUCache(256, max_age=_BASELINE_TTL)

_locks = BoundedLockPool(256)   # 按键锁可回收（审查报告 2.20）


def _lock_for(key: str) -> asyncio.Lock:
    return _locks.get(key)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _to_float(v: object) -> float | None:
    try:
        f = float(v)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return f if f == f else None  # 过滤 NaN


def _daily_json_to_years(payload: dict, field: str) -> dict[int, list[float | None]]:
    """把 Open-Meteo daily JSON 的一个字段拆分为按年的 366 槽位数组。

    Open-Meteo 返回的是显式日期(`daily.time` = ["YYYY-MM-DD", ...])，与
    climate.py 里 Climate Reanalyzer 那种“按第几天顺序排、需要靠 is_leap 推断”
    的格式不同，因此这里直接用日期本身的月/日经 climate.slot_of 求槽位，
    比 align_year_values 更直接、更不容易错位，但对齐口径（2 月 29 日=槽位 59）
    与 climate.py 完全一致。
    """
    daily = (payload or {}).get("daily") or {}
    times = daily.get("time") or []
    values = daily.get(field) or []
    out: dict[int, list[float | None]] = {}
    # 上游 time/value 数组理论上等长，但既是外部数据就不假设——strict=False 显式放行，
    # 长度不一致时只按较短者截断，不因此让整个请求失败。
    for t, v in zip(times, values, strict=False):
        try:
            year, month, day = int(t[0:4]), int(t[5:7]), int(t[8:10])
        except (TypeError, ValueError, IndexError):
            continue
        try:
            slot = slot_of(month, day)
        except (IndexError, ValueError):
            continue
        if not (0 <= slot < SLOTS):
            continue
        arr = out.setdefault(year, [None] * SLOTS)
        arr[slot] = _to_float(v)
    return out


async def _fetch_json(client: httpx.AsyncClient, url: str, params: dict) -> tuple[dict | None, str | None]:
    """请求上游 JSON；失败返回 (None, 错误说明)，绝不抛出，交由调用方降级处理。"""
    try:
        r = await client.get(url, params=params)
        r.raise_for_status()
        return r.json(), None
    except Exception as exc:  # noqa: BLE001 — 上游任意失败都要降级而非中断整体请求
        return None, str(exc)[:200]


async def _get_baseline_block(
    client: httpx.AsyncClient, lat_r: float, lon_r: float, start_year: int, end_year: int
) -> tuple[dict | None, str | None]:
    """基线年份块：一次 archive 请求覆盖 start_year..end_year，按点+年份区间缓存 24 小时。"""
    key = f"{lat_r}:{lon_r}:{start_year}:{end_year}"
    now = time.time()
    hit = _baseline_cache.get(key)
    if hit and now - hit[0] < _BASELINE_TTL:
        return hit[1]

    async with _lock_for(f"base:{key}"):
        hit = _baseline_cache.get(key)
        if hit and now - hit[0] < _BASELINE_TTL:
            return hit[1]

        payload, err = await _fetch_json(client, ARCHIVE_URL, {
            "latitude": lat_r, "longitude": lon_r,
            "start_date": f"{start_year}-01-01", "end_date": f"{end_year}-12-31",
            "daily": DAILY_VARS, "timezone": "auto",
        })
        if payload is None:
            # 失败结果不写缓存：瞬时失败按 24h 完整 TTL 钉住，会让该点位一天内
            # 都拿到「请求失败」降级结果（审查报告 2.16，参照 weather_sounding 的写法）
            return (None, f"历史基线（{start_year}–{end_year}）请求失败：{err}")
        per_metric = {mk: _daily_json_to_years(payload, meta["field"]) for mk, meta in METRICS.items()}
        result: tuple[dict | None, str | None] = (per_metric, None)
        _baseline_cache[key] = (now, result)
        return result


async def _get_current_block(
    client: httpx.AsyncClient, lat_r: float, lon_r: float, current_year: int
) -> tuple[dict | None, str | None]:
    """当年块：archive(年初至今) + forecast(未来 16 天) 拼接，按点+年份缓存 30 分钟。"""
    key = f"{lat_r}:{lon_r}:{current_year}"
    now = time.time()
    hit = _current_cache.get(key)
    if hit and now - hit[0] < _CURRENT_TTL:
        return hit[1]

    async with _lock_for(f"cur:{key}"):
        hit = _current_cache.get(key)
        if hit and now - hit[0] < _CURRENT_TTL:
            return hit[1]

        today = datetime.now(timezone.utc).date()
        archive_payload, archive_err = await _fetch_json(client, ARCHIVE_URL, {
            "latitude": lat_r, "longitude": lon_r,
            "start_date": f"{current_year}-01-01", "end_date": today.isoformat(),
            "daily": DAILY_VARS, "timezone": "auto",
        })
        forecast_payload, forecast_err = await _fetch_json(client, FORECAST_URL, {
            "latitude": lat_r, "longitude": lon_r, "forecast_days": 16,
            "daily": DAILY_VARS, "timezone": "auto",
        })

        notes: list[str] = []
        per_metric: dict[str, dict[int, list[float | None]]] = {mk: {} for mk in METRICS}

        if archive_payload is not None:
            for mk, meta in METRICS.items():
                for y, arr in _daily_json_to_years(archive_payload, meta["field"]).items():
                    per_metric[mk][y] = arr
        else:
            notes.append(f"当年实测数据请求失败：{archive_err}")

        if forecast_payload is not None:
            ftimes = (forecast_payload.get("daily") or {}).get("time") or []
            last_fc_date = ftimes[-1] if ftimes else None
            for mk, meta in METRICS.items():
                for y, arr in _daily_json_to_years(forecast_payload, meta["field"]).items():
                    existing = per_metric[mk].get(y)
                    if existing is None:
                        per_metric[mk][y] = arr
                    else:
                        # 实测优先：只填补实测缺失的槽位，不覆盖已有实测值
                        for i in range(SLOTS):
                            if existing[i] is None and arr[i] is not None:
                                existing[i] = arr[i]
            if last_fc_date:
                notes.append(f"预报尾巴覆盖至 {last_fc_date}（该日期之后为预报数据，非实测）")
        else:
            notes.append(f"预报尾巴请求失败：{forecast_err}")

        result = (per_metric, "；".join(notes) if notes else None)
        # 两个上游全失败（per_metric 全空）时不写缓存：避免瞬时失败被 30 分钟
        # TTL 钉住（审查报告 2.16）；任一成功即缓存（notes 如实随行）
        if archive_payload is not None or forecast_payload is not None:
            _current_cache[key] = (now, result)
        return result


async def _get_extra_year_block(
    client: httpx.AsyncClient, lat_r: float, lon_r: float, year: int
) -> tuple[dict | None, str | None]:
    """用户额外勾选的单个历史年份：单独请求 + 缓存（TTL 同基线，历史数据不变）。"""
    key = f"{lat_r}:{lon_r}:{year}"
    now = time.time()
    hit = _extra_cache.get(key)
    if hit and now - hit[0] < _BASELINE_TTL:
        return hit[1]

    async with _lock_for(f"extra:{key}"):
        hit = _extra_cache.get(key)
        if hit and now - hit[0] < _BASELINE_TTL:
            return hit[1]

        payload, err = await _fetch_json(client, ARCHIVE_URL, {
            "latitude": lat_r, "longitude": lon_r,
            "start_date": f"{year}-01-01", "end_date": f"{year}-12-31",
            "daily": DAILY_VARS, "timezone": "auto",
        })
        if payload is None:
            # 失败结果不写缓存（审查报告 2.16）
            return (None, f"补充年份 {year} 请求失败：{err}")
        per_metric = {mk: _daily_json_to_years(payload, meta["field"]) for mk, meta in METRICS.items()}
        result: tuple[dict | None, str | None] = (per_metric, None)
        _extra_cache[key] = (now, result)
        return result


def default_year_range(current_year: int) -> tuple[int, int]:
    """最近 15 个完整年的起止年份（不含当年）：current_year-15 .. current_year-1。"""
    return current_year - DEFAULT_YEARS_BACK, current_year - 1


async def fetch_point_weather_history(
    lat: float, lon: float, extra_years: list[int] | None = None,
) -> dict:
    """组装 /weather/point-history 的响应体。extra_years 最多 4 个，由调用方（路由层）校验并转 422。"""
    current_year = datetime.now(timezone.utc).year
    default_start, default_end = default_year_range(current_year)
    lat_r, lon_r = round(lat, 1), round(lon, 1)

    dedup_extra = sorted(set(extra_years or []))
    # 已在默认 15 年范围或就是当年的，不必再单独请求
    pending_extra = [y for y in dedup_extra if not (default_start <= y <= default_end) and y != current_year]

    notes: list[str] = []
    async with httpx.AsyncClient(timeout=25, headers={"User-Agent": "GGIP/1.0"}) as client:
        baseline_per_metric, baseline_note = await _get_baseline_block(
            client, lat_r, lon_r, default_start, default_end,
        )
        if baseline_note:
            notes.append(baseline_note)

        current_per_metric, current_note = await _get_current_block(client, lat_r, lon_r, current_year)
        if current_note:
            notes.append(current_note)

        extra_results: dict[int, dict | None] = {}
        for y in pending_extra:
            pm, note = await _get_extra_year_block(client, lat_r, lon_r, y)
            extra_results[y] = pm
            if note:
                notes.append(note)

    metrics_out: dict[str, dict] = {}
    for mk, meta in METRICS.items():
        years_list: list[dict] = []
        for y in range(default_start, default_end + 1):
            arr = (baseline_per_metric or {}).get(mk, {}).get(y) if baseline_per_metric else None
            years_list.append({"year": y, "values": arr if arr is not None else [None] * SLOTS})

        cur_arr = (current_per_metric or {}).get(mk, {}).get(current_year) if current_per_metric else None
        years_list.append({"year": current_year, "values": cur_arr if cur_arr is not None else [None] * SLOTS})

        for y in pending_extra:
            pm = extra_results.get(y)
            arr = (pm or {}).get(mk) if pm else None
            years_list.append({"year": y, "values": arr if arr is not None else [None] * SLOTS})

        years_list.sort(key=lambda d: d["year"])
        metrics_out[mk] = {"unit": meta["unit"], "name_zh": meta["name_zh"], "years": years_list}

    return {
        "lat": lat, "lon": lon,
        "generated_at": _now_iso(),
        # baseline_from/to 必须等于 years 数组里实际拿到数据的范围（default_start..default_end），
        # 不能写死一个气候学惯用的 1991-2020 之类的常量——YearOverlayChart 的基线均值带是按
        # baseFrom/baseTo 过滤 years 数组算出来的，如果这个范围内没有任何年份数据，均值带就是空的。
        # 之前的实现正是这样（写死 1991/2020，但只抓了最近 15 年），已经用真实请求验证过是空带 bug。
        "baseline_from": default_start, "baseline_to": default_end,
        "current_year": current_year,
        "metrics": metrics_out,
        "source_name": "Open-Meteo Archive/Forecast API",
        "source_url": "https://open-meteo.com/",
        "note": "；".join(notes) if notes else None,
    }
