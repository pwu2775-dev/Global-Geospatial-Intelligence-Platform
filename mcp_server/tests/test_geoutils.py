# ruff: noqa: E402
from __future__ import annotations

from pathlib import Path
import sys

import pytest

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from mcp_server.geoutils import (
    bbox_center,
    bbox_contains,
    feature_representative_point,
    haversine_km,
)


def test_haversine_known_distance_and_antimeridian_shortcut() -> None:
    """跨日期变更线仍应走最短弧，否则相邻岛屿会被误判为相距半个地球。"""
    assert haversine_km(0, 0, 0, 1) == pytest.approx(111.195, rel=1e-3)
    assert haversine_km(0, 179.9, 0, -179.9) == pytest.approx(22.239, rel=1e-3)


def test_bbox_helpers_support_antimeridian_and_polar_regions() -> None:
    """经线环绕与高纬区域是全球研判常见边界，不能沿用平面地图的直觉。"""
    assert bbox_center([170, 80, -170, 89]) == pytest.approx((180.0, 84.5))
    assert bbox_contains([170, 80, -170, 89], 179, 85)
    assert bbox_contains([170, 80, -170, 89], -179, 85)
    assert not bbox_contains([170, 80, -170, 89], 0, 85)
    assert haversine_km(89.9, 0, 89.9, 180) < 23


def test_feature_representative_point_uses_vertices_and_rejects_invalid_geometry() -> None:
    """风险扫描只能建立在可定位要素上；伪造坐标比明确跳过更危险。"""
    assert feature_representative_point(
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [114, 22]}}
    ) == (114.0, 22.0)
    assert feature_representative_point(
        {
            "type": "Feature",
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[0, 0], [2, 0], [2, 2], [0, 2]]],
            },
        }
    ) == (1.0, 1.0)
    assert feature_representative_point({"type": "Feature", "geometry": None}) is None
