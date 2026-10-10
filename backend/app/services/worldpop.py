"""WorldPop 全球高分辨率人口栅格目录服务（免密钥）。

数据源：WorldPop（南安普顿大学）REST 目录，**只提供元数据目录**：

  GET https://www.worldpop.org/rest/data/pop                     # 数据集子类清单
  GET https://www.worldpop.org/rest/data/pop/{subtype}?iso3=CHN  # 某国某子类的数据集

返回的每个数据集含 title/desc/popyear/doi/citation/files([GeoTIFF 下载 URL])/
license 等字段。本模块**不下载栅格、不按经纬度取值**——那需要专用栅格软件/GIS，
且单文件动辄数百 MB。目录里的下载链接与 DOI 才是本平台能给用户的东西。

两个必须写明的诚实点：

1. **这是栅格人口模型估算，不是普查登记数**。WorldPop 用随机森林 dasymetric
   再分配，把人口普查数摊到 100m/1km 格网，属**模型估算**。
2. **「空 data」≠「上游不可达」**：某国某子类确实没有数据时上游返回空 data，
   服务如实返回 `datasets: []` + note；上游请求失败才抛异常。
"""

from __future__ import annotations

import time

import httpx

_BASE = "https://www.worldpop.org/rest/data/pop"
ATTRIBUTION = "WorldPop（南安普顿大学）· 全球高分辨率人口栅格 · CC BY 4.0（以各数据集 license 为准）"
NOTE = ("这是人口栅格数据集的目录，提供下载链接与 DOI；本平台不提供按经纬度取人口值"
        "（下载 GeoTIFF 需专用栅格软件/GIS）。数据集通常是模型估算（随机森林 dasymetric），"
        "不是普查登记数。")

_TTL = 24 * 3600

subtypes_cache: dict[str, tuple[float, list[dict]]] = {}
catalog_cache: dict[tuple[str, str], tuple[float, dict]] = {}


def reset_cache() -> None:
    """清空内存缓存（测试用）。"""
    subtypes_cache.clear()
    catalog_cache.clear()


def parse_catalog(payload: dict) -> list[dict]:
    """把 WorldPop `{"data": [...]}` 清洗成统一的字段列表。

    `file_url` 取 `files[0]`（GeoTIFF 下载 URL）；无 files 或缺字段 → None，
    **不臆造**。纯函数，无 IO。
    """
    data = (payload or {}).get("data")
    if not isinstance(data, list):
        raise ValueError("WorldPop payload 缺少 data 数组")
    out: list[dict] = []
    for row in data:
        files = row.get("files")
        file_url = files[0] if isinstance(files, list) and files else None
        out.append({
            "title": row.get("title"),
            "desc": row.get("desc"),
            "popyear": row.get("popyear"),
            "doi": row.get("doi"),
            "citation": row.get("citation"),
            "file_url": file_url,
            "license": row.get("license"),
            "data_format": row.get("data_format"),
            "country": row.get("country"),
            "iso3": row.get("iso3"),
        })
    return out


async def _get_json(url: str, params: dict | None = None) -> dict:
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            response = await client.get(url, params=params, headers={"User-Agent": "GGIP/1.0"})
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"WorldPop 请求失败: {exc}") from exc
    except ValueError as exc:
        raise RuntimeError(f"WorldPop 返回非 JSON: {exc}") from exc


async def subtypes() -> list[dict]:
    """人口数据子类清单（name/alias），缓存 24h。"""
    key = "subtypes"
    now = time.time()
    hit = subtypes_cache.get(key)
    if hit is not None and now - hit[0] < _TTL:
        return list(hit[1])

    payload = await _get_json(_BASE)
    data = payload.get("data")
    if not isinstance(data, list):
        raise RuntimeError("WorldPop 子类清单缺少 data 数组")
    items = [{"name": row.get("name"), "alias": row.get("alias")} for row in data]
    subtypes_cache[key] = (now, items)
    return list(items)


async def catalog(iso3: str, subtype: str = "wpgp") -> dict:
    """某国某子类的人口栅格数据集目录，缓存 24h。

    上游失败抛 RuntimeError；该国该子类确实无数据时上游返回空 data，
    此处如实返回 `datasets: []`（与失败区分）。
    """
    code = (iso3 or "").strip().upper()
    if not code:
        raise ValueError("iso3 不能为空")
    sub = (subtype or "wpgp").strip() or "wpgp"

    key = (code, sub)
    now = time.time()
    hit = catalog_cache.get(key)
    if hit is not None and now - hit[0] < _TTL:
        return dict(hit[1])

    payload = await _get_json(f"{_BASE}/{sub}", params={"iso3": code})
    datasets = parse_catalog(payload)
    result = {
        "iso3": code,
        "subtype": sub,
        "datasets": datasets,
        "count": len(datasets),
        "attribution": ATTRIBUTION,
        "note": NOTE,
    }
    catalog_cache[key] = (now, result)
    return dict(result)
