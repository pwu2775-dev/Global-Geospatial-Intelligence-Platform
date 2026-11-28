"""区域数据集：按地名搜索或地图选区，把该区域的行政区划/路网/高程取到本地并纳入统一管理。

与 `local_data.py` 的分工：
- `local_data` 管**固定清单**（台风库、气候序列、基础数据），来源与文件名写死在代码里；
- 本模块管**用户按选区派生的数据集**，id 由"数据类别 + 选区"哈希派生，清单落在磁盘 meta 里。
两者在 `/localdata/datasets` 汇总成同一个列表交给前端（分组分别为 base / region）。

更新检查的口径 —— **按数据源分别判断，拿不到上游版本的绝不假装能判断**：
- 行政区划、路网走 Overpass：Overpass 没有"按区域的变更版本"这回事。
  `osm3s.timestamp_osm_base` 是**全球**基准时刻，地球另一端有人编辑 OSM 它也会前进，
  拿它比对会把无关编辑报成"你这个选区有更新"。故一律 `update_available=None`；
- 高程走 Open-Meteo：模式/重分析产品，同样不提供数据版本，一律 `None`。
  `None` 在 UI 上显示为"无法判断"，绝不显示成"已是最新"（与 `local_data` 同一口径）。
用户想拿最新数据时用「重新生成」——复用同一 id 覆盖本地副本，不做假的更新检测。

高程的 ASCII Grid 生成与多边形裁切，与 `mcp_server/exportformats.py`、
`frontend/src/utils/geoExportFormats.ts` 是同一套规则的第三份实现。这是本项目
既有的取舍（三端各自独立、靠测试锁住行为），此处按同样的语义实现，不引 sys.path
去跨进程导入 mcp_server 的模块。
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import math
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

from app.services import local_data, region_roads

REGION_PREFIX = "region-"
MAX_SPAN_DEGREES = 3.0        # 与 /osint/overpass、/osint/elevation-grid 的跨度上限一致
ELEVATION_GRID_TARGET = 45    # 目标网格长边点数，与前端「中」档一致（约 30 秒）
ASCII_GRID_NODATA = -9999


@dataclass(frozen=True)
class DataTypeSpec:
    id: str
    label: str
    ext: str
    source_name: str
    source_url: str
    license_note: str
    version_reason: str


DATA_TYPES: dict[str, DataTypeSpec] = {
    "admin": DataTypeSpec(
        "admin", "行政区划边界", ".geojson",
        "OpenStreetMap / Overpass API", "https://overpass-api.de/",
        "Open Database License (ODbL)，须署名 OpenStreetMap 贡献者",
        "派生数据：Overpass 不提供按区域的变更版本（其 osm_base 是全球基准时刻，"
        "任何地方有编辑都会前进），无法判断本选区是否已变；需要最新数据请用「重新生成」",
    ),
    "admin_tdt": DataTypeSpec(
        "admin_tdt", "行政区划边界（天地图）", ".geojson",
        "天地图（国家地理信息公共服务平台）行政区划查询 API", "https://lbs.tianditu.gov.cn/server/administrative2.html",
        "天地图服务条款；官方现行口径，使用时须标注数据来源「天地图」，授权范围请自行核对。仅覆盖中国境内",
        "派生数据：天地图行政区划接口不提供数据版本，无法判断上游是否变化；需要最新数据请用「重新生成」",
    ),
    "roads": DataTypeSpec(
        "roads", "路网", ".geojson",
        "OpenStreetMap / Overpass API", "https://overpass-api.de/",
        "Open Database License (ODbL)，须署名 OpenStreetMap 贡献者",
        "派生数据：Overpass 不提供按区域的变更版本（其 osm_base 是全球基准时刻，"
        "任何地方有编辑都会前进），无法判断本选区是否已变；需要最新数据请用「重新生成」",
    ),
    "elevation": DataTypeSpec(
        "elevation", "高程网格（ASCII Grid）", ".asc",
        "Open-Meteo Elevation API（SRTM 基础，约 90 m 分辨率）",
        "https://open-meteo.com/en/docs/elevation-api",
        "Open-Meteo 服务条款；底层高程源自 SRTM 等公开数据集",
        "派生数据：Open-Meteo 高程不提供数据版本，无法判断上游是否变化；"
        "需要最新数据请用「重新生成」",
    ),
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


# ── 选区 → 数据集 id ─────────────────────────────────────────────────────────

def _canonical_bbox(bbox: Sequence[float]) -> tuple[float, float, float, float]:
    if len(bbox) != 4:
        raise ValueError("bbox 必须含 w,s,e,n 四个数")
    w, s, e, n = (round(float(v), 5) for v in bbox)
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
        raise ValueError("bbox 无效：需要 -180<=w<e<=180 且 -90<=s<n<=90")
    if (n - s) > MAX_SPAN_DEGREES + 1e-6 or (e - w) > MAX_SPAN_DEGREES + 1e-6:
        raise ValueError(f"选区跨度不得超过 {MAX_SPAN_DEGREES:g}°，请缩小选区")
    return w, s, e, n


def region_id(data_type: str, bbox: Sequence[float], polygon: Sequence[Sequence[float]] | None = None) -> str:
    """由"类别 + 选区"派生稳定 id：同一选区重复下载会覆盖同一份，而不是堆一串重复条目。"""
    if data_type not in DATA_TYPES:
        raise ValueError(f"未知的区域数据类别: {data_type}")
    w, s, e, n = _canonical_bbox(bbox)
    material = f"{data_type}|{w},{s},{e},{n}"
    if polygon:
        ring = [[round(float(x), 5), round(float(y), 5)] for x, y in polygon]
        material += "|" + json.dumps(ring, separators=(",", ":"))
    return f"{REGION_PREFIX}{data_type}-{hashlib.sha1(material.encode()).hexdigest()[:10]}"


def region_data_type(dataset_id: str) -> str:
    """从 id 还原数据类别；不是合法的区域数据集 id 则抛 KeyError。

    第三段必须是 region_id() 生成的 10 位小写十六进制。id 会被用来拼本地文件路径，
    不能放行任何其他字符——在 Windows 上 `%5C` 会被解码成 `\`，`region-roads-\..\..`
    这类 id 能穿越出数据目录（审查报告 1.1）。
    """
    parts = dataset_id.split("-")
    if (len(parts) == 3 and parts[0] == "region" and parts[1] in DATA_TYPES
            and re.fullmatch(r"[0-9a-f]{10}", parts[2])):
        return parts[1]
    raise KeyError(f"不是有效的区域数据集 id: {dataset_id}")


def is_region_id(dataset_id: str) -> bool:
    try:
        region_data_type(dataset_id)
    except KeyError:
        return False
    return True


def region_path(dataset_id: str) -> Path:
    spec = DATA_TYPES[region_data_type(dataset_id)]
    # 每次现读 local_data.LOCAL_DATA_DIR（测试会 monkeypatch 它），不缓存成模块常量
    path = local_data.LOCAL_DATA_DIR / f"{dataset_id}{spec.ext}"
    # 白名单之外再兜一层：resolve 后断言仍在数据目录内，防以后新增 id 形态时再出穿越问题
    return local_data.ensure_within_data_dir(path)


# ── 进度与任务 ───────────────────────────────────────────────────────────────

_progress: dict[str, dict] = {}
_tasks: dict[str, asyncio.Task] = {}


def get_region_status(dataset_id: str) -> dict:
    region_data_type(dataset_id)
    current = _progress.get(dataset_id)
    if current:
        return dict(current)
    ready = region_path(dataset_id).exists()
    return {"id": dataset_id, "state": "ready" if ready else "absent", "phase": None, "bytes_done": 0,
            "bytes_total": None, "fraction": None, "message": None, "error": None}


# ── 清单 ─────────────────────────────────────────────────────────────────────

def _stored_ids() -> list[str]:
    directory = local_data.LOCAL_DATA_DIR
    if not directory.exists():
        return []
    out: list[str] = []
    for path in sorted(directory.glob(f"{REGION_PREFIX}*.meta.json")):
        dataset_id = path.name[: -len(".meta.json")]
        if is_region_id(dataset_id):
            out.append(dataset_id)
    return out


def _where(meta: dict) -> str:
    if meta.get("place"):
        return str(meta["place"])
    bbox = meta.get("bbox")
    if isinstance(bbox, Sequence) and len(bbox) == 4:
        return f"{bbox[0]:.3f},{bbox[1]:.3f} ~ {bbox[2]:.3f},{bbox[3]:.3f}"
    return "未知范围"


def _region_dataset(dataset_id: str) -> dict:
    spec = DATA_TYPES[region_data_type(dataset_id)]
    meta = local_data.read_meta(dataset_id) or {}
    path = region_path(dataset_id)
    exists = path.exists()
    status = get_region_status(dataset_id)
    return {
        "id": dataset_id,
        "name": meta.get("name") or f"{_where(meta)} · {spec.label}",
        "group": "region",
        "kind": "file",
        "key_source": None,
        "description": f"{_where(meta)} · {spec.label}，按选区从 {spec.source_name} 派生并存到本地",
        "source_name": spec.source_name,
        "source_url": spec.source_url,
        "license_note": spec.license_note,
        "exists": exists,
        "size_bytes": path.stat().st_size if exists else None,
        "fetched_at": meta.get("fetched_at"),
        "records": meta.get("records"),
        "update_available": meta.get("update_available"),
        "last_checked_at": meta.get("last_checked_at"),
        "state": status["state"],
        "approx_download_mb": 0,      # 派生数据事先估不出体量，界面据此不显示"约 N MB"
        # 区域数据集特有字段（前端据此显示范围/来源区域与「重新生成」）
        "bbox": list(meta["bbox"]) if isinstance(meta.get("bbox"), Sequence) and len(meta.get("bbox") or []) == 4 else None,
        "place": meta.get("place"),
        "data_type": spec.id,
        "derived": True,
        "update_reason": meta.get("update_reason"),
        "warning": meta.get("warning"),
    }


def list_region_datasets() -> list[dict]:
    return [_region_dataset(dataset_id) for dataset_id in _stored_ids()]


# ── 取数：Overpass（行政区划 / 路网）与 Open-Meteo（高程）─────────────────────

def _overpass_query(data_type: str, bbox: Sequence[float]) -> str:
    """与前端 geoExportFormats.buildRoadsOverpassQuery / buildAdminBoundaryOverpassQuery 同款。"""
    w, s, e, n = _canonical_bbox(bbox)
    box = f"{s:.3f},{w:.3f},{n:.3f},{e:.3f}"
    if data_type == "roads":
        return f'[out:json][timeout:25];(way["highway"]({box}););out geom;'
    return f'[out:json][timeout:25];(relation["boundary"="administrative"]["admin_level"]({box}););out geom;'


async def _build_overpass(dataset_id: str, data_type: str, bbox: Sequence[float], progress: dict) -> tuple[Path, int, dict]:
    """复用 /osint/overpass 那条**已校验**的受限通道，不另开一条取数路径。"""
    from app.api.v1 import osint as osint_api

    query = _overpass_query(data_type, bbox)
    invalid = osint_api._validate_overpass_query(query)
    if invalid:
        raise ValueError(f"选区无法通过 Overpass 校验：{invalid}")
    if data_type == "roads":
        # 路网体量大：分级 + 分块 + 过大再分（见 region_roads），而不是一次查询撞 8 MB 上限
        res = await region_roads.fetch_roads(
            _canonical_bbox(bbox), osint_api._fetch_overpass_json, osint_api._OverpassTooLarge,
            osint_api._validate_overpass_query, progress)
        path = region_path(dataset_id)
        path.parent.mkdir(parents=True, exist_ok=True)

        def convert_and_write() -> int:
            # 7.6 万条道路转 GeoJSON ≈ 2 s、序列化 ≈ 1.6 s、约 90 MB；全部放线程里，别占着事件循环
            collection = osint_api._overpass_to_geojson({"elements": res["elements"]}, limit=None)
            path.write_text(json.dumps(collection, ensure_ascii=False), "utf-8")
            return len(collection["features"])

        n_features = await asyncio.to_thread(convert_and_write)
        extra = {"osm_base": res["osm_base"], "road_detail": res["detail"].key, "tiles_total": res["tiles_total"],
                 "tiles_failed": res["tiles_failed"], "truncated": res["truncated"],
                 "warning": region_roads.warning_text(res)}
        return path, n_features, extra
    progress["message"] = "正在从 Overpass 取数…"
    raw = await osint_api._fetch_overpass_json(query)
    path = region_path(dataset_id)
    path.parent.mkdir(parents=True, exist_ok=True)

    def convert_and_write() -> int:
        collection = osint_api._overpass_to_geojson(raw, limit=None)
        path.write_text(json.dumps(collection, ensure_ascii=False), "utf-8")
        return len(collection["features"])

    n_features = await asyncio.to_thread(convert_and_write)
    # osm_base 只作展示用的来源信息，不参与"有没有更新"的判断（见模块 docstring）
    return path, n_features, {"osm_base": (raw.get("osm3s") or {}).get("timestamp_osm_base")}


async def _build_tianditu_admin(dataset_id: str, bbox: Sequence[float], progress: dict) -> tuple[Path, int, dict]:
    from app.services import tianditu_admin

    collection = await tianditu_admin.fetch_admin_collection(_canonical_bbox(bbox), progress)
    path = region_path(dataset_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(path.write_text, json.dumps(collection, ensure_ascii=False), "utf-8")
    return path, len(collection["features"]), {
        "warning": "天地图接口返回的是简化边界（顶点稀疏，区县尤其粗），适合示意与底图叠加，不适合精确量算",
    }


async def _build_elevation(dataset_id: str, bbox: Sequence[float],
                           polygon: Sequence[Sequence[float]] | None, progress: dict) -> tuple[Path, int, dict]:
    from app.api.v1 import osint as osint_api

    w, s, e, n = _canonical_bbox(bbox)
    dims = compute_grid_dimensions((w, s, e, n), ELEVATION_GRID_TARGET)
    cols, rows = dims["cols"], dims["rows"]
    lats = [s + (n - s) * j / (rows - 1) for j in range(rows)]
    lons = [w + (e - w) * i / (cols - 1) for i in range(cols)]
    grid_lat = [la for la in lats for _ in lons]
    grid_lon = [lo for _ in lats for lo in lons]

    progress["message"] = f"正在取 {cols}×{rows} 高程网格（Open-Meteo 按分钟限流，可能需要一两分钟）…"
    elevs = await osint_api._fetch_elevation_batch(grid_lat, grid_lon)
    if not elevs:
        raise RuntimeError("高程获取失败：上游未返回数据")

    out_rows = [[(elevs[j * cols + i] if j * cols + i < len(elevs) and elevs[j * cols + i] is not None else None)
                 for i in range(cols)] for j in range(rows)]
    grid: dict[str, Any] = {"rows": out_rows, "bbox": [w, s, e, n], "cols": cols, "rows_n": rows}
    if polygon:
        grid = clip_grid_to_polygon_by_centers(grid, polygon)

    path = region_path(dataset_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(path.write_text, build_ascii_grid(grid), "utf-8")
    return path, cols * rows, {"cols": cols, "rows_n": rows, "cellsize": (e - w) / max(1, cols - 1)}


async def _build(dataset_id: str, data_type: str, bbox: Sequence[float],
                 polygon: Sequence[Sequence[float]] | None, place: str | None) -> Path:
    spec = DATA_TYPES[data_type]
    progress = _progress.setdefault(dataset_id, {})
    progress.update({"id": dataset_id, "state": "downloading", "phase": "fetch", "bytes_done": 0,
                     "bytes_total": None, "fraction": None, "message": None, "error": None})
    try:
        if data_type == "elevation":
            path, records, extra = await _build_elevation(dataset_id, bbox, polygon, progress)
        elif data_type == "admin_tdt":
            path, records, extra = await _build_tianditu_admin(dataset_id, bbox, progress)
        else:
            path, records, extra = await _build_overpass(dataset_id, data_type, bbox, progress)
    except Exception as exc:  # noqa: BLE001
        progress.update({"state": "error", "phase": None,
                         "error": f"生成失败: {local_data.err_text(exc)}", "message": None})
        raise

    w, s, e, n = _canonical_bbox(bbox)
    meta = {
        "id": dataset_id, "group": "region", "data_type": data_type,
        "name": f"{place} · {spec.label}" if place else f"{w:.3f},{s:.3f}~{e:.3f},{n:.3f} · {spec.label}",
        "bbox": [w, s, e, n],
        "polygon": [[float(x), float(y)] for x, y in polygon] if polygon else None,
        "place": place, "fetched_at": _now(), "size_bytes": path.stat().st_size,
        "records": records, "update_available": None, "update_reason": spec.version_reason,
        **extra,
    }
    local_data.write_meta(dataset_id, meta)
    progress.update({"state": "ready", "phase": None, "fraction": 1.0, "message": None, "error": None})
    return path


def _start(dataset_id: str, data_type: str, bbox: Sequence[float],
           polygon: Sequence[Sequence[float]] | None, place: str | None) -> dict:
    task = _tasks.get(dataset_id)
    if task and not task.done():
        return get_region_status(dataset_id)
    progress = {"id": dataset_id, "state": "downloading", "phase": "fetch", "bytes_done": 0,
                "bytes_total": None, "fraction": None, "message": "已加入队列…", "error": None}
    _progress[dataset_id] = progress
    # 先落一份 meta：这样刷新页面后仍能在清单里看到"下载中"，而不是凭空消失
    previous = local_data.read_meta(dataset_id) or {}
    local_data.write_meta(dataset_id, {**previous, "id": dataset_id, "group": "region", "data_type": data_type,
                                       "bbox": [round(float(v), 5) for v in bbox], "place": place,
                                       "update_available": None,
                                       "update_reason": DATA_TYPES[data_type].version_reason})
    _tasks[dataset_id] = asyncio.create_task(_build(dataset_id, data_type, bbox, polygon, place))
    return {"id": dataset_id, "state": "downloading"}


def start_region_download(data_type: str, bbox: Sequence[float],
                          polygon: Sequence[Sequence[float]] | None = None, place: str | None = None) -> dict:
    if data_type not in DATA_TYPES:
        raise ValueError(f"未知的区域数据类别: {data_type}")
    dataset_id = region_id(data_type, bbox, polygon)
    return _start(dataset_id, data_type, bbox, polygon, place)


def start_regenerate(dataset_id: str) -> dict:
    """「重新生成」：按 recorded 选区重取一遍。这是派生数据唯一诚实的刷新方式。"""
    data_type = region_data_type(dataset_id)
    meta = local_data.read_meta(dataset_id) or {}
    bbox = meta.get("bbox")
    if not isinstance(bbox, Sequence) or len(bbox) != 4:
        raise ValueError("该区域数据集缺少选区信息，无法重新生成")
    polygon = meta.get("polygon")
    return _start(dataset_id, data_type, tuple(float(v) for v in bbox),
                  [tuple(float(v) for v in pt) for pt in polygon] if polygon else None,
                  meta.get("place"))


# ── 检查更新 / 删除 ──────────────────────────────────────────────────────────

async def check_region_update(dataset_id: str) -> dict:
    """如实回答：区域数据集是派生数据，拿不到上游版本 → 一律"无法判断"。"""
    spec = DATA_TYPES[region_data_type(dataset_id)]
    meta = local_data.read_meta(dataset_id) or {}
    meta.update({"id": dataset_id, "update_available": None,
                 "update_reason": spec.version_reason, "last_checked_at": _now()})
    local_data.write_meta(dataset_id, meta)
    return {"id": dataset_id, "update_available": None, "reason": spec.version_reason,
            "checked_at": meta["last_checked_at"]}


def delete_region(dataset_id: str) -> dict:
    before = _region_dataset(dataset_id)
    region_path(dataset_id).unlink(missing_ok=True)
    local_data.meta_path(dataset_id).unlink(missing_ok=True)
    _progress.pop(dataset_id, None)
    before.update({"exists": False, "size_bytes": None, "fetched_at": None, "records": None, "state": "absent"})
    return before


# ── ASCII Grid 与多边形裁切（与前端/mcp_server 同语义）───────────────────────

def _number_text(value: float | int) -> str:
    numeric = float(value)
    return str(int(numeric)) if numeric.is_integer() else str(numeric)


def _round_one_decimal(value: float | int) -> float:
    """JS Math.round 的半值向正无穷，与 Python 银行家舍入不同，必须显式复刻。"""
    return math.floor(float(value) * 10 + 0.5) / 10


def _round_like_javascript(value: float) -> int:
    return math.floor(value + 0.5)


def build_ascii_grid(grid: dict) -> str:
    """生成 ESRI ASCII Grid；把后端的"最南一行在前"反转成文件规范的"最北一行在前"。"""
    rows = grid.get("rows") or []
    bbox = grid.get("bbox") or []
    cols = int(grid.get("cols", 0))
    rows_n = int(grid.get("rows_n", len(rows)))
    if len(bbox) != 4:
        raise ValueError("高程网格缺少 bbox")
    west, south, east, _north = (float(v) for v in bbox)
    cellsize = (east - west) / max(1, cols - 1)
    header = "\n".join((
        f"ncols         {cols}",
        f"nrows         {rows_n}",
        f"xllcorner     {_number_text(west)}",
        f"yllcorner     {_number_text(south)}",
        f"cellsize      {_number_text(cellsize)}",
        f"NODATA_value  {ASCII_GRID_NODATA}",
    ))
    body = "\n".join(
        " ".join(str(ASCII_GRID_NODATA) if value is None else _number_text(_round_one_decimal(value))
                 for value in row)
        for row in reversed(rows)
    )
    return f"{header}\n{body}\n"


def point_in_polygon(lon: float, lat: float, ring: Sequence[Sequence[float]]) -> bool:
    """选区很小，平面射线法足够，且与前端裁切判定保持同一边界行为。"""
    inside = False
    for index, current in enumerate(ring):
        previous = ring[index - 1]
        xi, yi = current[:2]
        xj, yj = previous[:2]
        if (yi > lat) != (yj > lat) and lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi:
            inside = not inside
    return inside


def clip_grid_to_polygon_by_centers(grid: dict, polygon: Sequence[Sequence[float]]) -> dict:
    """按网格采样点（格心）做裁切：形状外的点写 None，落盘时成为 NODATA。"""
    rows = grid.get("rows") or []
    bbox = grid.get("bbox") or []
    cols = int(grid.get("cols", 0))
    rows_n = int(grid.get("rows_n", len(rows)))
    if len(bbox) != 4:
        raise ValueError("高程网格缺少 bbox")
    west, south, east, north = (float(v) for v in bbox)
    lons = [west + (east - west) * i / (cols - 1) if cols > 1 else west for i in range(cols)]
    lats = [south + (north - south) * j / (rows_n - 1) if rows_n > 1 else south for j in range(rows_n)]
    clipped = [
        [value if point_in_polygon(lons[i], lats[j], polygon) else None for i, value in enumerate(row)]
        for j, row in enumerate(rows)
    ]
    return {**grid, "rows": clipped}


def compute_grid_dimensions(bbox: Sequence[float], target_long_side: int) -> dict[str, int]:
    """按选区宽高比推回行列，避免导出的经纬网格被明显拉伸。"""
    w, s, e, n = _canonical_bbox(bbox)
    aspect = max(1e-9, e - w) / max(1e-9, n - s)
    if aspect >= 1:
        return {"cols": target_long_side, "rows": max(4, _round_like_javascript(target_long_side / aspect))}
    return {"cols": max(4, _round_like_javascript(target_long_side * aspect)), "rows": target_long_side}
