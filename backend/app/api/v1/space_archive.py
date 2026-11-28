"""历史航天发射档案 API —— 本地静态快照（mcval.org / Zenodo, CC BY 4.0）。

与 /space/launches（LL2 实时近期发射）互补：本组端点不产生任何外部请求，
按发射场/年份/结果/关键词检索 1957 年以来的全量轨道发射，供航天面板
「历史档案」与「统计与分析」分区使用。图片 URL 由构建期预取的本地索引给出，
运行时不访问 Wikipedia。
"""

from __future__ import annotations

import asyncio
from typing import Literal

from fastapi import APIRouter, Query

from app.api.v1._errors import upstream_error
from app.services import launch_archive, launch_stats

# 由 space.py include（父 router 已有 /space 前缀），此处只补子路径
router = APIRouter(prefix="/launch-archive", tags=["space"])


@router.get("/stats")
async def archive_stats(
    exclude_mega: bool = Query(False, description="剔除星链/OneWeb/柯伊伯/千帆/国网等巨型星座任务后重算"),
):
    """历史发射多维统计（逐年 × 国家/组织/任务类型/轨道/结果/专题），供统计分析工作台组图。"""
    try:
        # 首次命中要在事件循环里重算 1.8MB CSV / 6.5 万行 ×6 正则（约 1–3 秒），
        # 挪线程跑（审查报告 2.37 第二条）
        return await asyncio.to_thread(launch_stats.build, exclude_mega=exclude_mega)
    except (OSError, ValueError) as exc:
        return upstream_error({"error": f"统计聚合失败: {exc}"})


@router.get("/sites")
async def archive_sites():
    """全部发射场汇总（发射次数、首末次、成功率、中文名、坐标）。"""
    try:
        return {"sites": launch_archive.sites(), "meta": launch_archive.meta()}
    except (OSError, ValueError) as exc:
        return upstream_error({"error": f"历史发射快照不可用: {exc}", "sites": [], "meta": {}})


@router.get("")
async def archive(
    site: str | None = Query(None, description="档案 site 名，或发射场卡片的 nameEn（自动归一）"),
    year_from: int | None = Query(None, ge=1957, le=2100, description="起始年份（含）"),
    year_to: int | None = Query(None, ge=1957, le=2100, description="结束年份（含）"),
    outcome: Literal["success", "failure", "partial failure"] | None = Query(None, description="发射结果"),
    q: str | None = Query(None, max_length=80, description="任务/火箭/运营方/工位/COSPAR 关键词"),
    limit: int = Query(30, ge=1, le=100, description="每页条数"),
    offset: int = Query(0, ge=0, description="偏移量"),
    order: Literal["asc", "desc"] = Query("desc", description="按发射日期排序"),
):
    """按条件检索历史发射，返回分页结果与当前筛选下的全量统计。"""
    try:
        result = launch_archive.query(
            site=site, year_from=year_from, year_to=year_to,
            outcome=outcome, q=q, limit=limit, offset=offset, order=order,
        )
        result["meta"] = launch_archive.meta()
        return result
    except (OSError, ValueError) as exc:
        return upstream_error({"error": f"历史发射快照不可用: {exc}", "items": [], "total": 0})
