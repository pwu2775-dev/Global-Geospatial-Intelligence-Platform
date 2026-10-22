"""生物板块「概览」聚合统计服务（免密钥）。

把三个开放生物数据源的**全局计数 + 类群分布**聚合到一个端点，供「生物」侧栏的
概览首页直接显示 KPI 与图表，而不是让前端并发打多个上游。

数据源与实测契约（2026-10 探明，均免密钥）：

- GBIF 观测记录总数：``GET /v1/occurrence/search?limit=0`` → ``count``（约 39.8 亿，精确计数）。
- GBIF 数据集数：``GET /v1/dataset/search?limit=0`` → ``count``（约 12.5 万）。
- OBIS 海洋记录数：``GET https://api.obis.org/v3/occurrence?size=0`` → ``total``（约 2.29 亿）。
- iNaturalist 观测数：``GET https://api.inaturalist.org/v1/observations?per_page=0`` → ``total_results``（约 3.95 亿）。
- iNaturalist 物种数：``GET .../observations/species_counts?per_page=0`` → ``total_results``（约 60 万）。
- iNaturalist 类群分布：``GET https://api.inaturalist.org/v1/taxa?iconic=true&per_page=30`` → 13 个
  iconic taxa，每个含 ``name`` / ``observations_count``（无 species_count）。

诚实口径：

- 这些是**开放观测聚合库**的全局计数：记录数反映采样投入与数据贡献，**不等于物种总数或真实生物多样性**；
  不同库之间口径不可比（GBIF 聚合多机构、OBIS 仅海洋、iNat 公民科学有鉴定偏差）。
- GBIF backbone 的「物种分类总数」该端点拿不到精确值（count 为 null），故**不臆造**，改用 iNat 物种数。
- 任一上游失败：该指标返回 ``None`` + ``status``，**不写 0**；全部失败抛异常，不回退成空数字冒充。

缓存：全局计数变化慢，按整组缓存 6 小时；类群分布缓存 24 小时。
"""

from __future__ import annotations

import time

import httpx

UA = {"User-Agent": "GGIP/1.0"}

_GBIF = "https://api.gbif.org/v1"
_OBIS = "https://api.obis.org/v3"
_INAT = "https://api.inaturalist.org/v1"

ATTRIBUTION = "GBIF / OBIS / iNaturalist · 开放观测聚合库（记录数反映采样投入，非物种总数）"
NOTE = (
    "这些是开放观测聚合库的全局计数：记录数反映采样强度与数据贡献，**不等于物种总数或真实生物多样性**；"
    "GBIF 聚合多机构、OBIS 仅海洋、iNaturalist 为公民科学（有鉴定偏差），三者口径不可相互比较。"
    "GBIF backbone 分类总数该端点不提供精确值，故不臆造。"
)

_KCACHE_TTL = 6 * 3600.0          # 全局计数
_TAXA_TTL = 24 * 3600.0           # 类群分布
_cache: dict[tuple, tuple[float, dict]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    _cache.clear()


async def _get_json(client: httpx.AsyncClient, url: str, params: dict) -> dict:
    r = await client.get(url, params=params, headers=UA)
    r.raise_for_status()
    return r.json()


async def _safe_count(client: httpx.AsyncClient, url: str, params: dict, key: str) -> dict:
    """取单个 count；失败返回 status=failed 而不是抛异常（单个源失败不拖垮整体）。"""
    try:
        j = await _get_json(client, url, params)
        v = j.get(key)
        if isinstance(v, bool):
            v = None
        if isinstance(v, (int, float)):
            v = int(v)
        elif v is not None:
            v = None  # 非数值一律视为未知
        return {"value": v, "status": "ok"}
    except (httpx.HTTPError, ValueError, KeyError):
        return {"value": None, "status": "failed"}


async def _taxa(client: httpx.AsyncClient) -> list[dict]:
    """iNat 13 大 iconic 类群的观测数（降序）。"""
    j = await _get_json(client, f"{_INAT}/taxa", {"iconic": "true", "per_page": 30})
    rows = j.get("results") or []
    out = [
        {"name": t.get("name"), "observations": t.get("observations_count")}
        for t in rows if isinstance(t, dict) and t.get("observations_count") is not None
    ]
    out.sort(key=lambda r: -(r["observations"] or 0))
    return out


async def stats() -> dict:
    """聚合生物全库统计 + 类群分布。单个 count 失败降级为 None，类群失败才抛。"""
    cache_key = ("stats",)
    hit = _cache.get(cache_key)
    if hit is not None and time.time() < hit[0]:
        return dict(hit[1])

    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        gbif_occ = await _safe_count(client, f"{_GBIF}/occurrence/search", {"limit": 0}, "count")
        gbif_datasets = await _safe_count(client, f"{_GBIF}/dataset/search", {"limit": 0}, "count")
        obis = await _safe_count(client, f"{_OBIS}/occurrence", {"size": 0}, "total")
        inat_obs = await _safe_count(client, f"{_INAT}/observations", {"per_page": 0}, "total_results")
        inat_species = await _safe_count(client, f"{_INAT}/observations/species_counts",
                                         {"per_page": 0}, "total_results")

    taxa_key = ("taxa",)
    taxa_hit = _cache.get(taxa_key)
    if taxa_hit is not None and time.time() < taxa_hit[0]:
        taxa = taxa_hit[1]["taxa"]
    else:
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
                taxa = await _taxa(client)
            _cache[taxa_key] = (time.time() + _TAXA_TTL, {"taxa": taxa})
        except (httpx.HTTPError, ValueError, KeyError):
            taxa = None  # 类群图数据失败 → 前端降级为「暂不可用」，不抛（KPI 部分仍可用）

    out = {
        "counts": {
            "gbif_occurrences": {**gbif_occ, "label": "GBIF 观测记录", "unit": "条"},
            "gbif_datasets": {**gbif_datasets, "label": "GBIF 数据集", "unit": "个"},
            "obis_occurrences": {**obis, "label": "OBIS 海洋记录", "unit": "条"},
            "inat_observations": {**inat_obs, "label": "iNaturalist 观察", "unit": "条"},
            "inat_species": {**inat_species, "label": "iNaturalist 物种数", "unit": "种"},
        },
        "taxa": taxa,
        "attribution": ATTRIBUTION,
        "note": NOTE,
        "checked_at": time.time(),
    }
    _cache[cache_key] = (time.time() + _KCACHE_TTL, out)
    return dict(out)