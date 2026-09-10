# ruff: noqa: E402
"""呈现层格式函数的跨端契约测试。"""

from __future__ import annotations

from pathlib import Path
import sys

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from mcp_server.exportformats import (
    ASCII_GRID_NODATA,
    build_ascii_grid,
    clip_grid_to_polygon_by_centers,
    compute_grid_dimensions,
    geojson_to_kml,
    point_in_polygon,
)


def test_cross_check_ascii_grid_is_written_north_to_south() -> None:
    """复刻前端测试输入，防止两端同时把南北方向写反却各自测试通过。"""
    grid = {
        "rows": [[1, 2], [3, 4], [5, 6]],
        "bbox": [100, 20, 101, 22],
        "cols": 2,
        "rows_n": 3,
    }

    lines = build_ascii_grid(grid).strip().split("\n")

    assert lines[:6] == [
        "ncols         2",
        "nrows         3",
        "xllcorner     100",
        "yllcorner     20",
        "cellsize      1",
        "NODATA_value  -9999",
    ]
    assert lines[6:] == ["5 6", "3 4", "1 2"]


def test_cross_check_kml_escapes_xml_and_keeps_properties() -> None:
    """复刻前端 XML 转义用例，并额外固定 ExtendedData 的导出契约。"""
    collection = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [0, 0]},
                "properties": {"name": "A & B <C>", "tag": '"quoted"'},
            }
        ],
    }

    kml = geojson_to_kml(collection, "x & y")

    assert "<name>x &amp; y</name>" in kml
    assert "A &amp; B &lt;C&gt;" in kml
    assert 'name="tag"' in kml
    assert "&quot;quoted&quot;" in kml
    assert "<ExtendedData>" in kml


def test_kml_supports_all_published_geometry_types() -> None:
    """格式层要保留 OSM 线和多面几何，否则导出会无声丢失数据。"""
    collection = {
        "type": "FeatureCollection",
        "features": [
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [0, 0]}, "properties": None},
            {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]}, "properties": None},
            {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [0, 0]]]}, "properties": None},
            {"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": [[[0, 0], [1, 1]]]}, "properties": None},
            {"type": "Feature", "geometry": {"type": "MultiPolygon", "coordinates": [[[[0, 0], [1, 0], [0, 0]]]]}, "properties": None},
        ],
    }

    kml = geojson_to_kml(collection, "geometries")

    assert kml.count("<Placemark>") == 5
    assert "<Point>" in kml
    assert "<LineString>" in kml
    assert "<Polygon>" in kml
    assert "<MultiGeometry>" in kml


def test_cross_check_polygon_clipping_nodata_ratio() -> None:
    """复刻前端三角形裁切：其实际采样节点语义会留下八个形状外点。"""
    grid = {
        "rows": [[1, 1, 1, 1] for _ in range(4)],
        "bbox": [0, 0, 4, 4],
        "cols": 4,
        "rows_n": 4,
    }

    clipped = clip_grid_to_polygon_by_centers(grid, [[0, 0], [0, 4], [4, 0]])
    values = [value for row in clipped["rows"] for value in row]

    assert clipped is not grid
    assert grid["rows"][0][0] == 1
    assert clipped["rows"][0][0] == 1
    assert clipped["rows"][3][3] is None
    assert values.count(None) == 8
    assert values.count(None) / len(values) == 0.5
    assert ASCII_GRID_NODATA == -9999


def test_cross_check_dimensions_and_point_membership() -> None:
    """复刻前端宽高比与射线法用例，防止参数解释渐渐分叉。"""
    assert compute_grid_dimensions([0, 0, 2, 1], 100) == {"cols": 100, "rows": 50}
    assert compute_grid_dimensions([0, 0, 1, 2], 100) == {"cols": 50, "rows": 100}
    assert compute_grid_dimensions([0, 0, 100, 1], 10)["rows"] == 4
    assert point_in_polygon(1, 1, [[0, 0], [2, 0], [2, 2], [0, 2]]) is True
    assert point_in_polygon(3, 3, [[0, 0], [2, 0], [2, 2], [0, 2]]) is False


def test_dimensions_match_javascript_half_rounding() -> None:
    """TS 的 Math.round 在 .5 向上，不能被 Python 的银行家舍入替代。"""
    assert compute_grid_dimensions([0, 0, 0.505, 1], 100) == {"cols": 51, "rows": 100}
