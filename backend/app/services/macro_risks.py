"""Evidence snapshots from existing providers; counts are observations, not risk scores."""
from __future__ import annotations

import asyncio
import copy
import hashlib
import json
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

from app.api.v1 import humanitarian, osint
from app.services import local_data, macro
from app.services.hazard_field import _geometry_contains
from app.services.key_store import key_store

_cache: dict[tuple[str, int], tuple[float, dict]] = {}
_locks: dict[tuple[str, int], asyncio.Lock] = {}
SOURCES = (
    ("acled", "ACLED", "war", "research", "按日期筛选最近 600 条记录；可能存在报告滞后或条数截断"),
    ("who", "WHO Disease Outbreak News", "disease", "official", "最近 200 篇通报；按发布日期筛选，并非疫情发生日期"),
    ("gdacs", "GDACS", "natural", "official", "当前 SEARCH 警报列表；不构成完整历史档案"),
    ("usgs", "USGS", "natural", "official", "震级 2.5 及以上地震摘要：最近一天、一周或一月"),
    ("gdelt", "GDELT DOC 2.0", "war", "news", "最近 24 小时的冲突、抗议、灾害与袭击相关新闻地理信息；无逐条日期"),
)


def clear_cache() -> None:
    _cache.clear()
    _locks.clear()


def _date(value: object) -> datetime | None:
    try:
        if isinstance(value, (int, float)):
            return datetime.fromtimestamp(value / 1000, timezone.utc)
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except (ValueError, TypeError, OverflowError, OSError):
        return None


async def _load_source(source: str, days: int) -> dict:
    # Direct provider calls avoid internal HTTP and receiver refresh side effects.
    if source == "acled":
        return await humanitarian.acled_events(days=days, country="", limit=600)
    if source == "who":
        return await humanitarian.who_outbreaks(limit=200)
    if source == "gdacs":
        return await osint.disasters()
    if source == "usgs":
        return await osint.earthquakes(period={1: "day", 7: "week", 30: "month"}[days], min_mag=2.5)
    return await osint.gdelt_news()


def _country_code(value: object) -> str | None:
    text = str(value or "").strip().casefold()
    if not text:
        return None
    for code, row in macro.COUNTRY_MAP.items():
        aliases = (code, row.get("iso2"), row.get("flag"), row.get("name"), row.get("official_name"))
        if code != "WLD" and any(str(alias or "").casefold() == text for alias in aliases):
            return code
    return None


def _normalise(source: str, payload: dict) -> list[dict]:
    out = []
    rows = payload.get("events" if source == "acled" else "outbreaks" if source == "who" else "features") or []
    for index, row in enumerate(rows[:2000]):
        if not isinstance(row, dict):
            continue
        p = row.get("properties") or row
        coords = (row.get("geometry") or {}).get("coordinates") or []
        point = (row.get("geometry") or {}).get("type") == "Point"
        lon = p.get("lon") if source in ("who", "acled") else coords[0] if point and len(coords) >= 2 else None
        lat = p.get("lat") if source in ("who", "acled") else coords[1] if point and len(coords) >= 2 else None
        country_values = p.get("countries") or [p.get("iso3") or p.get("country")]
        codes = list(dict.fromkeys(c for value in country_values if (c := _country_code(value))))
        dt = _date(p.get("time") if source == "usgs" else p.get("date") or p.get("fromdate"))
        raw = p.get("alertlevel") if source == "gdacs" else p.get("mag") if source == "usgs" else p.get("fatalities") if source == "acled" else None
        label = str(raw) if source == "gdacs" and raw is not None else f"M {raw}" if source == "usgs" and raw is not None else None
        title = p.get("title") or p.get("name") or " · ".join(str(p[k]) for k in ("type", "location", "country") if p.get(k)) or source
        url = p.get("url") or p.get("link") or (p.get("url" ) if source == "usgs" else None)
        if isinstance(url, dict):
            url = url.get("report") or url.get("details")
        if source == "acled":
            url = "https://acleddata.com/"
        item_id = row.get("id") or p.get("id") or p.get("eventid") or hashlib.sha256(f"{title}:{dt}:{index}".encode()).hexdigest()[:16]
        out.append({"id": f"{source}:{item_id}", "title": str(title)[:300],
                    "category": "war" if source in ("acled", "gdelt") else "disease" if source == "who" else "natural",
                    "type": p.get("eventtype") or p.get("type") or ("news-context" if source == "gdelt" else "outbreak-publication" if source == "who" else "earthquake" if source == "usgs" else "disaster-alert"),
                    "source": source, "sourceKind": "news" if source == "gdelt" else "research" if source == "acled" else "official",
                    "eventDate": dt.isoformat() if dt else None, "severityLabel": label, "severityRaw": raw,
                    "countryCode": codes[0] if codes else None, "countryCodes": codes,
                    "lon": lon, "lat": lat, "confidence": "country-title" if source == "who" and codes else "source-country" if codes else "unknown",
                    "url": url if isinstance(url, str) and url.startswith("https://") else None,
                    "scope": "global", "summary": str(p.get("summary") or p.get("notes") or "")[:600]})
    # Episodes/duplicate rows from one provider must not inflate incident counts.
    # Keep the latest timestamp; canonical JSON breaks ties independently of order.
    unique: dict[str, dict] = {}
    for item in out:
        old = unique.get(item["id"])
        rank = (item["eventDate"] or "", json.dumps(item, sort_keys=True, ensure_ascii=False))
        if old is None or rank > (old["eventDate"] or "", json.dumps(old, sort_keys=True, ensure_ascii=False)):
            unique[item["id"]] = item
    return list(unique.values())


async def _boundaries() -> list[dict]:
    # Only actual installed boundaries; never substitute a capital radius.
    try:
        payload = await asyncio.wait_for(local_data.read_local_json("ne-admin0"), timeout=2)
        return payload.get("features", []) if isinstance(payload, dict) else []
    except Exception:
        return []


def _scope(event: dict, country: str, boundaries: list[dict]) -> bool:
    if country == "WLD":
        return True
    if event["countryCodes"]:
        if country not in event["countryCodes"]:
            return False
        event["scope"] = "country"
        event["countryCode"] = country
        return True
    if event["source"] != "who" and event["lon"] is not None and event["lat"] is not None:
        for feature in boundaries:
            props = feature.get("properties") or {}
            code = _country_code(props.get("ISO_A3") or props.get("iso_a3") or props.get("ADM0_A3") or props.get("adm0_a3"))
            if code == country and _geometry_contains(feature.get("geometry") or {}, (event["lon"], event["lat"])):
                event.update(countryCode=country, countryCodes=[country], scope="country", confidence="boundary")
                return True
        # With a matching country's polygon present, outside points are excluded.
        if any(_country_code((f.get("properties") or {}).get("ISO_A3") or (f.get("properties") or {}).get("iso_a3") or (f.get("properties") or {}).get("ADM0_A3") or (f.get("properties") or {}).get("adm0_a3")) == country for f in boundaries):
            return False
    event["scope"] = "global-context"
    return True


async def snapshot(country: str, days: int, *, now: datetime | None = None) -> dict:
    key = (country, days)
    async with _locks.setdefault(key, asyncio.Lock()):
        hit = _cache.get(key)
        if hit and time.monotonic() < hit[0] and now is None:
            return copy.deepcopy(hit[1])
        moment = now or datetime.now(timezone.utc)
        start = moment - timedelta(days=days)
        boundaries = await _boundaries() if country != "WLD" else []

        async def load(spec: tuple) -> tuple[dict, list[dict]]:
            source, name, category, kind, period = spec
            meta = {"id": source, "name": name, "category": category, "sourceKind": kind,
                    "status": "ok", "count": None, "updatedAt": moment.isoformat(),
                    "period": period, "period_id": f"risk.period.{source}", "scope": "global" if country == "WLD" else "country-and-global-context",
                    "limitations": [period], "limitations_ids": [f"risk.period.{source}"], "providerCacheSeconds": {"acled": 900, "who": 3600, "gdacs": 600, "usgs": 300, "gdelt": 1800}[source]}
            try:
                payload = await asyncio.wait_for(_load_source(source, days), timeout=25)
                if not isinstance(payload, dict):
                    raise ValueError("Provider returned upstream error response")
                if payload.get("enabled") is False:
                    configured_failure = source == "acled" and key_store.is_configured("acled")
                    meta.update(status="unavailable" if configured_failure else "unconfigured", updatedAt=None)
                    meta["limitations"].append(str(payload.get("note") or "信源凭据尚未配置或不可用"))
                    meta["limitations_ids"].append("risk.acledUnconfigured" if source == "acled" and str(payload.get("note") or "").startswith("未配置 ACLED_USERNAME") else "risk.credentialsUnavailable" if not payload.get("note") else None)
                    return meta, []
                collection = "events" if source == "acled" else "outbreaks" if source == "who" else "features"
                if collection not in payload or not isinstance(payload[collection], list):
                    raise ValueError("Invalid provider collection")
                provider_meta = payload.get("meta") or {}
                if "source_updated_at" in provider_meta:
                    meta.update(sourceUpdatedAt=provider_meta.get("source_updated_at"),
                                cachedAt=provider_meta.get("cached_at"),
                                upstreamStatus=provider_meta.get("upstream_status"),
                                stale=bool(provider_meta.get("stale")))
                if provider_meta.get("stale"):
                    meta.update(status="unavailable", updatedAt=None, stale=True,
                                sourceUpdatedAt=provider_meta.get("source_updated_at"),
                                upstreamStatus=provider_meta.get("upstream_status"))
                    meta["limitations"].append("上游请求失败，旧新闻缓存不代表当前 24 小时；已排除本次统计")
                    meta["limitations_ids"].append("risk.staleNews")
                    return meta, []
                if payload.get("error") or payload.get("note") or (payload.get("meta") or {}).get("note"):
                    raise ValueError(str(payload.get("note") or "Provider unavailable or stale fallback"))
                all_events = _normalise(source, payload)
                events = []
                for event in all_events:
                    dt = _date(event["eventDate"])
                    if dt and not start <= dt <= moment:
                        continue
                    if _scope(event, country, boundaries):
                        if not dt:
                            event["scope"] = "global-context"
                        events.append(event)
                context = sum(e["scope"] == "global-context" or not e["eventDate"] for e in events)
                meta["count"] = sum(e["scope"] != "global-context" and bool(e["eventDate"]) for e in events)
                meta["contextCount"] = context
                meta["status"] = "partial" if source in ("gdacs", "who", "gdelt", "acled") or context else "ok"
                if source == "gdelt":
                    meta["count"] = None
                    meta["limitations"].append("新闻地点仅作背景信息，不是核实的交战事件，不能比较 7/30 天事件总数")
                    meta["limitations_ids"].append("risk.newsContext")
                if country != "WLD" and context and not any(e["scope"] == "country" for e in events):
                    meta["count"] = None
                if context:
                    meta["limitations"].append("缺少日期或无法确认国家的记录仅展示为全球背景，不计入所选范围")
                    meta["limitations_ids"].append("risk.undatedContext")
                dates = [e["eventDate"] for e in all_events if e["eventDate"]]
                meta["latestEventDate"] = max(dates) if dates else None
                return meta, events
            except Exception:  # provider failures are independent and expose no credentials
                meta.update(status="unavailable", updatedAt=None)
                meta["limitations"].append("信源不可用、超时或返回格式异常；事件数未知")
                meta["limitations_ids"].append("risk.sourceUnavailable")
                return meta, []

        results = await asyncio.gather(*(load(spec) for spec in SOURCES))
        sources = [s for s, _ in results]
        events = [e for _, rows in results for e in rows]
        dated = [e for e in events if e["eventDate"] and e["scope"] != "global-context"]
        categories = []
        for category, label in (("war", "战争与地区冲突"), ("disease", "疾病暴发通报"), ("natural", "自然灾害")):
            providers = [s for s in sources if s["category"] == category]
            available = [s for s in providers if s["count"] is not None]
            observations = [e for e in dated if e["category"] == category]
            evidence = [e for e in observations if e["sourceKind"] != "news"]
            categories.append({"id": category, "label": label, "label_id": f"risk.category.{category}",
                "count": len(evidence) if any(s["sourceKind"] != "news" for s in available) else None,
                "officialCount": sum(e["sourceKind"] == "official" for e in evidence) if any(s["sourceKind"] == "official" for s in available) else None,
                "researchCount": sum(e["sourceKind"] == "research" for e in evidence) if any(s["sourceKind"] == "research" for s in available) else None,
                "newsCount": sum(e["sourceKind"] == "news" for e in observations) if any(s["sourceKind"] == "news" for s in available) else None,
                "severities": dict(Counter(e["severityLabel"] for e in evidence if e["severityLabel"])),
                "updatedAt": moment.isoformat() if available else None,
                "coverage": "complete" if all(s["status"] == "ok" for s in providers) else "partial" if available else "unavailable"})
        bins = []
        for offset in range(days + 1):
            date = (start + timedelta(days=offset)).date().isoformat()
            counts = Counter(e["category"] for e in dated if e["eventDate"][:10] == date and e["sourceKind"] != "news")
            bins.append({"date": date, **{c["id"]: counts[c["id"]] if c["count"] is not None else None for c in categories}})
        result = {"country": country, "days": days, "generatedAt": moment.isoformat(),
                  "window": {"start": start.isoformat(), "end": moment.isoformat()},
                  "sources": sources, "events": sorted(events, key=lambda e: e["eventDate"] or "", reverse=True),
                  "categories": categories, "analysis": {"timeBins": bins,
                  "note": "仅反映信源记录的活动，不是经过验证的风险指数；不同信源可能重复记录同一事件。", "note_id": "risk.note",
                  "limitations": ["统计对象是已获取且有日期的记录，不是全部事件或疾病病例。",
                    "WHO 通报不提供结构化病例数；通报频率不代表疾病负担。标题解析得到的坐标是国家参考中心，不是疫情地点。",
                    "信源缓存可能早于本快照；更新时间是快照组装时间，各信源缓存周期另行展示。",
                    "当前或限量列表不能证明 1/7/30 天历史完整；零记录不能证明安全。"],
                  "limitations_ids": ["risk.limit.records", "risk.limit.who", "risk.limit.cache", "risk.limit.history"]}}
        if now is None:
            if len(_cache) >= 64:
                _cache.pop(next(iter(_cache)))
            _cache[key] = (time.monotonic() + 300, copy.deepcopy(result))
        return result
