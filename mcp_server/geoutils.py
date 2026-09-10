"""跨域研判共用的轻量地理算子。

这里刻意不引入 GIS 依赖：MCP 需要的是可解释的粗粒度邻近关系，而非把服务端
进程变成另一套空间分析引擎。所有坐标均遵守 GeoJSON 的 ``(lon, lat)`` 顺序。
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
import math
from numbers import Real
from typing import Any


EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """返回两点的大圆距离（千米），经差归一确保跨日期变更线走最短路径。"""
    delta_lat = math.radians(lat2 - lat1)
    # 直接相减会把 179.9° 与 -179.9° 误当作相距 359.8°。
    delta_lon = math.radians((lon2 - lon1 + 180.0) % 360.0 - 180.0)
    lat1_rad = math.radians(lat1)
    lat2_rad = math.radians(lat2)
    a = (
        math.sin(delta_lat / 2.0) ** 2
        + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(delta_lon / 2.0) ** 2
    )
    return EARTH_RADIUS_KM * 2.0 * math.asin(min(1.0, math.sqrt(a)))


def bbox_center(bbox: Sequence[float]) -> tuple[float, float]:
    """返回 bbox 中心 ``(lon, lat)``，保留跨 180° 经线 bbox 的短跨度语义。"""
    west, south, east, north = (float(value) for value in bbox)
    if east < west:
        longitude = (west + (east - west) % 360.0 / 2.0 + 180.0) % 360.0 - 180.0
        # 180 与 -180 指向同一经线；保留 180 让中心读起来与输入方向一致。
        if longitude == -180.0:
            longitude = 180.0
    else:
        longitude = (west + east) / 2.0
    return longitude, (south + north) / 2.0


def bbox_contains(bbox: Sequence[float], lon: float, lat: float) -> bool:
    """判断点是否在 bbox 内；跨经线 bbox 由两段经度区间组成而非一个平面区间。"""
    west, south, east, north = (float(value) for value in bbox)
    if not south <= lat <= north:
        return False
    if east < west:
        return lon >= west or lon <= east
    return west <= lon <= east


def feature_representative_point(feature: Mapping[str, Any]) -> tuple[float, float] | None:
    """提取点或线/面的顶点均值；没有可验证坐标时返回 None，拒绝虚构位置。"""
    geometry = feature.get("geometry") if feature.get("type") == "Feature" else feature
    if not isinstance(geometry, Mapping):
        return None
    geometry_type = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if geometry_type == "Point":
        return _coordinate_pair(coordinates)
    if geometry_type not in {"LineString", "MultiLineString", "Polygon", "MultiPolygon"}:
        return None

    points = list(_coordinate_pairs(coordinates))
    if not points:
        return None
    return (
        sum(point[0] for point in points) / len(points),
        sum(point[1] for point in points) / len(points),
    )


def _coordinate_pair(value: Any) -> tuple[float, float] | None:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) < 2:
        return None
    lon, lat = value[0], value[1]
    if not isinstance(lon, Real) or not isinstance(lat, Real):
        return None
    if not math.isfinite(float(lon)) or not math.isfinite(float(lat)):
        return None
    return float(lon), float(lat)


def _coordinate_pairs(value: Any) -> list[tuple[float, float]]:
    pair = _coordinate_pair(value)
    if pair is not None:
        return [pair]
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)):
        return []
    points: list[tuple[float, float]] = []
    for child in value:
        points.extend(_coordinate_pairs(child))
    return points
