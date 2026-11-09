"""航天面板「天文」子专题后端。

目前两块：

1. **全球地面天文科研台址的光污染批量统计**（`/astro/light-pollution/sites`）：
   不引入任何新数据源，只把两样既有能力拼起来——
   a. `/weather/light-pollution` 的单点采样口径（NASA GIBS / VIIRS Black Marble
      2016 年度合成 z8 瓦片，5×5 像素亮度中位数 → 5 档等级），它自带 30 天缓存；
   b. `app/api/v1/osint_data.py` 的 `RADIO` / `OBSERVATORY` 半静态台址预设表
      （与地图「射电望远镜 / 天文台」图层、航天面板「科研」分区同源）。
   原先光污染只有「当前视野中心一个点」的数值，没有横向比较与分布统计。端点
   并发采样全部 33 个地面台址，产出可排序、可分级、可导出的统计表；单点失败
   独立标记 `available=false`，绝不补 0、不中断其余台址。批量结果另缓存 6 小时。

2. **行星视位置**（`/astro/planets`）：本地 JPL DE440 星历 + skyfield 离线
   计算（`services/ephemeris.py`），零网络、免密钥；星历文件缺失时优雅 503。
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Query

from app.api.v1 import osint_data
from app.api.v1.weather import light_pollution

# 由 space.py 的 /space router 挂载 → 实际路径 /api/v1/space/astro/...
router = APIRouter(prefix="/astro", tags=["space-astro"])

# GIBS 免密钥公共服务：每批 6 个并发、批间串行，避免一次打满上游。
# 不用模块级 asyncio.Semaphore —— 它会绑定首次请求的事件循环，在 TestClient /
# 多 worker 场景下跨 loop 复用会报错。
_BATCH_SIZE = 6
_CACHE_TTL_S = 6 * 3600
_CACHE: dict[str, tuple[float, dict]] = {}

_SOURCE = "NASA GIBS / VIIRS Black Marble 2016（经 /weather/light-pollution 单点采样口径）"
_NOTE = (
    "亮度为 Black Marble 2016 年度合成的 8-bit 调色灰度值（z8 瓦片 5×5 像素中位数），"
    "不是 nW/cm²/sr 辐射值、不是现场实测、不代表实时灯光；Bortle 为区间估算。"
    "台址坐标取自半静态图层预设表，为近似位置；不可用台址如实标记，不以零填充。"
)


def _site_rows() -> list[dict[str, Any]]:
    """把后端预设表归一成台址行（与前端 RESEARCH_FACILITIES 同源、同口径）。"""
    rows: list[dict[str, Any]] = []
    for name, props, (lon, lat) in osint_data.RADIO:
        rows.append({
            "id": f"radio-{len(rows)}", "name": name, "kind": "射电/深空网",
            "country": props.get("country"), "alt": None, "detail": props.get("type"),
            "lat": lat, "lon": lon,
        })
    for name, props, (lon, lat) in osint_data.OBSERVATORY:
        rows.append({
            "id": f"optical-{len(rows)}", "name": name, "kind": "光学天文台",
            "country": props.get("country"), "alt": props.get("alt"), "detail": None,
            "lat": lat, "lon": lon,
        })
    return rows


_SITES = _site_rows()


def _failed(site: dict[str, Any], reason: str) -> dict[str, Any]:
    return {
        **site, "available": False, "luminance": None,
        "class": None, "bortle": None, "note": reason,
    }


async def _sample(site: dict[str, Any]) -> dict[str, Any]:
    try:
        lp = await light_pollution(lat=site["lat"], lon=site["lon"])
    except Exception as exc:  # noqa: BLE001 - 单台址失败不影响整表
        return _failed(site, f"采样失败（{type(exc).__name__}）")
    return {
        **site,
        "available": bool(lp.get("available")),
        "luminance": lp.get("luminance"),
        "class": lp.get("class"),
        "bortle": lp.get("bortle"),
        "note": lp.get("note"),
    }


def _summary(rows: list[dict[str, Any]]) -> dict[str, Any]:
    avail = [r for r in rows if r["available"] and r["luminance"] is not None]
    by_class: dict[str, int] = {}
    for r in avail:
        label = r["class"] or "未分级"
        by_class[label] = by_class.get(label, 0) + 1
    lums = [r["luminance"] for r in avail]
    darkest = min(avail, key=lambda r: r["luminance"]) if avail else None
    brightest = max(avail, key=lambda r: r["luminance"]) if avail else None
    return {
        "total": len(rows),
        "available": len(avail),
        "unavailable": len(rows) - len(avail),
        "by_class": by_class,
        "pristine_count": by_class.get("原始暗夜", 0),
        "mean_luminance": round(sum(lums) / len(lums), 1) if lums else None,
        "darkest": {"name": darkest["name"], "luminance": darkest["luminance"]} if darkest else None,
        "brightest": {"name": brightest["name"], "luminance": brightest["luminance"]} if brightest else None,
    }


@router.get("/light-pollution/sites")
async def observatory_light_pollution(
    kind: str = Query("all", pattern="^(all|optical|radio)$"),
):
    """全球地面天文台 / 射电与深空网台址光污染统计（33 点，暗→亮排序）。"""
    now = time.time()
    hit = _CACHE.get(kind)
    if hit and now - hit[0] < _CACHE_TTL_S:
        return {**hit[1], "cached": True}

    if kind == "optical":
        selected = [s for s in _SITES if s["kind"] == "光学天文台"]
    elif kind == "radio":
        selected = [s for s in _SITES if s["kind"] == "射电/深空网"]
    else:
        selected = list(_SITES)

    results: list[Any] = []
    for i in range(0, len(selected), _BATCH_SIZE):
        batch = selected[i:i + _BATCH_SIZE]
        results.extend(await asyncio.gather(
            *(_sample(s) for s in batch), return_exceptions=True,
        ))
    rows: list[dict[str, Any]] = []
    for site, res in zip(selected, results):
        if isinstance(res, BaseException):
            rows.append(_failed(site, f"采样失败（{type(res).__name__}）"))
        else:
            rows.append(res)
    # 暗夜台址在前；不可用项沉底（不参与均值/排名）
    rows.sort(key=lambda r: (not r["available"], r["luminance"] if r["luminance"] is not None else 999))

    out = {
        "kind": kind,
        "sites": rows,
        "summary": _summary(rows),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": _SOURCE,
        "note": _NOTE,
        "cached": False,
    }
    _CACHE[kind] = (now, out)
    return out


@router.get("/planets")
async def planet_positions(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
):
    """观测者视角的行星视位置（本地 DE440 星历，离线零网络）。

    星历文件缺失 / skyfield 未安装时 503，前端分区降级为提示。
    计算为纯本地 ~30ms，不做缓存。
    """
    from app.services.ephemeris import compute_planets

    return compute_planets(lat, lon)
