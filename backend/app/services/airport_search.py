"""机场检索（OurAirports 全量要素上的打分匹配）。数据为英文名，不支持中文查询。"""

from __future__ import annotations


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
    out = []
    for _, f in scored[:limit]:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"]
        out.append({**p, "lon": lon, "lat": lat})
    return out
