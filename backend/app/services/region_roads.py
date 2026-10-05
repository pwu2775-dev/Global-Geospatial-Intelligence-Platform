"""按区域下载路网：分块 + 按选区大小分级 + 过大自动再分。

背景：Overpass 一次查询的响应有 8 MB 上限（见 osint._OVERPASS_MAX_RESPONSE_BYTES），而一个城市级选区的
道路就远不止这个量——实测珠三角 1°×1° 内有 17.5 万条 highway。原先「一个选区一次查询」在
稍大的选区上必然报「响应过大」，界面却一直宣称 3° 可用。另外 `_overpass_to_geojson` 默认只取前 8000
个要素，即使响应放得下也会被**静默截断**。

做法：
  1. 按选区跨度分级——跨度越大只取越重要的道路（全部 / 去掉步行与小径 / 仅主干道），并写进 meta 告诉用户；
  2. 每级对应一个分块边长，选区切成若干块逐块取（最多 2 块并发，与 Overpass 并发槽一致）；
  3. 某块仍过大就四分再取（最多 3 层）；跨块的道路按 way id 去重；
  4. 总量超过上限就停止并**如实标记截断**，个别块失败也如实记录，不假装完整。
纯编排逻辑，取数/校验/转换由调用方注入，便于离线测试。
"""

from __future__ import annotations

import asyncio
import math
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Sequence

BBox = tuple[float, float, float, float]  # w, s, e, n

MAX_SPLIT_DEPTH = 3
MAX_ELEMENTS = 120_000
CONCURRENCY = 2
ROAD_READ_TIMEOUT = 90.0   # 大块路网在 Overpass 排队/计算时 35 s 的默认读超时不够（实测 26/60 块 ReadTimeout）

_SMALL_WAYS = r"^(footway|path|steps|cycleway|bridleway|track|service|pedestrian|corridor|proposed|construction|elevator|platform|raceway)$"


@dataclass(frozen=True)
class Detail:
    key: str
    label: str
    max_span: float       # 跨度 ≤ 此值使用本级
    tile_deg: float       # 分块边长
    selector: str         # Overpass 过滤器（不含 bbox）


DETAILS: tuple[Detail, ...] = (
    Detail("all", "全部道路", 0.3, 0.1, '["highway"]'),
    Detail("mid", "机动车道路（不含步行道/小径/服务路）", 1.0, 0.25, f'["highway"]["highway"!~"{_SMALL_WAYS}"]'),
    Detail("major", "主干道路（高速/快速路/主次干道及匝道）", math.inf, 0.5,
           '["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"]'),
)


def span_of(bbox: Sequence[float]) -> float:
    w, s, e, n = bbox
    return max(abs(e - w), abs(n - s))


def detail_for(span: float) -> Detail:
    for d in DETAILS:
        if span <= d.max_span + 1e-9:
            return d
    return DETAILS[-1]


def plan_tiles(bbox: Sequence[float], tile_deg: float) -> list[BBox]:
    """把选区切成边长 ≤ tile_deg 的等大小块（行优先）。"""
    w, s, e, n = (float(v) for v in bbox)
    cols = max(1, math.ceil((e - w) / tile_deg - 1e-9))
    rows = max(1, math.ceil((n - s) / tile_deg - 1e-9))
    dx, dy = (e - w) / cols, (n - s) / rows
    return [(w + c * dx, s + r * dy, w + (c + 1) * dx, s + (r + 1) * dy) for r in range(rows) for c in range(cols)]


def split4(tile: BBox) -> list[BBox]:
    w, s, e, n = tile
    mx, my = (w + e) / 2, (s + n) / 2
    return [(w, s, mx, my), (mx, s, e, my), (w, my, mx, n), (mx, my, e, n)]


def tile_query(tile: BBox, selector: str) -> str:
    w, s, e, n = tile
    return f"[out:json][timeout:25];(way{selector}({s:.4f},{w:.4f},{n:.4f},{e:.4f}););out geom;"


async def fetch_roads(
    bbox: Sequence[float],
    fetch_json: Callable[..., Awaitable[dict]],
    too_large: type[Exception],
    validate: Callable[[str], str | None],
    progress: dict[str, Any] | None = None,
    max_elements: int = MAX_ELEMENTS,
) -> dict[str, Any]:
    """返回 {elements, detail, tiles_total, tiles_done, tiles_failed, truncated, osm_base}。没取到任何道路且有块失败则抛 RuntimeError。"""
    detail = detail_for(span_of(bbox))
    queue: list[tuple[BBox, int, int]] = [(t, 0, 0) for t in plan_tiles(bbox, detail.tile_deg)]
    budget = 4 * len(queue) + 60          # 总请求预算：失败重试/四分不能无限放大对 Overpass 的请求量
    total = len(queue)
    done = failed = 0
    elements: dict[int, dict] = {}
    truncated = False
    osm_base: str | None = None
    last_error: Exception | None = None

    def report() -> None:
        if progress is not None:
            # 分块被四分时 total 会变大，原始比例会回退；进度条只进不退
            progress["fraction"] = max(progress.get("fraction") or 0.0, min(0.99, done / max(1, total)))
            progress["message"] = f"路网 {done}/{total} 块（{detail.label}）已取 {len(elements)} 条道路…"

    async def one(tile: BBox, depth: int, attempt: int) -> list[tuple[BBox, int, int]]:
        nonlocal failed, last_error, osm_base, budget
        if budget <= 0:                      # 预算耗尽：不再请求，剩余块如实记为失败
            failed += 1
            last_error = last_error or RuntimeError("请求预算耗尽")
            return []
        budget -= 1
        query = tile_query(tile, detail.selector)
        invalid = validate(query)
        if invalid:
            raise ValueError(f"选区分块无法通过 Overpass 校验：{invalid}")
        try:
            data = await fetch_json(query, read_timeout=ROAD_READ_TIMEOUT)
        except too_large:
            if depth < MAX_SPLIT_DEPTH and budget > 0:
                return [(t, depth + 1, 0) for t in split4(tile)]
            failed += 1
            last_error = RuntimeError("某一小块道路仍超过单次响应上限")
            return []
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            # 超时/网关错误：先原样重试一次；仍失败再四分（块小了查询更快，也是 Overpass 超时的常规解法）
            if attempt < 1 and budget > 0:
                return [(tile, depth, attempt + 1)]
            if depth < MAX_SPLIT_DEPTH and budget > 0:
                return [(t, depth + 1, 0) for t in split4(tile)]
            failed += 1
            return []
        osm_base = osm_base or ((data.get("osm3s") or {}).get("timestamp_osm_base"))
        for el in data.get("elements", []):
            if el.get("type") == "way" and el.get("id") is not None:
                elements.setdefault(el["id"], el)
        return []

    while queue and not truncated:
        wave, queue = queue[:CONCURRENCY], queue[CONCURRENCY:]
        results = await asyncio.gather(*(one(t, d, a) for t, d, a in wave))
        for children in results:
            if children:
                if len(children) == 4:      # 四分：1 块变 4 块；原样重试（1 个）总数不变
                    total += 3
                queue = children + queue
        done = max(0, min(total, total - len(queue)))
        report()
        if len(elements) >= max_elements:
            truncated = True

    if not elements and failed:   # 没取到任何道路且有块失败 → 失败；全部成功但本来就没路（海面/荒地）→ 空结果也是真实结果
        raise RuntimeError(f"路网取数失败：{type(last_error).__name__ if last_error else '未知'}"
                           f"{('：' + str(last_error)) if last_error and str(last_error) else ''}")
    return {"elements": list(elements.values()), "detail": detail, "tiles_total": total,
            "tiles_failed": failed, "truncated": truncated, "osm_base": osm_base,
            "last_error": (f"{type(last_error).__name__}: {last_error}".strip(": ") if last_error else None)}


def warning_text(res: dict[str, Any]) -> str | None:
    """把分级/失败/截断翻成给用户看的一句话；完整且是全部道路则返回 None。"""
    notes: list[str] = []
    d: Detail = res["detail"]
    if d.key != "all":
        notes.append(f"选区较大，仅包含「{d.label}」；缩小到 0.3° 以内可取全部道路")
    if res["tiles_failed"]:
        why = f"（最近一次错误：{res['last_error']}）" if res.get("last_error") else ""
        notes.append(f"{res['tiles_failed']}/{res['tiles_total']} 个分块取数失败{why}，对应位置缺路；可用「重新生成」重试")
    if res["truncated"]:
        notes.append(f"道路总数超过 {MAX_ELEMENTS} 条上限，已在此停止，后续区域未取；请缩小选区")
    return "；".join(notes) or None
