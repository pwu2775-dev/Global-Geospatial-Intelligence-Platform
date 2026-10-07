"""航空事故 / 海难（含遇难人数）记录图层的数据服务。

数据源：Wikidata（CC0）SPARQL 端点。取"航空事故"（Q744913 及子类）与"海难"（Q2620513 海事灾难、
Q906512 沉船事件、Q30880545 沉没事件及子类）里有坐标的条目，附事发日期（P585）与死亡人数（P1120）。

**覆盖范围必须如实说明**：这是维基数据里有人整理过的**知名事故**（航空约 1.9 千条、海难约 3 百条），
不是官方事故数据库——没有、也不能代表某国/某年的全部事故。ASN（航空安全网）、IOM 迁徙者遇难库
都对程序化访问返回 403，NTSB 的在线查询接口也调不通，故不可用。Wikimedia 要求 SPARQL 客户端带可联系的 UA。
"""

from __future__ import annotations

import re
import time

import httpx

SPARQL_URL = "https://query.wikidata.org/sparql"
USER_AGENT = "GGIP/1.0 (https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform; open-data map layer)"
TTL_S = 24 * 3600
ATTRIBUTION = "Wikidata（CC0）。仅收录有人整理过的知名事故，非官方事故数据库，不代表全部事故；死亡人数以条目记载为准，可能缺失。"

KINDS = {
    "aviation": ["wd:Q744913"],
    "maritime": ["wd:Q2620513", "wd:Q906512", "wd:Q30880545"],
}

_POINT = re.compile(r"^\s*Point\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)\s*$")
_QID = re.compile(r"^Q\d+$")


def build_queries(kind: str) -> list[str]:
    """每个类单独一条查询：把几个类塞进同一个 VALUES 再做 P279* 传递闭包，Wikidata 会 504（实测），分开各 1 秒左右。"""
    if kind not in KINDS:
        raise ValueError(f"未知类型: {kind}")
    return [
        "SELECT ?i ?iLabel ?c ?d ?deaths WHERE { "
        f"?i wdt:P31/wdt:P279* {cls} ; wdt:P625 ?c . "
        "OPTIONAL { ?i wdt:P585 ?d } OPTIONAL { ?i wdt:P1120 ?deaths } "
        'SERVICE wikibase:label { bd:serviceParam wikibase:language "zh,zh-hans,zh-hant,en". } }'
        for cls in KINDS[kind]
    ]


def _num(v):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return int(n) if n >= 0 and n == int(n) else None


def parse_bindings(bindings: list[dict], kind: str) -> list[dict]:
    """SPARQL 结果行 → GeoJSON 要素。同一条目的多行合并（死亡人数取最大、日期取最早）。"""
    merged: dict[str, dict] = {}
    for r in bindings:
        qid = (r.get("i", {}).get("value") or "").rsplit("/", 1)[-1]
        name = r.get("iLabel", {}).get("value") or ""
        if not _QID.match(qid) or not name or _QID.match(name):
            continue
        m = _POINT.match(r.get("c", {}).get("value") or "")
        if not m:
            continue
        lon, lat = float(m.group(1)), float(m.group(2))
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            continue
        date = (r.get("d", {}).get("value") or "")[:10] or None
        deaths = _num(r.get("deaths", {}).get("value"))
        cur = merged.get(qid)
        if cur is None:
            merged[qid] = {"qid": qid, "name": name, "lon": lon, "lat": lat, "date": date, "deaths": deaths}
        else:
            if deaths is not None and (cur["deaths"] is None or deaths > cur["deaths"]):
                cur["deaths"] = deaths
            if date and (cur["date"] is None or date < cur["date"]):
                cur["date"] = date
    feats = []
    for v in merged.values():
        year = int(v["date"][:4]) if v["date"] and v["date"][:4].isdigit() else None
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [v["lon"], v["lat"]]},
            "properties": {"qid": v["qid"], "name": v["name"], "date": v["date"], "year": year,
                           "deaths": v["deaths"], "kind": kind, "url": f"https://www.wikidata.org/wiki/{v['qid']}"},
        })
    return feats


async def _run_query(query: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=90, headers={"User-Agent": USER_AGENT, "Accept": "application/sparql-results+json"}) as c:
        r = await c.get(SPARQL_URL, params={"query": query})
        r.raise_for_status()
        return r.json()["results"]["bindings"]


_cache: dict[str, tuple[float, list[dict]]] = {}


def _reset_cache() -> None:
    _cache.clear()


def _expire_cache() -> None:
    for k, (_, v) in list(_cache.items()):
        _cache[k] = (0.0, v)


async def get_features(kind: str) -> tuple[list[dict], bool]:
    """返回 (要素列表, 是否为过期缓存)。上游失败且有旧缓存则沿用旧的；没有旧缓存则抛出。"""
    now = time.time()
    hit = _cache.get(kind)
    if hit and now - hit[0] < TTL_S:
        return hit[1], False
    try:
        rows: list[dict] = []
        for q in build_queries(kind):
            rows += await _run_query(q)
        feats = parse_bindings(rows, kind)
    except Exception:
        if hit:
            return hit[1], True
        raise
    _cache[kind] = (now, feats)
    return feats, False
