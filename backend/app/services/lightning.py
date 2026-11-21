"""全球闪电（雷击）实时接入与统计。

数据源：Blitzortung.org 社区探测网的公开 WebSocket 推送（map.blitzortung.org 自己用的同一个流）。
每条消息是一次闪电定位：时间(ns)、经纬度、参与定位的探测站列表、最大偏差跨度 mds(ns)。
推送体经过 Blitzortung 自有的 LZW 式字符串压缩，这里按其公开前端实现解码。

重要的诚实约束：
  · 这是 **自本服务开始接收起** 的累计，不是历史库；窗口（最长 3 小时）随接收时间增长。
  · 为避免白白占用带宽（约 13 KB/s），连接**按需**：第一次有人查询才建立，
    连续 IDLE_STOP_SECONDS 无人查询就断开并保留已收到的数据。
  · Blitzortung 是志愿者探测网，覆盖密度不均（欧洲/北美/澳洲稠密，海洋、非洲、南亚偏稀），
    **计数是相对活跃度，不是绝对闪电数**；mds 越小定位越准。云间闪与云地闪不作区分（流里 pol 恒为 0）。
  · 数据按 Blitzortung 条款仅供非商业使用，面板与接口都带署名。
"""

from __future__ import annotations

import asyncio
import json
import logging
import math
import time
from collections import deque
from typing import Any

import websockets

logger = logging.getLogger(__name__)

ATTRIBUTION = "Blitzortung.org（志愿者探测网，实时推送；仅供非商业使用）"
HOSTS = ("ws1", "ws8", "ws3", "ws2")   # ws4–ws7 的证书与主机名不符（2026-11 实测），不使用
ORIGIN = "https://map.blitzortung.org"
RETAIN_SECONDS = 3 * 3600          # 保留窗口
MAX_STRIKES = 400_000              # 内存上限（约 40 MB），暴雨季全球 > 30 次/秒时会先于时间窗口触顶
IDLE_STOP_SECONDS = 15 * 60        # 无人查询多久后断开
STATS_CACHE_SECONDS = 5

# 粗略分区（仅用于「大致落在哪一块」，边界是矩形近似，不是国界）
_REGIONS: tuple[tuple[str, tuple[float, float, float, float]], ...] = (
    # (名称, (lat_min, lat_max, lon_min, lon_max))，先匹配者优先
    ("欧洲", (35, 72, -12, 40)),
    ("非洲", (-36, 37, -20, 52)),
    ("亚洲", (-11, 78, 40, 150)),
    ("大洋洲", (-48, -9, 110, 180)),
    ("北美", (7, 84, -170, -50)),
    ("南美", (-57, 13, -82, -34)),
)


def region_of(lat: float, lon: float) -> str:
    for name, (a, b, c, d) in _REGIONS:
        if a <= lat <= b and c <= lon <= d:
            return name
    return "海洋/其他"


# ── Blitzortung 帧解码 ───────────────────────────────────────────────────────

def decode_frame(data: str) -> str:
    """还原 Blitzortung 推送的 LZW 式压缩字符串（与其网页前端的解码一致）。"""
    if not data:
        return ""
    chars = list(data)
    cur = chars[0]
    prev = cur
    out = [cur]
    code = 256
    table: dict[int, str] = {}
    for ch in chars[1:]:
        k = ord(ch)
        if k < 256:
            entry = ch
        else:
            entry = table[k] if k in table else prev + cur
        out.append(entry)
        cur = entry[0]
        table[code] = prev + cur
        code += 1
        prev = entry
    return "".join(out)


def parse_strike(text: str) -> tuple[int, float, float, int, int] | None:
    """解码后的 JSON → (t_ms, lat, lon, 探测站数, mds_ns)；字段缺失/越界返回 None。"""
    try:
        d = json.loads(text)
        lat = float(d["lat"])
        lon = float(d["lon"])
        t_ms = int(d["time"]) // 1_000_000
    except (ValueError, KeyError, TypeError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or t_ms <= 0:
        return None
    sig = d.get("sig")
    sta = len(sig) if isinstance(sig, list) else 0
    try:
        mds = int(d.get("mds") or 0)
    except (ValueError, TypeError):
        mds = 0
    return t_ms, round(lat, 4), round(lon, 4), sta, mds


# ── 服务 ──────────────────────────────────────────────────────────────────────

class LightningService:
    def __init__(self) -> None:
        self._strikes: deque[tuple[int, float, float, int, int]] = deque(maxlen=MAX_STRIKES)
        self._task: asyncio.Task | None = None
        self._connected = False
        self._host = ""
        self._last_msg = 0.0
        self._last_query = 0.0
        self._started_at = 0.0
        self._error: str | None = None
        self._stats_cache: dict[int, tuple[float, dict]] = {}

    # —— 生命周期 ——
    def touch(self) -> None:
        """每次被查询时调用：记账并确保连接在跑。"""
        self._last_query = time.time()
        if self._task is None or self._task.done():
            try:
                loop = asyncio.get_running_loop()
            except RuntimeError:
                return
            self._started_at = self._started_at or time.time()
            self._task = loop.create_task(self._run())

    async def stop(self) -> None:
        task, self._task = self._task, None
        if task:
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, Exception):  # noqa: BLE001
                pass
        self._connected = False

    # —— 摄入 ——
    def ingest(self, strike: tuple[int, float, float, int, int]) -> None:
        self._strikes.append(strike)
        self._last_msg = time.time()

    def _trim(self, now_ms: int) -> None:
        cutoff = now_ms - RETAIN_SECONDS * 1000
        dq = self._strikes
        while dq and dq[0][0] < cutoff:
            dq.popleft()

    async def _run(self) -> None:
        backoff = 2.0
        i = 0
        while time.time() - self._last_query < IDLE_STOP_SECONDS:
            host = HOSTS[i % len(HOSTS)]
            i += 1
            try:
                async with websockets.connect(
                    f"wss://{host}.blitzortung.org/", origin=ORIGIN,
                    open_timeout=10, ping_interval=None, max_size=2**20,
                ) as ws:
                    await ws.send(json.dumps({"a": 111}))
                    self._connected, self._host, self._error = True, host, None
                    backoff = 2.0
                    last_trim = 0.0
                    while time.time() - self._last_query < IDLE_STOP_SECONDS:
                        try:
                            raw = await asyncio.wait_for(ws.recv(), 30)
                        except asyncio.TimeoutError:
                            break  # 30 秒无任何推送：换一个节点重连
                        if isinstance(raw, bytes):
                            raw = raw.decode("utf-8", "ignore")
                        s = parse_strike(decode_frame(raw))
                        if s:
                            self.ingest(s)
                        now = time.time()
                        if now - last_trim > 30:
                            last_trim = now
                            self._trim(int(now * 1000))
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                self._error = f"{host}: {type(exc).__name__}"
                logger.warning("Blitzortung 连接失败 %s: %s", host, exc)
            finally:
                self._connected = False
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 30.0)

    # —— 查询 ——
    @property
    def status(self) -> dict[str, Any]:
        now = time.time()
        return {
            "connected": self._connected,
            "host": self._host,
            "error": self._error,
            "buffered": len(self._strikes),
            "listening_since": int(self._started_at * 1000) if self._started_at else None,
            "last_message_age_s": round(now - self._last_msg, 1) if self._last_msg else None,
        }

    def strikes(
        self, since_ms: int | None = None, window_minutes: int = 10,
        bbox: tuple[float, float, float, float] | None = None, limit: int = 20000,
    ) -> tuple[list[list], int]:
        """窗口内（或 since 之后）的闪电 [[t_ms, lat, lon, 站数], …]，按时间升序。
        返回 (最新 limit 条, 命中总数)；超出 limit 时丢弃的是最旧的。"""
        now_ms = int(time.time() * 1000)
        t0 = max(since_ms + 1 if since_ms is not None else 0, now_ms - window_minutes * 60_000)
        out: list[list] = []
        total = 0
        for t, lat, lon, sta, _mds in reversed(self._strikes):
            if t < t0:
                break
            if bbox and not (bbox[1] <= lat <= bbox[3] and _lon_in(lon, bbox[0], bbox[2])):
                continue
            total += 1
            if len(out) < limit:
                out.append([t, lat, lon, sta])
        out.reverse()
        return out, total

    def stats(self, window_minutes: int = 60) -> dict[str, Any]:
        window_minutes = max(5, min(window_minutes, RETAIN_SECONDS // 60))
        hit = self._stats_cache.get(window_minutes)
        if hit and time.time() - hit[0] < STATS_CACHE_SECONDS:
            return hit[1]
        res = compute_stats(list(self._strikes), int(time.time() * 1000), window_minutes)
        res["status"] = self.status
        res["attribution"] = ATTRIBUTION
        self._stats_cache[window_minutes] = (time.time(), res)
        return res


def _lon_in(lon: float, west: float, east: float) -> bool:
    if west <= east:
        return west <= lon <= east
    return lon >= west or lon <= east          # 跨 180° 经线


def compute_stats(strikes: list[tuple[int, float, float, int, int]], now_ms: int, window_minutes: int) -> dict[str, Any]:
    """窗口统计（纯函数，便于测试）：分箱时序、速率、分区占比、热点格、定位质量。"""
    t0 = now_ms - window_minutes * 60_000
    inwin = [s for s in strikes if s[0] >= t0]
    n = len(inwin)

    # 分箱：约 60 根柱，箱宽取整分钟
    bin_min = max(1, math.ceil(window_minutes / 60))
    nbins = math.ceil(window_minutes / bin_min)
    series = [0] * nbins
    for t, *_ in inwin:
        idx = min(nbins - 1, int((t - t0) / (bin_min * 60_000)))
        series[idx] += 1

    def count_since(minutes: int) -> int:
        c = now_ms - minutes * 60_000
        return sum(1 for s in inwin if s[0] >= c)

    last1, last5 = count_since(1), count_since(5)
    peak = max(series) if series else 0
    peak_idx = series.index(peak) if peak else None

    regions: dict[str, int] = {}
    cells: dict[tuple[int, int], list] = {}
    recent_cut = now_ms - 10 * 60_000
    stas, mdss = [], []
    for t, lat, lon, sta, mds in inwin:
        regions[region_of(lat, lon)] = regions.get(region_of(lat, lon), 0) + 1
        key = (math.floor(lat), math.floor(lon))
        c = cells.get(key)
        if c is None:
            c = cells[key] = [0, 0, 0.0, 0.0]          # 总数、近10分钟、纬度和、经度和
        c[0] += 1
        c[2] += lat
        c[3] += lon
        if t >= recent_cut:
            c[1] += 1
        if sta:
            stas.append(sta)
        if mds:
            mdss.append(mds)

    hot = sorted(cells.values(), key=lambda c: -c[0])[:10]
    hot_cells = [
        {"lat": round(c[2] / c[0], 2), "lon": round(c[3] / c[0], 2), "count": c[0], "recent": c[1],
         "region": region_of(c[2] / c[0], c[3] / c[0])}
        for c in hot
    ]
    # 活跃格：近 10 分钟内仍有 ≥ 5 次闪电的 1° 格数（粗略的「活跃雷暴区数量」）
    active_cells = sum(1 for c in cells.values() if c[1] >= 5)

    def median(xs: list[int]) -> float | None:
        if not xs:
            return None
        s = sorted(xs)
        return float(s[len(s) // 2])

    return {
        "window_minutes": window_minutes,
        "bin_minutes": bin_min,
        "total": n,
        "series": series,
        "last_1min": last1,
        "last_5min_per_min": round(last5 / 5, 1),
        "avg_per_min": round(n / window_minutes, 1),
        "peak": peak,
        "peak_bin_start_ms": (t0 + peak_idx * bin_min * 60_000) if peak_idx is not None else None,
        "regions": [{"name": k, "count": v} for k, v in sorted(regions.items(), key=lambda kv: -kv[1])],
        "hot_cells": hot_cells,
        "active_cells": active_cells,
        "median_stations": median(stas),
        "median_mds_ns": median(mdss),
        "t_start_ms": t0,
        "t_end_ms": now_ms,
    }


def _hav_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p = math.pi / 180
    a = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2
    return 12742 * math.asin(min(1.0, math.sqrt(a)))


# 机场雷击影响分级（粗略的运行提示，不是官方停场判据）：
#   ≤ 8 km 且仍在发生 → 「机场上空」；≤ 25 km → 「临近」；其余在半径内 → 「周边」
def impact_level(nearest_km: float) -> str:
    if nearest_km <= 8:
        return "overhead"
    if nearest_km <= 25:
        return "near"
    return "vicinity"


def airport_impacts(airports: list[dict], strikes: list, radius_km: float, now_ms: int) -> list[dict]:
    """逐机场统计半径内的闪电（1° 网格索引，避免 机场×闪电 的全量两两比较）。
    airports: [{ident, name, lat, lon, ...}]；strikes: [[t_ms, lat, lon, sta], …]。只返回有闪电的机场，按最近距离升序。"""
    grid: dict[tuple[int, int], list] = {}
    for st in strikes:
        grid.setdefault((math.floor(st[1]), math.floor(st[2])), []).append(st)
    out = []
    for ap in airports:
        la, lo = ap["lat"], ap["lon"]
        reach_lat = radius_km / 111.0
        reach_lon = radius_km / max(5.0, 111.0 * math.cos(math.radians(la)))
        cnt, nearest, last_t = 0, None, None
        for gi in range(math.floor(la - reach_lat), math.floor(la + reach_lat) + 1):
            lo_lo, lo_hi = math.floor(lo - reach_lon), math.floor(lo + reach_lon)
            for gj in range(lo_lo, lo_hi + 1):
                gj = (gj + 180) % 360 - 180             # 跨日界线回绕
                for t, slat, slon, _ in grid.get((gi, gj), ()):
                    d = _hav_km(la, lo, slat, slon)
                    if d <= radius_km:
                        cnt += 1
                        nearest = d if nearest is None or d < nearest else nearest
                        last_t = t if last_t is None or t > last_t else last_t
        if cnt:
            out.append({**ap, "count": cnt, "nearest_km": round(nearest, 1),
                        "last_age_s": max(0, round((now_ms - last_t) / 1000)), "level": impact_level(nearest)})
    out.sort(key=lambda r: (r["nearest_km"], -r["count"]))
    return out


lightning_service = LightningService()
