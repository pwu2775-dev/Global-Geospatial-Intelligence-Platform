"""UN/LOCODE 全球贸易地点代码检索（UNECE，免密钥）。

13.2 MB 的代码表 zip 优先读本地数据集（见 local_data 的 `unlocode` 条目），
未下载时回退上游；两种来源都在服务层缓存，重复检索不会重复解析 7.4 MB CSV。

**口径提醒**：这份表里只有约 80% 的条目带坐标，机场类更是只有约三分之一带坐标。
接口把覆盖率一并下发，前端必须展示，否则用户会以为筛出来的机场都能落图。
"""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import unlocode

router = APIRouter(prefix="/locode", tags=["locode"])


async def _load():
    """取条目与 meta；上游失败且无本地副本时返回 None（由调用方转 502）。"""
    try:
        return await unlocode.entries()
    except Exception:  # noqa: BLE001
        return None


def _function_facets(by_function: dict[str, int]) -> list[dict]:
    """按计数降序的功能清单，供前端做筛选器与图例。"""
    return [
        {"id": key, "label": unlocode.FUNCTION_ZH.get(key, key), "count": count}
        for key, count in sorted(by_function.items(), key=lambda kv: (-kv[1], kv[0]))
    ]


@router.get("/search")
async def search(
    q: str = Query("", max_length=80),
    function: str = Query(""),
    country: str = Query("", max_length=2),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """按代码/名称/IATA 检索；可按功能（port/airport/rail/road/inland/border/post/pipeline）与国家过滤。

    三个条件至少给一个：全空时直接返回空集合并说明原因，
    避免有人一次把 11.6 万条全拉走。
    """
    if function and function not in unlocode.FUNCTION_ZH:
        return {"query": q, "function": function, "country": country,
                "limit": limit, "offset": offset, "total": 0, "returned": 0, "entries": [],
                "functions": [], "coverage": None,
                "note": f"未知功能键 {function!r}",
                "attribution": unlocode.ATTRIBUTION}

    loaded = await _load()
    if loaded is None:
        return upstream_error({"error": "UN/LOCODE 不可用：上游下载失败且本地无副本",
                               "attribution": unlocode.ATTRIBUTION})
    items, meta = loaded

    base = {"query": q, "function": function, "country": country,
            "limit": limit, "offset": offset,
            "functions": _function_facets(meta["by_function"]),
            "coverage": {"with_coords": meta["with_coords"],
                         "without_coords": meta["without_coords"]},
            "source": meta["source"],
            "attribution": unlocode.ATTRIBUTION}

    if not q.strip() and not function and not country:
        return {**base, "total": 0, "returned": 0, "entries": [],
                "note": "请给出关键词（代码/名称/IATA）、功能或国家至少一项"}

    # 11.6 万行线性扫描是 CPU 密集活，挪线程跑，别占事件循环（审查报告 2.28）
    entries, total = await asyncio.to_thread(
        unlocode.search, items, q,
        function=function or None, country=country or None, limit=limit, offset=offset)
    return {**base, "total": total, "returned": len(entries), "entries": entries}


@router.get("/{code}")
async def lookup(code: str):
    """按 5 位 UN/LOCODE（如 HKHKG）精确查找。"""
    loaded = await _load()
    if loaded is None:
        return upstream_error({"error": "UN/LOCODE 不可用：上游下载失败且本地无副本",
                               "attribution": unlocode.ATTRIBUTION})
    items, meta = loaded
    # 精确查找同样要扫全表（不区分大小写），挪线程（审查报告 2.28）
    item = await asyncio.to_thread(unlocode.lookup, items, code)
    if item is None:
        return {"code": (code or "").upper(), "found": False, "entry": None,
                "source": meta["source"], "attribution": unlocode.ATTRIBUTION}
    return {"code": item["code"], "found": True, "entry": item,
            "source": meta["source"], "attribution": unlocode.ATTRIBUTION}
