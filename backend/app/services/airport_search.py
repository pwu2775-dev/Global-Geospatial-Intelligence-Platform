"""机场检索（OurAirports 全量要素上的打分匹配）。数据为英文名，不支持中文查询。"""

from __future__ import annotations

# "热门"排序是启发式，不是客流排名：OurAirports 里根本没有旅客量或起降量字段。
# 依据只取该数据集真实存在的元数据——是否有定期航班 > 是否有 IATA 代码 > 机场等级 >
# 跑道数。多条跑道、有 IATA、有定期航班的大型枢纽会自然排到前面。
POPULARITY_NOTE = (
    "排序为启发式：有定期航班 > 有 IATA 代码 > 机场等级 > 跑道数。"
    "OurAirports 不含客流/起降量数据，这不是旅客吞吐量排名。"
)

AIRPORT_TYPES = ("large_airport", "medium_airport", "small_airport", "heliport", "seaplane_base")


def _flatten(f: dict) -> dict:
    p = f["properties"]
    lon, lat = f["geometry"]["coordinates"]
    return {**p, "lon": lon, "lat": lat}


def _score(p: dict, q: str) -> int:
    ident = (p.get("ident") or "").lower()
    iata = (p.get("iata") or "").lower()
    name = (p.get("name") or "").lower()
    city = (p.get("city") or "").lower()
    if q == iata or q == ident:
        s = 100
    elif iata.startswith(q) or ident.startswith(q):
        s = 80
    elif name.startswith(q) or city.startswith(q):
        s = 60
    elif q in name or q in city:
        s = 40
    else:
        return 0
    return s + 5 * int(p.get("rank") or 0) + (3 if p.get("sched") else 0)


def search(features: list[dict], query: str, limit: int = 20) -> list[dict]:
    q = (query or "").strip().lower()
    if len(q) < 2:
        return []
    scored = []
    for f in features:
        p = f.get("properties") or {}
        s = _score(p, q)
        if s:
            scored.append((s, f))
    scored.sort(key=lambda t: (-t[0], (t[1]["properties"].get("ident") or "")))
    return [_flatten(f) for _, f in scored[:limit]]


def _popularity(p: dict) -> tuple:
    return (
        1 if p.get("sched") else 0,
        1 if p.get("iata") else 0,
        int(p.get("rank") or 0),
        int(p.get("nrwy") or 0),
    )


def _matches(p: dict, type_: str, country: str, sched: bool, iata_only: bool) -> bool:
    if type_ and (p.get("type") or "") != type_:
        return False
    if country and (p.get("country") or "").upper() != country.upper():
        return False
    if sched and not p.get("sched"):
        return False
    if iata_only and not p.get("iata"):
        return False
    return True


def country_facet(features: list[dict]) -> list[dict]:
    """按 ISO 国家码统计机场数（降序），供筛选器列出有数据的国家。"""
    counts: dict[str, int] = {}
    for f in features:
        code = (f.get("properties") or {}).get("country")
        if code:
            counts[code] = counts.get(code, 0) + 1
    return [{"code": c, "count": n}
            for c, n in sorted(counts.items(), key=lambda t: (-t[1], t[0]))]


def browse(
    features: list[dict], query: str = "", type_: str = "", country: str = "",
    sched: bool = False, iata_only: bool = False, limit: int = 50, offset: int = 0,
) -> tuple[list[dict], int]:
    """筛选 + 排序 + 分页，返回 (当前页, 过滤后总数)。

    排序口径随输入而变，且要在响应里如实说明：
      · 有关键词 → 按相关度（与 /airports/search 同一套 _score）
      · 无关键词 → 按"热门"启发式（见 POPULARITY_NOTE）
    """
    q = (query or "").strip().lower()
    rows = [f for f in features if _matches(f.get("properties") or {}, type_, country, sched, iata_only)]

    if len(q) >= 2:
        scored = []
        for f in rows:
            s = _score(f["properties"], q)
            if s:
                scored.append((s, f))
        scored.sort(key=lambda t: (-t[0], (t[1]["properties"].get("ident") or "")))
        rows = [f for _, f in scored]
    else:
        # 全部取负 → 元组升序即等价于按热门降序；ident 兜底保证分页稳定不重不漏
        rows.sort(key=lambda f: (
            tuple(-v for v in _popularity(f["properties"])),
            (f["properties"].get("ident") or ""),
        ))

    total = len(rows)
    page = rows[offset: offset + max(0, limit)] if limit > 0 else []
    return [_flatten(f) for f in page], total
