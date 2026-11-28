"""人道主义 / 冲突事件信源聚合。

- ACLED：武装冲突事件（战斗/爆炸/抗议等，含伤亡数与精确经纬度）。
  需免费注册后以 OAuth2 密码模式取 token（.env: ACLED_USERNAME / ACLED_PASSWORD）。
- ReliefWeb：联合国 OCHA 灾害与人道主义危机通报。
  v2 接口需经审批的 appname（.env: RELIEFWEB_APPNAME），申请免费。
- WHO：疾病暴发通报（Disease Outbreak News），完全免密钥；
  但其数据无地理字段，国名嵌在标题中，需按国名词典解析后落图。

三者均在缺少凭据/不可达时优雅降级为空并附说明，不影响其它功能。
"""

from __future__ import annotations

import asyncio
import html
import logging
import re
import time
from datetime import datetime, time as datetime_time, timezone
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import APIRouter, Query

from app.core.bounded_cache import BoundedLRUCache
from app.api.v1._errors import client_error, upstream_error
from app.services import local_data
from app.services.key_store import key_store, request_with_rotation

router = APIRouter(prefix="/humanitarian", tags=["humanitarian"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
# 键含 acled country 自由文本/reliefweb status/sentinel2/cbers bbox → 必须封顶（审查报告 2.27）；
# max_age 取内存读取 TTL 最大值（vantor 事件 7 天）
_cache = BoundedLRUCache(256, max_age=7 * 86400)
_log = logging.getLogger(__name__)

# Earth Search 的检索、缩略图和 Sentinel COG 均为公开只读资源；这里仍按域名白名单
# 过滤 STAC 资产，避免把不受信任的 asset href 直接交给浏览器。
_SENTINEL_STAC_SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
_SENTINEL_ALLOWED_HOSTS = ("earth-search.aws.element84.com", "sentinel-cogs.s3.us-west-2.amazonaws.com")
_SENTINEL_MAX_SPAN_DEGREES = 3.0
_SENTINEL_CACHE_SECONDS = 900
_sentinel_inflight: dict[str, "asyncio.Future[dict]"] = {}

_CBERS4A_STAC_SEARCH_URL = "https://data.inpe.br/bdc/stac/v1/search"
_CBERS4A_ALLOWED_HOSTS = ("data.inpe.br",)
_CBERS4A_MAX_SPAN_DEGREES = 3.0
_CBERS4A_CACHE_SECONDS = 900
_cbers4a_inflight: dict[str, "asyncio.Future[dict]"] = {}

_VANTOR_CATALOG_URL = "https://maxar-opendata.s3.amazonaws.com/events/catalog.json"
_VANTOR_ALLOWED_HOSTS = ("maxar-opendata.s3.amazonaws.com",)
_VANTOR_EVENTS_CACHE_SECONDS = 7 * 86400
_VANTOR_ACQUISITION_CACHE_SECONDS = 60
_vantor_events_inflight: "asyncio.Future[list[dict]] | None" = None
_vantor_event_links: dict[str, list[str]] = {}

# 国名词典（含官方名/通用名/别名 + 质心坐标），用于 WHO 标题地名解析与国名归一
_COUNTRIES_URLS = [
    "https://cdn.jsdelivr.net/gh/mledoze/countries@master/countries.json",
    "https://fastly.jsdelivr.net/gh/mledoze/countries@master/countries.json",
]

_ACLED_TOKEN_URL = "https://acleddata.com/oauth/token"
_ACLED_READ_URL = "https://acleddata.com/api/acled/read"
_RELIEFWEB_URL = "https://api.reliefweb.int/v2/disasters"
_WHO_DON_URL = "https://www.who.int/api/news/diseaseoutbreaknews"


def _strip_html(s: str | None) -> str:
    if not s:
        return ""
    return html.unescape(re.sub(r"<[^>]+>", " ", s)).replace("\xa0", " ").strip()


# ── 国名词典 ──────────────────────────────────────────────────────────────────

async def _country_index() -> list[tuple[str, dict]]:
    """[(小写国名/别名, {code,name,lat,lon}) …]，按名称长度降序（长名优先匹配，
    避免 "Congo" 抢占 "Democratic Republic of the Congo"）。"""
    key, now = "hum:countries", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 86400:
        return hit[1]  # type: ignore[return-value]
    # 已下载到本地就直接读盘（「本地数据」面板的 countries-meta），省掉每次重启后的重下
    data = await local_data.read_local_json("countries-meta")
    if not isinstance(data, list):
        data = None
        async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as c:
            for url in _COUNTRIES_URLS:
                try:
                    r = await c.get(url)
                    if r.status_code == 200:
                        data = r.json()
                        break
                except (httpx.HTTPError, ValueError):
                    continue
    if not isinstance(data, list):
        stale = _cache.get(key)
        return stale[1] if stale else []  # type: ignore[return-value]

    idx: dict[str, dict] = {}
    for c in data:
        ll = c.get("latlng") or []
        if len(ll) != 2:
            continue
        meta = {
            "code": c.get("cca2"),
            "name": (c.get("name") or {}).get("common"),
            "lat": float(ll[0]),
            "lon": float(ll[1]),
        }
        names = [
            (c.get("name") or {}).get("common"),
            (c.get("name") or {}).get("official"),
            *[a for a in (c.get("altSpellings") or []) if len(a) > 3],  # 跳过 2 字母码，误匹配率高
        ]
        for n in names:
            if n and len(n) >= 4:
                idx.setdefault(n.lower(), meta)
    out = sorted(idx.items(), key=lambda kv: -len(kv[0]))
    _cache[key] = (now, out)
    return out


async def _geoparse(text: str, limit: int = 3) -> list[dict]:
    """从自由文本中提取国家（按词边界匹配，长名优先，去重）。"""
    idx = await _country_index()
    low = (text or "").lower()
    found: list[dict] = []
    seen: set[str] = set()
    taken: list[tuple[int, int]] = []       # 已匹配区间，防止子串重复命中
    for name, meta in idx:
        pos = low.find(name)
        if pos < 0:
            continue
        # 词边界校验
        if pos > 0 and low[pos - 1].isalpha():
            continue
        end = pos + len(name)
        if end < len(low) and low[end].isalpha():
            continue
        if any(pos >= a and end <= b for a, b in taken):
            continue
        code = meta.get("code")
        if code in seen:
            continue
        seen.add(code)
        taken.append((pos, end))
        found.append(meta)
        if len(found) >= limit:
            break
    return found


# ── ACLED（武装冲突事件）──────────────────────────────────────────────────────

async def _acled_token() -> str | None:
    """OAuth2 密码模式取 access_token（缓存至过期前 60s）；账号额度耗尽/失效时自动轮换。"""
    if not key_store.is_configured("acled"):
        return None
    key, now = "hum:acled:token", time.time()
    hit = _cache.get(key)
    if hit and now < hit[0]:
        return hit[1]  # type: ignore[return-value]
    pool_size = len(key_store.user_keys("acled")) or 1
    for _ in range(pool_size):
        values, _origin = key_store.get_active("acled")
        user, pw = (values or {}).get("username", ""), (values or {}).get("password", "")
        if not user or not pw:
            return None
        try:
            async with httpx.AsyncClient(timeout=25, headers=_UA, follow_redirects=True) as c:
                r = await c.post(_ACLED_TOKEN_URL, data={
                    "grant_type": "password", "username": user, "password": pw, "client_id": "acled",
                })
        except httpx.HTTPError:
            return None
        if r.status_code in (401, 403, 429):
            if not key_store.report_failure("acled", f"HTTP {r.status_code}"):
                return None
            continue
        try:
            r.raise_for_status()
            j = r.json()
        except (httpx.HTTPError, ValueError):
            return None
        tok = j.get("access_token")
        if not tok:
            return None
        _cache[key] = (now + max(60, int(j.get("expires_in") or 3600)) - 60, tok)
        return tok
    return None


@router.get("/acled")
async def acled_events(
    days: int = Query(30, ge=1, le=180, description="回溯天数"),
    country: str = Query("", max_length=60),
    limit: int = Query(600, ge=1, le=2000),
):
    """ACLED 武装冲突事件（战斗/爆炸/暴力事件/抗议等，含经纬度与伤亡数）。"""
    token = await _acled_token()
    if not token:
        return {"events": [], "enabled": False,
                "note": "未配置 ACLED_USERNAME / ACLED_PASSWORD。"
                        "免费注册：https://acleddata.com/register/ ，随后填入根目录 .env 即可启用。"}
    key = f"hum:acled:{days}:{country}:{limit}"
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 900:      # 15 分钟
        return hit[1]
    import datetime as _dt
    start = (_dt.date.today() - _dt.timedelta(days=days)).isoformat()
    params: dict = {"event_date": start, "event_date_where": ">=", "limit": limit}
    if country:
        params["country"] = country
    try:
        async with httpx.AsyncClient(timeout=40, headers={**_UA, "Authorization": f"Bearer {token}"},
                                     follow_redirects=True) as c:
            r = await c.get(_ACLED_READ_URL, params=params)
            r.raise_for_status()
            j = r.json()
    except (httpx.HTTPError, ValueError):
        return {"events": [], "enabled": True, "note": "ACLED 暂不可达。"}

    out = []
    for e in (j.get("data") or []):
        try:
            lat, lon = float(e.get("latitude")), float(e.get("longitude"))
        except (TypeError, ValueError):
            continue
        out.append({
            "id": e.get("event_id_cnty"),
            "date": e.get("event_date"),
            "type": e.get("event_type"),
            "sub_type": e.get("sub_event_type"),
            "actor1": e.get("actor1"),
            "actor2": e.get("actor2"),
            "country": e.get("country"),
            "admin1": e.get("admin1"),
            "location": e.get("location"),
            "fatalities": int(e.get("fatalities") or 0),
            "notes": (e.get("notes") or "")[:600],
            "source": e.get("source"),
            "lat": lat, "lon": lon,
        })
    res = {"events": out, "enabled": True, "count": len(out), "source": "ACLED"}
    _cache[key] = (now, res)
    return res


# ── ReliefWeb（联合国灾害通报）────────────────────────────────────────────────

@router.get("/reliefweb")
async def reliefweb_disasters(
    status: str = Query("alert,ongoing", description="alert / ongoing / past，逗号分隔"),
    limit: int = Query(200, ge=1, le=500),
):
    """ReliefWeb（UN OCHA）灾害与人道主义危机（含国家坐标）。"""
    if not key_store.is_configured("reliefweb"):
        return {"disasters": [], "enabled": False,
                "note": "未配置 RELIEFWEB_APPNAME。ReliefWeb v2 需经审批的 appname，"
                        "免费申请：https://apidoc.reliefweb.int/parameters#appname"}
    key = f"hum:rw:{status}:{limit}"
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 1800:     # 30 分钟
        return hit[1]

    conditions: list[tuple[str, str]] = []
    for i, st in enumerate([s.strip() for s in status.split(",") if s.strip()]):
        conditions.append((f"filter[conditions][0][conditions][{i}][field]", "status"))
        conditions.append((f"filter[conditions][0][conditions][{i}][value]", st))
    conditions.append(("filter[conditions][0][operator]", "OR"))

    async def _call(appname: str) -> httpx.Response:
        params: list[tuple[str, str]] = [
            ("appname", appname), ("profile", "full"), ("limit", str(limit)),
            ("sort[]", "date:desc"), *conditions,
        ]
        async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as c:
            return await c.get(_RELIEFWEB_URL, params=params)

    try:
        r = await request_with_rotation("reliefweb", _call, field="appname")
        if r is None:
            return {"disasters": [], "enabled": False, "note": "未配置 RELIEFWEB_APPNAME"}
        r.raise_for_status()
        j = r.json()
    except (httpx.HTTPError, ValueError):
        return {"disasters": [], "enabled": True, "note": "ReliefWeb 暂不可达。"}

    out = []
    for d in (j.get("data") or []):
        f = d.get("fields") or {}
        lat = lon = None
        cname = None
        for ct in (f.get("country") or []):
            loc = ct.get("location") or {}
            if loc.get("lat") is not None:
                lat, lon = float(loc["lat"]), float(loc["lon"])
                cname = ct.get("name")
                break
        if lat is None:
            continue
        out.append({
            "id": d.get("id"),
            "name": f.get("name"),
            "status": (f.get("status") or ""),
            "date": (f.get("date") or {}).get("created"),
            "country": cname,
            "types": [t.get("name") for t in (f.get("type") or [])],
            "url": f.get("url"),
            "description": _strip_html(f.get("description"))[:600],
            "lat": lat, "lon": lon,
        })
    res = {"disasters": out, "enabled": True, "count": len(out), "source": "ReliefWeb (UN OCHA)"}
    _cache[key] = (now, res)
    return res


# ── WHO（疾病暴发通报）────────────────────────────────────────────────────────

@router.get("/who")
async def who_outbreaks(limit: int = Query(60, ge=1, le=200)):
    """WHO 疾病暴发通报（Disease Outbreak News）。免密钥；
    原始数据无地理字段，故按标题中的国名解析出坐标后落图。"""
    key, now = f"hum:who:{limit}", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 3600:     # 1 小时
        return hit[1]
    try:
        async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as c:
            r = await c.get(_WHO_DON_URL, params={
                "$orderby": "PublicationDateAndTime desc", "$top": limit,
            })
            r.raise_for_status()
            j = r.json()
    except (httpx.HTTPError, ValueError):
        return {"outbreaks": [], "note": "WHO 暂不可达。"}

    out = []
    for it in (j.get("value") or []):
        title = (it.get("Title") or "").strip()
        if not title:
            continue
        countries = await _geoparse(title)
        summary = _strip_html(it.get("Summary")) or _strip_html(it.get("Overview"))
        url = it.get("ItemDefaultUrl") or ""
        item = {
            "id": it.get("Id"),
            "title": title,
            "date": it.get("PublicationDateAndTime") or it.get("PublicationDate"),
            "summary": summary[:600],
            "url": f"https://www.who.int/emergencies/disease-outbreak-news/item{url}" if url else None,
            "countries": [c["name"] for c in countries],
            # 主国家坐标用于落图；无法解析出国家的条目仅在列表中呈现
            "lat": countries[0]["lat"] if countries else None,
            "lon": countries[0]["lon"] if countries else None,
        }
        out.append(item)
    res = {"outbreaks": out, "count": len(out),
           "mapped": sum(1 for o in out if o["lat"] is not None),
           "source": "WHO Disease Outbreak News"}
    _cache[key] = (now, res)
    return res


# ── Sentinel-2 逐场景目录 ──────────────────────────────────────────────────────

def _sentinel_datetime(value: str, *, end: bool) -> str | None:
    """将日期或 ISO 8601 时间规范为 UTC；日期末端含当天完整时间。"""
    try:
        raw = value.strip()
        if len(raw) == 10:
            parsed = datetime.combine(datetime.fromisoformat(raw).date(), datetime_time.max if end else datetime_time.min)
        else:
            parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        else:
            parsed = parsed.astimezone(timezone.utc)
        return parsed.replace(microsecond=0).isoformat().replace("+00:00", "Z")
    except ValueError:
        return None


def _safe_sentinel_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = urlparse(value)
    if parsed.scheme != "https" or parsed.hostname not in _SENTINEL_ALLOWED_HOSTS:
        return None
    return value


def _sentinel_scene(feature: dict) -> dict | None:
    props = feature.get("properties") or {}
    captured_at = props.get("datetime") or props.get("start_datetime")
    geometry = feature.get("geometry")
    scene_id = feature.get("id")
    if not isinstance(scene_id, str) or not isinstance(captured_at, str) or not isinstance(geometry, dict):
        return None
    cloud = props.get("eo:cloud_cover")
    try:
        cloud_cover = float(cloud) if cloud is not None else None
    except (TypeError, ValueError):
        cloud_cover = None
    assets = feature.get("assets") or {}
    thumbnail = _safe_sentinel_url((assets.get("thumbnail") or {}).get("href"))
    return {
        "id": scene_id,
        "captured_at": captured_at,
        "cloud_cover": cloud_cover,
        "thumbnail_url": thumbnail,
        "geometry": geometry,
        "attribution": "Copernicus Sentinel 数据（经 Element 84 Earth Search）",
    }


async def _fetch_sentinel_catalogue(payload: dict) -> dict:
    async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as client:
        response = await client.post(_SENTINEL_STAC_SEARCH_URL, json=payload)
        response.raise_for_status()
        result = response.json()
    if not isinstance(result, dict):
        raise ValueError("Sentinel-2 STAC 响应格式无效")
    return result


async def _load_sentinel_scenes(key: str, payload: dict, bbox: list[float]) -> dict:
    catalogue = await _fetch_sentinel_catalogue(payload)
    scenes = [scene for feature in (catalogue.get("features") or [])
              if isinstance(feature, dict) and (scene := _sentinel_scene(feature)) is not None]
    scenes.sort(key=lambda scene: scene["captured_at"], reverse=True)
    result = {
        "scenes": scenes,
        "meta": {
            "count": len(scenes), "bbox": bbox,
            "source": "Element 84 Earth Search STAC · sentinel-2-l2a",
            "attribution": "Copernicus Sentinel 数据（经 Element 84 Earth Search）",
        },
    }
    _cache[key] = (time.time(), result)
    return result


@router.get("/sentinel2-scenes")
async def sentinel2_scenes(
    south: float = Query(..., ge=-90, le=90),
    west: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-90, le=90),
    east: float = Query(..., ge=-180, le=180),
    start: str = Query(..., min_length=10, max_length=35),
    end: str = Query(..., min_length=10, max_length=35),
    max_cloud: float = Query(40, ge=0, le=100),
):
    """按真实采集时刻与场景云量检索 Sentinel-2 L2A（非无云合成/发布批次）。"""
    if north <= south or east <= west:
        return client_error({"scenes": [], "error": "bbox 无效（north/south、east/west 需南小于北、西小于东）"})
    if north - south > _SENTINEL_MAX_SPAN_DEGREES + 1e-6 or east - west > _SENTINEL_MAX_SPAN_DEGREES + 1e-6:
        return client_error({"scenes": [], "error": "查询范围过大（对角跨度不得超过 3°），请缩小区域"})
    start_at, end_at = _sentinel_datetime(start, end=False), _sentinel_datetime(end, end=True)
    if not start_at or not end_at or start_at > end_at:
        return client_error({"scenes": [], "error": "日期范围无效，请使用 ISO 8601 日期或时间"})

    bbox = [west, south, east, north]
    payload = {
        "collections": ["sentinel-2-l2a"], "bbox": bbox,
        "datetime": f"{start_at}/{end_at}", "limit": 100,
        "query": {"eo:cloud_cover": {"lte": max_cloud}},
    }
    key = f"hum:sentinel2:{','.join(f'{value:.3f}' for value in bbox)}:{start_at}:{end_at}:{max_cloud:.1f}"
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _SENTINEL_CACHE_SECONDS:
        return hit[1]
    future = _sentinel_inflight.get(key)
    if future is None:
        future = asyncio.ensure_future(_load_sentinel_scenes(key, payload, bbox))
        _sentinel_inflight[key] = future
        future.add_done_callback(lambda _done, _key=key: _sentinel_inflight.pop(_key, None))
    try:
        return await asyncio.shield(future)
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"scenes": [], "meta": {"count": 0,
                              "error": f"Sentinel-2 场景目录暂不可达：{exc}"}})


# ── CBERS-4A/WPM 逐场景目录 ────────────────────────────────────────────────────

def _safe_cbers4a_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = urlparse(value)
    if parsed.scheme != "https" or parsed.hostname not in _CBERS4A_ALLOWED_HOSTS:
        return None
    return value


def _cbers4a_scene(feature: dict) -> dict | None:
    props = feature.get("properties") or {}
    captured_at = props.get("datetime")
    geometry = feature.get("geometry")
    scene_id = feature.get("id")
    if not isinstance(scene_id, str) or not isinstance(captured_at, str) or not isinstance(geometry, dict):
        return None
    cloud = props.get("eo:cloud_cover")
    try:
        cloud_cover = float(cloud) if cloud is not None else None
    except (TypeError, ValueError):
        cloud_cover = None
    assets = feature.get("assets") or {}
    thumbnail = _safe_cbers4a_url((assets.get("thumbnail") or {}).get("href"))
    return {
        "id": scene_id,
        "captured_at": captured_at,
        "cloud_cover": cloud_cover,
        "thumbnail_url": thumbnail,
        "geometry": geometry,
        # 实测 STAC Item 的 properties 里没有 gsd 字段（该 collection 的元数据只在
        # collection 级别的 summaries.gsd 里声明），2m 是 CB4A-WPM-L4-DN-1 这个
        # collection 本身的固定标称分辨率，不是编造值。
        "gsd_m": 2.0,
        "attribution": "CBERS-4A/WPM · 巴西国家空间研究院(INPE) Brazil Data Cube",
    }


async def _fetch_cbers4a_catalogue(payload: dict) -> dict:
    async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as client:
        response = await client.post(_CBERS4A_STAC_SEARCH_URL, json=payload)
        response.raise_for_status()
        result = response.json()
    if not isinstance(result, dict):
        raise ValueError("CBERS-4A STAC 响应格式无效")
    return result


async def _load_cbers4a_scenes(key: str, payload: dict, bbox: list[float]) -> dict:
    catalogue = await _fetch_cbers4a_catalogue(payload)
    scenes = [scene for feature in (catalogue.get("features") or [])
              if isinstance(feature, dict) and (scene := _cbers4a_scene(feature)) is not None]
    scenes.sort(key=lambda scene: scene["captured_at"], reverse=True)
    result = {
        "scenes": scenes,
        "meta": {
            "count": len(scenes), "bbox": bbox,
            "source": "INPE Brazil Data Cube STAC · CB4A-WPM-L4-DN-1",
            "coverage_note": "覆盖南美洲，非全球",
        },
    }
    _cache[key] = (time.time(), result)
    return result


@router.get("/cbers4a-scenes")
async def cbers4a_scenes(
    south: float = Query(..., ge=-90, le=90),
    west: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-90, le=90),
    east: float = Query(..., ge=-180, le=180),
    start: str = Query(..., min_length=10, max_length=35),
    end: str = Query(..., min_length=10, max_length=35),
):
    """按真实采集时刻检索 CBERS-4A/WPM L4 2m 场景（南美洲覆盖）。"""
    if north <= south or east <= west:
        return client_error({"scenes": [], "error": "bbox 无效（north/south、east/west 需南小于北、西小于东）"})
    if (north - south > _CBERS4A_MAX_SPAN_DEGREES + 1e-6
            or east - west > _CBERS4A_MAX_SPAN_DEGREES + 1e-6):
        return client_error({"scenes": [], "error": "查询范围过大（对角跨度不得超过 3°），请缩小区域"})
    start_at, end_at = _sentinel_datetime(start, end=False), _sentinel_datetime(end, end=True)
    if not start_at or not end_at or start_at > end_at:
        return client_error({"scenes": [], "error": "日期范围无效，请使用 ISO 8601 日期或时间"})

    bbox = [west, south, east, north]
    payload = {
        "collections": ["CB4A-WPM-L4-DN-1"], "bbox": bbox,
        "datetime": f"{start_at}/{end_at}", "limit": 100,
    }
    key = f"hum:cbers4a:{','.join(f'{value:.3f}' for value in bbox)}:{start_at}:{end_at}"
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _CBERS4A_CACHE_SECONDS:
        return hit[1]
    future = _cbers4a_inflight.get(key)
    if future is None:
        future = asyncio.ensure_future(_load_cbers4a_scenes(key, payload, bbox))
        _cbers4a_inflight[key] = future
        future.add_done_callback(lambda _done, _key=key: _cbers4a_inflight.pop(_key, None))
    try:
        return await asyncio.shield(future)
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"scenes": [], "meta": {"count": 0,
                              "error": f"CBERS-4A 场景目录暂不可达：{exc}"}})


# ── Vantor Open Data 事件目录 ─────────────────────────────────────────────────

def _safe_vantor_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = urlparse(value)
    if parsed.scheme != "https" or parsed.hostname not in _VANTOR_ALLOWED_HOSTS:
        return None
    return value


def _vantor_bbox(value: object) -> list[float] | None:
    if not isinstance(value, list) or len(value) != 4:
        return None
    try:
        west, south, east, north = (float(part) for part in value)
    except (TypeError, ValueError):
        return None
    if east <= west or north <= south:
        return None
    return [west, south, east, north]


def _bbox_intersects(a: list[float], b: list[float]) -> bool:
    """判断两个 [west, south, east, north] 外接框是否相交（边界接触也算）。"""
    return a[0] <= b[2] and a[2] >= b[0] and a[1] <= b[3] and a[3] >= b[1]


def _vantor_extent(document: dict) -> tuple[list[float], str | None, str | None] | None:
    extent = document.get("extent") or {}
    spatial = extent.get("spatial") or {}
    temporal = extent.get("temporal") or {}
    boxes = spatial.get("bbox") or []
    intervals = temporal.get("interval") or []
    bbox = _vantor_bbox(boxes[0]) if boxes else None
    interval = intervals[0] if intervals else []
    if bbox is None or not isinstance(interval, list) or len(interval) < 2:
        return None
    date_start = interval[0] if isinstance(interval[0], str) else None
    date_end = interval[1] if isinstance(interval[1], str) else None
    return bbox, date_start, date_end


def _vantor_child_urls(document: dict, base_url: str) -> list[str]:
    urls: list[str] = []
    for link in document.get("links") or []:
        if not isinstance(link, dict) or link.get("rel") != "child":
            continue
        href = link.get("href")
        if not isinstance(href, str):
            continue
        if safe_url := _safe_vantor_url(urljoin(base_url, href)):
            urls.append(safe_url)
    return urls


async def _fetch_vantor_json(url: str) -> dict:
    safe_url = _safe_vantor_url(url)
    if safe_url is None:
        raise ValueError("Vantor URL 不在允许的域名范围内")
    async with httpx.AsyncClient(timeout=40, headers=_UA, follow_redirects=True) as client:
        response = await client.get(safe_url)
        response.raise_for_status()
        result = response.json()
    if not isinstance(result, dict):
        raise ValueError("Vantor STAC 响应格式无效")
    return result


async def _vantor_event_from_collection(url: str, fallback_title: object) -> tuple[dict, list[str]] | None:
    document = await _fetch_vantor_json(url)
    event_id = document.get("id")
    extent = _vantor_extent(document)
    if not isinstance(event_id, str) or extent is None:
        return None
    bbox, date_start, date_end = extent
    child_urls = _vantor_child_urls(document, url)
    title = document.get("title")
    description = document.get("description")
    return {
        "id": event_id,
        "title": title if isinstance(title, str) else (fallback_title if isinstance(fallback_title, str) else event_id),
        "description": description if isinstance(description, str) else "",
        "bbox": bbox,
        "date_start": date_start,
        "date_end": date_end,
        "acquisition_count": len(child_urls),
    }, child_urls


async def _load_vantor_events() -> list[dict]:
    catalogue = await _fetch_vantor_json(_VANTOR_CATALOG_URL)
    children = [
        (safe_url, link.get("title"))
        for link in (catalogue.get("links") or [])
        if isinstance(link, dict) and link.get("rel") == "child"
        and isinstance(link.get("href"), str)
        and (safe_url := _safe_vantor_url(urljoin(_VANTOR_CATALOG_URL, link["href"])))
    ]
    semaphore = asyncio.Semaphore(8)

    async def load_one(url: str, title: object) -> tuple[dict, list[str]] | None:
        try:
            async with semaphore:
                record = await _vantor_event_from_collection(url, title)
            if record is None:
                _log.warning("跳过格式无效的 Vantor 事件目录：%s", url)
            return record
        except (httpx.HTTPError, ValueError) as exc:
            _log.warning("跳过不可达的 Vantor 事件目录 %s：%s", url, exc)
            return None

    loaded = await asyncio.gather(*(load_one(url, title) for url, title in children))
    events: list[dict] = []
    links: dict[str, list[str]] = {}
    for record in loaded:
        if record is None:
            continue
        event, acquisition_urls = record
        events.append(event)
        links[event["id"]] = acquisition_urls
    _vantor_event_links.clear()
    _vantor_event_links.update(links)
    _cache["hum:vantor:events"] = (time.time(), events)
    return events


async def _get_vantor_events() -> list[dict]:
    global _vantor_events_inflight
    hit = _cache.get("hum:vantor:events")
    if hit and time.time() - hit[0] < _VANTOR_EVENTS_CACHE_SECONDS:
        return hit[1]  # type: ignore[return-value]
    future = _vantor_events_inflight
    if future is None:
        future = asyncio.ensure_future(_load_vantor_events())
        _vantor_events_inflight = future

        def clear_inflight(done: "asyncio.Future[list[dict]]") -> None:
            global _vantor_events_inflight
            if _vantor_events_inflight is done:
                _vantor_events_inflight = None

        future.add_done_callback(clear_inflight)
    return await asyncio.shield(future)


def _valid_vantor_query_bbox(
    south: float | None, west: float | None, north: float | None, east: float | None,
) -> list[float] | None:
    if None in (south, west, north, east):
        return None
    if north <= south or east <= west:
        return []
    return [west, south, east, north]


@router.get("/vantor-events")
async def vantor_events(
    south: float = Query(..., ge=-90, le=90),
    west: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-90, le=90),
    east: float = Query(..., ge=-180, le=180),
):
    """从周缓存的 Vantor 已激活灾害事件目录中按外接框过滤。"""
    bbox = _valid_vantor_query_bbox(south, west, north, east)
    if bbox == []:
        return client_error({"events": [], "error": "bbox 无效（north/south、east/west 需南小于北、西小于东）"})
    try:
        events = await _get_vantor_events()
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"events": [], "meta": {"count": 0,
                              "error": f"Vantor 事件目录暂不可达：{exc}"}})
    filtered = [event for event in events if _bbox_intersects(bbox, event["bbox"])]
    return {
        "events": filtered,
        "meta": {
            "count": len(filtered),
            "license": "CC BY-NC 4.0（非商业）",
            "source": "Vantor Open Data Program（原 Maxar Open Data）",
            "coverage_note": "仅收录已激活的灾害事件目录，非任意范围检索",
        },
    }


async def _vantor_acquisition_links(event_id: str) -> list[str] | None:
    links = _vantor_event_links.get(event_id)
    if links is not None:
        return links
    collection_url = f"https://maxar-opendata.s3.amazonaws.com/events/{event_id}/collection.json"
    try:
        document = await _fetch_vantor_json(collection_url)
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            return None
        raise
    if document.get("id") != event_id:
        return None
    links = _vantor_child_urls(document, collection_url)
    _vantor_event_links[event_id] = links
    return links


def _vantor_acquisition(document: dict, stac_url: str) -> dict | None:
    acquisition_id = document.get("id")
    extent = _vantor_extent(document)
    if not isinstance(acquisition_id, str) or extent is None:
        return None
    bbox, captured_at, _ = extent
    safe_url = _safe_vantor_url(stac_url)
    if safe_url is None:
        return None
    return {
        "id": acquisition_id,
        "bbox": bbox,
        "captured_at": captured_at,
        "gsd_m": None,
        "stac_url": safe_url,
    }


async def _load_vantor_acquisitions(event_id: str, links: list[str], bbox: list[float] | None) -> dict:
    semaphore = asyncio.Semaphore(8)

    async def load_one(url: str) -> dict | None:
        # 一次事件通常要并发抓 10~40 个采集子文档，S3 静态托管在这个并发度下
        # 偶发个别请求超时/连接被拒（实测抓过一次 38 条的真实事件就复现过）。
        # 不能让一次瑕疵拖垮整批已经成功的结果——同 _load_vantor_events 的
        # 容错方式，跳过失败项而不是让 asyncio.gather 整体抛出变成 502。
        try:
            async with semaphore:
                document = await _fetch_vantor_json(url)
            return _vantor_acquisition(document, url)
        except (httpx.HTTPError, ValueError) as exc:
            _log.warning("跳过不可达的 Vantor 采集文档 %s：%s", url, exc)
            return None

    acquisitions = [record for record in await asyncio.gather(*(load_one(url) for url in links)) if record is not None]
    failed_count = len(links) - len(acquisitions) if bbox is None else None
    if bbox is not None:
        acquisitions = [record for record in acquisitions if _bbox_intersects(bbox, record["bbox"])]
    result = {
        "acquisitions": acquisitions,
        "meta": {
            "count": len(acquisitions),
            "event_id": event_id,
            "note": "仅到采集级别足迹，未下钻到瓦片级 COG；如需像素请打开 stac_url",
            # bbox 过滤时无法区分"被过滤掉"和"抓取失败"，如实置 null 而不是编一个数字；
            # 不传 bbox（取全部）时才能准确统计抓取失败数。
            "failed_count": failed_count,
        },
    }
    suffix = ",".join(f"{value:.3f}" for value in bbox) if bbox is not None else "all"
    _cache[f"hum:vantor:acquisitions:{event_id}:{suffix}"] = (time.time(), result)
    return result


@router.get("/vantor-events/{event_id}/acquisitions")
async def vantor_acquisitions(
    event_id: str,
    south: float | None = Query(None, ge=-90, le=90),
    west: float | None = Query(None, ge=-180, le=180),
    north: float | None = Query(None, ge=-90, le=90),
    east: float | None = Query(None, ge=-180, le=180),
):
    """读取一个 Vantor 事件的采集级足迹，不下钻至瓦片级 Item。"""
    if not re.fullmatch(r"[A-Za-z0-9-]+", event_id):
        return client_error({"acquisitions": [], "error": "event_id 无效"})
    coordinates = tuple(
        value if isinstance(value, (int, float)) else None
        for value in (south, west, north, east)
    )
    bbox = _valid_vantor_query_bbox(*coordinates)
    if bbox == [] or bbox is None and any(value is not None for value in coordinates):
        return client_error({"acquisitions": [], "error": "bbox 无效（四个坐标需同时提供且南小于北、西小于东）"})
    try:
        await _get_vantor_events()
        links = await _vantor_acquisition_links(event_id)
        if links is None:
            return client_error({"acquisitions": [], "error": "未找到该 Vantor 事件"})
        suffix = ",".join(f"{value:.3f}" for value in bbox) if bbox is not None else "all"
        key = f"hum:vantor:acquisitions:{event_id}:{suffix}"
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < _VANTOR_ACQUISITION_CACHE_SECONDS:
            return hit[1]
        return await _load_vantor_acquisitions(event_id, links, bbox)
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"acquisitions": [], "meta": {"count": 0, "event_id": event_id,
                              "error": f"Vantor 采集目录暂不可达：{exc}"}})


# ── OSM 灾情范围（社区制图）────────────────────────────────────────────────────
# OSM 社区沿用 2015 尼泊尔地震起形成的惯例，用 damage:event / damage:type /
# damage:date 标签标注灾害范围与受损对象。这是"社区制图范围"：不是官方灾情边界，
# 也不含伤亡与损毁统计——数字类结论仍需 ReliefWeb / 官方通报核实。查询由服务端
# 按受控模板构造（与 /osint/overpass 同思路），调用方只能给 bbox，不能注入 QL。

# 多镜像容错（项目既定模式，同 Radio-Browser）：主站在本项目目标用户的常见网络
# 环境（本地代理按 SNI 拦截）下经常不可达，kumi 镜像次之，mail.ru 镜像最稳但慢
# （实测 3° bbox 的查询 30-60 秒）。记住最近一次成功的镜像，后续请求优先走它。
_OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
_overpass_ok_mirror: str | None = None
# mail.ru 慢：实测 0.5° geom 查询 50 秒。读超时必须覆盖 QL 的服务端 timeout(50s)
# 加传输时间，否则镜像还在算、我们这边先断了。
_OVERPASS_TIMEOUT = httpx.Timeout(75.0, connect=10.0)
_DISASTER_MAX_SPAN_DEGREES = 3.0
_DISASTER_MAX_ELEMENTS = 8000
_disaster_slots = asyncio.Semaphore(1)      # 对公共 Overpass 保持礼貌，单并发
# 同 key 单飞：慢镜像下一次查询 45-120s，信号量只有一槽——同一 bbox 的并发请求
# 若各自排队执行，后来者要等"前面所有查询"跑完才轮到自己（前端 120s 超时必死，
# 且被 axios 放弃的请求仍占着槽位继续跑）。合并为等待同一个任务即可。
_disaster_inflight: dict[str, "asyncio.Future[dict]"] = {}


def _build_disaster_query(south: float, west: float, north: float, east: float) -> str:
    bbox = f"({south},{west},{north},{east})"
    return (
        "[out:json][timeout:50];("
        f'nwr["damage:event"]{bbox};'
        f'nwr["damage:type"]{bbox};'
        f'nwr["damage:date"]{bbox};'
        ");out geom;"
    )


async def _fetch_overpass_elements(query: str) -> list[dict]:
    """按镜像顺序尝试，成功后记住可用镜像；全部失败抛出最后一个异常（上游 502）。"""
    global _overpass_ok_mirror
    order = ([_overpass_ok_mirror] if _overpass_ok_mirror else []) + [
        m for m in _OVERPASS_MIRRORS if m != _overpass_ok_mirror
    ]
    last_exc: Exception | None = None
    async with _disaster_slots:
        for url in order:
            try:
                async with httpx.AsyncClient(timeout=_OVERPASS_TIMEOUT, headers=_UA) as c:
                    r = await c.post(url, data={"data": query})
                    r.raise_for_status()
                    data = r.json()
                _overpass_ok_mirror = url
                elements = data.get("elements")
                return elements if isinstance(elements, list) else []
            except (httpx.HTTPError, ValueError) as exc:
                last_exc = exc
                continue
    raise last_exc or httpx.HTTPError("Overpass 无可用镜像")


def _disaster_properties(tags: dict, el_type: str, el_id: int) -> dict:
    return {
        "osm_type": el_type,
        "osm_id": el_id,
        "name": tags.get("name") or "",
        "event": tags.get("damage:event") or "",
        "dtype": tags.get("damage:type") or tags.get("hazard") or "",
        "date": tags.get("damage:date") or tags.get("damage:from") or "",
        "note": tags.get("description") or tags.get("note") or "",
        "source": "OSM 社区制图",
    }


def _way_coords(member: dict) -> list[list[float]] | None:
    coords = [
        [g["lon"], g["lat"]]
        for g in (member.get("geometry") or [])
        if g.get("lon") is not None and g.get("lat") is not None
    ]
    return coords if len(coords) >= 2 else None


def _disaster_features(elements: list[dict]) -> list[dict]:
    """Overpass elements → GeoJSON。

    关系（multipolygon）的闭合成员拼接为 MultiPolygon，未闭合成员（受损路段等）
    汇总为一条 MultiLineString——一个关系至多产出面/线两个要素，避免成片的
    重复属性要素干扰点击命中。
    """
    feats: list[dict] = []
    seen: set[tuple[str, int]] = set()
    # 配额截断前先按 关系→way→node 排序：Overpass 返回顺序是 node/way 在前、
    # relation 在后，密集灾区直接截断会把"灾害范围关系本身"砍掉
    type_order = {"relation": 0, "way": 1, "node": 2}
    ordered = sorted(
        elements,
        key=lambda e: type_order.get(e.get("type"), 3),
    )
    for el in ordered[:_DISASTER_MAX_ELEMENTS]:
        key = (el.get("type"), el.get("id"))
        if key in seen:
            continue
        seen.add(key)
        el_type, el_id = key
        tags = el.get("tags") or {}
        props = _disaster_properties(tags, el_type, el_id)

        if el_type == "node" and el.get("lat") is not None:
            feats.append({"type": "Feature",
                          "geometry": {"type": "Point", "coordinates": [el["lon"], el["lat"]]},
                          "properties": props})
        elif el_type == "way":
            coords = _way_coords(el)
            if coords is None:
                continue
            closed = coords[0] == coords[-1] and len(coords) >= 4
            feats.append({"type": "Feature",
                          "geometry": ({"type": "Polygon", "coordinates": [coords]} if closed
                                       else {"type": "LineString", "coordinates": coords}),
                          "properties": props})
        elif el_type == "relation":
            rings: list[list[list[float]]] = []
            lines: list[list[list[float]]] = []
            for m in el.get("members") or []:
                if m.get("type") != "way":
                    continue
                coords = _way_coords(m)
                if coords is None:
                    continue
                if coords[0] == coords[-1] and len(coords) >= 4:
                    rings.append(coords)
                else:
                    lines.append(coords)
            if rings:
                feats.append({"type": "Feature",
                              "geometry": {"type": "MultiPolygon", "coordinates": [[r] for r in rings]},
                              "properties": props})
            if lines:
                feats.append({"type": "Feature",
                              "geometry": {"type": "MultiLineString", "coordinates": lines},
                              "properties": props})
    return feats


@router.get("/osm-disaster")
async def osm_disaster(
    south: float = Query(..., ge=-90, le=90),
    west: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-90, le=90),
    east: float = Query(..., ge=-180, le=180),
):
    """OSM 社区灾害标注（damage:* 标签）→ GeoJSON。

    返回"社区制图范围"（面/受损路段/标记点），不含伤亡统计；
    空结果属于正常状态（该区域没有社区灾害标注），不是数据源故障。
    """
    if north <= south or east <= west:
        return client_error({"type": "FeatureCollection", "features": [],
                             "error": "bbox 无效（north/south、east/west 需南小于北、西小于东）"})
    # 浮点容差：前端 bbox 由视口中心 ±1.5° 计算，跨度常是 3.0000000000000036
    if north - south > _DISASTER_MAX_SPAN_DEGREES + 1e-6 or east - west > _DISASTER_MAX_SPAN_DEGREES + 1e-6:
        return client_error({"type": "FeatureCollection", "features": [],
                             "error": "查询范围过大（对角跨度不得超过 3°），请放大视野"})

    key = f"hum:disaster:{round(south, 2)}:{round(west, 2)}:{round(north, 2)}:{round(east, 2)}"
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 600:      # 社区编辑节奏远慢于此，10 分钟足够
        return hit[1]

    fut = _disaster_inflight.get(key)
    if fut is None:
        fut = asyncio.ensure_future(_load_disaster(
            key, _build_disaster_query(south, west, north, east),
            south, west, north, east))
        _disaster_inflight[key] = fut
        fut.add_done_callback(lambda _done, _key=key: _disaster_inflight.pop(_key, None))
    try:
        # shield：即使发起请求的客户端断连，查询也照常完成并入缓存，供后续请求命中
        return await asyncio.shield(fut)
    except (httpx.HTTPError, ValueError) as exc:
        # 上游失败必须返回 5xx：200+空集合会被前端当成"该区域没有灾害标注"静默渲染，
        # 用户无从得知是网络不可达（见 _errors.py 的统一约定）
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "OSM 社区制图 (Overpass API)",
                     "error": f"Overpass 暂不可达（已尝试全部镜像）: {exc}"}},
            status=502)


async def _load_disaster(
    key: str, query: str, south: float, west: float, north: float, east: float,
) -> dict:
    elements = await _fetch_overpass_elements(query)
    feats = _disaster_features(elements)
    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "OSM 社区制图 (Overpass API)",
                    "bbox": [south, west, north, east]}}
    _cache[key] = (time.time(), res)
    return res
