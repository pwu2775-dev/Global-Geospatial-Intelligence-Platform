"""天地图行政区划边界：按选区取"选区覆盖的地市 + 其下区县"的官方边界多边形。

接口：天地图 V2 行政区划查询 `GET /v2/administrative?keyword=&childLevel=&extensions=true&tk=`
（V1 的 `/administrative?postStr=` 已于 2024-06-30 下线，且在本网络下被 WAF 直接 418）。
返回的边界是 WKT（POLYGON / MULTIPOLYGON，经度在前），这里转成 GeoJSON。

如何由"选区"找到行政区：天地图没有"按范围查行政区"的接口，所以对选区的中心点与四个
内缩角点做**逆地理编码**，取得各点所属的地市编码，去重后各查一次（childLevel=1，连同其下区县）。
这样选区跨两个地市时两边都能拿到，而不是只拿到中心点那一个。

覆盖范围：天地图只有中国境内的行政区划；选区在境外时所有采样点都查不到，如实报错，
不拿 OSM 数据冒充"天地图官方"。
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Awaitable, Callable, Sequence
from typing import Any

import httpx

from app.services.key_store import key_store, request_with_rotation

_API = "http://api.tianditu.gov.cn"
# 控制台里常创建"浏览器端"密钥：服务端按 User-Agent 判断，非浏览器 UA 会被 403（见 map.py 瓦片代理的同款说明）
_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Referer": "https://map.tianditu.gov.cn/",
}
MAX_CITIES = 6          # 一个 ≤3° 的选区最多跨几个地市；封顶防止异常选区打爆配额
MAX_COUNTIES = 40       # 区县要逐个单独查边界（childLevel=1 的返回里区县没有 boundary），同样封顶
CENTER_PAD_DEG = 0.25   # 区县只有中心点可预筛：中心落在"选区外扩 0.25°"内才去取边界
LEVEL_NAMES = {5: "国家", 4: "省级", 3: "地市级", 2: "区县级"}

# 天地图按"每秒请求数"限流：连续十几次请求就会收到 429，停一小会儿即恢复（实测）。
# 所以请求之间留间隔，并在 429 时就地退避重试——不能直接交给 request_with_rotation，
# 它会把 429 当成"密钥额度耗尽"去轮换/标记失效，而这里只是瞬时限流。
MIN_GAP_S = 0.25
BACKOFF_S = (1.5, 3.0, 6.0)

# 取数函数签名（测试里替换成假实现，不触网）：
#   geocode(lon, lat) -> {"city_code","county_code","province_code"} 或 None（点不在中国境内）
#   query(keyword, child_level) -> 上游 JSON 的 data 字段（含 district 列表）
Geocode = Callable[[float, float], Awaitable[dict | None]]
Query = Callable[[str, int], Awaitable[dict]]


class TiandituUnavailable(RuntimeError):
    """未配置密钥或上游拒绝；与"选区没有数据"区分开，给用户不同的提示。"""


# ── WKT → GeoJSON ────────────────────────────────────────────────────────────

_NUM_PAIR = re.compile(r"\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s+(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*")


def _parse_ring(text: str) -> list[list[float]]:
    ring: list[list[float]] = []
    for part in text.split(","):
        m = _NUM_PAIR.fullmatch(part)
        if not m:
            raise ValueError(f"无法解析的坐标: {part.strip()[:30]!r}")
        ring.append([float(m.group(1)), float(m.group(2))])
    return ring


def _split_top(text: str) -> list[str]:
    """把 "(a),(b)" 按最外层括号切成 ["a","b"]（不处理更深嵌套，调用方逐层剥）。"""
    parts: list[str] = []
    depth, start = 0, 0
    for i, ch in enumerate(text):
        if ch == "(":
            if depth == 0:
                start = i + 1
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                parts.append(text[start:i])
    return parts


def parse_wkt(wkt: str) -> dict:
    """POLYGON / MULTIPOLYGON 的 WKT → GeoJSON geometry。其它类型抛 ValueError。"""
    s = (wkt or "").strip()
    head, _, body = s.partition("(")
    kind = head.strip().upper()
    body = "(" + body
    if kind == "POLYGON":
        rings = [_parse_ring(r) for r in _split_top(body[1:-1])]
        return {"type": "Polygon", "coordinates": rings}
    if kind == "MULTIPOLYGON":
        polys = [[_parse_ring(r) for r in _split_top(poly)] for poly in _split_top(body[1:-1])]
        return {"type": "MultiPolygon", "coordinates": polys}
    raise ValueError(f"不支持的几何类型: {kind or '空'}")


def geometry_bbox(geometry: dict) -> tuple[float, float, float, float]:
    xs: list[float] = []
    ys: list[float] = []

    def walk(node: Any) -> None:
        if node and isinstance(node[0], (int, float)):
            xs.append(node[0])
            ys.append(node[1])
        else:
            for child in node:
                walk(child)

    walk(geometry["coordinates"])
    return min(xs), min(ys), max(xs), max(ys)


def _intersects(a: Sequence[float], b: Sequence[float]) -> bool:
    return not (a[2] < b[0] or b[2] < a[0] or a[3] < b[1] or b[3] < a[1])


# ── 上游调用 ─────────────────────────────────────────────────────────────────

async def with_backoff(send: Callable[[], Awaitable[httpx.Response]],
                       sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep) -> httpx.Response:
    """429 时按 BACKOFF_S 退避重试；其它状态码原样返回。用尽重试仍是 429 就返回最后一次响应。"""
    resp = await send()
    for delay in BACKOFF_S:
        if resp.status_code != 429:
            break
        await sleep(delay)
        resp = await send()
    return resp


async def _get_json(path: str, params: dict) -> httpx.Response | None:
    async def call(tk: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=30, headers=_HEADERS, follow_redirects=True) as c:
            await asyncio.sleep(MIN_GAP_S)
            return await with_backoff(lambda: c.get(f"{_API}{path}", params={**params, "tk": tk}))

    return await request_with_rotation("tianditu", call)


def _require_key() -> None:
    if not key_store.is_configured("tianditu"):
        raise TiandituUnavailable("未配置天地图密钥（TIANDITU_API_KEY 或「密钥」面板），请先配置后再下载")


def _ok(resp: httpx.Response | None, what: str) -> dict:
    if resp is None:
        raise TiandituUnavailable("未配置天地图密钥")
    if resp.status_code != 200 or "json" not in resp.headers.get("content-type", ""):
        hint = "请求过于频繁，稍后重试" if resp.status_code == 429 else "请检查密钥类型/白名单/额度"
        raise TiandituUnavailable(f"天地图{what}被上游拒绝（HTTP {resp.status_code}），{hint}")
    return resp.json()


async def default_geocode(lon: float, lat: float) -> dict | None:
    import json as _json

    _require_key()
    resp = await _get_json("/geocoder", {"postStr": _json.dumps({"lon": lon, "lat": lat, "ver": 1}), "type": "geocode"})
    body = _ok(resp, "逆地理编码")
    comp = ((body.get("result") or {}).get("addressComponent")) or {}
    if not (comp.get("city_code") or comp.get("county_code")):
        return None
    return {"city_code": comp.get("city_code") or None, "county_code": comp.get("county_code") or None,
            "province_code": comp.get("province_code") or None}


async def default_query(keyword: str, child_level: int) -> dict:
    _require_key()
    resp = await _get_json("/v2/administrative",
                           {"keyword": keyword, "childLevel": child_level, "extensions": "true"})
    body = _ok(resp, "行政区划查询")
    return body.get("data") or {}


# ── 组装 ─────────────────────────────────────────────────────────────────────

def _feature(d: dict, parent_gb: str | None) -> dict | None:
    wkt = d.get("boundary")
    if not wkt:
        return None
    try:
        geometry = parse_wkt(wkt)
    except ValueError:
        return None
    level = d.get("level")
    return {
        "type": "Feature",
        "properties": {
            "name": d.get("name"), "gb": d.get("gb"), "level": level,
            "level_name": LEVEL_NAMES.get(level, ""), "parent_gb": parent_gb,
            "center": d.get("center"), "source": "天地图",
        },
        "geometry": geometry,
    }


def _center_near(center: Any, bbox: Sequence[float]) -> bool:
    if not isinstance(center, dict) or "lng" not in center or "lat" not in center:
        return False
    w, s, e, n = bbox
    return (w - CENTER_PAD_DEG <= center["lng"] <= e + CENTER_PAD_DEG
            and s - CENTER_PAD_DEG <= center["lat"] <= n + CENTER_PAD_DEG)


def sample_points(bbox: Sequence[float]) -> list[tuple[float, float]]:
    """中心 + 四个向内缩 10% 的角点（角点贴边会落到邻近行政区，缩进来更接近"选区内部"）。"""
    w, s, e, n = bbox
    dx, dy = (e - w) * 0.1, (n - s) * 0.1
    return [((w + e) / 2, (s + n) / 2), (w + dx, s + dy), (e - dx, s + dy), (w + dx, n - dy), (e - dx, n - dy)]


async def fetch_admin_collection(
    bbox: Sequence[float], progress: dict | None = None,
    geocode: Geocode | None = None, query: Query | None = None,
) -> dict:
    """返回 GeoJSON FeatureCollection：选区覆盖的地市及其下与选区相交的区县。"""
    geocode = geocode or default_geocode
    query = query or default_query
    progress = progress if progress is not None else {}

    progress["message"] = "正在定位选区所属的行政区…"
    cities: dict[str, None] = {}     # 用 dict 保序去重
    counties: dict[str, None] = {}   # 没有地市编码的点（直辖县级市等）退而求其次按区县查
    for lon, lat in sample_points(bbox):
        hit = await geocode(lon, lat)
        if not hit:
            continue
        if hit.get("city_code"):
            cities[str(hit["city_code"])] = None
        elif hit.get("county_code"):
            counties[str(hit["county_code"])] = None
    if not cities and not counties:
        raise ValueError("选区内没有天地图行政区划（天地图只覆盖中国境内，请选择中国境内的区域）")

    features: dict[str, dict] = {}
    pending: dict[str, str] = {}     # 区县 gb → 所属地市 gb（待取边界）
    targets = [(code, 1) for code in list(cities)[:MAX_CITIES]] + [(code, 0) for code in counties]
    total = len(targets)
    for i, (code, child_level) in enumerate(targets, 1):
        progress["message"] = f"正在取天地图行政区划边界（地市 {i}/{total}）…"
        data = await query(code, child_level)
        for d in data.get("district") or []:
            parent = _feature(d, None)
            if parent:
                features.setdefault(str(d.get("gb")), parent)
            for child in d.get("children") or []:
                if _center_near(child.get("center"), bbox):
                    pending.setdefault(str(child.get("gb")), str(d.get("gb")))

    for j, (gb, parent_gb) in enumerate(list(pending.items())[:MAX_COUNTIES], 1):
        if gb in features:
            continue
        progress["message"] = f"正在取区县边界（{j}/{min(len(pending), MAX_COUNTIES)}）…"
        data = await query(gb, 0)
        for d in data.get("district") or []:
            if str(d.get("gb")) != gb:      # 以编码精确匹配，防止上游模糊命中到别的区
                continue
            feat = _feature(d, parent_gb)
            if feat and _intersects(geometry_bbox(feat["geometry"]), bbox):
                features[gb] = feat
    if not features:
        raise ValueError("天地图未返回该选区的行政区划边界")
    return {"type": "FeatureCollection", "features": list(features.values())}
