"""台湾周边解放军活动（数据取自 Median Monitor 公开的静态文件）。

上游：https://medianmonitor.com/ 把台湾国防部(MND)每日通报的示意图自动配准/矢量化后公开了
  · adiz.geojson  每日活动区域多边形 + 气球轨迹（2024-09 起）
  · days.json     每日架次/越线/舰艇数
  · sample/reference.geojson  防空识别区、海峡中线等参考线
许可：源数据为 MND《政府资料开放授权条款 第1版》(OGDL v1.0，与 CC BY 4.0 兼容)，署名是授权前提；
几何是 Median Monitor 自动处理的**衍生作品**，MND 不背书；示意图不是实测航迹（约 ±60 km），
且可能有识别错误。本模块只做取数/缓存/筛选，署名与免责声明随响应一并下发，前端必须展示。
"""

from __future__ import annotations

import datetime as dt
import time
from typing import Any

import httpx

BASE = "https://medianmonitor.com/"
URL_ACTIVITY = BASE + "adiz.geojson"
URL_DAYS = BASE + "days.json"
URL_REFERENCE = BASE + "sample/reference.geojson"

TTL_S = 6 * 3600                    # MND 每日一更，6 小时足够
MAX_SPAN_DAYS = 366

ATTRIBUTION = (
    "Ministry of National Defense, R.O.C. (中華民國國防部), Air Force Command Headquarters — "
    "PLA activities in the waters and airspace around Taiwan, daily reports and schematic diagrams, "
    "air.mnd.gov.tw. Open Government Data License v1.0 (https://data.gov.tw/license)."
)
DERIVATIVE_NOTE = (
    "图形为 Median Monitor 由国防部示意图自动配准、矢量化得到的衍生作品，不是国防部原始数据，国防部不背书；"
    "示意图并非实测航迹（位置不确定度约 60 km），自动识别可能有误，请以国防部通报原文为准。"
)

_FIGURES = ("aircraft_sorties", "adiz_violation_sorties", "median_line_crossings", "plan_vessels", "official_ships")
_KEEP = ("date", "activity_date", "geometry_source", "area_km2", "centroid_lon", "centroid_lat",
         "aircraft_sorties", "adiz_violation_sorties", "median_line_crossings", "adiz_sectors",
         "plan_vessels", "official_ships", "source_page")


def parse_date(s: Any) -> dt.date:
    if not isinstance(s, str) or len(s) != 10:
        raise ValueError("日期需为 YYYY-MM-DD")
    return dt.date.fromisoformat(s)


def select_activity(fc: dict, start: dt.date, end: dt.date) -> dict:
    """按活动日(activity_date，含端点)筛选，并裁掉前端用不到的字段。"""
    feats = []
    for f in fc.get("features", []):
        p = f.get("properties") or {}
        try:
            d = dt.date.fromisoformat(p.get("activity_date", ""))
        except ValueError:
            continue
        if not (start <= d <= end):
            continue
        slim = {k: p.get(k) for k in _KEEP}
        slim["kind"] = "balloon" if p.get("geometry_source") == "balloon_track" else "activity"
        feats.append({"type": "Feature", "geometry": f.get("geometry"), "properties": slim})
    return {"type": "FeatureCollection", "features": feats}


def days_list(days_json: dict) -> list[dict]:
    rows = []
    for r in days_json.get("days", []):
        if not isinstance(r, dict):
            continue
        # 日期缺失/非法的行无法参与任何日期口径（排序/区间合计都会炸），跳过
        # （审查报告 2.14：days_list 用 r.get 构造，键恒在、值可为 None）
        try:
            parse_date(r.get("date"))
        except ValueError:
            continue
        rows.append({k: r.get(k) for k in ("date", "publication_date", *_FIGURES, "adiz_sectors", "has_diagram")})
    rows.sort(key=lambda r: r["date"])
    return rows


def range_totals(rows: list[dict], start: dt.date, end: dt.date) -> dict:
    """区间合计。通报没给出数字的天算"缺失"而不是 0（missing 里逐项计数），前端据此提示合计可能偏低。"""
    sel = [r for r in rows if start <= dt.date.fromisoformat(r["date"]) <= end]
    out: dict[str, Any] = {"days": len(sel), "missing": {}}
    for k in _FIGURES:
        vals = [r.get(k) for r in sel]
        out[k] = sum(v for v in vals if v is not None)
        out["missing"][k] = sum(1 for v in vals if v is None)
    out["days_with_median_crossing"] = sum(1 for r in sel if (r.get("median_line_crossings") or 0) > 0)
    return out


# ── 取数 + 缓存（过期后上游失败则回退旧数据并标 stale） ─────────────────────────────

_cache: dict[str, tuple[float, Any]] = {}


def _reset_cache() -> None:
    _cache.clear()


def _expire_cache() -> None:
    for k, (_, v) in list(_cache.items()):
        _cache[k] = (0.0, v)


async def _http_get_json(url: str) -> Any:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as c:
        r = await c.get(url, headers={"User-Agent": "GGIP/1.0"})
        r.raise_for_status()
        return r.json()


async def get_dataset(url: str) -> tuple[Any, bool]:
    """返回 (数据, 是否为过期旧数据)。冷启动且上游失败时抛出原异常。"""
    now = time.time()
    hit = _cache.get(url)
    if hit and now - hit[0] < TTL_S:
        return hit[1], False
    try:
        data = await _http_get_json(url)
    except Exception:
        if hit:
            return hit[1], True
        raise
    _cache[url] = (now, data)
    return data, False
