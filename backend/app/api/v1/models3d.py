"""3D model catalog endpoints."""

from __future__ import annotations

import time

import httpx
from fastapi import APIRouter

from ._errors import upstream_error

router = APIRouter(prefix="/models3d", tags=["models3d"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
_cache: dict[str, tuple[float, object]] = {}
_PLATEAU_CATALOG_URL = "https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets"
_PLATEAU_CACHE_SECONDS = 6 * 60 * 60
_PLATEAU_SOURCE = "PLATEAU / 国土交通省"
# area 区分「pref（按都道府县）」与「all（全国聚合）」——实测 composite_tilesets 里
# 137 条 area=all 的条目 pref/pref_code 恒为 null，它们不是坏数据而是全国级聚合，
# 前端正是靠这个字段选出「一个 tileset 覆盖全日本」的那条，不能在精简时丢掉。
# texture 区分有无贴图版本（同一 LOD 同一年份会同时存在 texture/notexture 两版）。
_TILESET_FIELDS = ("id", "url", "pref", "pref_code", "type_en", "lod", "year", "area", "texture")


async def _plateau_catalog_document() -> tuple[dict, bool]:
    key, now = "models3d:plateau:catalog", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < _PLATEAU_CACHE_SECONDS:
        return hit[1], True

    async with httpx.AsyncClient(timeout=60, headers=_UA) as client:
        response = await client.get(_PLATEAU_CATALOG_URL)
        response.raise_for_status()
        document = response.json()
    if not isinstance(document, dict):
        raise ValueError("PLATEAU 目录响应不是 JSON 对象")

    _cache[key] = (now, document)
    return document, False


@router.get("/plateau/catalog")
async def plateau_catalog(type_en: str = "bldg"):
    """返回按类型筛选后的 PLATEAU 都道府县级 3D Tiles 目录。"""
    try:
        document, cached = await _plateau_catalog_document()
        raw_tilesets = document.get("composite_tilesets")
        if not isinstance(raw_tilesets, list):
            raise ValueError("PLATEAU 目录缺少 composite_tilesets 数组")
        tilesets = [
            {field: tileset.get(field) for field in _TILESET_FIELDS}
            for tileset in raw_tilesets
            if isinstance(tileset, dict) and tileset.get("type_en") == type_en
        ]
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "tilesets": [],
            "meta": {
                "count": 0,
                "type_en": type_en,
                "source": _PLATEAU_SOURCE,
                "cached": False,
                "error": f"PLATEAU 目录暂不可达：{exc}",
            },
        })

    return {
        "tilesets": tilesets,
        "meta": {
            "count": len(tilesets),
            "type_en": type_en,
            "source": _PLATEAU_SOURCE,
            "cached": cached,
        },
    }
