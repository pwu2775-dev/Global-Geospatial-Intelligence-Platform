"""洪水淹没纯计算层（flood_effects）单元测试：网格生成、连通性淹没填充、
面积统计与几何输出。断言面向物理/几何正确性（连通性、阈值、闭合几何），
不用玄学容差。
"""

from __future__ import annotations

import math

import pytest

from app.services import flood_effects as fe


# ── 网格生成 ──────────────────────────────────────────────────────────────────

def test_build_sample_grid_center_cell_is_input_point():
    """中心格子的经纬度应（在浮点意义上精确）等于输入点，否则淹没中心就偏移了。"""
    grid = fe.build_sample_grid(lat=31.23, lon=121.47, radius_km=8.0, resolution=25)
    cr, cc = grid["center_row"], grid["center_col"]
    assert cr == cc == 12
    assert grid["lats"][cr][cc] == 31.23
    assert grid["lons"][cr][cc] == 121.47
    assert len(grid["lats"]) == 25 and all(len(row) == 25 for row in grid["lats"])
    assert len(grid["lons"]) == 25 and all(len(row) == 25 for row in grid["lons"])


def test_build_sample_grid_cell_km_follows_radius_and_resolution():
    grid = fe.build_sample_grid(0.0, 0.0, radius_km=8.0, resolution=25)
    assert grid["cell_km"] == pytest.approx(16.0 / 24.0)


def test_build_sample_grid_longitude_spacing_is_cos_corrected():
    """经度方向必须按 cos(lat) 修正：在纬度 60° 处同样的地面半径对应的
    经度跨度（度）应约为纬度跨度的 1/cos(60°) = 2 倍，否则格子在地面上不是正方形。"""
    grid = fe.build_sample_grid(lat=60.0, lon=10.0, radius_km=5.0, resolution=9)
    cr = grid["center_row"]
    lat_span = grid["lats"][-1][cr] - grid["lats"][0][cr]
    lon_span = grid["lons"][cr][-1] - grid["lons"][cr][0]
    assert lon_span == pytest.approx(lat_span / math.cos(math.radians(60.0)), rel=1e-9)


def test_build_sample_grid_rejects_even_resolution():
    """偶数边长没有唯一的中心格，淹没从哪个格子出发都不明确，必须拒绝。"""
    with pytest.raises(ValueError):
        fe.build_sample_grid(0.0, 0.0, radius_km=5.0, resolution=20)


def test_build_sample_grid_rejects_too_small_resolution():
    with pytest.raises(ValueError):
        fe.build_sample_grid(0.0, 0.0, radius_km=5.0, resolution=3)


# ── 淹没连通域（flood_fill）──────────────────────────────────────────────────

def test_flood_fill_flat_terrain_floods_whole_grid():
    """一片平地且全部低于水位阈值时，中心点周围应全部淹没。"""
    elev = [[0.0] * 5 for _ in range(5)]
    flooded = fe.flood_fill(elev, 2, 2, base_elevation=0.0, rise_m=1.0)
    assert all(all(row) for row in flooded)


def test_flood_fill_isolated_low_area_behind_high_ring_stays_dry():
    """连通性核心测试：中心被一圈高地围住，圈外区域虽然高程更低、完全在
    水位阈值以下，但水翻不过高地，绝不能被标记为淹没——把网格里所有低于
    阈值的格子都判成淹没是典型错误，物理上水根本淹不到那里。"""
    n, c, ring_dist = 9, 4, 2
    elev = [[0.0] * n for _ in range(n)]
    for r in range(n):
        for i in range(n):
            if max(abs(r - c), abs(i - c)) == ring_dist:
                elev[r][i] = 100.0   # 一圈明显偏高的"高地"
    flooded = fe.flood_fill(elev, c, c, base_elevation=0.0, rise_m=5.0)
    for r in range(n):
        for i in range(n):
            inside = max(abs(r - c), abs(i - c)) <= ring_dist - 1
            assert flooded[r][i] == inside, f"格子({r},{i}) 的淹没状态不符合连通性"
    # 显式抽查一个圈外的孤立低点：高程 0 ≤ 阈值 5，但因高地阻隔必须为 False
    assert elev[0][0] <= 5.0 and flooded[0][0] is False
    assert elev[n - 1][n - 1] <= 5.0 and flooded[n - 1][n - 1] is False


def test_flood_fill_center_above_threshold_returns_all_false():
    """中心点自己都没被淹（高程超过阈值），任何格子都不该被标记淹没。"""
    elev = [[10.0] * 3 for _ in range(3)]
    elev[1][1] = 50.0   # 中心点高于 base+rise=11
    flooded = fe.flood_fill(elev, 1, 1, base_elevation=10.0, rise_m=1.0)
    assert all(not any(row) for row in flooded)


def test_flood_fill_none_cells_never_flooded_and_block_passage():
    """高程缺失（None）的格子不能被假定成可淹没（那是危险的默认值），
    也不允许遍历穿过它继续向更远处扩展。"""
    elev = [
        [0.0, None, 0.0],
        [100.0, 0.0, 100.0],   # 中心左右被高地封死，上方唯一通路是 (0,1) 的缺失点
        [0.0, 0.0, 0.0],
    ]
    flooded = fe.flood_fill(elev, 1, 1, base_elevation=0.0, rise_m=5.0)
    assert flooded == [
        [False, False, False],   # 缺失点自身与穿过它才能到达的两个低点都保持干燥
        [False, True, False],
        [True, True, True],
    ]


def test_flood_fill_single_cell_grid_edge_case():
    """1×1 边界情况：网格退化为"只有中心一个点"，空间连通性无从谈起，
    该用例本身没有太多物理意义，只验证函数在退化解下仍给出自洽行为——
    即这一个点是否低于水位阈值。"""
    assert fe.flood_fill([[3.0]], 0, 0, base_elevation=0.0, rise_m=5.0) == [[True]]
    assert fe.flood_fill([[9.0]], 0, 0, base_elevation=0.0, rise_m=5.0) == [[False]]


# ── 格子转 GeoJSON 要素 ───────────────────────────────────────────────────────

def test_flood_cells_to_features_counts_all_or_none():
    grid = fe.build_sample_grid(0.0, 0.0, radius_km=4.0, resolution=5)
    all_flooded = [[True] * 5 for _ in range(5)]
    all_dry = [[False] * 5 for _ in range(5)]
    assert len(fe.flood_cells_to_features(grid, all_flooded)) == 25
    assert fe.flood_cells_to_features(grid, all_dry) == []


def test_flood_cell_feature_is_closed_quad_with_flood_property():
    grid = fe.build_sample_grid(0.0, 0.0, radius_km=4.0, resolution=5)
    flooded = [[False] * 5 for _ in range(5)]
    flooded[2][2] = True
    feats = fe.flood_cells_to_features(grid, flooded)
    assert len(feats) == 1
    f = feats[0]
    assert f["type"] == "Feature"
    assert f["geometry"]["type"] == "Polygon"
    ring = f["geometry"]["coordinates"][0]
    assert len(ring) == 5, "矩形应是 4 个角点 + 闭合重复点"
    assert ring[0] == ring[-1], "GeoJSON 多边形外环必须闭合"
    assert f["properties"] == {"effect": "flood"}


def test_adjacent_flooded_cells_share_edges():
    """相邻淹没格子的矩形必须共边（各向外扩半步长），拼起来才是连续的瓦片状
    淹没区，不能留缝也不能重叠。"""
    grid = fe.build_sample_grid(0.0, 0.0, radius_km=4.0, resolution=5)
    flooded = [[False] * 5 for _ in range(5)]
    flooded[2][2] = True
    flooded[2][3] = True
    feats = fe.flood_cells_to_features(grid, flooded)
    ring_a = feats[0]["geometry"]["coordinates"][0]
    ring_b = feats[1]["geometry"]["coordinates"][0]
    east_edge_a = sorted(ring_a[1:3])          # 左格的两条东边角点（按纬度排序）
    west_edge_b = sorted([ring_b[3], ring_b[4]])  # 右格的两条西边角点
    assert east_edge_a == west_edge_b


# ── 淹没面积 ──────────────────────────────────────────────────────────────────

def test_flood_area_km2_counts_cells_times_cell_area():
    flooded = [[True, False], [True, True]]
    assert fe.flood_area_km2(flooded, cell_km=3.0) == pytest.approx(27.0)
    assert fe.flood_area_km2([[False]], cell_km=3.0) == 0.0


# ── 淹没深度分级 ──────────────────────────────────────────────────────────────

def test_depth_category_covers_each_band_boundary():
    """base=10、rise=5 → 水面 15。通过选不同地面高程逐一检查分档边界：
    边界值按规格归属于较浅的一档（<= 判据）。"""
    base, rise = 10.0, 5.0
    cases = [
        (16.0, "未淹没"),                    # 淹没深度 -1
        (15.0, "未淹没"),                    # 淹没深度恰为 0
        (14.9, "轻度积水（脚踝以下）"),
        (14.5, "轻度积水（脚踝以下）"),       # 上边界 0.5
        (14.4, "中度积水（车辆/低层设施受影响）"),
        (13.5, "中度积水（车辆/低层设施受影响）"),  # 上边界 1.5
        (13.4, "重度积水（一层建筑淹没）"),
        (12.0, "重度积水（一层建筑淹没）"),    # 上边界 3.0
        (11.9, "深度淹没（多层建筑受影响）"),
        (0.0, "深度淹没（多层建筑受影响）"),
    ]
    for local_elev, expected in cases:
        assert fe.depth_category(local_elev, base, rise) == expected, \
            f"地面高程 {local_elev}（淹没深度 {base + rise - local_elev}）应归入 {expected}"


# ── 情景参考库与免责声明 ──────────────────────────────────────────────────────

def test_flood_scenarios_are_wellformed_presets():
    """性质是典型情景预设（供下拉选择），不是历史事件目录：条目唯一、水位上涨为正，
    并且每条都注明了来源，避免被误当成真实事件的复现。"""
    assert 6 <= len(fe.FLOOD_SCENARIOS) <= 8
    ids = [s["id"] for s in fe.FLOOD_SCENARIOS]
    assert len(set(ids)) == len(ids)
    for s in fe.FLOOD_SCENARIOS:
        assert s["rise_m"] > 0
        assert s["name"] and s["note"] and s["source"]


def test_disclaimer_states_model_limits():
    """免责声明必须如实写清模型性质与局限。"""
    for phrase in ("bathtub", "静态阈值", "水流速度", "持续时间", "排水", "管网", "不是水文预报"):
        assert phrase in fe.DISCLAIMER, f"免责声明缺少关键限定语：{phrase}"
