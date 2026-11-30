"""警报优先级：给实时情报流与气象预警的每一条打 0–100 的权重分，供顶栏警铃筛选「高权重」条目。

此前各信源没有任何权重划分（实时情报流只按时间倒序）。这里补上一个**透明、可解释**的启发式：

    priority = 信源可信度基分 + 事件本身的严重程度分 + 突发关键词加分 − 时效衰减

- **信源分级**（`SOURCE_TIERS`）：
  A 级＝官方机构 / 权威监测网（GDACS、USGS、WHO、NWS、CISA KEV、NVD），
  B 级＝主流媒体与国际组织新闻（UN News、半岛电视台）、开放监测（NASA EONET、IODA），
  C 级＝机器聚合或社区（GDELT、Hacker News）。
- **严重程度**：只用信源本身给出的结构化字段（GDACS 告警等级、USGS 震级、NWS severity/urgency、
  NVD CVSS 等级、KEV 是否关联勒索），不从标题猜测数值。
- **突发关键词**：只对新闻类加分（「突发 / breaking / 地震 / 海啸 / 爆炸 / 袭击 / 导弹 / 政变 / 撤离」等），
  加分有上限，防止标题党把普通新闻顶上去。
- **时效衰减**：6 小时内不衰减，之后每小时 −1，最多 −20。

这是**排序与筛选用的启发式**，不代表事件的真实影响、伤亡或风险等级；接口会把 `reasons` 一并返回，
界面上可以看到每条为什么被判为高权重。
"""

from __future__ import annotations

import re
import time

# 信源 → (等级, 基分, 中文说明)
SOURCE_TIERS: dict[str, tuple[str, int, str]] = {
    "gdacs": ("A", 30, "联合国/欧盟全球灾害告警系统"),
    "usgs": ("A", 30, "美国地质调查局地震监测"),
    "who": ("A", 30, "世界卫生组织疾病暴发通报"),
    "nws": ("A", 30, "美国国家气象局官方预警"),
    "kev": ("A", 25, "CISA 已知被利用漏洞目录"),
    "nvd": ("A", 15, "美国国家漏洞库"),
    "unnews": ("B", 22, "联合国新闻"),
    "aljazeera": ("B", 20, "半岛电视台"),
    "eonet": ("B", 18, "NASA 自然事件跟踪"),
    "ioda": ("B", 18, "互联网中断监测"),
    "acled": ("A", 25, "ACLED 武装冲突事件数据库"),
    "reliefweb": ("A", 28, "ReliefWeb（联合国人道协调厅）"),
    "gdelt": ("C", 10, "GDELT 机器聚合新闻"),
    "hn": ("C", 2, "Hacker News 社区"),
    # 实时新闻目录（services/news.py）：只有 tier ≤ 2 的源会进警铃流，
    # 落到这两档基分上（tier=1 通讯社/官方 → A；tier=2 主流媒体 → B）
    "news_t1": ("A", 28, "通讯社或官方机构新闻源"),
    "news_t2": ("B", 20, "主流媒体新闻源"),
}

LEVELS = (("critical", 75), ("high", 55), ("medium", 35), ("low", 0))
CORROBORATION_PER_OUTLET = 7
CORROBORATION_CAP = 21

_BREAKING = re.compile(
    r"突发|快讯|紧急|地震|海啸|爆炸|袭击|空袭|导弹|政变|撤离|遇难|坠毁|戒严|"
    r"breaking|urgent|earthquake|tsunami|explosion|blast|attack|airstrike|missile|"
    r"coup|evacuat|killed|dead|crash|state of emergency|martial law",
    re.IGNORECASE,
)


# 警报类型：前端按类型给不同强调色与提示音。
_CONFLICT = re.compile(r"战争|空袭|导弹|炮击|交火|冲突|军事行动|入侵|无人机袭击|\bwar\b|airstrikes?|missiles?|shelling|clashes|troops|invasion|offensive|bombardment|drone (?:attack|strike)s?|\battacks? on\b|gunmen|militants?", re.IGNORECASE)
# 伤亡：只用于加分，不单独决定类型
_CASUALTY = re.compile(r"死亡|遇难|丧生|伤亡|\bkill(?:s|ed|ing)?\b|\bdead\b|\bdeaths?\b|\bdied\b|casualties|injured", re.IGNORECASE)
_HUMANITARIAN = re.compile(r"人道|饥荒|难民|流离失所|霍乱|粮食危机|humanitarian|famine|refugee|displaced|cholera|starvation|aid convoy", re.IGNORECASE)
_DISASTER = re.compile(r"地震|海啸|洪水|飓风|台风|火山|山火|earthquake|tsunami|flood|hurricane|typhoon|cyclone|volcano|wildfire", re.IGNORECASE)
_KIND_BY_SOURCE = {"acled": "conflict", "gdacs": "disaster", "usgs": "disaster", "eonet": "disaster",
                   "nws": "weather", "who": "health", "kev": "cyber", "nvd": "cyber", "ioda": "network"}


def kind_of(item: dict) -> str:
    """conflict / humanitarian / disaster / weather / health / cyber / network / breaking / news"""
    src = str(item.get("source") or "")
    if src == "reliefweb":
        types = " ".join(item.get("types") or []).lower()
        return "humanitarian" if ("complex emergency" in types or "epidemic" in types or not types) else "disaster"
    if src in _KIND_BY_SOURCE:
        return _KIND_BY_SOURCE[src]
    title = str(item.get("title") or "")
    if _CONFLICT.search(title):
        return "conflict"
    if _HUMANITARIAN.search(title):
        return "humanitarian"
    if _DISASTER.search(title):
        return "disaster"
    return "breaking" if _BREAKING.search(title) else "news"


# 类型 → (宽限小时, 每小时扣分, 封顶)
_DECAY: dict[str, tuple[float, float, int]] = {
    "breaking": (3, 1.5, 30), "news": (3, 1.5, 30), "conflict": (6, 1.0, 25),
    "disaster": (12, 1.0, 20), "weather": (6, 1.0, 20),
    "health": (72, 1 / 12, 15), "humanitarian": (72, 1 / 12, 15),
    "cyber": (48, 1 / 6, 15), "network": (6, 1.0, 20),
}


def level_of(priority: int) -> str:
    for name, floor in LEVELS:
        if priority >= floor:
            return name
    return "low"


def _magnitude(text: str | None) -> float | None:
    m = re.search(r"M\s*([0-9]+(?:\.[0-9]+)?)", text or "")
    return float(m.group(1)) if m else None


def _severity_points(item: dict) -> tuple[int, str | None]:
    """事件自身严重程度（只读结构化字段）。返回 (分数, 理由)。"""
    src = item.get("source")
    sev = str(item.get("severity") or "")
    if src == "gdacs":
        pts = {"red": 50, "orange": 30, "green": 5}.get(sev.lower(), 10)
        return pts, f"GDACS 告警等级 {sev or '未知'}"
    if src == "usgs":
        mag = _magnitude(sev)
        if mag is None:
            return 10, None
        pts = 55 if mag >= 7 else 42 if mag >= 6.5 else 30 if mag >= 6 else 18 if mag >= 5.5 else 8
        return pts, f"震级 M{mag:g}"
    if src == "nws":
        pts = {"extreme": 50, "severe": 35, "moderate": 15, "minor": 5}.get(sev.lower(), 10)
        if str(item.get("urgency") or "").lower() == "immediate":
            pts += 8
        return pts, f"NWS 严重度 {sev or '未知'}"
    if src == "who":
        return 30, "WHO 疾病暴发通报"
    if src == "kev":
        return (30, "已确认被利用且关联勒索软件") if sev else (18, "已确认被在野利用")
    if src == "nvd":
        pts = {"critical": 30, "high": 18, "medium": 6}.get(sev.lower(), 0)
        return pts, (f"CVSS {sev}" if sev else None)
    if src == "acled":
        f = int(item.get("fatalities") or 0)
        pts = 50 if f >= 50 else 35 if f >= 10 else 20 if f >= 1 else 5
        return pts, f"ACLED 报告死亡 {f} 人"
    if src == "reliefweb":
        st = str(item.get("status") or "").lower()
        return (35, "ReliefWeb 新告警") if st == "alert" else (15, "ReliefWeb 持续中的危机")
    if src == "ioda":
        return 20, "国家级互联网中断"
    if src == "eonet":
        detail = str(item.get("detail") or "").lower()
        pts = 22 if any(k in detail for k in ("severe storms", "volcanoes", "wildfires", "floods")) else 10
        return pts, (item.get("detail") or None)
    return 0, None


def score_item(item: dict, now: float | None = None) -> dict:
    """给一条事件打分，返回带 priority / level / reasons / tier 的新字典（不改原对象）。"""
    now = time.time() if now is None else now
    src = str(item.get("source") or "")
    tier, base, tier_label = SOURCE_TIERS.get(src, ("C", 5, "其他来源"))
    reasons = [f"{tier} 级信源：{tier_label}"]
    pts, why = _severity_points(item)
    if why:
        reasons.append(why)
    score = base + pts
    if item.get("category") in ("news", None) or src in ("gdelt", "unnews", "aljazeera"):
        # 新闻没有结构化严重度：按关键词类别加分，每一类只算一次，总加分封顶，防止标题党堆词
        title = str(item.get("title") or "")
        bonus, words = 0, []
        for rx, pts_kw in ((_CONFLICT, 20), (_HUMANITARIAN, 18), (_DISASTER, 15), (_CASUALTY, 15), (_BREAKING, 12)):
            m = rx.search(title)
            if m:
                bonus += pts_kw
                words.append(m.group(0).lower())
        if bonus:
            bonus = min(35, bonus)
            score += bonus
            reasons.append(f"突发关键词 +{bonus}：" + "、".join(dict.fromkeys(words)))
    outlets = int(item.get("cluster_size") or 1)
    if outlets > 1:
        # 多家独立媒体同时报道同一事件：每多一家 +CORROBORATION_PER_OUTLET，封顶 CORROBORATION_CAP。
        # 单家媒体的紧急新闻最高约 52（中），要 2–3 家以上同报才进入「高」，警铃不会被单条新闻刷屏。
        corr = min(CORROBORATION_CAP, CORROBORATION_PER_OUTLET * (outlets - 1))
        score += corr
        reasons.append(f"多源佐证 {outlets} 家 +{corr}")
    ts = item.get("time_ts")
    if isinstance(ts, (int, float)):
        # 时效衰减按类型：新闻几小时就过时，灾害/气象半天，卫生通报与人道危机以天计
        grace_h, per_h, cap = _DECAY.get(kind_of(item), (6, 1.0, 20))
        age_h = max(0.0, (now - ts) / 3600)
        decay = int(min(cap, max(0.0, age_h - grace_h) * per_h))
        if decay:
            score -= decay
            reasons.append(f"时效衰减 −{decay}")
    priority = int(max(0, min(100, score)))
    return {**item, "priority": priority, "level": level_of(priority), "tier": tier, "kind": kind_of(item), "reasons": reasons}


def nws_items(fc: dict, cap: int = 60) -> list[dict]:
    """把 NWS 活跃预警 GeoJSON 转成与实时情报流同形的条目。"""
    from datetime import datetime

    out: list[dict] = []
    for f in (fc or {}).get("features", [])[: cap * 3]:
        p = f.get("properties") or {}
        title = p.get("headline") or p.get("event")
        if not title:
            continue
        sent = p.get("sent") or p.get("effective")
        try:
            ts = datetime.fromisoformat(str(sent).replace("Z", "+00:00")).timestamp() if sent else None
        except ValueError:
            ts = None
        lat = lon = None
        geom = f.get("geometry") or {}
        try:
            ring = geom["coordinates"][0] if geom.get("type") == "Polygon" else geom["coordinates"][0][0]
            lon = sum(c[0] for c in ring) / len(ring)
            lat = sum(c[1] for c in ring) / len(ring)
        except (KeyError, IndexError, TypeError, ZeroDivisionError):
            pass
        out.append({
            "id": f"nws:{p.get('id') or title}"[:120],
            "category": "weather",
            "source": "nws",
            "source_name": "NWS",
            "title": str(title).strip(),
            "url": p.get("@id") if isinstance(p.get("@id"), str) else None,
            "time": sent,
            "time_ts": ts,
            "detail": p.get("areaDesc"),
            "lat": lat,
            "lon": lon,
            "severity": p.get("severity"),
            "urgency": p.get("urgency"),
        })
        if len(out) >= cap:
            break
    return out


def acled_items(events: list[dict], cap: int = 40) -> list[dict]:
    """ACLED 事件 → 情报流同形条目（只取有伤亡或战斗/爆炸类，按伤亡倒序）。"""
    from datetime import datetime

    rows = [e for e in events or [] if int(e.get("fatalities") or 0) > 0
            or str(e.get("type") or "") in ("Battles", "Explosions/Remote violence")]
    rows.sort(key=lambda e: int(e.get("fatalities") or 0), reverse=True)
    out = []
    for e in rows[:cap]:
        try:
            ts = datetime.fromisoformat(str(e.get("date"))).timestamp()
        except ValueError:
            ts = None
        place = " · ".join(x for x in (e.get("location"), e.get("country")) if x)
        head = e.get("sub_type") or e.get("type") or "Conflict event"
        out.append({"id": f"acled:{e.get('id')}", "category": "conflict", "source": "acled", "source_name": "ACLED",
                    "title": f"{head} · {place}" if place else head,
                    "url": None, "time": e.get("date"), "time_ts": ts, "detail": (e.get("notes") or "")[:200] or None,
                    "lat": e.get("lat"), "lon": e.get("lon"), "severity": None, "fatalities": e.get("fatalities")})
    return out


def reliefweb_items(disasters: list[dict], cap: int = 40) -> list[dict]:
    """ReliefWeb 灾害/危机 → 情报流同形条目。"""
    from datetime import datetime

    out = []
    for d in (disasters or [])[:cap]:
        raw = d.get("date")
        try:
            ts = datetime.fromisoformat(str(raw).replace("Z", "+00:00")).timestamp() if raw else None
        except ValueError:
            ts = None
        if not d.get("name"):
            continue
        out.append({"id": f"reliefweb:{d.get('id')}", "category": "humanitarian", "source": "reliefweb",
                    "source_name": "ReliefWeb", "title": d.get("name"), "url": d.get("url"), "time": raw,
                    "time_ts": ts, "detail": d.get("country"), "lat": d.get("lat"), "lon": d.get("lon"),
                    "severity": None, "status": d.get("status"), "types": d.get("types") or []})
    return out


def rank_alerts(items: list[dict], *, min_level: str = "high", limit: int = 30, now: float | None = None) -> list[dict]:
    """打分、按最低等级过滤、按 (priority, 时间) 倒序。"""
    floor = dict(LEVELS).get(min_level, 55)
    scored = [score_item(it, now) for it in items]
    kept = [it for it in scored if it["priority"] >= floor]
    kept.sort(key=lambda it: (it["priority"], it.get("time_ts") or 0), reverse=True)
    return kept[:limit]
