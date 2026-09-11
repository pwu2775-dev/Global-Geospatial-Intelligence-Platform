"""把各推演的已出图危险要素译为疏散层可统一消费的危险场。

这里刻意不重算任何灾害物理量：前端回传的正是用户正在看的推演几何，适配器只保留
已有分档并赋予统一的严重度和时间语义，避免地图展示与疏散判定来自两次不同推演。
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal, Mapping, Sequence

Severity = Literal["lethal", "severe", "moderate", "light"]
HAZARD_KINDS: tuple[str, ...] = (
    "nuclear", "earthquake", "flood", "tsunami", "wildfire", "storm"
)
#: severity 的严重程度排序，数字越大越严重；供"取最严重"的比较使用
SEVERITY_RANK: dict[str, int] = {"light": 1, "moderate": 2, "severe": 3, "lethal": 4}

DISCLAIMER_SUFFIX = "危险区判定基于推演几何，实际灾害边界与路网中断情况需以官方发布为准。"


@dataclass(frozen=True)
class HazardZone:
    geometry: dict
    severity: Severity
    label: str
    arrival_s: float | None
    source_effect: str


_ADVISORIES: dict[str, str] = {
    "nuclear": "沉降条件下就近进入人防/坚固建筑物掩蔽，通常优于长距离外撤；必须外撤时选择侧风/逆风方向。",
    "earthquake": "优先广场/开阔地而非建筑物内；余震期间避免桥梁隧道；路线可能因塌方中断。",
    "flood": "向高处转移；淹没区内的人防设施（多为地下）反而是危险的。",
    "tsunami": "时间窗极短，优先垂直疏散（就近高层建筑）而非水平远距离撤离。",
    "wildfire": "火头随风推进，切勿沿下风方向撤离；注意烟雾导致的能见度与路网中断。",
    "storm": "风速超过阈值后户外移动本身危险，应就地避险而非强行转移。",
}


def _validate_kind(kind: str) -> None:
    if kind not in HAZARD_KINDS:
        raise ValueError(f"不支持的危险场类型 {kind!r}；合法值：{', '.join(HAZARD_KINDS)}")


def _number(value: Any) -> float | None:
    """不把缺失字段猜成零，避免把信息不完整的要素误标成低风险。"""
    if isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _label(properties: Mapping[str, Any], fallback: str) -> str:
    value = properties.get("label")
    return value.strip() if isinstance(value, str) and value.strip() else fallback


def _fallout_arrival_s(properties: Mapping[str, Any]) -> float | None:
    """仅在上游明确提供风速时计算羽流时间，避免从轮廓长度反推不存在的输入。"""
    length_km = _number(properties.get("length_km"))
    wind_kmh = _number(properties.get("wind_kmh", properties.get("wind_speed_kmh")))
    if length_km is None or wind_kmh is None or wind_kmh <= 0:
        return None
    return length_km / wind_kmh * 3600.0


def _nuclear_zone(effect: str, properties: Mapping[str, Any], geometry: dict) -> HazardZone | None:
    if effect in {"fireball", "crater"}:
        fallback = "火球区" if effect == "fireball" else "弹坑区"
        return HazardZone(geometry, "lethal", _label(properties, fallback), 0.0, effect)

    if effect == "overpressure":
        psi = _number(properties.get("psi"))
        if psi is None:
            return None
        # 1/3/5/10/20 psi 是 nuclear_effects 的既有标准档位，5 psi 起已有广泛伤亡描述。
        severity: Severity = "lethal" if psi >= 20 else "severe" if psi >= 10 else (
            "moderate" if psi >= 5 else "light"
        )
        return HazardZone(geometry, severity, _label(properties, f"{psi:g} psi 冲击波环"), 0.0, effect)

    if effect == "thermal":
        degree = _number(properties.get("degree"))
        if degree is None:
            return None
        severity = "severe" if degree >= 3 else "moderate" if degree >= 2 else "light"
        return HazardZone(geometry, severity, _label(properties, f"{degree:g} 度烧伤区"), 0.0, effect)

    if effect == "radiation":
        rem = _number(properties.get("rem"))
        if rem is None:
            return None
        severity = "lethal" if rem >= 500 else "severe"
        return HazardZone(geometry, severity, _label(properties, f"{rem:g} rem 早期核辐射区"), 0.0, effect)

    if effect == "fallout":
        dose_rate = _number(properties.get("dose_rate"))
        if dose_rate is None:
            return None
        # 10/30/100/300/1000 rad/h 直接来自 fallout_contours 的 H+1 等值线锚点。
        severity = "lethal" if dose_rate >= 300 else "severe" if dose_rate >= 100 else (
            "moderate" if dose_rate >= 30 else "light"
        )
        return HazardZone(
            geometry,
            severity,
            _label(properties, f"沉降羽流 {dose_rate:g} rad/h（H+1）"),
            _fallout_arrival_s(properties),
            effect,
        )
    return None


def _zone_for_feature(kind: str, effect: str, properties: Mapping[str, Any], geometry: dict) -> HazardZone | None:
    if kind == "nuclear":
        return _nuclear_zone(effect, properties, geometry)
    if kind == "earthquake" and effect == "intensity":
        level = _number(properties.get("level"))
        if level is None:
            return None
        # API 实际出图为 VI~XI；X 度起已有“多数房屋倒塌”的明确描述。
        severity: Severity = "lethal" if level >= 10 else "severe" if level >= 9 else (
            "moderate" if level >= 8 else "light"
        )
        return HazardZone(geometry, severity, _label(properties, f"{level:g} 度地震烈度圈"), 0.0, effect)
    if kind == "flood" and effect == "flood":
        return HazardZone(geometry, "severe", _label(properties, "洪水淹没区"), None, effect)
    if kind == "tsunami" and effect == "tsunami-arrival":
        hours = _number(properties.get("hours"))
        if hours is None:
            return None
        # 真实 Feature 仅含抵达时刻，没有爬高/预警级别；不凭空再分级，统一保守标严重。
        return HazardZone(
            geometry, "severe", _label(properties, f"预计到达时间 {hours:g} 小时"), hours * 3600.0, effect
        )
    if kind == "wildfire" and effect == "wildfire":
        hours = _number(properties.get("hours"))
        if hours is None:
            return None
        return HazardZone(
            geometry, "severe", _label(properties, f"野火蔓延 {hours:g} 小时范围"), hours * 3600.0, effect
        )
    if kind == "storm" and effect == "wind-radius":
        threshold = properties.get("threshold")
        if threshold not in {"34kt", "50kt", "64kt"}:
            return None
        # 34/50/64 kt 是 storm_effects 已发布的 NHC 风圈阈值，64 kt 为飓风/台风级。
        severity = {"34kt": "light", "50kt": "moderate", "64kt": "severe"}[threshold]
        return HazardZone(geometry, severity, _label(properties, f"{threshold} 风圈"), 0.0, effect)
    return None


def _is_polygon_geometry(geometry: Any) -> bool:
    return isinstance(geometry, Mapping) and geometry.get("type") in {"Polygon", "MultiPolygon"}


def zones_from_features(kind: str, features: Sequence[Mapping[str, Any]]) -> list[HazardZone]:
    """把可判定的面要素转换为危险区；未知 effect 留给调用方通过数量差发现。"""
    _validate_kind(kind)
    zones: list[HazardZone] = []
    for feature in features:
        geometry = feature.get("geometry")
        properties = feature.get("properties")
        if not _is_polygon_geometry(geometry) or not isinstance(properties, Mapping):
            continue
        effect = properties.get("effect")
        if not isinstance(effect, str):
            continue
        zone = _zone_for_feature(kind, effect, properties, dict(geometry))
        if zone is not None:
            zones.append(zone)
    return zones


def _coordinate(value: Any) -> tuple[float, float] | None:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) < 2:
        return None
    lon, lat = _number(value[0]), _number(value[1])
    return (lon, lat) if lon is not None and lat is not None else None


def _point_on_segment(point: tuple[float, float], start: tuple[float, float], end: tuple[float, float]) -> bool:
    px, py = point
    ax, ay = start
    bx, by = end
    cross = (px - ax) * (by - ay) - (py - ay) * (bx - ax)
    if abs(cross) > 1e-10:
        return False
    return min(ax, bx) - 1e-10 <= px <= max(ax, bx) + 1e-10 and min(ay, by) - 1e-10 <= py <= max(ay, by) + 1e-10


def _point_in_ring(point: tuple[float, float], ring: Any) -> bool:
    if not isinstance(ring, Sequence) or isinstance(ring, (str, bytes)):
        return False
    vertices = [coordinate for value in ring if (coordinate := _coordinate(value)) is not None]
    if len(vertices) < 3:
        return False
    inside = False
    px, py = point
    for start, end in zip(vertices, vertices[1:] + vertices[:1], strict=True):
        if _point_on_segment(point, start, end):
            return True
        ax, ay = start
        bx, by = end
        if (ay > py) != (by > py):
            crossing_x = ax + (py - ay) * (bx - ax) / (by - ay)
            if crossing_x > px:
                inside = not inside
    return inside


def _point_in_polygon(point: tuple[float, float], polygon: Any) -> bool:
    if not isinstance(polygon, Sequence) or isinstance(polygon, (str, bytes)) or not polygon:
        return False
    # 洞代表刻意排除的区域；即使贴边也按洞处理，不能把安全孔洞误判为危险。
    return _point_in_ring(point, polygon[0]) and not any(_point_in_ring(point, hole) for hole in polygon[1:])


def _geometry_contains(geometry: Mapping[str, Any], point: tuple[float, float]) -> bool:
    if geometry.get("type") == "Polygon":
        return _point_in_polygon(point, geometry.get("coordinates"))
    if geometry.get("type") == "MultiPolygon":
        coordinates = geometry.get("coordinates")
        return isinstance(coordinates, Sequence) and any(
            _point_in_polygon(point, polygon) for polygon in coordinates
        )
    return False


def point_severity(zones: Sequence[HazardZone], lon: float, lat: float) -> tuple[Severity | None, HazardZone | None]:
    """返回重叠区中最严重的 zone，使内层危险区不会因外层先出现而被掩盖。"""
    point = (lon, lat)
    matched = [zone for zone in zones if _geometry_contains(zone.geometry, point)]
    if not matched:
        return None, None
    worst = max(matched, key=lambda zone: SEVERITY_RANK[zone.severity])
    return worst.severity, worst


def _orientation(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _segments_intersect(
    first_start: tuple[float, float],
    first_end: tuple[float, float],
    second_start: tuple[float, float],
    second_end: tuple[float, float],
) -> bool:
    """把共线接触也算相交，路线擦到危险边界时不能被当成安全。"""
    first_a = _orientation(first_start, first_end, second_start)
    first_b = _orientation(first_start, first_end, second_end)
    second_a = _orientation(second_start, second_end, first_start)
    second_b = _orientation(second_start, second_end, first_end)
    if (first_a > 0) != (first_b > 0) and (second_a > 0) != (second_b > 0):
        return True
    return (
        (abs(first_a) <= 1e-10 and _point_on_segment(second_start, first_start, first_end))
        or (abs(first_b) <= 1e-10 and _point_on_segment(second_end, first_start, first_end))
        or (abs(second_a) <= 1e-10 and _point_on_segment(first_start, second_start, second_end))
        or (abs(second_b) <= 1e-10 and _point_on_segment(first_end, second_start, second_end))
    )


def _polygon_edges(polygon: Any) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    if not isinstance(polygon, Sequence) or isinstance(polygon, (str, bytes)):
        return []
    edges: list[tuple[tuple[float, float], tuple[float, float]]] = []
    for ring in polygon:
        if not isinstance(ring, Sequence) or isinstance(ring, (str, bytes)):
            continue
        vertices = [coordinate for value in ring if (coordinate := _coordinate(value)) is not None]
        edges.extend(zip(vertices, vertices[1:] + vertices[:1], strict=True))
    return edges


def _geometry_edges(geometry: Mapping[str, Any]) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    if geometry.get("type") == "Polygon":
        return _polygon_edges(geometry.get("coordinates"))
    if geometry.get("type") == "MultiPolygon":
        coordinates = geometry.get("coordinates")
        if isinstance(coordinates, Sequence):
            return [edge for polygon in coordinates for edge in _polygon_edges(polygon)]
    return []


def line_crossings(zones: Sequence[HazardZone], coordinates: Sequence[Sequence[float]]) -> list[HazardZone]:
    """找出穿越路线的危险区；判断边界而非采样点，防止长线段跳过窄危险面。"""
    route = [coordinate for value in coordinates if (coordinate := _coordinate(value)) is not None]
    if not route:
        return []
    crossings: list[HazardZone] = []
    for zone in zones:
        hits_endpoint = any(_geometry_contains(zone.geometry, point) for point in route)
        edges = _geometry_edges(zone.geometry)
        hits_boundary = any(
            _segments_intersect(start, end, edge_start, edge_end)
            for start, end in zip(route, route[1:], strict=False)
            for edge_start, edge_end in edges
        )
        if (hits_endpoint or hits_boundary) and zone not in crossings:
            crossings.append(zone)
    return sorted(crossings, key=lambda zone: SEVERITY_RANK[zone.severity], reverse=True)


def earliest_arrival(zones: Sequence[HazardZone], lon: float, lat: float) -> float | None:
    """只在位置落入有明确时间窗的区内比较，0 秒是有效且最紧迫的时间窗。"""
    point = (lon, lat)
    arrivals = [
        zone.arrival_s
        for zone in zones
        if zone.arrival_s is not None and _geometry_contains(zone.geometry, point)
    ]
    return min(arrivals) if arrivals else None


def advisory(kind: str) -> str:
    """灾种专属常识保持显式文本，避免藏进不可解释的安全评分。"""
    _validate_kind(kind)
    return _ADVISORIES[kind]
