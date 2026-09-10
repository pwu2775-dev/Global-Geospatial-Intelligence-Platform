"""呈现层工具：把已有研判以地图焦点或可下载文本交给用户。"""

from __future__ import annotations

import json
import math
from time import perf_counter
from typing import Any, Mapping, Sequence

from mcp.server.fastmcp import FastMCP

from ..backend_client import BackendError
from ..context import ToolContext
from ..envelope import Meta, error_envelope, ok_envelope
from ..exportformats import (
    build_ascii_grid,
    clip_grid_to_polygon_by_centers,
    compute_grid_dimensions,
    geojson_to_kml,
)
from ..guard import guarded_tool


# 文本通过 MCP 直接返回会同时占用 Agent 上下文和客户端内存，4 MB 是可交付性与可用性折中。
MAX_EXPORT_BYTES = 4 * 1024 * 1024
MAX_ANNOTATIONS_BYTES = 1 * 1024 * 1024
_EXPORT_KINDS = {"elevation", "roads", "admin_boundaries"}
_ELEVATION_TARGET_LONG_SIDE = 90


def _is_number(value: Any) -> bool:
    """bool 是 int 的子类，若不排除会把 True 误当作经纬度。"""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _validate_bbox(value: Any) -> list[float]:
    """先在 MCP 侧拒绝无效地理范围，避免调用方等待必然的后端 400。

    同时接受 `"w,s,e,n"` 字符串与 `[w,s,e,n]` 数组。**字符串形态是必须支持的**：
    取数、地形、研判等其余工具的 bbox 参数都是逗号分隔字符串，Agent 学会一种写法
    后会照搬到这里。若只收数组，失败会发生在 pydantic 入参校验阶段——**早于本文件
    的守卫**，Agent 拿到的是一条无结构的 MCP 协议错误，而不是能据以纠正的信封，
    这恰恰是整套设计要避免的情形。端到端实测正是这样暴露出来的。
    """
    items: Any = value
    if isinstance(value, str):
        parts = [part.strip() for part in value.split(",")]
        if len(parts) != 4:
            raise ValueError("bbox 字符串必须是 w,s,e,n 四个以逗号分隔的数值")
        try:
            items = [float(part) for part in parts]
        except ValueError as exc:
            raise ValueError("bbox 字符串必须是 w,s,e,n 四个有效数值") from exc
    if not isinstance(items, (list, tuple)) or len(items) != 4 or not all(_is_number(item) for item in items):
        raise ValueError("bbox 必须是 \"w,s,e,n\" 字符串或 [西经度, 南纬度, 东经度, 北纬度] 四个有限数")
    west, south, east, north = (float(item) for item in items)
    if not (-180 <= west <= 180 and -180 <= east <= 180):
        raise ValueError("bbox 的经度必须在 -180 到 180 之间")
    if not (-90 <= south <= 90 and -90 <= north <= 90):
        raise ValueError("bbox 的纬度必须在 -90 到 90 之间")
    if west >= east or south >= north:
        raise ValueError("bbox 必须满足西经度小于东经度且南纬度小于北纬度")
    return [west, south, east, north]


def _validate_position(value: Any, name: str) -> list[float]:
    """中心和标注坐标共用同一范围校验，避免地图组件收到不可渲染位置。"""
    if not isinstance(value, list) or len(value) != 2 or not all(_is_number(item) for item in value):
        raise ValueError(f"{name} 必须是 [经度, 纬度] 两个有限数")
    lon, lat = (float(item) for item in value)
    if not -180 <= lon <= 180 or not -90 <= lat <= 90:
        raise ValueError(f"{name} 超出经纬度范围")
    return [lon, lat]


def _validate_annotation_geometry(geometry: Any, index: int) -> None:
    """镜像后端可渲染的三种几何，提前拦住会被 Redis 通道拒绝的标注。"""
    if not isinstance(geometry, Mapping):
        raise ValueError(f"annotations.features[{index}].geometry 必须是对象")
    geometry_type = geometry.get("type")
    coordinates = geometry.get("coordinates")
    prefix = f"annotations.features[{index}].geometry.coordinates"
    if geometry_type == "Point":
        _validate_position(coordinates, prefix)
        return
    if geometry_type == "LineString":
        if not isinstance(coordinates, list) or len(coordinates) < 2:
            raise ValueError(f"{prefix} 的 LineString 至少需要两个坐标点")
        for position in coordinates:
            _validate_position(position, prefix)
        return
    if geometry_type != "Polygon" or not isinstance(coordinates, list) or not coordinates:
        raise ValueError(f"{prefix} 只支持 Point、LineString 或带闭合环的 Polygon")
    for ring in coordinates:
        if not isinstance(ring, list) or len(ring) < 4:
            raise ValueError(f"{prefix} 的 Polygon 环至少需要四个坐标点")
        for position in ring:
            _validate_position(position, prefix)
        if ring[0] != ring[-1]:
            raise ValueError(f"{prefix} 的 Polygon 环必须闭合")


def _validate_annotations(value: Any) -> dict[str, Any]:
    """地图会直接消费 GeoJSON；大小和形状都必须在网络前确定。"""
    if not isinstance(value, dict) or value.get("type") != "FeatureCollection":
        raise ValueError('annotations 必须是 type 为 "FeatureCollection" 的对象')
    features = value.get("features")
    if not isinstance(features, list):
        raise ValueError("annotations.features 必须是数组")
    for index, feature in enumerate(features):
        if not isinstance(feature, Mapping) or feature.get("type") != "Feature":
            raise ValueError(f"annotations.features[{index}] 必须是 GeoJSON Feature")
        _validate_annotation_geometry(feature.get("geometry"), index)
        if feature.get("properties") is not None and not isinstance(feature.get("properties"), Mapping):
            raise ValueError(f"annotations.features[{index}].properties 必须是对象或 null")
    try:
        encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    except (TypeError, ValueError) as exc:
        raise ValueError("annotations 必须可序列化为标准 JSON") from exc
    if len(encoded) > MAX_ANNOTATIONS_BYTES:
        raise ValueError("annotations 序列化后不能超过 1 MB")
    return value


def _invalid_params(message: str, *, bbox: list[float] | None = None) -> dict[str, Any]:
    return error_envelope("invalid_params", message, retryable=False, meta=Meta(bbox=bbox))


def _format_coord(value: float) -> str:
    """Overpass 校验接受六位小数；固定格式能防止浮点尾数导致请求被拒。"""
    return f"{value:.6f}"


def _roads_query(bbox: Sequence[float]) -> str:
    west, south, east, north = bbox
    return (
        '[out:json][timeout:25];(way["highway"]('
        f"{_format_coord(south)},{_format_coord(west)},{_format_coord(north)},{_format_coord(east)}"
        "););out geom;"
    )


def _admin_query(bbox: Sequence[float]) -> str:
    west, south, east, north = bbox
    return (
        '[out:json][timeout:25];(relation["boundary"="administrative"]["admin_level"]('
        f"{_format_coord(south)},{_format_coord(west)},{_format_coord(north)},{_format_coord(east)}"
        "););out geom;"
    )


def _validate_export_args(bbox: Any, kinds: Any, format: Any, polygon: Any) -> tuple[list[float], list[str], list[list[float]] | None]:
    """导出会触发昂贵高程请求，参数错误必须在任何上游调用前结束。"""
    normalized_bbox = _validate_bbox(bbox)
    if not isinstance(kinds, list) or not kinds or not all(isinstance(kind, str) for kind in kinds):
        raise ValueError("kinds 必须是非空字符串数组")
    if len(set(kinds)) != len(kinds) or not set(kinds) <= _EXPORT_KINDS:
        raise ValueError("kinds 只能包含 elevation、roads、admin_boundaries，且不能重复")
    if format != "files":
        raise ValueError('format 当前只支持 "files"')
    if polygon is None:
        return normalized_bbox, list(kinds), None
    if not isinstance(polygon, list) or len(polygon) < 3:
        raise ValueError("polygon 至少需要三个 [经度, 纬度] 顶点")
    normalized_polygon = [_validate_position(position, "polygon 顶点") for position in polygon]
    return normalized_bbox, list(kinds), normalized_polygon


def _response_error(message: str, *, bbox: list[float]) -> dict[str, Any]:
    """后端返回了成功 HTTP 却缺数据时不能把空文件伪装为可靠导出。"""
    return error_envelope("upstream_error", message, retryable=False, meta=Meta(bbox=bbox))


def _bounded_files(raw_files: Sequence[tuple[str, str]]) -> tuple[list[dict[str, Any]], bool]:
    """按 UTF-8 字节限额截断，中文不能按字符数切，否则会超出 MCP 传输预算。"""
    files: list[dict[str, Any]] = []
    used = 0
    truncated = False
    for name, content in raw_files:
        encoded = content.encode("utf-8")
        remaining = MAX_EXPORT_BYTES - used
        if remaining <= 0:
            truncated = True
            break
        if len(encoded) > remaining:
            content = encoded[:remaining].decode("utf-8", errors="ignore")
            encoded = content.encode("utf-8")
            truncated = True
        files.append({"name": name, "content": content, "bytes": len(encoded)})
        used += len(encoded)
        if truncated:
            break
    return files, truncated


async def _export_region(
    ctx: ToolContext,
    bbox: list[float],
    kinds: list[str],
    polygon: list[list[float]] | None,
) -> dict[str, Any]:
    """把三种上游结果组装成文本附件；任一上游失败即如实失败而非部分成功。"""
    started_at = perf_counter()
    raw_files: list[tuple[str, str]] = []
    warnings: list[str] = []
    statuses: list[int] = []
    if "elevation" in kinds:
        dimensions = compute_grid_dimensions(bbox, _ELEVATION_TARGET_LONG_SIDE)
        ctx.quota.check_external(ctx.token_id, "open_meteo")
        response = await ctx.client.get(
            "/osint/elevation-grid",
            {
                "bbox": ",".join(_number_for_query(value) for value in bbox),
                "cols": dimensions["cols"],
                "rows": dimensions["rows"],
            },
        )
        statuses.append(response.status)
        if not isinstance(response.data, Mapping) or not isinstance(response.data.get("rows"), list):
            return _response_error("高程端点未返回可导出的 rows 网格", bbox=bbox)
        grid: Mapping[str, Any] = response.data
        if polygon is not None:
            grid = clip_grid_to_polygon_by_centers(grid, polygon)
        raw_files.append(("elevation.asc", build_ascii_grid(grid)))
        warnings.append(
            "高程网格接近 90×90 上限时会拆成几十个 Open-Meteo 批次；该上游采用分钟级滑动窗口限流，可能耗时 80~100 秒。"
        )
    for kind in kinds:
        if kind not in {"roads", "admin_boundaries"}:
            continue
        ctx.quota.check_external(ctx.token_id, "overpass")
        query = _roads_query(bbox) if kind == "roads" else _admin_query(bbox)
        response = await ctx.client.post("/osint/overpass", {"query": query})
        statuses.append(response.status)
        if not isinstance(response.data, Mapping) or response.data.get("type") != "FeatureCollection":
            return _response_error("Overpass 端点未返回 GeoJSON FeatureCollection", bbox=bbox)
        document_name = "路网" if kind == "roads" else "行政区划"
        stem = "roads" if kind == "roads" else "admin_boundaries"
        raw_files.extend(
            (
                (f"{stem}.geojson", json.dumps(response.data, ensure_ascii=False, indent=2)),
                (f"{stem}.kml", geojson_to_kml(response.data, document_name)),
            )
        )
        if kind == "admin_boundaries":
            warnings.append("OSM 行政区划 relation 被后端拍平成散落 LineString，不是闭合面。")
    files, truncated = _bounded_files(raw_files)
    if truncated:
        warnings.append(f"导出文本超过 {MAX_EXPORT_BYTES} 字节上限，已截断；缺失内容不可视为无数据。")
    return ok_envelope(
        {"format": "files", "files": files},
        Meta(
            source="Open-Meteo Elevation / OpenStreetMap Overpass",
            bbox=bbox,
            count=len(files),
            truncated=truncated,
            truncation_reason="byte_cap" if truncated else None,
            upstream_status=statuses[-1] if statuses else None,
            elapsed_ms=(perf_counter() - started_at) * 1000,
        ),
        warnings,
    )


def _number_for_query(value: float) -> str:
    """高程端点使用 w,s,e,n 字符串，整数无需额外小数以保持请求可读。"""
    return str(int(value)) if value.is_integer() else str(value)


def register(mcp: FastMCP, ctx: ToolContext) -> None:
    """注册呈现组工具；统一守卫是授权、配额和真实失败语义的唯一入口。"""

    @guarded_tool(
        mcp,
        ctx,
        group="presentation",
        name="ggip_focus_map",
        description=(
            "把已经形成的研判结论推送到用户正在看的平台地图，可聚焦范围、叠加图层和绘制标注。"
            "这是给人看的输出通道：调用等于在用户地图上画东西，应在研判有结论时使用，"
            "不要每取一次数据就推送一次。Redis 不可用时会明确失败，不能据此假定用户已看见结论。"
        ),
    )
    async def focus_map(
        bbox: str | list[float] | None = None,
        center: list[float] | None = None,
        zoom: float | None = None,
        layers: list[str] | None = None,
        annotations: dict[str, Any] | None = None,
        note: str | None = None,
    ) -> dict[str, Any]:
        try:
            if (bbox is None) == (center is None):
                raise ValueError("bbox 与 center 必须二选一")
            normalized_bbox = _validate_bbox(bbox) if bbox is not None else None
            normalized_center = _validate_position(center, "center") if center is not None else None
            if zoom is not None and (not _is_number(zoom) or not 0 <= float(zoom) <= 24):
                raise ValueError("zoom 必须是 0 到 24 之间的有限数字")
            if layers is not None and (not isinstance(layers, list) or not all(isinstance(layer, str) for layer in layers)):
                raise ValueError("layers 必须是字符串数组")
            if annotations is not None:
                _validate_annotations(annotations)
            if note is not None and not isinstance(note, str):
                raise ValueError("note 必须是字符串")
        except ValueError as exc:
            return _invalid_params(str(exc), bbox=normalized_bbox if "normalized_bbox" in locals() else None)
        body: dict[str, Any] = {"token_name": ctx.token.name if ctx.token is not None else "匿名 MCP 会话"}
        if normalized_bbox is not None:
            body["bbox"] = normalized_bbox
        if normalized_center is not None:
            body["center"] = normalized_center
        if zoom is not None:
            body["zoom"] = float(zoom)
        if layers is not None:
            body["layers"] = layers
        if annotations is not None:
            body["annotations"] = annotations
        if note is not None:
            body["note"] = note
        response = await ctx.client.post("/mcp/focus", body)
        return ok_envelope(
            response.data,
            Meta(source="平台地图聚焦通道", bbox=normalized_bbox, upstream_status=response.status, elapsed_ms=response.elapsed_ms),
        )

    @guarded_tool(
        mcp,
        ctx,
        group="presentation",
        name="ggip_export_region",
        description=(
            "导出选区的高程、路网或行政区划为 MCP 文本文件（ASCII Grid、GeoJSON、KML）。"
            "高程网格接近上限会发起几十个 Open-Meteo 批次；其分钟级滑动窗口限流可能让请求耗时 80~100 秒。"
            "行政区划 relation 会被拍平成散落 LineString，不是闭合面。"
        ),
    )
    async def export_region(
        bbox: str | list[float],
        kinds: list[str],
        format: str = "files",
        polygon: list[list[float]] | None = None,
    ) -> dict[str, Any]:
        try:
            normalized_bbox, normalized_kinds, normalized_polygon = _validate_export_args(bbox, kinds, format, polygon)
        except ValueError as exc:
            return _invalid_params(str(exc))
        try:
            return await _export_region(ctx, normalized_bbox, normalized_kinds, normalized_polygon)
        except BackendError:
            raise
        except ValueError as exc:
            return _response_error(str(exc), bbox=normalized_bbox)
