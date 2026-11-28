"""交通基础设施实时状态信源聚合（港口通行 / 公交车辆实时位置 / 列车实时位置 / 公路传感器）。

- PortWatch (IMF)：全球 2000+ 港口的当前在港船舶数（卫星 AIS 口径），日级更新。
  ArcGIS REST 直接输出 GeoJSON，按 resultOffset 分页取全量。
- PortWatch (IMF) 咽喉要道：苏伊士/巴拿马等 28 个咽喉的日度过船量（按船型），
  Daily_Chokepoints_Data（无坐标）与 chokepoints_database 主表（Point）按 portid join。
- PortWatch (IMF) 中断事件：气旋/洪水/干旱等影响港口的事件（GDACS 联动），
  几何为影响范围面（Polygon/MultiPolygon），属性带质心 lat/long。
- OVapi（荷兰开放公交数据 gtfs.ovapi.nl）：荷兰全国列车/地铁/有轨电车/公交的
  车辆实时位置。GTFS-Realtime protobuf，但用的是 2014 老版字段号
  （FeedEntity.vehicle=4，现代版是 3——已对照 gtfs.ovapi.nl/nl/gtfs-realtime.proto
  核实）。为免引入 protobuf 依赖，内置最小 wire-format 解码器，只解用到的字段。
- Digitraffic (Fintraffic)：芬兰铁路实时列车位置 + 公路 TMS 断面传感器
  （5 分钟滑动窗口的各方向平均车速/流量），完全开放；要求 Accept-Encoding: gzip
  与 Digitraffic-User 标识头。
- CityBikes (citybik.es)：聚合全球 800+ 家共享单车运营商的免密钥公共 API。
  网络列表只给运营商中心坐标（低频缓存 6h）；具体站点的车辆/空位需按
  network id 单独请求（2 分钟缓存 + 单飞合并），避免一次性拉取全部运营商。

均免密钥；上游不可达时返回 502（图层面板标红），不静默返回空集合。
"""

from __future__ import annotations

import asyncio
import csv
import io
import json
import re
import struct
import sys
import time
import zipfile
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode

import httpx
from app.core.bounded_cache import BoundedLRUCache
from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from app.api.v1._errors import client_error, upstream_error
from app.api.v1.places import _download_with_retry
from app.core.redact import upstream_error_text
from app.services.key_store import key_store, request_with_rotation
from app.paths import DATA_DIR

router = APIRouter(prefix="/transport", tags=["transport"])

_UA = {"User-Agent": "GGIP/1.0 (+https://ggip.local)"}
# 键含 bbox 网格/feed_id/bike network 等用户输入 → 必须封顶（审查报告 2.27）；
# max_age 取内存读取 TTL 的上界 7 天（transit network 落盘缓存不归本字典管）
_cache = BoundedLRUCache(256, max_age=7 * 86400)
_bikeshare_inflight: dict[str, "asyncio.Future[dict]"] = {}

_PORTWATCH_URL = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
    "/PortWatch_ports/FeatureServer/1/query"
)
# 咽喉要道：日度通行量（无坐标，DateOnly 字段）+ 主表（28 个 Point，提供坐标）
_CHOKEPOINT_DAILY_URL = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
    "/Daily_Chokepoints_Data/FeatureServer/0/query"
)
_CHOKEPOINT_DB_URL = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
    "/PortWatch_chokepoints_database/FeatureServer/0/query"
)
_DISRUPTIONS_URL = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
    "/portwatch_disruptions_database/FeatureServer/0/query"
)
_OVAPI_URL = "https://gtfs.ovapi.nl/nl/vehiclePositions.pb"
_DIGITRAFFIC_URL = "https://rata.digitraffic.fi/api/v1/train-locations/latest"
_DIGITRAFFIC_HEADERS = {"Digitraffic-User": "GGIP", **_UA}
_TMS_STATIONS_URL = "https://tie.digitraffic.fi/api/tms/v1/stations"
_TMS_DATA_URL = "https://tie.digitraffic.fi/api/tms/v1/stations/data"
_CITYBIKES_URL = "https://api.citybik.es/v2/networks"
# CityBikes 的 network id 是 URL 路径段，先校验格式再拼 URL，防止路径注入
_BIKESHARE_NETWORK_ID_RE = re.compile(r"^[a-z0-9-]{1,80}$")
_TRANSITLAND_BASE = "https://transit.land/api/v2/rest"
_TRANSIT_MAX_SPAN_DEGREES = 3.0
_TRANSIT_FEEDS_CACHE_SECONDS = 900
_TRANSIT_NETWORK_CACHE_SECONDS = 7 * 86400
_TRANSIT_VEHICLES_CACHE_SECONDS = 60
_MAX_GTFS_ZIP_BYTES = 80 * 1024 * 1024
_MAX_GTFS_EXPANDED_BYTES = 256 * 1024 * 1024
_MAX_STOPS = 20000
_TRANSIT_NETWORK_CACHE_DIR = DATA_DIR / "transit_networks"
_transit_network_inflight: dict[str, asyncio.Task[dict | JSONResponse]] = {}


class _GtfsArchiveTooLarge(ValueError):
    pass


# GTFS CSV 备注偶有超长字段：字段数上限提到平台最大（unlocode.py 同款写法），
# 否则合法行会抛 csv.Error；坏行残余的 csv.Error 由调用方捕获降级（审查报告 2.25）
try:  # Windows 上 C long 为 32 位，直接设 sys.maxsize 会溢出
    csv.field_size_limit(sys.maxsize)
except OverflowError:  # pragma: no cover - 取决于平台
    csv.field_size_limit(2**31 - 1)

_ROUTE_TYPE_COLORS = {
    0: "#7ec8e3", 1: "#2255aa", 2: "#8855cc", 3: "#4caf50", 4: "#26c6da",
    5: "#ff9800", 6: "#ff9800", 7: "#ff9800", 11: "#4caf50", 12: "#2255aa",
}
_DEFAULT_ROUTE_COLOR = "#888888"


# ── 最小 protobuf wire-format 解码 ────────────────────────────────────────────

def _read_varint(buf: bytes, i: int) -> tuple[int, int]:
    result = shift = 0
    while True:
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if not (b & 0x80):
            return result, i
        shift += 7


def _iter_pb(buf: bytes):
    """yield (field_number, wire_type, value)；未知字段正确跳过。"""
    i = 0
    end = len(buf)
    while i < end:
        tag, i = _read_varint(buf, i)
        field, wire = tag >> 3, tag & 7
        if wire == 0:
            value, i = _read_varint(buf, i)
        elif wire == 2:
            length, i = _read_varint(buf, i)
            value = buf[i:i + length]
            i += length
        elif wire == 5:
            value = buf[i:i + 4]
            i += 4
        elif wire == 1:
            value = buf[i:i + 8]
            i += 8
        else:
            raise ValueError(f"不支持的 wire type {wire}")
        yield field, wire, value


def _fixed32f(buf: bytes) -> float:
    return round(struct.unpack("<f", buf)[0], 5)


def _decode_ovapi_vehicles(data: bytes) -> list[dict]:
    """OVapi vehiclePositions.pb → [{lon, lat, operator, vehicle_type, timestamp}]。

    字段号按 2014 版 GTFS-RT（OVapi 实际部署版本）：
      FeedMessage{entity=2} → FeedEntity{vehicle=4} → VehiclePosition{
        trip=1(嵌套扩展 1003.1 = realtime_trip_id，形如 "GVB:21:26883"),
        position=2{lat=1, lon=2, bearing=4}, vehicle=8{id=1, 扩展 1003{vehicle_type=2}},
        timestamp=5}
    字段缺失/损坏的实体直接跳过，不让单个坏包毒化整个响应。
    """
    out: list[dict] = []
    try:
        for f1, w1, v1 in _iter_pb(data):
            if f1 != 2 or w1 != 2:      # FeedEntity
                continue
            rec: dict = {}
            for f2, w2, v2 in _iter_pb(v1):
                if f2 != 4 or w2 != 2:  # VehiclePosition
                    continue
                for f3, w3, v3 in _iter_pb(v2):
                    if f3 == 2 and w3 == 2:          # Position
                        for f4, _w4, v4 in _iter_pb(v3):
                            if f4 == 1 and _w4 == 5:
                                rec["lat"] = _fixed32f(v4)
                            elif f4 == 2 and _w4 == 5:
                                rec["lon"] = _fixed32f(v4)
                            elif f4 == 4 and _w4 == 5:
                                rec["bearing"] = round(_fixed32f(v4))
                    elif f3 == 1 and w3 == 2:        # TripDescriptor
                        for f4, _w4, v4 in _iter_pb(v3):
                            if f4 == 1003 and _w4 == 2:   # OVapiTripDescriptor 扩展
                                for f5, _w5, v5 in _iter_pb(v4):
                                    if f5 == 1:
                                        rec["operator"] = v5.decode("utf-8", "replace").split(":")[0]
                    elif f3 == 8 and w3 == 2:        # VehicleDescriptor
                        for f4, _w4, v4 in _iter_pb(v3):
                            if f4 == 1003 and _w4 == 2:   # OVapiVehicleDescriptor 扩展
                                for f5, _w5, v5 in _iter_pb(v4):
                                    if f5 == 2:
                                        rec["vehicle_type"] = v5.decode("utf-8", "replace")
                                    elif f5 == 3:
                                        rec["headsign"] = v5.decode("utf-8", "replace")
                    elif f3 == 5 and w3 == 0:        # timestamp
                        rec["timestamp"] = v3
            if rec.get("lat") is not None and rec.get("lon") is not None:
                out.append(rec)
    except (ValueError, IndexError, struct.error):
        pass    # 截断/坏包：返回已解析部分。struct.error 继承 Exception 而非
                # ValueError——wire=1/5 定长字段被截断时 struct.unpack 抛它（审查报告 2.23）
    return out


# ── 纯归一化逻辑（独立函数以便夹具测试）───────────────────────────────────────

def _route_color(route_type: int | None, raw_color: str | None) -> str:
    if raw_color:
        return f"#{raw_color}" if not raw_color.startswith("#") else raw_color
    return _ROUTE_TYPE_COLORS.get(route_type, _DEFAULT_ROUTE_COLOR)


def _parse_routes_csv(text: str) -> dict[str, dict]:
    routes: dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(text)):
        route_id = row.get("route_id")
        if not route_id:
            continue
        try:
            route_type = int(row.get("route_type", ""))
        except (TypeError, ValueError):
            route_type = None
        name = row.get("route_short_name") or row.get("route_long_name") or route_id
        routes[route_id] = {
            "name": name,
            "route_type": route_type,
            "color": _route_color(route_type, row.get("route_color")),
        }
    return routes


def _first_shape_per_route(text: str) -> dict[str, str]:
    """trips.txt 里每条线路第一次出现的 shape_id（同线路多个交路变体只取一个代表）。"""
    result: dict[str, str] = {}
    for row in csv.DictReader(io.StringIO(text)):
        route_id, shape_id = row.get("route_id"), row.get("shape_id")
        if route_id and shape_id and route_id not in result:
            result[route_id] = shape_id
    return result


def _extract_wanted_shapes(fileobj, wanted_shape_ids: set[str]) -> dict[str, list[tuple[float, float, int]]]:
    """流式扫描 shapes.txt，只保留被代表性线路引用的点。"""
    text_stream = io.TextIOWrapper(fileobj, encoding="utf-8", newline="")
    reader = csv.DictReader(text_stream)
    points: dict[str, list[tuple[float, float, int]]] = {}
    for row in reader:
        shape_id = row.get("shape_id")
        if shape_id not in wanted_shape_ids:
            continue
        try:
            lat = float(row["shape_pt_lat"])
            lon = float(row["shape_pt_lon"])
            sequence = int(row["shape_pt_sequence"])
        except (KeyError, TypeError, ValueError):
            continue
        points.setdefault(shape_id, []).append((lon, lat, sequence))
    for shape_id in points:
        points[shape_id].sort(key=lambda point: point[2])
    return points


def _sample_stops(rows: list[dict], limit: int) -> tuple[list[dict], bool]:
    if len(rows) <= limit:
        return rows, False
    step = len(rows) / limit
    sampled = [rows[int(index * step)] for index in range(limit)]
    return sampled, True


def _build_network_geojson(feed_id: str, archive_buffer: io.BytesIO) -> dict:
    with zipfile.ZipFile(archive_buffer) as archive:
        names = set(archive.namelist())
        tables = names.intersection(("routes.txt", "trips.txt", "shapes.txt", "stops.txt"))
        if sum(archive.getinfo(table).file_size for table in tables) > _MAX_GTFS_EXPANDED_BYTES:
            raise _GtfsArchiveTooLarge("该城市路网数据解压后超过 256MB 上限")
        routes_meta = (
            _parse_routes_csv(archive.read("routes.txt").decode("utf-8", errors="replace"))
            if "routes.txt" in names else {}
        )
        route_shapes = (
            _first_shape_per_route(archive.read("trips.txt").decode("utf-8", errors="replace"))
            if "trips.txt" in names else {}
        )
        wanted = set(route_shapes.values())
        shape_points: dict[str, list[tuple[float, float, int]]] = {}
        if "shapes.txt" in names and wanted:
            with archive.open("shapes.txt") as fileobj:
                shape_points = _extract_wanted_shapes(fileobj, wanted)

        route_features = []
        for route_id, meta in routes_meta.items():
            shape_id = route_shapes.get(route_id)
            points = shape_points.get(shape_id) if shape_id else None
            if not points or len(points) < 2:
                continue
            route_features.append({
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[lon, lat] for lon, lat, _ in points],
                },
                "properties": {
                    "route_id": route_id,
                    "name": meta["name"],
                    "route_type": meta["route_type"],
                    "color": meta["color"],
                },
            })

        stop_features = []
        stops_sampled = False
        if "stops.txt" in names:
            rows = [
                row for row in csv.DictReader(
                    io.StringIO(archive.read("stops.txt").decode("utf-8", errors="replace"))
                )
                if (row.get("location_type") or "0") in ("", "0")
            ]
            rows, stops_sampled = _sample_stops(rows, _MAX_STOPS)
            for row in rows:
                try:
                    lat = float(row["stop_lat"])
                    lon = float(row["stop_lon"])
                except (KeyError, TypeError, ValueError):
                    continue
                stop_features.append({
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [lon, lat]},
                    "properties": {"stop_id": row.get("stop_id"), "name": row.get("stop_name")},
                })

    return {
        "routes": {"type": "FeatureCollection", "features": route_features},
        "stops": {"type": "FeatureCollection", "features": stop_features},
        "meta": {
            "feed_id": feed_id,
            "route_count": len(route_features),
            "stop_count": len(stop_features),
            "note": "每条线路仅展示一条代表性线形，不逐一区分交路变体",
            "stops_sampled": stops_sampled,
            "configured": True,
        },
    }

def _join_chokepoint_daily(daily_rows: list[dict], station_rows: list[dict]) -> list[dict]:
    """日度咽喉要道指标与主表坐标按 portid join。

    daily_rows: Daily_Chokepoints_Data 层的 geojson features（geometry 为 null，
                properties 带 n_total/n_container/n_tanker/capacity 等）。
    station_rows: PortWatch_chokepoints_database 层的 geojson features（Point 坐标）。
    主表缺失（无坐标/几何无效）的日度行剔除；utilization = n_total/capacity
    （保留 3 位，拥堵时可能 >1），capacity 缺失或为 0 时为 None。
    """
    coords: dict[str, tuple[float, float]] = {}
    for f in station_rows:
        p = f.get("properties") or {}
        pid = p.get("portid")
        geom = f.get("geometry") or {}
        c = geom.get("coordinates") if geom.get("type") == "Point" else None
        if pid and isinstance(c, list) and len(c) == 2:
            coords[pid] = (c[0], c[1])

    out: list[dict] = []
    for f in daily_rows:
        p = f.get("properties") or {}
        pid = p.get("portid")
        if pid not in coords:
            continue
        lon, lat = coords[pid]
        n_total, cap = p.get("n_total"), p.get("capacity")
        util = None
        if isinstance(n_total, (int, float)) and isinstance(cap, (int, float)) and cap:
            util = round(n_total / cap, 3)
        out.append({
            "portid": pid,
            "name": p.get("portname"),
            "name_zh": _CHOKEPOINT_ZH.get((p.get("portname") or "").strip().lower()),
            "lat": lat,
            "lon": lon,
            "n_total": n_total,
            "n_container": p.get("n_container"),
            "n_tanker": p.get("n_tanker"),
            "capacity": cap,
            "utilization": util,
        })
    return out


def _extract_tms_sensor_values(sensor_values: list[dict] | None) -> dict:
    """从单站 sensorValues 里按 name 提取两方向的 5 分钟滑动平均车速/流量。

    匹配用 name 而非 id（Digitraffic 的传感器 id 不稳定）；
    name 以 "LTil"/"MTil" 开头或 unit=="***" 的是枚举量（路面状态/天气代码等），跳过。
    某方向缺失时该键为 None（单方向断面/传感器离线都属正常）。
    """
    out = {"speed1": None, "speed2": None, "flow1": None, "flow2": None}
    for sv in sensor_values or []:
        name = sv.get("name") or ""
        if name.startswith(("LTil", "MTil")) or sv.get("unit") == "***":
            continue
        if name == "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA1":
            out["speed1"] = sv.get("value")
        elif name == "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA2":
            out["speed2"] = sv.get("value")
        elif name == "OHITUKSET_5MIN_LIUKUVA_SUUNTA1":
            out["flow1"] = sv.get("value")
        elif name == "OHITUKSET_5MIN_LIUKUVA_SUUNTA2":
            out["flow2"] = sv.get("value")
    return out


# ── 端点 ──────────────────────────────────────────────────────────────────────

@router.get("/ports/activity")
async def ports_activity():
    """全球港口当前在港船舶数（PortWatch/IMF，卫星 AIS 口径）。

    注意口径：日级更新（平台每周更新日度估算），不是分钟级实时；
    vessel_count_total 是该港水域当前船舶数，不区分作业/锚泊等待。
    """
    key, now = "tr:ports", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 43200:    # 12h：数据源日级更新
        return hit[1]

    feats: list[dict] = []
    try:
        offset = 0
        async with httpx.AsyncClient(timeout=60, headers=_UA) as c:
            for _page in range(6):      # 2065 港 / maxRecordCount 2000 → 最多 2 页，留余量
                r = await c.get(_PORTWATCH_URL, params={
                    "where": "1=1",
                    "outFields": "portid,portname,country,lat,long,vessel_count_total,"
                                 "vessel_count_container,portclass",
                    "f": "geojson",
                    "resultOffset": offset,
                })
                r.raise_for_status()
                data = r.json()
                if not isinstance(data, dict):
                    # 上游 200 但 JSON 不是对象（数组/字符串）时 data.get 会抛
                    # AttributeError → 裸 500（审查报告 2.22），按上游失败降级
                    raise ValueError(f"PortWatch 返回体不是对象（{type(data).__name__}）")
                page = data.get("features") or []
                feats.extend(page)
                # GeoJSON 输出的分页标志在 properties 下（顶层字段是 JSON 输出才有）
                exceeded = data.get("exceededTransferLimit") \
                    or (data.get("properties") or {}).get("exceededTransferLimit")
                if not exceeded or not page:
                    break
                offset += len(page)
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "PortWatch (IMF)", "error": f"PortWatch 暂不可达: {exc}"},
        }, status=502)

    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "PortWatch (IMF)",
                    "note": "在港船舶数为日级估算，非分钟级实时"}}
    _cache[key] = (now, res)
    return res


@router.get("/transit/vehicles")
async def transit_vehicles():
    """荷兰全国公交车辆实时位置（OVapi，GTFS-RT protobuf）。

    覆盖列车/地铁/有轨电车/公交（GVB、RET、HTM、ARRIVA、CXX、EBS、QBUZZ、KEOLIS 等）。
    """
    key, now = "tr:transit", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 60:
        return hit[1]

    try:
        async with httpx.AsyncClient(timeout=30, headers=_UA) as c:
            r = await c.get(_OVAPI_URL)
            r.raise_for_status()
            body = r.content
    except httpx.HTTPError as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "OVapi", "error": f"OVapi 暂不可达: {exc}"},
        }, status=502)

    # 全国级 GTFS-RT 有数 MB / 上万实体，纯 Python protobuf 解码是 CPU 密集活，
    # 挪线程跑避免阻塞事件循环（审查报告 2.28；同文件路网构建已有 to_thread 先例）
    vehicles = await asyncio.to_thread(_decode_ovapi_vehicles, body)
    by_operator: dict[str, int] = {}
    for v in vehicles:
        op = v.get("operator") or "未知"
        by_operator[op] = by_operator.get(op, 0) + 1
    res = {"type": "FeatureCollection",
           "features": [{
               "type": "Feature",
               "geometry": {"type": "Point", "coordinates": [v["lon"], v["lat"]]},
               "properties": {
                   "operator": v.get("operator") or "",
                   "vehicle_type": v.get("vehicle_type") or "",
                   "headsign": v.get("headsign") or "",
                   "bearing": v.get("bearing"),
                   "ts": v.get("timestamp"),
               },
           } for v in vehicles],
           "meta": {"count": len(vehicles), "by_operator": by_operator, "source": "OVapi (NL)"}}
    _cache[key] = (now, res)
    return res


@router.get("/transit/feeds")
async def transit_feeds(
    south: float = Query(..., ge=-90, le=90),
    west: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-90, le=90),
    east: float = Query(..., ge=-180, le=180),
):
    """按 bbox 检索附近的 GTFS 静态数据源（Transitland 聚合，未配置密钥时返回空）。"""
    if north <= south or east <= west:
        return client_error({
            "feeds": [],
            "error": "bbox 无效（north/south、east/west 需南小于北、西小于东）",
        })
    if (
        north - south > _TRANSIT_MAX_SPAN_DEGREES + 1e-6
        or east - west > _TRANSIT_MAX_SPAN_DEGREES + 1e-6
    ):
        return client_error({"feeds": [], "error": "查询范围过大（对角跨度不得超过 3°），请缩小区域"})
    if not key_store.is_configured("transitland"):
        return {"feeds": [], "meta": {"count": 0, "configured": False}}

    bbox = [west, south, east, north]
    cache_key = f"tr:transit-feeds:{','.join(f'{value:.3f}' for value in bbox)}"
    hit = _cache.get(cache_key)
    if hit and time.time() - hit[0] < _TRANSIT_FEEDS_CACHE_SECONDS:
        return hit[1]

    async def _call(api_key: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            return await client.get(f"{_TRANSITLAND_BASE}/feeds", params={
                "apikey": api_key,
                "bbox": ",".join(str(value) for value in bbox),
                "spec": "gtfs",
                "limit": 50,
            })

    # 实测 /feeds 响应里 feed 对象本身几乎总是 name=null 且没有 operators/
    # associated_operators 字段（跟官方文档描述的字段名不一致，文档说的是
    # associated_operators，实测该字段干脆不存在）——人类可读的名称只能从
    # /operators?bbox= 这个独立端点按 onestop_id 反查（operator.feeds[].onestop_id
    # 是它名下的 feed 列表）。同一个 bbox 多打一次请求，换来"Metra"而不是
    # "f-dp3-metra"这种可读性，值得。operator 对象本身也没有干净的国家字段
    # （只有 agencies[].geometry 覆盖面），country 如实留空，不猜测。
    async def _call_operators(api_key: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=30, headers=_UA, follow_redirects=True) as client:
            return await client.get(f"{_TRANSITLAND_BASE}/operators", params={
                "apikey": api_key,
                "bbox": ",".join(str(value) for value in bbox),
                "limit": 50,
            })

    try:
        response, operators_response = await asyncio.gather(
            request_with_rotation("transitland", _call),
            request_with_rotation("transitland", _call_operators),
        )
        if response is None:
            return {"feeds": [], "meta": {"count": 0, "configured": False}}
        response.raise_for_status()
        data = response.json()
        operator_names: dict[str, str] = {}
        if operators_response is not None and operators_response.status_code == 200:
            operators_data = operators_response.json()
            for operator in (operators_data.get("operators") or []) if isinstance(operators_data, dict) else []:
                if not isinstance(operator, dict):
                    continue
                op_name = operator.get("name")
                if not isinstance(op_name, str):
                    continue
                for feed_ref in operator.get("feeds") or []:
                    if isinstance(feed_ref, dict) and isinstance(feed_ref.get("onestop_id"), str):
                        operator_names[feed_ref["onestop_id"]] = op_name
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "feeds": [],
            # Transitland 把 apikey 放在请求网址参数里，str(exc) 会带完整网址
            "meta": {"count": 0, "error": f"Transitland 检索暂不可达：{upstream_error_text(exc)}"},
        })

    raw_feeds = (data.get("feeds") or []) if isinstance(data, dict) else []
    feeds = []
    for feed in raw_feeds:
        if not isinstance(feed, dict):
            continue
        feed_id = feed.get("onestop_id") or feed.get("id")
        if not isinstance(feed_id, str):
            continue
        feeds.append({
            "id": feed_id,
            "name": feed.get("name") or operator_names.get(feed_id),
            "spec": feed.get("spec"),
            "country": None,
        })
    result = {"feeds": feeds, "meta": {"count": len(feeds), "bbox": bbox, "configured": True}}
    _cache[cache_key] = (time.time(), result)
    return result


def _read_transit_network_cache(cache_path: Path) -> dict | None:
    try:
        if time.time() - cache_path.stat().st_mtime < _TRANSIT_NETWORK_CACHE_SECONDS:
            return json.loads(cache_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    return None


def _build_and_cache_transit_network(feed_id: str, archive: io.BytesIO, cache_path: Path) -> dict:
    result = _build_network_geojson(feed_id, archive)
    temporary = None
    try:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=cache_path.parent, delete=False) as handle:
            temporary = Path(handle.name)
            json.dump(result, handle)
        temporary.replace(cache_path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
    return result


@router.get("/transit/network")
async def transit_network(feed_id: str = Query(..., min_length=1, max_length=200)):
    """下载指定 feed 的 GTFS 静态数据，并以代表性线形产出路网 GeoJSON。"""
    if not re.fullmatch(r"[A-Za-z0-9._~-]+", feed_id):
        return client_error({"error": "feed_id 无效"})
    if not key_store.is_configured("transitland"):
        return {
            "routes": {"type": "FeatureCollection", "features": []},
            "stops": {"type": "FeatureCollection", "features": []},
            "meta": {"feed_id": feed_id, "configured": False},
        }

    task = _transit_network_inflight.get(feed_id)
    if task is None:
        task = asyncio.create_task(_load_transit_network(feed_id))
        _transit_network_inflight[feed_id] = task

        def finish(done: asyncio.Task[dict | JSONResponse]) -> None:
            if _transit_network_inflight.get(feed_id) is done:
                del _transit_network_inflight[feed_id]
            if not done.cancelled():
                done.exception()

        task.add_done_callback(finish)
    return await asyncio.shield(task)


async def _load_transit_network(feed_id: str) -> dict | JSONResponse:
    cache_path = _TRANSIT_NETWORK_CACHE_DIR / f"{feed_id}.json"
    cached = await asyncio.to_thread(_read_transit_network_cache, cache_path)
    if cached is not None:
        return cached

    archive = io.BytesIO()

    async def _call(api_key: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=90, headers=_UA, follow_redirects=True) as client:
            async with client.stream(
                "GET",
                f"{_TRANSITLAND_BASE}/feeds/{feed_id}/download_latest_feed_version",
                params={"apikey": api_key},
                headers={"Accept-Encoding": "identity"},
            ) as response:
                if response.is_success:
                    content_length = response.headers.get("content-length")
                    if content_length and int(content_length) > _MAX_GTFS_ZIP_BYTES:
                        raise _GtfsArchiveTooLarge("该城市路网数据超过 80MB 下载上限")
                    async for chunk in response.aiter_bytes(chunk_size=64 * 1024):
                        if archive.tell() + len(chunk) > _MAX_GTFS_ZIP_BYTES:
                            raise _GtfsArchiveTooLarge("该城市路网数据超过 80MB 下载上限")
                        archive.write(chunk)
                return response

    try:
        response = await request_with_rotation("transitland", _call)
        if response is None:
            return {
                "routes": {"type": "FeatureCollection", "features": []},
                "stops": {"type": "FeatureCollection", "features": []},
                "meta": {"feed_id": feed_id, "configured": False},
            }
        if not response.is_success:
            return upstream_error({"error": f"路网数据获取或解析失败：HTTP {response.status_code}"})
        return await asyncio.to_thread(_build_and_cache_transit_network, feed_id, archive, cache_path)
    except _GtfsArchiveTooLarge as exc:
        return upstream_error({"error": str(exc)}, status=502)
    except (httpx.HTTPError, ValueError, zipfile.BadZipFile, csv.Error) as exc:
        # csv.Error 继承 Exception 而非 ValueError——GTFS 坏行（NUL/超长字段）时
        # DictReader 迭代会抛它，不接住就是 500（审查报告 2.25）
        # Transitland 的 apikey 在请求网址参数里，异常文本不能带网址
        return upstream_error({"error": f"路网数据获取或解析失败：{upstream_error_text(exc)}"})


@router.get("/transit/feed-vehicles")
async def transit_feed_vehicles(feed_id: str = Query(..., min_length=1, max_length=200)):
    """代理 Transitland 缓存的实时车辆位置；没有实时数据的 feed 返回空集合。

    路径特意不叫 /transit/vehicles——那个路径已被既有的 OVapi(荷兰) 端点占用
    （见下方 transit_vehicles，代码库里最早的实现，本次不改动它）。
    """
    if not re.fullmatch(r"[A-Za-z0-9._~-]+", feed_id):
        return client_error({"error": "feed_id 无效"})
    if not key_store.is_configured("transitland"):
        return {
            "type": "FeatureCollection",
            "features": [],
            "meta": {"feed_id": feed_id, "configured": False},
        }

    cache_key = f"tr:transit-vehicles:{feed_id}"
    hit = _cache.get(cache_key)
    if hit and time.time() - hit[0] < _TRANSIT_VEHICLES_CACHE_SECONDS:
        return hit[1]

    async def _call(api_key: str) -> httpx.Response:
        async with httpx.AsyncClient(timeout=20, headers=_UA, follow_redirects=True) as client:
            return await client.get(
                f"{_TRANSITLAND_BASE}/feeds/{feed_id}/download_latest_rt/vehicle_positions.geojson",
                params={"apikey": api_key},
            )

    try:
        response = await request_with_rotation("transitland", _call)
        if response is None:
            return {
                "type": "FeatureCollection",
                "features": [],
                "meta": {"feed_id": feed_id, "configured": False},
            }
        if response.status_code == 404:
            result = {
                "type": "FeatureCollection",
                "features": [],
                "meta": {"feed_id": feed_id, "has_realtime": False, "configured": True},
            }
            _cache[cache_key] = (time.time(), result)
            return result
        response.raise_for_status()
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({"error": f"实时车辆位置暂不可达：{upstream_error_text(exc)}"})

    if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
        data = {"type": "FeatureCollection", "features": []}
    features = data.get("features") or []
    result = {
        **data,
        "features": features,
        "meta": {"feed_id": feed_id, "has_realtime": len(features) > 0, "configured": True},
    }
    _cache[cache_key] = (time.time(), result)
    return result


@router.get("/trains/finland")
async def trains_finland():
    """芬兰铁路实时列车位置（Digitraffic/Fintraffic，来自行车控制系统）。"""
    key, now = "tr:trainsfi", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 60:
        return hit[1]

    try:
        async with httpx.AsyncClient(timeout=30, headers=_DIGITRAFFIC_HEADERS) as c:
            r = await c.get(_DIGITRAFFIC_URL)
            r.raise_for_status()
            rows = r.json()
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "Digitraffic (Fintraffic)", "error": f"Digitraffic 暂不可达: {exc}"},
        }, status=502)

    feats = []
    for row in rows if isinstance(rows, list) else []:
        loc = row.get("location") or {}
        coords = loc.get("coordinates") or []
        if len(coords) != 2:
            continue
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": coords},
            "properties": {
                "train_number": row.get("trainNumber"),
                "departure_date": row.get("departureDate"),
                "speed": row.get("speed"),
                "ts": row.get("timestamp"),
            },
        })
    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "Digitraffic (Fintraffic)"}}
    _cache[key] = (now, res)
    return res


# PortWatch 英文名 → 现有 /osint/chokepoints 图层的中文名（前端弹窗按名 join）
_CHOKEPOINT_ZH = {
    "strait of hormuz": "霍尔木兹海峡",
    "malacca strait": "马六甲海峡",
    "suez canal": "苏伊士运河",
    "bab el-mandeb strait": "曼德海峡",
    "panama canal": "巴拿马运河",
    "bosporus strait": "土耳其海峡",
    "cape of good hope": "好望角",
    "taiwan strait": "台湾海峡",
    "lombok strait": "龙目海峡",
    # PortWatch 实名与其余中文条目（如 Dover Strait vs 丹麦海峡）地理对应存疑的
    # 不强行配对——缺别名只是弹窗少几行，错配才是数据事故
}


@router.get("/chokepoints/daily")
async def chokepoints_daily():
    """全球 28 个海上咽喉要道的日度过船量（PortWatch/IMF，数据滞后约 7 天）。

    日度层无坐标，需与主表按 portid join 取 Point 坐标；
    DateOnly 字段用 where=date='YYYY-MM-DD' 过滤，先探最新日期再取当日全量 28 条。
    utilization = 过船量/基准通行能力，>1 表示排队拥堵。
    """
    key, now = "tr:chokedaily", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 43200:    # 12h：数据源日级更新
        return hit[1]

    try:
        probe_qs = urlencode({
            "where": "1=1", "outFields": "date",
            "orderByFields": "date DESC", "resultRecordCount": 1, "f": "json",
        })
        probe = json.loads(await _download_with_retry(f"{_CHOKEPOINT_DAILY_URL}?{probe_qs}"))
        if not isinstance(probe, dict):
            raise ValueError("PortWatch 返回体不是对象")
        pfeats = probe.get("features") or []
        latest = ((pfeats[0].get("attributes") or {}).get("date")) if pfeats else None
        if not latest:
            raise ValueError("未取到最新日期")

        daily_qs = urlencode({"where": f"date='{latest}'", "outFields": "*", "f": "geojson"})
        stations_qs = urlencode({
            "where": "1=1", "outFields": "portid,portname,lat,lon", "f": "geojson",
        })

        async def _get(url: str) -> dict:
            doc = json.loads(await _download_with_retry(url))
            # JSON 非 object（数组/字符串）时下游 .get 抛 AttributeError → 500（审查 2.22）
            if not isinstance(doc, dict):
                raise ValueError(f"PortWatch 返回体不是对象（{type(doc).__name__}）")
            return doc

        daily, stations = await asyncio.gather(
            _get(f"{_CHOKEPOINT_DAILY_URL}?{daily_qs}"),
            _get(f"{_CHOKEPOINT_DB_URL}?{stations_qs}"),
        )
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "date": None, "chokepoints": [],
            "meta": {"count": 0, "source": "PortWatch (IMF)", "error": f"PortWatch 暂不可达: {exc}"},
        }, status=502)

    rows = _join_chokepoint_daily(daily.get("features") or [], stations.get("features") or [])
    res = {"date": latest, "chokepoints": rows,
           "meta": {"count": len(rows), "source": "PortWatch (IMF)",
                    "note": "过船量为日级估算，数据滞后约 7 天；utilization>1 表示排队拥堵"}}
    _cache[key] = (now, res)
    return res


@router.get("/road/tms")
async def road_tms():
    """芬兰公路 TMS 断面传感器实时数据（Digitraffic）。

    每站给出两方向 5 分钟滑动平均车速（km/h）与流量（kpl/h），
    speed 取两方向均值即可作为拥堵参考（由前端计算）。
    只保留 collectionStatus=="GATHERING"（正常采集中）的测站。
    """
    key, now = "tr:roadtms", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 120:      # 2min：上游约 1min 更新
        return hit[1]

    try:
        async with httpx.AsyncClient(timeout=30, headers=_DIGITRAFFIC_HEADERS) as c:
            rs, rd = await asyncio.gather(c.get(_TMS_STATIONS_URL), c.get(_TMS_DATA_URL))
            rs.raise_for_status()
            rd.raise_for_status()
            stations_doc = rs.json()
            data_doc = rd.json()
            if not isinstance(stations_doc, dict) or not isinstance(data_doc, dict):
                # JSON 非 object（数组/字符串）时 .get 抛 AttributeError → 500（审查 2.22）
                raise ValueError("Digitraffic 返回体不是对象")
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "Digitraffic (Fintraffic)",
                     "error": f"Digitraffic 暂不可达: {exc}"},
        }, status=502)

    data_updated = data_doc.get("dataUpdatedTime")
    by_id = {s.get("id"): s for s in data_doc.get("stations") or []}
    feats = []
    for f in stations_doc.get("features") or []:
        p = f.get("properties") or {}
        if p.get("collectionStatus") != "GATHERING":
            continue
        geom = f.get("geometry") or {}
        if not geom.get("coordinates"):
            continue
        live = by_id.get(p.get("id")) or {}
        sensors = _extract_tms_sensor_values(live.get("sensorValues"))
        feats.append({
            "type": "Feature",
            "geometry": geom,
            "properties": {
                "tmsNumber": p.get("tmsNumber"),
                "name": p.get("name"),
                "speed1": sensors["speed1"],
                "speed2": sensors["speed2"],
                "flow1": sensors["flow1"],
                "flow2": sensors["flow2"],
                "dataUpdatedTime": live.get("dataUpdatedTime") or data_updated,
            },
        })
    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "dataUpdatedTime": data_updated,
                    "source": "Digitraffic (Fintraffic)"}}
    _cache[key] = (now, res)
    return res


@router.get("/ports/disruptions")
async def ports_disruptions():
    """影响港口的中断事件（PortWatch/IMF，与 GDACS 联动）。

    气旋(TC)/地震(EQ)/洪水(FL)/干旱(DR)/野火(WF) 等，按 fromdate 降序，cap 300 条。
    注意：上游几何是影响范围面（Polygon/MultiPolygon），质心在属性 lat/long 里。
    """
    key, now = "tr:disruptions", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 21600:    # 6h：事件级数据，低频刷新
        return hit[1]

    try:
        disr_qs = urlencode({
            "where": "1=1", "outFields": "*", "f": "geojson",
            "resultRecordCount": 300, "orderByFields": "fromdate DESC",
        })
        doc = json.loads(await _download_with_retry(f"{_DISRUPTIONS_URL}?{disr_qs}"))
        if not isinstance(doc, dict):
            # JSON 非 object（数组/字符串）时 .get 抛 AttributeError → 500（审查 2.22）
            raise ValueError(f"PortWatch 返回体不是对象（{type(doc).__name__}）")
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "PortWatch (IMF)", "error": f"PortWatch 暂不可达: {exc}"},
        }, status=502)

    feats = []
    for f in doc.get("features") or []:
        p = f.get("properties") or {}
        desc = p.get("htmldescription") or ""
        feats.append({
            "type": "Feature",
            "geometry": f.get("geometry"),
            "properties": {
                "eventid": p.get("eventid"),
                "eventtype": p.get("eventtype"),
                "eventname": p.get("eventname"),
                "htmlname": p.get("htmlname"),
                "htmldescription": desc[:300],
                "alertlevel": p.get("alertlevel"),
                "severitytext": p.get("severitytext"),
                "country": p.get("country"),
                "fromdate": p.get("fromdate"),
                "todate": p.get("todate"),
                "lat": p.get("lat"),
                "long": p.get("long"),
                "affectedports": p.get("affectedports"),
                "n_affectedports": p.get("n_affectedports"),
                "affectedpopulation": p.get("affectedpopulation"),
                "pageid": p.get("pageid"),
            },
        })
    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "PortWatch (IMF)"}}
    _cache[key] = (now, res)
    return res


# ── 共享单车（CityBikes 聚合 800+ 运营商） ─────────────────────────────────────

async def _fetch_citybikes(path: str) -> dict:
    async with httpx.AsyncClient(timeout=30, headers=_UA) as c:
        r = await c.get(f"{_CITYBIKES_URL}{path}")
        r.raise_for_status()
        data = r.json()
        # JSON 非 object（数组/字符串）时调用方的 .get 抛 AttributeError → 500（审查 2.22）
        if not isinstance(data, dict):
            raise ValueError(f"CityBikes 返回体不是对象（{type(data).__name__}）")
        return data


def _bikeshare_network_feature(network: dict) -> dict | None:
    loc = network.get("location") or {}
    lat, lon = loc.get("latitude"), loc.get("longitude")
    network_id = network.get("id")
    if lat is None or lon is None or not network_id:
        return None
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {
            "id": network_id,
            "name": network.get("name") or network_id,
            "city": loc.get("city"),
            "country": loc.get("country"),
            "company": ", ".join(network.get("company") or []) or None,
        },
    }


@router.get("/bikeshare/networks")
async def bikeshare_networks():
    """全球共享单车运营商清单（CityBikes 聚合，仅运营商中心坐标）。

    具体站点的实时车辆/空位数据量太大不能一次性拉全，需要按 network id
    调用 /bikeshare/stations 单独请求；本列表变化很慢，缓存 6 小时。
    """
    key, now = "tr:bike:networks", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 21600:
        return hit[1]

    try:
        data = await _fetch_citybikes("")
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "CityBikes (citybik.es)",
                     "error": f"CityBikes 暂不可达: {exc}"}}, status=502)

    feats = [f for n in data.get("networks") or [] if (f := _bikeshare_network_feature(n))]
    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "CityBikes (citybik.es)"}}
    _cache[key] = (now, res)
    return res


def _bikeshare_station_feature(station: dict) -> dict | None:
    lat, lon = station.get("latitude"), station.get("longitude")
    if lat is None or lon is None:
        return None
    free = station.get("free_bikes")
    empty = station.get("empty_slots")
    total = free + empty if isinstance(free, int) and isinstance(empty, int) else None
    ratio = (free / total) if total else None
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": {
            "id": station.get("id"),
            "name": station.get("name"),
            "free_bikes": free,
            "empty_slots": empty,
            "ratio": ratio,
        },
    }


async def _load_bikeshare_stations(key: str, network: str) -> dict:
    data = await _fetch_citybikes(f"/{network}")
    net = data.get("network") or {}
    feats = [f for s in net.get("stations") or [] if (f := _bikeshare_station_feature(s))]
    res = {"type": "FeatureCollection", "features": feats,
           "meta": {"count": len(feats), "source": "CityBikes (citybik.es)",
                    "network": network, "network_name": net.get("name")}}
    _cache[key] = (time.time(), res)
    return res


@router.get("/bikeshare/stations")
async def bikeshare_stations(network: str = Query(..., min_length=1, max_length=80)):
    """指定共享单车运营商的实时站点可用车辆/空位（CityBikes）。"""
    if not _BIKESHARE_NETWORK_ID_RE.fullmatch(network):
        return client_error({"type": "FeatureCollection", "features": [],
                             "error": "network 参数格式非法"})

    key, now = f"tr:bike:stations:{network}", time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < 120:      # 2 分钟：贴近典型 GBFS 站点刷新节奏
        return hit[1]

    future = _bikeshare_inflight.get(key)
    if future is None:
        future = asyncio.ensure_future(_load_bikeshare_stations(key, network))
        _bikeshare_inflight[key] = future
        future.add_done_callback(lambda _done: _bikeshare_inflight.pop(key, None))
    try:
        return await asyncio.shield(future)
    except (httpx.HTTPError, ValueError) as exc:
        return upstream_error({
            "type": "FeatureCollection", "features": [],
            "meta": {"count": 0, "source": "CityBikes (citybik.es)", "network": network,
                     "error": f"CityBikes 暂不可达: {exc}"}}, status=502)
