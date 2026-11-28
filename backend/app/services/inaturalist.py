"""iNaturalist 公民科学观测服务。

iNaturalist（api.inaturalist.org）让世界各地的普通人拍照记录生物并由社区复核
鉴定，免密钥（实测 200）：

- ``GET /v1/observations``：观测检索，支持 ``taxon_name``(拉丁学名/族群名)、``q``、
  ``lat/lng/radius``(圆形区域，km)、``quality_grade``、``per_page``(≤100 本服务)、``page``。

诚实口径（必须原样告知用户）：

- ``quality_grade`` 是 iNaturalist 社区共识的**分级自证**，不是官方权威鉴定：
  ``research``（社区共识达标）、``needs_id``（等待鉴定）、``casual``（未达流通条件，
  含未鉴定/追踪精度不足 captive 等）。必须随记录原样展示，不得把 casual 冒充可靠鉴定。
- **公民科学偏差**：人口密集区、受关注物种、易拍物种记录多；无人区近乎空白。
- 受威胁物种的坐标经 iNaturalist 官方模糊化：返回的坐标是**公开版**（已模糊），
  ``obscured``/``geoprivacy``/``taxon_geoprivacy`` 标记原样带回，前端必须如实提示。
- 许可来自贡献者自选（CC0/CC BY/CC BY-NC…），未选许可时照片默认**保留所有权利**，
  ``license_code`` 为缺失——如实显示，不冒充自由许可。

上游失败时**抛异常**，绝不返回空列表冒充「该查询没有观测」。
"""

from __future__ import annotations

import time

from app.core.bounded_cache import BoundedLRUCache
import httpx

_BASE = "https://api.inaturalist.org/v1"
ATTRIBUTION = "iNaturalist（公民科学观测，许可随记录标注）"
UA = {"User-Agent": "GGIP/1.0"}

PAGE_MAX = 100           # 本服务 per_page 收敛到 100
CACHE_TTL = 60 * 60
TIMEOUT = 45.0

ALLOWED_GRADES = {"any", "research", "needs_id", "casual"}

NOTE = (
    "这是公民科学观测库：鉴定由社区复核，quality_grade（research/needs_id/casual）"
    "是社区共识分级，不是官方权威结论。受威胁物种坐标经 iNaturalist 官方模糊化"
    "（返回的是公开版坐标）。记录覆盖有强人类活动偏差，不代表物种完整分布。"
)


def reset_cache() -> None:
    """清空本地缓存（测试用）。"""
    _cache.clear()


_cache = BoundedLRUCache(256)   # 查询参数全在键 → 封顶；到期时刻形态，不传 max_age


def _num(v) -> float | None:
    try:
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def _coord_pair(location: str | None) -> tuple[float | None, float | None]:
    """iNat ``location`` 字段是 "lat,lon" 字符串；缺失/畸形 → (None, None)。0 合法保留。"""
    if not isinstance(location, str) or "," not in location:
        return None, None
    lat_s, _, lon_s = location.partition(",")
    return _num(lat_s.strip()), _num(lon_s.strip())


def parse_observation(row: dict) -> dict | None:
    """iNat observation 条目 → 精简记录。纯函数；非 dict 返回 None。"""
    if not isinstance(row, dict):
        return None
    taxon = row.get("taxon") if isinstance(row.get("taxon"), dict) else None
    photos = row.get("photos") if isinstance(row.get("photos"), list) else []
    photo = photos[0] if photos and isinstance(photos[0], dict) else None
    user = row.get("user") if isinstance(row.get("user"), dict) else None
    lat, lon = _coord_pair(row.get("location"))
    return {
        "id": row.get("id"),
        "quality_grade": row.get("quality_grade"),
        "observed_on": row.get("observed_on"),
        "lat": lat,
        "lon": lon,
        # 坐标模糊化标记（三处来源，任一即可为真）：原样带回
        "obscured": bool(row.get("obscured")),
        "geoprivacy": row.get("geoprivacy") or None,
        "taxon_geoprivacy": row.get("taxon_geoprivacy") or None,
        "taxon_id": taxon.get("id") if taxon else None,
        "scientific_name": taxon.get("name") if taxon else None,
        "common_name": taxon.get("preferred_common_name") if taxon else None,
        "taxon_rank": taxon.get("rank") if taxon else None,
        "identifications_count": row.get("identifications_count"),
        "license_code": row.get("license_code"),      # 缺失 → None（如实显示）
        "captive": bool(row.get("captive")),
        "place_guess": row.get("place_guess"),
        "user_login": user.get("login") if user else None,
        "photo_url": photo.get("url") if photo else None,
        "photo_license": photo.get("license_code") if photo else None,
        "photo_attribution": photo.get("attribution") if photo else None,
    }


async def observations(
    taxon_name: str | None = None,
    q: str | None = None,
    quality_grade: str = "any",
    lat: float | None = None,
    lon: float | None = None,
    radius_km: float | None = None,
    limit: int = 50,
) -> dict:
    """观测检索。按 quality_grade 可选过滤（默认不过滤=/  any）。缓存 1 小时。"""
    name = (taxon_name or "").strip() or None
    text_q = (q or "").strip() or None
    if quality_grade not in ALLOWED_GRADES:
        raise ValueError(f"quality_grade 取值无效：{quality_grade}（可选：{'/'.join(sorted(ALLOWED_GRADES))}）")
    if not name and not text_q and lat is None:
        raise ValueError("需提供 taxon_name、q 或 lat 之一")
    try:
        lat_f = float(lat) if lat is not None else None
        lon_f = float(lon) if lon is not None else None
        radius_f = float(radius_km) if radius_km is not None else None
    except (TypeError, ValueError):
        raise ValueError("lat/lon/radius_km 必须是数字") from None
    limit = max(1, min(int(limit), PAGE_MAX))
    cache_key = ("observations", name, text_q, quality_grade, lat_f, lon_f, radius_f, limit)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    params: dict = {"per_page": limit, "page": 1}
    if name:
        params["taxon_name"] = name
    if text_q:
        params["q"] = text_q
    if quality_grade != "any":
        params["quality_grade"] = quality_grade
    if lat_f is not None:
        params["lat"] = lat_f
        params["lng"] = lon_f if lon_f is not None else 0.0
        params["radius"] = radius_f if radius_f is not None else 50.0
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
        response = await client.get(f"{_BASE}/observations", params=params, headers=UA)
        response.raise_for_status()
        payload = response.json()

    raw = payload.get("results") or []
    rows = [s for r in raw if isinstance(r, dict) and (s := parse_observation(r))]
    out = {
        "offset": 0,
        "limit": limit,
        "count": payload.get("total_results"),  # iNat 精确总数；缺失 → None 不写 0
        "results": rows,
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out
