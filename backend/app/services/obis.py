"""OBIS 海洋物种出现记录服务——海洋生物多样性数据交换门户。

OBIS（Ocean Biodiversity Information System，oBIS/obis.org）把各海洋调查项目、
博物馆与区域观测网络收集的海洋物种出现记录汇到一处，学名后端是 WoRMS
（本目录 ``worms.py``），免密钥、免注册即可查询（实测 200）：

- ``GET /v3/occurrence``：出现记录检索，支持 ``scientificname``(WoRMS 学名，like 匹配)、
  ``aphiaid``(WoRMS AphiaID)、``limit``、``offset``。每条记录带 ``aphiaID``，可直接到
  WoRMS 验证学名状态（接受名/未接受）。

诚实口径（必须原样告知用户）：

- 海洋**采样偏差**极强：记录集中在考察航线、近岸与数据贡献积极的国家水域——
  记录多≠物种多，**不代表某物种的完整分布**，更不能当作「某海没有该物种」的证据。
- ``total`` 是 OBIS 的精确总数（不同于 GBIF 的 -1 情形）。
- 上游附加的 ``sst/sss/bathymetry/shoredistance`` 是环境上下文，负值是「未取值」
  哨兵而非真实测量（如 ``shoredistance=-14``）——本服务**不带出**这些字段，避免被误读；
  ``flags``（如 ``NO_DEPTH``/``ON_LAND``）是 OBIS 的质量提示，原样保留供用户判断。
- 缺失字段一律 ``None``（经纬度 0 是合法坐标，照常保留）。

上游失败时**抛异常**，绝不返回空列表冒充「该查询没有记录」。
"""

from __future__ import annotations

import time

from app.core.bounded_cache import BoundedLRUCache
import httpx

_BASE = "https://api.obis.org/v3"
ATTRIBUTION = "OBIS（海洋生物多样性信息系统）· WoRMS 学名后端"
UA = {"User-Agent": "GGIP/1.0"}

LIMIT_MAX = 300          # 本服务主动收敛（上游默认较大，避免一次性拉爆）
CACHE_TTL = 60 * 60      # 1 小时
TIMEOUT = 45.0

NOTE = (
    "这是开放海洋观测记录的聚合库，覆盖与采样存在强烈的地理与机构偏差"
    "（考察航线、近岸、贡献大国水域）。它不代表某物种的完整分布，"
    "也不能被当作「某海没有该物种」的证据。缺失字段为 null，不硬改成 0。"
)

_cache = BoundedLRUCache(256)   # 查询参数全在键 → 封顶；到期时刻形态，不传 max_age


def reset_cache() -> None:
    """清空本地缓存（测试用）。"""
    _cache.clear()


def _num(v) -> float | None:
    """数值解析：非法/缺失→None（0.0 是合法坐标，保留）。"""
    try:
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def parse_occurrence(row: dict) -> dict | None:
    """OBIS occurrence 条目 → 精简记录。纯函数；非 dict 返回 None。"""
    if not isinstance(row, dict):
        return None
    flags = row.get("flags")
    return {
        "id": row.get("id"),
        "scientific_name": row.get("scientificName"),
        "original_scientific_name": row.get("originalScientificName"),
        "aphia_id": row.get("aphiaID"),
        "lat": _num(row.get("decimalLatitude")),
        "lon": _num(row.get("decimalLongitude")),
        "event_date": row.get("eventDate"),
        "year": row.get("year"),
        "basis_of_record": row.get("basisOfRecord"),
        "water_body": row.get("waterBody"),
        "locality": row.get("locality"),
        "country": row.get("country"),
        "institution_code": row.get("institutionCode"),
        # OBIS 质量提示（NO_DEPTH/ON_LAND…），原样保留；不再带出 sst/sss 等负值哨兵字段
        "flags": flags if isinstance(flags, list) else None,
    }


async def occurrence_search(
    scientificname: str | None = None,
    aphia_id: int | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    """出现记录检索（WoRMS 学名 like 匹配 / AphiaID）。缓存 1 小时。上游失败抛异常。"""
    name = (scientificname or "").strip() or None
    if not name and aphia_id is None:
        raise ValueError("需提供 scientificname 或 aphia_id 之一")
    try:
        aphia = int(aphia_id) if aphia_id is not None else None
    except (TypeError, ValueError):
        raise ValueError("aphia_id 必须是整数") from None
    limit = max(1, min(int(limit), LIMIT_MAX))
    offset = max(0, int(offset))
    cache_key = ("occurrence", name, aphia, limit, offset)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]

    params: dict = {"limit": limit, "offset": offset}
    if name:
        params["scientificname"] = name
    if aphia is not None:
        params["aphiaid"] = aphia
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
        response = await client.get(f"{_BASE}/occurrence", params=params, headers=UA)
        response.raise_for_status()
        payload = response.json()

    raw = payload.get("results") or []
    rows = [s for r in raw if isinstance(r, dict) and (s := parse_occurrence(r))]
    out = {
        "offset": offset,
        "limit": limit,
        "count": payload.get("total"),  # OBIS 精确总数；缺失 → None 不写 0
        "results": rows,
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[cache_key] = (time.time() + CACHE_TTL, out)
    return out
