"""实时情报流：把多个「事件/新闻/情报」源聚合成一条统一的时间线。

供宏观「实时」子页的推送流使用。与 `macro_live.py` 的**计数**不同，这里返回的是
**条目级**事件（标题、时间、来源、可选坐标），按时间倒序合并。

设计参照 World Monitor 的「实时情报仪表盘」思路（新闻 + 灾害 + 健康 + 网络 + 漏洞
多流汇聚、按类目筛选、标注来源），但**实现为本项目自有代码**，不复制其源码
（World Monitor 为 AGPL-3.0，本项目不引入其代码）。

数据源（均免密钥，字段已实测）：

- **新闻** GDELT doc API `mode=artlist`：``title`` / ``url`` / ``domain`` /
  ``sourcecountry`` / ``seendate``。**GDELT 限制约每 5 秒一次请求**，故缓存 5 分钟、
  并在 429 时回退到最近一次成功结果（`status=throttled` 如实告知）。
- **灾害** GDACS `geteventlist/SEARCH`：``eventtype`` / ``name`` / ``fromdate`` /
  ``alertlevel`` / ``country`` / ``iscurrent``（只取当前仍未结束的事件）。
- **健康** WHO Disease Outbreak News：``Title`` / ``PublicationDate`` / ``ItemDefaultUrl``。
- **科技** Hacker News 首页 RSS（``news.ycombinator.com/rss``）：科技/工程社区热点。
- **自然事件** NASA EONET ``status=open``：``title`` / ``categories`` / ``geometry[].date``。
- **地震** USGS `4.5_day`：``place`` / ``mag`` / ``time``（毫秒）/ ``url`` / 坐标。
- **断网** IODA outages：``location``（``country/XX``）/ ``start`` / ``duration``。
- **漏洞** CISA KEV（近期新增）+ NVD 最近发布 CVE。

**按源分别设时间窗**（低频源不能和地震用同一个窗口，否则永远被滤空）：

| 源 | 窗口 |
| --- | --- |
| GDELT 新闻 / USGS 地震 / IODA 断网 | 跟随请求的 `hours`（1–72） |
| GDACS 灾害（仅未结束） | 7 天 |
| EONET 自然事件 | 7 天 |
| WHO 疾病通报 | 30 天 |
| CISA KEV 新增 | 30 天 |
| NVD 最近 CVE | 7 天 |

诚实口径（必须原样返回给前端）：

- GDELT 是**机器主题筛选的新闻标题**，可能有误配、重复报道与标题党；**未经人工核实**。
- 「条数」是各来源返回的记录数，**不代表严重程度、影响范围或风险等级**。
- GDACS 只收录达告警阈值的事件；WHO 通报不提供结构化病例数；KEV 只含已确认被利用的漏洞。
- 任一源失败/限流：该源 `status` 如实标注且不贡献条目，**绝不用空列表冒充「没有事件」**。
"""

from __future__ import annotations

import asyncio
import hashlib
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import httpx

from app.services.key_store import key_store

_UA = {"User-Agent": "GGIP/1.0"}

_GDELT = "https://api.gdeltproject.org/api/v2/doc/doc"
_GDACS = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
_WHO = "https://www.who.int/api/news/diseaseoutbreaknews"
_EONET = "https://eonet.gsfc.nasa.gov/api/v3/events"
_USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson"
_IODA = "https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events"

# 无密钥 RSS 新闻源（GDELT 限流很严，用这几家做冗余；均提供精确发布时间）
_RSS_FEEDS: dict[str, str] = {
    "unnews": "https://news.un.org/feed/subscribe/en/news/all/rss.xml",
    "aljazeera": "https://www.aljazeera.com/xml/rss/all.xml",
    "hn": "https://news.ycombinator.com/rss",
}

# GDELT 主题词：把生活类噪音挡在门外；仍是机器筛选，界面需标注
_GDELT_QUERY = (
    "(conflict OR military OR sanctions OR protest OR cyberattack OR ransomware"
    " OR earthquake OR wildfire OR flood OR hurricane OR outbreak OR evacuation)"
    " sourcelang:english"
)

CATEGORY_LABELS: dict[str, str] = {
    "news": "新闻",
    "tech": "科技",
    "disaster": "灾害",
    "health": "健康",
    "nature": "自然事件",
    "quake": "地震",
    "network": "断网",
    "cyber": "漏洞威胁",
}

_SOURCE_LABELS: dict[str, str] = {
    "gdelt": "GDELT",
    "unnews": "UN News",
    "aljazeera": "半岛电视台",
    "hn": "Hacker News",
    "gdacs": "GDACS",
    "who": "WHO",
    "eonet": "NASA EONET",
    "usgs": "USGS",
    "ioda": "IODA",
    "kev": "CISA KEV",
    "nvd": "NVD",
}

# 各源时间窗（小时）。新闻/地震/断网跟随请求参数，其余固定。
# NVD 只提供「按发布时间范围分页、无排序参数」的接口，且返回的是窗口内**最旧**的一页，
# 所以查询窗口必须短（2 天）才能拿到较新的 CVE；本地再按时间倒序、保留 4 天。
_WINDOW_DAYS = {"gdacs": 7, "eonet": 7, "who": 30, "kev": 30}
_NVD_QUERY_DAYS = 2
_NVD_KEEP_HOURS = 96

NOTE = (
    "新闻条目由 GDELT 按主题词**机器筛选**，可能存在误配、重复报道或标题党，"
    "**未经人工核实**（GDELT 的发布时间为 15 分钟粒度）；"
    "条数是各来源返回的记录数，不代表严重程度、影响范围或风险等级。"
    "GDACS 只收录达告警阈值的事件；WHO 通报不提供结构化病例数；"
    "各源时间窗不同（低频源用 7–30 天，避免被地震淹没）。"
)

# 缓存与「最近一次成功」回退（用于 GDELT 429 限流）
_TTL = {"gdelt": 600, "unnews": 300, "aljazeera": 300, "hn": 300, "gdacs": 300,
        "who": 600, "eonet": 600, "usgs": 300, "ioda": 300, "kev": 21600, "nvd": 600}
_STALE_MAX = 6 * 3600.0
_cache: dict[str, tuple[float, object]] = {}
_stale: dict[str, tuple[float, object]] = {}

# 单源时间预算与失败冷却：某个上游挂住（例：IODA 连接无响应，每次要等满 20 s 才超时）时，
# gather 会被它拖到 20 s，顶栏警铃（前端 15 s 超时）因此每次都「获取失败」。超出预算按失败处理，
# 失败后冷却期内不再等它，直接给最近一次成功结果（没有则空），状态仍如实标 failed。
_SOURCE_BUDGET_S = 10.0
_FAIL_COOLDOWN_S = 300.0
_failed_at: dict[str, float] = {}
# 超出预算的请求不取消，留在后台跑完：慢但能成功的源（GDELT 常要 20 s+）完成后照常进缓存，
# 下一次请求就是命中缓存；后台还没跑完时下一次请求也不再等它。
_inflight: dict[str, "asyncio.Task"] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()
    _stale.clear()
    _failed_at.clear()
    for t in _inflight.values():
        t.cancel()
    _inflight.clear()


def _cached(key: str):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _TTL.get(key, 300):
        return hit[1]
    return None


def _put(key: str, value: object) -> None:
    _cache[key] = (time.time(), value)
    _stale[key] = (time.time(), value)


def _stale_get(key: str):
    """最近一次成功结果（限 6 小时内），用于上游限流时回退。"""
    hit = _stale.get(key)
    if hit and time.time() - hit[0] < _STALE_MAX:
        return hit[1]
    return None


def _iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    try:
        return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def _epoch(value: object) -> float | None:
    """把多种时间写法归一到 epoch 秒：毫秒整数、秒整数、ISO / GDELT 紧凑格式。"""
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        v = float(value)
        return v / 1000 if v > 1e11 else v
    text = str(value).strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d", "%Y%m%dT%H%M%SZ"):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=timezone.utc).timestamp()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _item(category: str, source: str, title: str | None, url: str | None,
          ts: float | None, *, detail: str | None = None,
          lat: float | None = None, lon: float | None = None,
          severity: str | None = None) -> dict | None:
    """构造统一事件条目；标题为空直接丢弃（不生成空壳条目）。"""
    if not title or not str(title).strip():
        return None
    clean = str(title).strip()
    digest = hashlib.sha1(f"{source}|{clean}".encode("utf-8", "ignore")).hexdigest()[:16]
    return {
        "id": f"{source}:{digest}",
        "category": category,
        "source": source,
        "source_name": _SOURCE_LABELS.get(source, source),
        "source_name_id": f"feed.source.{source}",
        "title": clean,
        "url": url if isinstance(url, str) and url.startswith(("http://", "https://")) else None,
        "time": _iso(ts),
        "time_ts": ts,
        "detail": detail,
        "lat": lat,
        "lon": lon,
        "severity": severity,
    }


def _in_window(item: dict, now: float, hours: float) -> bool:
    ts = item.get("time_ts")
    return ts is not None and (now - ts) <= hours * 3600


async def _fetch_json(client: httpx.AsyncClient, url: str, params: dict | None = None,
                      timeout: float = 20.0) -> object:
    r = await client.get(url, params=params, headers=_UA, timeout=timeout)
    r.raise_for_status()
    return r.json()


# ── 各源取数：返回 (条目, 状态) ───────────────────────────────────────────────

async def _gdelt(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("gdelt")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            payload = await _fetch_json(client, _GDELT, {
                "query": _GDELT_QUERY, "mode": "artlist", "format": "json",
                "maxrecords": cap, "timespan": f"{max(1, hours)}h", "sort": "datedesc",
            })
    except (httpx.HTTPError, ValueError):
        stale = _stale_get("gdelt")
        return (stale or []), ("throttled" if stale else "failed")  # type: ignore[return-value]
    rows = payload.get("articles") if isinstance(payload, dict) else None
    out: list[dict] = []
    now = time.time()
    for a in rows or []:
        if not isinstance(a, dict):
            continue
        detail = " · ".join(x for x in (a.get("domain"), a.get("sourcecountry"))
                            if isinstance(x, str) and x)
        item = _item("news", "gdelt", a.get("title"), a.get("url"),
                     _epoch(a.get("seendate")), detail=detail or None)
        if item and _in_window(item, now, hours):
            out.append(item)
    _put("gdelt", out)
    return out, ("ok" if out else "empty")


async def _rss(key: str, url: str, hours: int, cap: int, category: str = "news") -> tuple[list[dict], str]:
    """通用 RSS 新闻源（RSS 2.0 / RDF）：title + link + pubDate。"""
    hit = _cached(key)
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            r = await client.get(url, headers=_UA)
        r.raise_for_status()
        root = ET.fromstring(r.text.encode("utf-8", "ignore"))
    except (httpx.HTTPError, ValueError, ET.ParseError):
        return [], "failed"
    now = time.time()
    window = max(hours, 48)          # 通讯社式 RSS 更新慢，窗口放到 48h 才有内容
    out: list[dict] = []
    for node in root.iter("item"):
        title = (node.findtext("title") or "").strip()
        link = (node.findtext("link") or "").strip()
        raw_date = (node.findtext("pubDate")
                    or node.findtext("{http://purl.org/dc/elements/1.1/}date") or "").strip()
        ts = None
        if raw_date:
            try:
                ts = parsedate_to_datetime(raw_date).timestamp()
            except (TypeError, ValueError):
                ts = _epoch(raw_date)
        item = _item(category, key, title, link, ts, detail="RSS 新闻源")
        if item:
            item["detail_id"] = "feed.detail.rss"
        if item and _in_window(item, now, window):
            out.append(item)
    out.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    out = out[:cap]
    _put(key, out)
    return out, ("ok" if out else "empty")


async def _unnews(hours: int, cap: int) -> tuple[list[dict], str]:
    return await _rss("unnews", _RSS_FEEDS["unnews"], hours, cap)


async def _aljazeera(hours: int, cap: int) -> tuple[list[dict], str]:
    return await _rss("aljazeera", _RSS_FEEDS["aljazeera"], hours, cap)


async def _hn(hours: int, cap: int) -> tuple[list[dict], str]:
    """Hacker News 首页 RSS：科技/工程社区热点，非安全情报。"""
    return await _rss("hn", _RSS_FEEDS["hn"], hours, cap, category="tech")


async def _gdacs(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("gdacs")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            payload = await _fetch_json(client, _GDACS)
    except (httpx.HTTPError, ValueError):
        return [], "failed"
    feats = payload.get("features") if isinstance(payload, dict) else None
    window = max(hours, _WINDOW_DAYS["gdacs"] * 24)
    now = time.time()
    out: list[dict] = []
    for f in feats or []:
        if not isinstance(f, dict):
            continue
        p = f.get("properties") or {}
        if p.get("iscurrent") is False:          # 只保留仍在进行/未结束的事件
            continue
        url = p.get("url")
        if isinstance(url, dict):
            url = url.get("report") or url.get("geometry") or None
        lat = lon = None
        geom = f.get("geometry") or {}
        if geom.get("type") == "Point":
            coords = geom.get("coordinates") or []
            if len(coords) >= 2:
                lon, lat = coords[0], coords[1]
        detail = " · ".join(x for x in (p.get("eventtype"), p.get("country"))
                            if isinstance(x, str) and x)
        item = _item("disaster", "gdacs", p.get("name") or p.get("eventname"), url,
                     _epoch(p.get("fromdate")), detail=detail or None,
                     lat=lat, lon=lon, severity=p.get("alertlevel"))
        if item and _in_window(item, now, window):
            out.append(item)
    out.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    out = out[:cap]
    _put("gdacs", out)
    return out, ("ok" if out else "empty")


async def _who(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("who")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            payload = await _fetch_json(client, _WHO, {
                "$top": cap, "$orderby": "PublicationDate desc",
            })
    except (httpx.HTTPError, ValueError):
        return [], "failed"
    rows = payload.get("value") if isinstance(payload, dict) else None
    now = time.time()
    window = max(hours, _WINDOW_DAYS["who"] * 24)
    out: list[dict] = []
    for r in rows or []:
        if not isinstance(r, dict):
            continue
        path = r.get("ItemDefaultUrl") or ""
        url = (f"https://www.who.int/emergencies/disease-outbreak-news/item{path}"
               if path else None)
        item = _item("health", "who", r.get("Title"), url,
                     _epoch(r.get("PublicationDate")), detail="疾病暴发通报")
        if item:
            item["detail_id"] = "feed.detail.outbreak"
        if item and _in_window(item, now, window):
            out.append(item)
    _put("who", out)
    return out, ("ok" if out else "empty")


async def _eonet(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("eonet")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            payload = await _fetch_json(client, _EONET, {"status": "open", "limit": 200})
    except (httpx.HTTPError, ValueError):
        return [], "failed"
    events = payload.get("events") if isinstance(payload, dict) else None
    now = time.time()
    window = max(hours, _WINDOW_DAYS["eonet"] * 24)
    out: list[dict] = []
    for e in events or []:
        if not isinstance(e, dict):
            continue
        geoms = e.get("geometry") or []
        last = geoms[-1] if geoms else {}
        coords = last.get("coordinates") or []
        lat = lon = None
        if isinstance(coords, list) and len(coords) >= 2 and last.get("type") == "Point":
            lon, lat = coords[0], coords[1]
        cats = [c.get("title") for c in (e.get("categories") or []) if isinstance(c, dict)]
        item = _item("nature", "eonet", e.get("title"), e.get("link"),
                     _epoch(last.get("date")), detail=" · ".join(x for x in cats if x) or None,
                     lat=lat, lon=lon)
        if item and _in_window(item, now, window):
            out.append(item)
    out.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    out = out[:cap]
    _put("eonet", out)
    return out, ("ok" if out else "empty")


async def _usgs(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("usgs")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            payload = await _fetch_json(client, _USGS)
    except (httpx.HTTPError, ValueError):
        return [], "failed"
    feats = payload.get("features") if isinstance(payload, dict) else None
    now = time.time()
    out: list[dict] = []
    for f in feats or []:
        if not isinstance(f, dict):
            continue
        p = f.get("properties") or {}
        mag = p.get("mag")
        coords = (f.get("geometry") or {}).get("coordinates") or []
        lat = coords[1] if len(coords) >= 2 else None
        lon = coords[0] if len(coords) >= 2 else None
        title = (f"M{mag} 地震 · {p.get('place') or '位置未知'}"
                 if mag is not None else (p.get("place") or "地震"))
        item = _item("quake", "usgs", title, p.get("url"), _epoch(p.get("time")),
                     detail=f"震级 {mag}" if mag is not None else None,
                     lat=lat, lon=lon, severity=f"M{mag}" if mag is not None else None)
        if item:
            if mag is not None:
                item.update(title_id="feed.title.quake", title_params={"magnitude": str(mag), "place": p.get("place") or ""},
                            detail_id="feed.detail.magnitude", detail_params={"magnitude": str(mag)})
            elif not p.get("place"):
                item["title_id"] = "feed.title.quakeUnknown"
        if item and _in_window(item, now, hours):
            out.append(item)
    out.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    out = out[:cap]
    _put("usgs", out)
    return out, ("ok" if out else "empty")


async def _ioda(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("ioda")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    ts = int(time.time())
    try:
        async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
            payload = await _fetch_json(client, _IODA, {
                "from": ts - max(hours, 1) * 3600, "until": ts,
                "entityType": "country", "limit": cap,
            })
    except (httpx.HTTPError, ValueError):
        return [], "failed"
    rows = payload.get("data") if isinstance(payload, dict) else None
    out: list[dict] = []
    for r in rows or []:
        if not isinstance(r, dict):
            continue
        loc = str(r.get("location") or "")
        code = loc.split("/")[-1] if loc else ""
        detail = str(r.get("datasource") or "IODA")
        duration = r.get("duration")
        if isinstance(duration, (int, float)) and duration > 0:
            detail += f" · 持续 {round(duration / 3600, 1)} 小时"
        item = _item("network", "ioda", f"互联网中断 · {code or '未知国家'}", None,
                     _epoch(r.get("start")), detail=detail)
        if item:
            item.update(title_id="feed.title.outage", title_params={"country": code},
                        detail_id="feed.detail.outageDuration" if isinstance(duration, (int, float)) and duration > 0 else None,
                        detail_params={"source": str(r.get("datasource") or "IODA"), "hours": str(round(duration / 3600, 1))} if isinstance(duration, (int, float)) and duration > 0 else {})
        if item:
            out.append(item)
    out = out[:cap]
    _put("ioda", out)
    return out, ("ok" if out else "empty")


async def _kev(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("kev")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    days = max(1, min(_WINDOW_DAYS["kev"], 30))
    try:
        from app.api.v1 import recon
        data = await recon.recon_threat_kev(days=days, limit=cap)
    except Exception:  # noqa: BLE001
        return [], "failed"
    now = time.time()
    out: list[dict] = []
    for it in (data.get("items") or []):
        title = f"{it.get('cve')} · {it.get('product') or '未知产品'}"
        detail = " · ".join(x for x in (it.get("vendor"),
                                        "勒索关联" if it.get("ransomware") else None) if x)
        item = _item("cyber", "kev", title, None, _epoch(it.get("date_added")),
                     detail=detail or "CISA 已知被利用漏洞",
                     severity="勒索关联" if it.get("ransomware") else None)
        if item:
            item.update(title_id="feed.title.kev", title_params={"cve": str(it.get("cve")), "product": it.get("product") or ""},
                        detail_id="feed.detail.kevVendorRansomware" if it.get("vendor") and it.get("ransomware") else "feed.detail.ransomware" if it.get("ransomware") else "feed.detail.kev" if not it.get("vendor") else None,
                        detail_params={"vendor": it.get("vendor") or ""}, severity_id="feed.detail.ransomware" if it.get("ransomware") else None)
        if item and _in_window(item, now, days * 24):
            out.append(item)
    out = out[:cap]
    _put("kev", out)
    return out, ("ok" if out else "empty")


async def _nvd(hours: int, cap: int) -> tuple[list[dict], str]:
    hit = _cached("nvd")
    if hit is not None:
        return hit, "ok"  # type: ignore[return-value]
    try:
        from app.api.v1 import recon
        data = await recon.recon_threat_recent(days=_NVD_QUERY_DAYS, limit=cap, severity=None)
    except Exception:  # noqa: BLE001
        return [], "failed"
    rows = data.get("items") or []
    if data.get("rate_limited") and not rows:
        return [], "throttled"
    now = time.time()
    out: list[dict] = []
    for it in rows:
        cvss = it.get("cvss") or {}
        desc = (it.get("description") or "").strip()
        item = _item("cyber", "nvd", it.get("id"), None, _epoch(it.get("published")),
                     detail=(desc[:120] + "…") if len(desc) > 120 else (desc or None),
                     severity=cvss.get("severity"))
        if item and _in_window(item, now, _NVD_KEEP_HOURS):
            out.append(item)
    out.sort(key=lambda x: x.get("time_ts") or 0, reverse=True)
    out = out[:cap]
    _put("nvd", out)
    return out, ("ok" if out else "empty")


_FETCHERS = {
    "gdelt": _gdelt, "unnews": _unnews, "aljazeera": _aljazeera, "hn": _hn,
    "gdacs": _gdacs, "who": _who, "eonet": _eonet,
    "usgs": _usgs, "ioda": _ioda, "kev": _kev, "nvd": _nvd,
}


def _settle(key: str, task: "asyncio.Task") -> None:
    """后台请求结束：真失败（异常或 status=failed）才进入冷却。"""
    if _inflight.get(key) is task:
        _inflight.pop(key, None)
    if task.cancelled():
        return
    exc = task.exception()
    if exc is not None or task.result()[1] == "failed":
        _failed_at[key] = time.time()
    else:
        _failed_at.pop(key, None)


async def _guarded(key: str, hours: int, cap: int) -> tuple[list[dict], str]:
    """单源调用：冷却期内跳过；上一轮还在后台跑就不再等；本轮最多等 _SOURCE_BUDGET_S。
    没等到时给最近一次成功结果（没有则空），状态如实标 failed。"""
    fallback = lambda: (list(_stale_get(key) or []), "failed")  # noqa: E731
    failed_at = _failed_at.get(key)
    if failed_at is not None and time.time() - failed_at < _FAIL_COOLDOWN_S:
        return fallback()
    running = _inflight.get(key)
    if running is not None and not running.done():
        return fallback()
    task = asyncio.create_task(_FETCHERS[key](hours, cap))
    _inflight[key] = task
    task.add_done_callback(lambda t, k=key: _settle(k, t))
    try:
        return await asyncio.wait_for(asyncio.shield(task), timeout=_SOURCE_BUDGET_S)
    except asyncio.TimeoutError:
        return fallback()


async def feed(hours: int = 12, categories: list[str] | None = None,
               limit: int = 60, per_source: int = 25) -> dict:
    """聚合多源事件为一条时间线（倒序），按类目过滤，返回各源状态。"""
    hours = max(1, min(int(hours), 72))
    limit = max(1, min(int(limit), 200))
    per_source = max(1, min(int(per_source), 50))

    keys = list(_FETCHERS)
    results = await asyncio.gather(
        *[_guarded(k, hours, per_source) for k in keys], return_exceptions=True,
    )

    items: list[dict] = []
    sources: list[dict] = []
    for key, res in zip(keys, results, strict=True):
        if isinstance(res, BaseException):
            sources.append({"id": key, "name": _SOURCE_LABELS[key], "status": "failed", "count": 0})
            continue
        rows, status = res
        sources.append({"id": key, "name": _SOURCE_LABELS[key], "status": status,
                        "count": len(rows)})
        items.extend(rows)

    # 去重：同源同标题由 id 保证；这里再按归一化标题跨源兜一层
    seen: set[str] = set()
    deduped: list[dict] = []
    for it in sorted(items, key=lambda x: x.get("time_ts") or 0, reverse=True):
        norm = "".join(str(it.get("title") or "").lower().split())[:80]
        if norm and norm in seen:
            continue
        seen.add(norm)
        deduped.append(it)

    wanted = {c for c in (categories or []) if c} or None
    selected = [it for it in deduped if wanted is None or it.get("category") in wanted]

    counts: dict[str, int] = {}
    for it in selected:
        counts[it["category"]] = counts.get(it["category"], 0) + 1

    return {
        "generated_at": time.time(),
        "window_hours": hours,
        "items": selected[:limit],
        "total": len(selected),
        "categories": [
            {"id": cid, "label": label, "label_id": f"feed.category.{cid}", "count": counts.get(cid, 0)}
            for cid, label in CATEGORY_LABELS.items()
        ],
        "sources": [{**source, "name_id": f"feed.source.{source['id']}"} for source in sources],
        "note": NOTE,
        "note_id": "feed.note",
        "has_nvd_key": bool(key_store.active_value("nvd")),
    }
