"""全球航班通行量：OpenSky 全量状态向量（匿名 4 积分/次，每日 400 积分）汇总成统计。

数据口径必须说明：这是 OpenSky 社区接收机网络**当前能收到**的 ADS-B 目标数，不是全球真实航班数——
海洋、中国大部、非洲和中亚的接收覆盖稀疏，数字明显偏低；也不含关闭应答机的军机。结果缓存 10 分钟
（匿名额度所限），上游失败时沿用旧快照并标 stale。内存里保留最近 24 小时的采样点画趋势（重启即清空）。
"""

from __future__ import annotations

import time
from collections import Counter

from app.core.bounded_cache import BoundedLockPool
from app.services.opensky import AircraftState, OpenSkyClient

TTL_S = 600
HISTORY_MAX = 144
ATTRIBUTION = ("OpenSky Network 社区接收机网络的实时 ADS-B；覆盖不均（海洋/中国大部/非洲/中亚偏稀疏），"
               "是\"当前能收到的目标数\"，不是全球真实航班总数，不含关闭应答机的军机。")

_ALT_BANDS = [("< 3,000 m", 0, 3000), ("3,000–8,000 m", 3000, 8000), ("8,000–12,000 m", 8000, 12000), ("> 12,000 m", 12000, 1e9)]


def region_of(lon: float, lat: float) -> str:
    """粗略分区（矩形近似，仅用于量级对比，边界处会有误归类）。"""
    if lat >= 36 and -25 <= lon <= 40:
        return "欧洲"
    if 12 <= lat < 42 and 34 <= lon <= 63:
        return "中东"
    if -36 <= lat < 36 and -20 <= lon < 52:
        return "非洲"
    if lat >= 15 and -170 <= lon <= -50:
        return "北美"
    if -60 <= lat < 15 and -120 <= lon <= -30:
        return "南美及中美"
    if lat >= 50 and 40 < lon <= 180 or (36 <= lat < 50 and 40 < lon < 90):
        return "俄罗斯及中亚"
    if 5 <= lat < 36 and 63 <= lon < 93:
        return "南亚"
    if 20 <= lat < 50 and 93 <= lon <= 150:
        return "东亚"
    if -11 <= lat < 20 and 92 <= lon <= 141:
        return "东南亚"
    if -50 <= lat < -11 and 110 <= lon <= 180:
        return "大洋洲"
    return "其他 / 海洋"


def summarize(states: list[AircraftState]) -> dict:
    airborne = [s for s in states if not s.on_ground]
    ground = [s for s in states if s.on_ground]
    positioned = [s for s in airborne if s.longitude is not None and s.latitude is not None]
    countries = Counter((s.origin_country or "未知") for s in states)
    regions = Counter(region_of(s.longitude, s.latitude) for s in positioned)
    bands = [{"label": lab, "count": sum(1 for s in airborne if s.altitude is not None and lo <= s.altitude < hi)}
             for lab, lo, hi in _ALT_BANDS]
    speeds = [s.velocity for s in airborne if s.velocity is not None]
    return {
        "total": len(states), "airborne": len(airborne), "on_ground": len(ground),
        "unpositioned": sum(1 for s in states if s.longitude is None or s.latitude is None),
        "by_country": [{"name": n, "count": c} for n, c in countries.most_common(10)],
        "by_region": [{"name": n, "count": c} for n, c in regions.most_common()],
        "by_altitude": bands,
        "avg_speed_kmh": round(sum(speeds) / len(speeds) * 3.6) if speeds else None,
    }


_client = OpenSkyClient()


async def _fetch_states() -> list[AircraftState]:
    return await _client.get_all_states()


_cache: dict = {"ts": 0.0, "data": None}
_history: list[dict] = []
# 缓存到期瞬间的并发请求共用一次上游拉取（per-key 锁 + 双检，weather.py 同款；
# OpenSky 匿名额度极紧，不能每个并发请求各烧一次——审查报告 2.18）
_locks = BoundedLockPool(8)


def _reset() -> None:
    _cache.update(ts=0.0, data=None)
    _history.clear()


def _expire() -> None:
    _cache["ts"] = 0.0


async def snapshot() -> dict:
    lock = _locks.get("snapshot")
    async with lock:
        now = time.time()
        if _cache["data"] is not None and now - _cache["ts"] < TTL_S:
            return {**_cache["data"], "stale": False, "history": list(_history)}
        try:
            states = await _fetch_states()
            if not states:
                raise RuntimeError("OpenSky 返回空（限流或不可用）")
        except Exception:
            if _cache["data"] is not None:
                return {**_cache["data"], "stale": True, "history": list(_history)}
            raise
        data = {**summarize(states), "updated": int(now), "attribution": ATTRIBUTION}
        _cache.update(ts=now, data=data)
        _history.append({"t": int(now), "airborne": data["airborne"], "total": data["total"]})
        del _history[:-HISTORY_MAX]
        return {**data, "stale": False, "history": list(_history)}
