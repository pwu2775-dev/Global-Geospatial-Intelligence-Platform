"""区域数据导出的纯格式函数，刻意不触碰网络或 MCP 上下文。"""

from __future__ import annotations

import math
from typing import Any, Mapping, Sequence


ASCII_GRID_NODATA = -9999


def _xml_escape(value: object) -> str:
    """属性来自 OSM 等外部文本；转义后才不会让它改写 KML 文档结构。"""
    return (
        str(value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def _coordinates_to_kml(coordinates: Sequence[object]) -> str:
    """KML 的海拔是可选第三项，导出二维研判数据时不要虚构高程。"""
    return ",".join(str(value) for value in coordinates[:2])


def _ring_to_kml(coordinates: Sequence[Sequence[object]]) -> str:
    return " ".join(_coordinates_to_kml(position) for position in coordinates)


def _polygon_to_kml(rings: Sequence[Sequence[Sequence[object]]]) -> str:
    """洞必须作为 innerBoundaryIs 输出，否则会把禁区错误填实。"""
    if not rings:
        return ""
    outer = (
        "<outerBoundaryIs><LinearRing><coordinates>"
        f"{_ring_to_kml(rings[0])}"
        "</coordinates></LinearRing></outerBoundaryIs>"
    )
    inner = "".join(
        "<innerBoundaryIs><LinearRing><coordinates>"
        f"{_ring_to_kml(ring)}"
        "</coordinates></LinearRing></innerBoundaryIs>"
        for ring in rings[1:]
    )
    return f"<Polygon>{outer}{inner}</Polygon>"


def _geometry_to_kml(geometry: Mapping[str, Any] | None) -> str | None:
    """只输出 KML 有明确对应物的几何，未知类型宁可跳过也不能伪造形状。"""
    if not isinstance(geometry, Mapping):
        return None
    geometry_type = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if geometry_type == "Point" and isinstance(coordinates, Sequence):
        return f"<Point><coordinates>{_coordinates_to_kml(coordinates)}</coordinates></Point>"
    if geometry_type == "LineString" and isinstance(coordinates, Sequence):
        return f"<LineString><coordinates>{_ring_to_kml(coordinates)}</coordinates></LineString>"
    if geometry_type == "Polygon" and isinstance(coordinates, Sequence):
        return _polygon_to_kml(coordinates)
    if geometry_type == "MultiLineString" and isinstance(coordinates, Sequence):
        lines = "".join(
            f"<LineString><coordinates>{_ring_to_kml(line)}</coordinates></LineString>"
            for line in coordinates
        )
        return f"<MultiGeometry>{lines}</MultiGeometry>"
    if geometry_type == "MultiPolygon" and isinstance(coordinates, Sequence):
        polygons = "".join(_polygon_to_kml(polygon) for polygon in coordinates)
        return f"<MultiGeometry>{polygons}</MultiGeometry>"
    return None


def _placemark_name(properties: Mapping[str, Any] | None) -> str:
    """沿用前端的名称优先级，让同一数据在下载和地图上拥有同一可读标题。"""
    if not isinstance(properties, Mapping):
        return ""
    for key in ("name", "name_zh", "name_en", "NAME", "NAME_ZH", "highway", "ref"):
        value = properties.get(key)
        if isinstance(value, str) and value:
            return value
    return ""


def geojson_to_kml(collection: Mapping[str, Any], document_name: str) -> str:
    """把平台 GeoJSON 转成可由常见 GIS 软件直接打开的 KML 文本。"""
    placemarks: list[str] = []
    features = collection.get("features") if isinstance(collection, Mapping) else None
    if isinstance(features, Sequence):
        for feature in features:
            if not isinstance(feature, Mapping):
                continue
            geometry = _geometry_to_kml(feature.get("geometry"))
            if geometry is None:
                continue
            properties = feature.get("properties")
            property_map = properties if isinstance(properties, Mapping) else None
            name = _placemark_name(property_map)
            name_tag = f"<name>{_xml_escape(name)}</name>" if name else ""
            extended = ""
            if property_map:
                values = "".join(
                    f'<Data name="{_xml_escape(key)}"><value>{_xml_escape(value)}</value></Data>'
                    for key, value in property_map.items()
                    if value is not None
                )
                if values:
                    extended = f"<ExtendedData>{values}</ExtendedData>"
            placemarks.append(f"<Placemark>{name_tag}{extended}{geometry}</Placemark>")
    joined = "\n".join(placemarks)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<kml xmlns="http://www.opengis.net/kml/2.2">\n'
        "<Document>\n"
        f"<name>{_xml_escape(document_name)}</name>\n"
        f"{joined}\n"
        "</Document>\n"
        "</kml>\n"
    )


def _grid_rows_count(grid: Mapping[str, Any]) -> int:
    """后端字段 rows_n 是权威；兼容前端命名只为降低跨端调用的误用成本。"""
    value = grid.get("rows_n", grid.get("rowsN"))
    return int(value) if value is not None else len(grid.get("rows", []))


def _number_text(value: float | int) -> str:
    """模仿 JavaScript Number 的常见文本形式，避免跨端快照只因 .0 漂移。"""
    numeric = float(value)
    if numeric.is_integer():
        return str(int(numeric))
    return str(numeric)


def _round_one_decimal(value: float | int) -> float:
    """JavaScript Math.round 的半值向正无穷规则不同于 Python 的银行家舍入。"""
    return math.floor(float(value) * 10 + 0.5) / 10


def _round_like_javascript(value: float) -> int:
    """尺寸必须复刻 TS 的 Math.round，Python 的银行家舍入会改变 .5 的结果。"""
    return math.floor(value + 0.5)


def build_ascii_grid(grid: Mapping[str, Any]) -> str:
    """生成 ESRI ASCII Grid，并显式把后端的南北行序反转成文件规范。"""
    rows = grid.get("rows")
    bbox = grid.get("bbox")
    cols = int(grid.get("cols", 0))
    rows_n = _grid_rows_count(grid)
    if not isinstance(rows, Sequence) or not isinstance(bbox, Sequence) or len(bbox) != 4:
        raise ValueError("高程网格缺少 rows、bbox 或维度字段")
    west, south, east, _north = (float(value) for value in bbox)
    cellsize = (east - west) / max(1, cols - 1)
    header = "\n".join(
        (
            f"ncols         {cols}",
            f"nrows         {rows_n}",
            f"xllcorner     {_number_text(west)}",
            f"yllcorner     {_number_text(south)}",
            f"cellsize      {_number_text(cellsize)}",
            f"NODATA_value  {ASCII_GRID_NODATA}",
        )
    )
    # /osint/elevation-grid 的 rows[0] 是最南一行，ESRI 却要求第一行最北。
    north_to_south = reversed(rows)
    body = "\n".join(
        " ".join(
            str(ASCII_GRID_NODATA)
            if value is None
            else _number_text(_round_one_decimal(value))
            for value in row
        )
        for row in north_to_south
    )
    return f"{header}\n{body}\n"


def point_in_polygon(lon: float, lat: float, ring: Sequence[Sequence[float]]) -> bool:
    """选区很小，平面射线法已足够且与前端裁切判定保持同一边界行为。"""
    inside = False
    for index, current in enumerate(ring):
        previous = ring[index - 1]
        xi, yi = current[:2]
        xj, yj = previous[:2]
        if (yi > lat) != (yj > lat) and lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi:
            inside = not inside
    return inside


def clip_grid_to_polygon_by_centers(
    grid: Mapping[str, Any], polygon: Sequence[Sequence[float]]
) -> dict[str, Any]:
    """按前端实际使用的网格采样点裁切，避免两端对边界的统计语义分叉。"""
    rows = grid.get("rows")
    bbox = grid.get("bbox")
    cols = int(grid.get("cols", 0))
    rows_n = _grid_rows_count(grid)
    if not isinstance(rows, Sequence) or not isinstance(bbox, Sequence) or len(bbox) != 4:
        raise ValueError("高程网格缺少 rows、bbox 或维度字段")
    west, south, east, north = (float(value) for value in bbox)
    lons = [west + (east - west) * index / (cols - 1) if cols > 1 else west for index in range(cols)]
    lats = [south + (north - south) * index / (rows_n - 1) if rows_n > 1 else south for index in range(rows_n)]
    clipped_rows = [
        [value if point_in_polygon(lons[column], lats[row_index], polygon) else None for column, value in enumerate(row)]
        for row_index, row in enumerate(rows)
    ]
    return {**grid, "rows": clipped_rows}


def compute_grid_dimensions(bbox: Sequence[float], target_long_side: int) -> dict[str, int]:
    """按选区宽高比推回行列，避免导出的经纬网格被明显拉伸。"""
    if len(bbox) != 4:
        raise ValueError("bbox 必须含 w,s,e,n 四个数")
    west, south, east, north = (float(value) for value in bbox)
    longitude_span = max(1e-9, east - west)
    latitude_span = max(1e-9, north - south)
    aspect = longitude_span / latitude_span
    if aspect >= 1:
        return {"cols": target_long_side, "rows": max(4, _round_like_javascript(target_long_side / aspect))}
    return {"cols": max(4, _round_like_javascript(target_long_side * aspect)), "rows": target_long_side}
