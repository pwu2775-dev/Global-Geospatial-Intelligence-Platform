"""实时宏观态势聚合：跨领域「当前计数」的秒级/分钟级数字脉冲。

本服务只取**计数**（不是完整 GeoJSON），并把多个源聚合成一次响应，供「实时」子页
的数字跳动卡与滚动曲线使用。与 osint.py 的完整图层端点不同：这里每个源**独立实现
计数 + 独立缓存 + 独立超时降级**，单源失败只把该计数标 `failed`，不拖垮整页。

诚实口径（命门，必须原样返回给前端）：

- **观测 ≠ 全量**：全球航班/船舶数来自「全球 ADS-B/AIS 站网这一刻接收到的目标数」，
  不是地球上此刻真实存在的总数；受站网覆盖、地面/海上盲区、接收机软硬件影响。
- **计数 ≠ 强度/风险**：火点数 ≠ 火灾严重度，断网国家数 ≠ 整体互联网健康，
  地震次数 ≠ 灾害损失；数量是来源返回记录数。
- **范围一致性**：全球快照用「全球站网观测」；给定 bbox 时前端按经纬度二次过滤，
  不把不同范围的数混进同一条曲线。
- **失败/未配置不写 0**：失败标 failed、未配置标 unconfigured，绝不伪装成 0。

秒级源：
- 航班：OpenSky `GET /states/all`（匿名限流约 10s/次；本服务 20s 缓存 + 请求间隔节流）。
  返回 states 向量，`len(states)` = 全球在线航班数；第 8 位 on_ground 区分空中/地面。
- 船舶：`app.services.aisstream.ais_service.stats()`（内存，零上游请求）。

分钟级源（各自独立 HTTP + 缓存）：
- 地震 24h M4.5+：USGS `summary/4.5_day.geojson` → features 数。
- 活跃气旋：Active Hurricanes ArcGIS FeatureServer 计数（含 GDACS 兜底见 grep 结论）。
- 活动火点：NASA FIRMS（需 key，未配置标 unconfigured）。
- 断网国家数：IODA (Georgia Tech) 24h 中断事件数。
- 开放灾害事件：NASA EONET open 事件数。
"""

from __future__ import annotations

import asyncio
import time

import httpx

from app.services.aisstream import ais_service
from app.services.key_store import key_store

_UA = {"User-Agent": "GGIP/1.0"}

_OPEN_SKY = "https://opensky-network.org/api/states/all"
_USGS_45 = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson"
_EONET_OPEN = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=500"
_IODA = "https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events"

# OpenSky 匿名限流约 10s/次，缓存 20s + 请求间隔节流双保险
_OPENSKY_TTL = 20.0
_OPENSKY_MIN_INTERVAL = 10.0
_opensky_last = 0.0
_cache: dict[str, tuple[float, object]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    global _opensky_last
    _cache.clear()
    _opensky_last = 0.0


def _cached(key: str, ttl: float):
    """返回缓存值或 None。"""
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    return None


def _put(key: str, value: object) -> None:
    _cache[key] = (time.time(), value)


def _status_of(value: object, configured: bool = True) -> str:
    if value is None:
        return "unconfigured" if not configured else "failed"
    return "ok"


async def _fetch_json(client: httpx.AsyncClient, url: str, timeout: float = 20.0) -> dict:
    r = await client.get(url, headers=_UA, timeout=timeout)
    r.raise_for_status()
    return r.json()


async def _flight_states() -> dict:
    """拉全球 OpenSky states 并缓存（20s），bbox 过滤在内存态做，避免频繁打上游触发限流。"""
    global _opensky_last
    now = time.time()
    cached = _cached("flight_raw", _OPENSKY_TTL)
    if cached is not None:
        return cached  # type: ignore[return-value]
    if now - _opensky_last < _OPENSKY_MIN_INTERVAL:
        if cached is not None:
            return cached  # type: ignore[return-value]
        return {"status": "failed", "value": None,
                "note": "OpenSky 匿名限流（约 10s/次），请稍后刷新"}
    _opensky_last = now
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            j = await _fetch_json(client, _OPEN_SKY)
        states = j.get("states")
        if not isinstance(states, list):
            out = {"status": "failed", "value": None, "note": "OpenSky 返回无 states（可能限流）"}
        else:
            out = {"status": "ok", "states": states, "observed_at": j.get("time")}
    except (httpx.HTTPError, ValueError) as exc:
        out = {"status": "failed", "value": None, "note": f"OpenSky 不可达：{exc!r}"[:120]}
    _cache["flight_raw"] = (time.time(), out)
    return out


def _in_bbox(lon: object, lat: object, bbox: tuple[float, float, float, float]) -> bool:
    try:
        lo, la = float(lon), float(lat)
    except (TypeError, ValueError):
        return False
    return bbox[0] <= lo <= bbox[2] and bbox[1] <= la <= bbox[3]


async def _flight_count(bbox: tuple[float, float, float, float] | None = None) -> dict:
    """在线航班计数：全球 = 全部 states；给定 bbox 就地过滤（states[i][5]=lon, [6]=lat）。"""
    raw = await _flight_states()
    if raw.get("status") != "ok":
        return {"status": raw.get("status"), "value": None, "note": raw.get("note")}
    states = raw["states"]
    if bbox is not None:
        kept = [s for s in states
                if isinstance(s, list) and len(s) > 6 and _in_bbox(s[5], s[6], bbox)]
    else:
        kept = states
    airborne = sum(1 for s in kept if isinstance(s, list) and len(s) > 8 and s[8] is False)
    return {
        "status": "ok",
        "value": len(kept),
        "airborne": airborne,
        "on_ground": len(kept) - airborne,
        "observed_at": raw.get("observed_at"),
    }


def _ship_count(bbox: tuple[float, float, float, float] | None = None) -> dict:
    """在线船舶计数：全球 = stats()；给定 bbox 用 get_ships_in_bbox 计数。"""
    if not key_store.is_configured("aisstream"):
        return {"status": "unconfigured", "value": None,
                "note": "未配置 AISStream key；船舶实时推送未启用"}
    if bbox is not None:
        ships, matched = ais_service.get_ships_in_bbox(*bbox, limit=8000)
        return {"status": "ok" if ais_service.connected else "failed",
                "value": matched, "observed_at": int(time.time())}
    stats = ais_service.stats()
    if not stats.get("connected"):
        return {"status": "failed", "value": None, "note": "AISStream 未连接"}
    return {
        "status": "ok",
        "value": stats.get("total"),
        "by_type": stats.get("by_type") or {},
        "observed_at": int(stats.get("updated_at", 0) or 0),
    }


async def _quake_count() -> dict:
    cached = _cached("quake", 300)
    if cached is not None:
        return cached  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            j = await _fetch_json(client, _USGS_45)
        n = len(j.get("features") or [])
        out = {"status": "ok", "value": n}
    except (httpx.HTTPError, ValueError) as exc:
        out = {"status": "failed", "value": None, "note": f"USGS 不可达：{exc!r}"[:120]}
    _put("quake", out)
    return out


async def _cyclone_count() -> dict:
    """活跃热带气旋（风暴数）：拉 ArcGIS Active Hurricanes 观测点层，按 STORMNAME 去重。"""
    cached = _cached("cyclone", 300)
    if cached is not None:
        return cached  # type: ignore[return-value]
    try:
        from app.services import hurricanes
        url = hurricanes.query_url(1)  # layer 1 = 观测点
        async with httpx.AsyncClient(timeout=25) as client:
            j = await _fetch_json(client, url)
        names: set[str] = set()
        for f in j.get("features") or []:
            name = (f.get("properties") or {}).get("STORMNAME")
            if name and str(name).strip():
                names.add(str(name).strip())
        out = {"status": "ok", "value": len(names)}
    except (httpx.HTTPError, ValueError) as exc:
        out = {"status": "failed", "value": None, "note": f"气旋源不可达：{exc!r}"[:120]}
    _put("cyclone", out)
    return out


async def _firms_count() -> dict:
    if not key_store.is_configured("firms"):
        return {"status": "unconfigured", "value": None, "note": "未配置 FIRMS_MAP_KEY"}
    cached = _cached("firms", 300)
    if cached is not None:
        return cached  # type: ignore[return-value]
    from app.services.key_store import request_with_rotation
    map_key = key_store.active_value("firms", "map_key")
    url = (f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{map_key}"
           "/VIIRS_SNPP_NRT/-180,-60,180,75/1")

    async def _call(k: str) -> httpx.Response:
        u = url.replace(map_key, k, 1)
        async with httpx.AsyncClient(timeout=30, headers=_UA) as client:
            return await client.get(u)

    try:
        r = await request_with_rotation("firms", _call, field="map_key")
        if r is None:
            out = {"status": "unconfigured", "value": None, "note": "未配置 FIRMS_MAP_KEY"}
        elif r.status_code != 200:
            out = {"status": "failed", "value": None, "note": f"FIRMS 返回 {r.status_code}"}
        else:
            lines = [ln for ln in r.text.strip().splitlines() if ln.strip()]
            out = {"status": "ok", "value": max(0, len(lines) - 1)}  # 首行表头
    except httpx.HTTPError as exc:
        out = {"status": "failed", "value": None, "note": f"FIRMS 不可达：{exc!r}"[:120]}
    _put("firms", out)
    return out


async def _eonet_count() -> dict:
    cached = _cached("eonet", 600)
    if cached is not None:
        return cached  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            j = await _fetch_json(client, _EONET_OPEN)
        out = {"status": "ok", "value": len(j.get("events") or [])}
    except (httpx.HTTPError, ValueError) as exc:
        out = {"status": "failed", "value": None, "note": f"EONET 不可达：{exc!r}"[:120]}
    _put("eonet", out)
    return out


async def _outage_count() -> dict:
    cached = _cached("outage", 300)
    if cached is not None:
        return cached  # type: ignore[return-value]
    ts = int(time.time())
    url = f"{_IODA}?from={ts - 86400}&until={ts}&entityType=country&limit=200"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            j = await _fetch_json(client, url)
        out = {"status": "ok", "value": len(j.get("data") or [])}
    except (httpx.HTTPError, ValueError) as exc:
        out = {"status": "failed", "value": None, "note": f"IODA 不可达：{exc!r}"[:120]}
    _put("outage", out)
    return out


# ── 日级以内指标（金融市场 / 能源 / 网络，复用现成服务或独立轻量取数） ──────────
# 与上方秒级/分钟级分开：这些是「日级以内」的最新值 + 日变化，不是流式跳动。
# 每个返回 {id, label, unit, value, change_pct, date, source, status, mini_history}。

_TREASURY = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service"
_EIA = "https://api.eia.gov/v2"
_EIA_SERIES = [
    ("petroleum/pri/spt", "RWTC", "WTI 原油现货", "美元/桶"),
    ("petroleum/pri/spt", "RBRTE", "Brent 原油现货", "美元/桶"),
]


def _pct(cur: float | None, prev: float | None) -> float | None:
    if cur is None or prev in (None, 0):
        return None
    return round((cur - prev) / prev * 100, 2)


def _daily(metric_id: str, label: str, unit: str, source: str,
           value: float | None, prev: float | None, date: str | None,
           history: list | None = None) -> dict:
    status = "ok" if value is not None else "failed"
    return {
        "id": metric_id, "label": label, "unit": unit, "source": source,
        "label_id": f"live.daily.{metric_id}.label",
        "unit_id": f"live.daily.{metric_id}.unit",
        "source_id": f"live.daily.{metric_id}.source" + (".monthly" if "月频" in source else ""),
        "value": value, "change_pct": _pct(value, prev), "date": date,
        "status": status, "mini_history": history or [],
    }


async def _daily_nasdaq() -> dict:
    from app.services import nasdaq
    try:
        d = await nasdaq.snapshot()
    except (httpx.HTTPError, ValueError):
        return _daily("nasdaq", "纳斯达克综合指数", "点", "Nasdaq / FRED",
                      None, None, None)
    # 最近 30 天迷你历史（history 列表按日期升序，取末 30 个有效值）
    hist = [{"date": r["date"], "value": r["value"]} for r in d.get("history", [])[-30:]]
    change = d.get("change")
    prev = (d.get("value") - change) if change is not None else None
    return _daily("nasdaq", "纳斯达克综合指数", "点", "Nasdaq / FRED",
                  d.get("value"), prev, d.get("date"), hist)


async def _daily_treasury() -> dict:
    """美国国债平均利率（Total Marketable，FiscalData 月频，免密钥）。

    注：该表按证券类别给平均利率，最新约滞后一个月（月频），非日频；不按期限给 10Y。
    """
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.get(f"{_TREASURY}/v2/accounting/od/avg_interest_rates",
                                 params={"sort": "-record_date", "page[size]": 100},
                                 headers=_UA)
            r.raise_for_status()
            rows = (r.json() or {}).get("data") or []
            ten = None
            for row in rows:
                if row.get("security_desc") == "Total Marketable":
                    try:
                        ten = {"rate": float(row.get("avg_interest_rate_amt")),
                               "date": row.get("record_date")}
                    except (TypeError, ValueError):
                        pass
                    break
    except (httpx.HTTPError, ValueError, TypeError):
        return _daily("us_mkt_rate", "美国国债平均利率", "%", "U.S. Treasury FiscalData",
                      None, None, None)
    return _daily("us_mkt_rate", "美国国债平均利率", "%", "U.S. Treasury FiscalData（月频）",
                  ten["rate"] if ten else None, None, ten["date"] if ten else None)


async def _daily_debt() -> dict:
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.get(f"{_TREASURY}/v2/accounting/od/debt_to_penny",
                                 params={"sort": "-record_date", "page[size]": 2},
                                 headers=_UA)
            r.raise_for_status()
            rows = (r.json() or {}).get("data") or []
            # 上游行缺键时 rows[0][...] 是 KeyError，不在 (httpx, ValueError, TypeError)
            # 里——改 .get，缺值经 float(None) 走 TypeError 降级（审查报告 2.24）
            cur = float(rows[0].get("tot_pub_debt_out_amt")) if rows else None
            prev = float(rows[1].get("tot_pub_debt_out_amt")) if len(rows) > 1 else None
            date = rows[0].get("record_date") if rows else None
    except (httpx.HTTPError, ValueError, TypeError):
        return _daily("usdebt", "美国联邦债务", "美元", "U.S. Treasury FiscalData",
                      None, None, None)
    return _daily("usdebt", "美国联邦债务", "美元", "U.S. Treasury FiscalData", cur, prev, date)


async def _daily_oil() -> list[dict]:
    if not key_store.is_configured("eia"):
        return [
            _daily("wti", "WTI 原油现货", "美元/桶", "EIA", None, None, None),
            _daily("brent", "Brent 原油现货", "美元/桶", "EIA", None, None, None),
        ]
    out = []
    key = key_store.active_value("eia")
    for route, sid, name, unit in _EIA_SERIES:
        try:
            async with httpx.AsyncClient(timeout=25) as client:
                r = await client.get(f"{_EIA}/{route}/data/", params={
                    "api_key": key, "frequency": "daily", "data[0]": "value",
                    "facets[series][]": sid, "sort[0][column]": "period",
                    "sort[0][direction]": "desc", "length": 8,
                }, headers=_UA)
                r.raise_for_status()
                data = ((r.json() or {}).get("response") or {}).get("data") or []
            vals = [(float(x["value"]), x.get("period")) for x in data
                    if x.get("value") is not None][:8]
            vals.reverse()  # 升序，供迷你历史
            latest = vals[-1] if vals else None
            out.append(_daily(sid.lower(), name, unit, "EIA",
                              latest[0] if latest else None,
                              vals[-2][0] if len(vals) > 1 else None,
                              latest[1] if latest else None,
                              [{"date": d, "value": v} for v, d in vals]))
        except (httpx.HTTPError, ValueError, TypeError):
            out.append(_daily(sid.lower(), name, unit, "EIA", None, None, None))
    return out


async def _daily_kev() -> dict:
    from app.api.v1 import recon
    try:
        data = await recon.recon_threat_kev(days=30, limit=1)
        summary = data.get("summary") or {}
        total = summary.get("total")
    except Exception:  # noqa: BLE001
        total = None
    return _daily("kev", "已知被利用漏洞（KEV）", "个", "CISA KEV",
                  total, None, None)


async def _daily_metrics() -> list[dict]:
    # gather 加 return_exceptions：任一日级源抛出未捕获异常（如 nasdaq 解析到的
    # TypeError/csv.Error）只让该源降级，不打穿整个 /macro/live（审查报告 2.24）
    results = await asyncio.gather(
        _daily_nasdaq(), _daily_treasury(), _daily_debt(), _daily_kev(),
        return_exceptions=True,
    )
    fallbacks = (
        _daily("nasdaq", "纳斯达克综合指数", "点", "Nasdaq / FRED", None, None, None),
        _daily("us_mkt_rate", "美国国债平均利率", "%", "U.S. Treasury FiscalData", None, None, None),
        _daily("usdebt", "美国联邦债务", "美元", "U.S. Treasury FiscalData", None, None, None),
        _daily("kev", "已知被利用漏洞（KEV）", "个", "CISA KEV", None, None, None),
    )
    mapped = [fb if isinstance(r, BaseException) else r
              for r, fb in zip(results, fallbacks, strict=True)]
    oil = await _daily_oil()
    return [*mapped, *oil]


async def snapshot(bbox: tuple[float, float, float, float] | None = None) -> dict:
    """聚合全部计数（gather 并发，各源超时/失败独立降级）。

    bbox 为 (min_lon, min_lat, max_lon, max_lat) 时，航班/船舶按范围过滤计数；
    分钟级源（地震/气旋/火点/断网/灾害）仍是全球计数（标 method 注明）。
    """
    flights = await _flight_count(bbox)
    ships = await asyncio.to_thread(_ship_count, bbox)
    # return_exceptions=True：单个计数源抛出未捕获异常只让该源标 failed，
    # 不让 /macro/live 整页 500（审查报告 2.24）
    results = await asyncio.gather(
        _quake_count(), _cyclone_count(), _firms_count(), _eonet_count(), _outage_count(),
        _daily_metrics(),
        return_exceptions=True,
    )

    def _count_or_failed(res: object) -> dict:
        if not isinstance(res, BaseException):
            return res  # type: ignore[return-value]
        return {"status": "failed", "value": None, "note": f"源异常：{type(res).__name__}"}

    quake, cyclone, firms, eonet, outage = (_count_or_failed(r) for r in results[:5])
    daily = results[5] if isinstance(results[5], list) else []
    scoped = bbox is not None
    counts = [
        {"id": "flights", "label": ("范围内在线航班" if scoped else "全球在线航班"), "unit": "架", "group": "second",
         "source": "OpenSky ADS-B 聚合", "coverage": ("给定 bbox 观测" if scoped else "全球站网观测（非全量）"),
         "method": "states/all 计数，含空中/地面", **flights},
        {"id": "ships", "label": ("范围内在线船舶" if scoped else "全球在线船舶"), "unit": "艘", "group": "second",
         "source": "AISStream 全球 AIS", "coverage": ("给定 bbox 观测" if scoped else "全球站网观测（非全量）"),
         "method": "实时帧按 bbox 过滤统计", **ships},
        {"id": "earthquakes", "label": "24h M4.5+ 地震", "unit": "次", "group": "minute",
         "source": "USGS", "coverage": "全球", "method": "4.5_day feed 计数", **quake},
        {"id": "cyclones", "label": "活跃热带气旋", "unit": "个", "group": "minute",
         "source": "ArcGIS Active Hurricanes", "coverage": "全球",
         "method": "观测点层按风暴名去重计数", **cyclone},
        {"id": "fires", "label": "活动火点", "unit": "处", "group": "minute",
         "source": "NASA FIRMS VIIRS", "coverage": "全球（-60~75 纬度）",
         "method": "area CSV 计数（NRT 覆盖周期性，全球单日可能为空）", **firms},
        {"id": "outages", "label": "24h 断网国家数", "unit": "国", "group": "minute",
         "source": "IODA (Georgia Tech)", "coverage": "全球", "method": "中断事件 country 去重前计数", **outage},
        {"id": "hazards", "label": "开放灾害事件", "unit": "起", "group": "minute",
         "source": "NASA EONET", "coverage": "全球", "method": "open 事件计数（上限 500）", **eonet},
    ]
    for count in counts:
        for field in ("label", "unit", "source", "coverage", "method"):
            suffix = ".bbox" if scoped and count["id"] in ("flights", "ships") and field in ("label", "coverage") else ""
            count[f"{field}_id"] = f"live.count.{count['id']}.{field}{suffix}"
    return {
        "generated_at": time.time(),
        "scope": "bbox" if scoped else "global",
        "bbox": list(bbox) if bbox else None,
        "counts": counts,
        "daily": daily,
        "note_id": "live.note",
        "note": ("观测值非全量：航班/船舶数是 ADS-B/AIS 站网这一刻接收到的目标数，不是真实总数；"
                 "计数是来源返回记录数，不代表强度或风险。分钟级源（地震/气旋/火点/断网/灾害）"
                 "仍是全球计数，不随范围过滤。daily 组为日级以内最新值（金融市场/能源/网络），"
                 "各自标报告日期与日变化，非实时成交。"),
    }
