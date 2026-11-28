"""WoRMS——世界海洋物种名录（海洋分类的权威登记，OBIS 的学名后端）。

WoRMS（World Register of Marine Species，marinespecies.org）逐条登记海洋物种的
接受名与异名，免密钥（实测 200）：

- ``GET /rest/AphiaRecordByAphiaID/{id}``：单个 AphiaID 的权威记录。
- ``GET /rest/AphiaRecordsByName/{name}?marine_only=true``：按学名检索（like 模糊匹配）。

诚实口径（必须原样告知用户）：

- WoRMS 是**海洋物种**权威名录（不覆盖陆生/淡水全域）；``status`` 为 ``accepted``
  或 ``unaccepted``——unaccepted 时 ``valid_name`` 是现行有效学名，原样给出，
  并带 ``unacceptreason``（异名原因）。
- 按名检索是 ``like`` 模糊匹配（返回的 ``match_type`` 原样带回），不是精确同名断言。
- 环境标记 ``isMarine/isBrackish/isFreshwater/isTerrestrial`` 是 0/1 位
  （0 也是合法值）；``isExtinct`` 可为 null。

上游失败时**抛异常**；单 AphiaID 不存在（404）是「无该记录」而非故障，如实返回 null。
"""

from __future__ import annotations

import time
from urllib.parse import quote

from app.core.bounded_cache import BoundedLRUCache
import httpx

_BASE = "https://www.marinespecies.org/rest"
ATTRIBUTION = "WoRMS（世界海洋物种名录）"
UA = {"User-Agent": "GGIP/1.0"}

_CACHE_TTL = 60 * 60 * 24  # 名录几乎不变，缓存 1 天
TIMEOUT = 45.0
MATCH_RECORDS_MAX = 5      # 按名匹配最多带回 5 条候选（like 匹配可能命中几十条）

NOTE = (
    "WoRMS 是海洋物种权威名录，不覆盖陆生/淡水全域。status=accepted 为接受名；"
    "unaccepted（异名）时 valid_name 是现行有效学名，原样给出。按名检索是 like 模糊匹配。"
)

_cache = BoundedLRUCache(256)   # 查询参数全在键 → 封顶；到期时刻形态，不传 max_age


def reset_cache() -> None:
    """清空本地缓存（测试用）。"""
    _cache.clear()


def parse_record(row: dict) -> dict | None:
    """WoRMS Aphia 记录 → 精简分类状态。纯函数；非 dict 返回 None。"""
    if not isinstance(row, dict):
        return None
    return {
        "aphia_id": row.get("AphiaID"),
        "url": row.get("url"),
        "scientific_name": row.get("scientificname"),
        "authority": row.get("authority"),
        "status": row.get("status"),
        "unaccept_reason": row.get("unacceptreason"),
        "rank": row.get("rank"),
        "valid_aphia_id": row.get("valid_AphiaID"),
        "valid_name": row.get("valid_name"),
        "valid_authority": row.get("valid_authority"),
        "kingdom": row.get("kingdom"),
        "phylum": row.get("phylum"),
        "class": row.get("class"),
        "order": row.get("order"),
        "family": row.get("family"),
        "genus": row.get("genus"),
        # 0/1 位照常保留（0 合法）；isExtinct 可为 null
        "is_marine": row.get("isMarine"),
        "is_brackish": row.get("isBrackish"),
        "is_freshwater": row.get("isFreshwater"),
        "is_terrestrial": row.get("isTerrestrial"),
        "is_extinct": row.get("isExtinct"),
        "match_type": row.get("match_type"),
    }


async def aphia(aphia_id: int) -> dict:
    """按 AphiaID 取权威记录。缓存 1 天。404 → record=None（无该记录≠故障）。"""
    try:
        aphia = int(aphia_id)
    except (TypeError, ValueError):
        raise ValueError("aphia_id 必须是整数") from None
    cache_key = ("record", aphia)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
        response = await client.get(f"{_BASE}/AphiaRecordByAphiaID/{aphia}", headers=UA)
        if response.status_code == 404:
            payload = None
        else:
            response.raise_for_status()
            payload = response.json()
    out = {
        "aphia_id": aphia,
        "record": parse_record(payload),
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[cache_key] = (time.time() + _CACHE_TTL, out)
    return out


async def match(name: str, marine_only: bool = True) -> dict:
    """按学名检索（like 模糊匹配）。缓存 1 天。零匹配是正常空，不是失败。"""
    text = (name or "").strip()
    if not text:
        raise ValueError("需提供学名（name）")
    cache_key = ("match", text, marine_only)
    hit = _cache.get(cache_key)
    if hit is not None and hit[0] > time.time():
        return hit[1]
    params = {"marine_only": "true" if marine_only else "false"}
    async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
        response = await client.get(
            f"{_BASE}/AphiaRecordsByName/{quote(text, safe='')}",
            params=params, headers=UA)
        response.raise_for_status()
        payload = response.json()

    raw = payload if isinstance(payload, list) else []
    rows = [s for r in raw[:MATCH_RECORDS_MAX] if isinstance(r, dict) and (s := parse_record(r))]
    out = {
        "name": text,
        "count": len(raw),          # like 匹配的候选总数（可能很多）
        "records": rows,            # 每条含 match_type（exact/like 等）
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    _cache[cache_key] = (time.time() + _CACHE_TTL, out)
    return out
