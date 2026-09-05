"""洪水淹没推演——纯计算层（无 I/O、无框架依赖，可完整单测）。

**模型来源**：静态浸水阈值淹没模型（"bathtub model"，公开且常见的筛选级洪水风险
评估方法，非水动力学模拟）。基本思想：给定一个中心点抬升的水位（米），在该点
周围采样一张高程网格，凡是**与中心点四邻域连通、且高程 ≤ 中心点高程 + 抬升水位**
的格子判定为淹没。连通性判定是核心——不能把网格里所有低于阈值的格子都判成淹没，
否则远处一个孤立洼地也会被误判成被水淹到，物理上不合理。

**这是量级估算，不是水文预报。** 本模块未建模水流速度、持续时间、排水与管网，
只比较静态高程与水位；真实淹没范围强烈依赖河网走向、堤防、下垫面渗透与排水
设施等本模块未覆盖的因素。对外展示时保留下方的 DISCLAIMER 免责说明。
"""

from __future__ import annotations

import collections
import math
from typing import Any

# ══ 免责声明 ═════════════════════════════════════════════════════════════════

# 纯文本：前端按原样渲染，不要在这里写 Markdown 标记。
DISCLAIMER = (
    "本结果基于简化淹没筛选（bathtub/静态阈值）模型的量级估算：仅比较采样点高程"
    "与中心点抬升水位，未建模水流速度、持续时间、排水与管网，不是水文预报，"
    "不应作为精确淹没范围或真实灾情的判据。"
)


# ══ 网格生成 ═════════════════════════════════════════════════════════════════

def build_sample_grid(lat: float, lon: float, radius_km: float, resolution: int) -> dict:
    """以 (lat, lon) 为中心生成 resolution×resolution 的采样网格。

    latitude 方向等间距；longitude 方向按 cos(lat) 修正（否则高纬度格子在地面上
    不是正方形），公式与 simulation.py 的 nuclear() 中同一套写法：
    dlat = radius_km / 111.0，dlon = radius_km / max(111.0·cos(lat), 1e-6)。

    返回 lats/lons 二维数组（[row][col]，行先列后）、中心格子索引与单格边长
    cell_km（总跨距 2·radius_km 均分到 resolution-1 步）。
    """
    if resolution < 5:
        raise ValueError("分辨率过小：网格边长至少应为 5，否则采样没有意义")
    if resolution % 2 == 0:
        raise ValueError("分辨率必须为奇数：偶数边长没有唯一的中心格，淹没无从起步")

    dlat = radius_km / 111.0
    dlon = radius_km / max(111.0 * math.cos(math.radians(lat)), 1e-6)
    half = (resolution - 1) / 2.0
    # 网格从 lat-dlat 到 lat+dlat 均布 resolution 行，中心行 r==half 处的偏移
    # r-half 恰好为 0.0，lat + 0.0 == lat，保证中心格与输入点浮点精确相等。
    step_lat = 2.0 * dlat / (resolution - 1)
    step_lon = 2.0 * dlon / (resolution - 1)

    lats = [[lat + step_lat * (r - half) for _ in range(resolution)]
            for r in range(resolution)]
    lons = [[lon + step_lon * (c - half) for c in range(resolution)]
            for _ in range(resolution)]

    return {
        "lats": lats,
        "lons": lons,
        "center_row": (resolution - 1) // 2,
        "center_col": (resolution - 1) // 2,
        "cell_km": 2.0 * radius_km / (resolution - 1),
    }


# ══ 淹没连通域 ═══════════════════════════════════════════════════════════════

def flood_fill(elevations: list[list[float | None]], center_row: int, center_col: int,
               base_elevation: float, rise_m: float) -> list[list[bool]]:
    """四连通洪水填充：从中心格出发，凡与中心格四邻域连通且高程 ≤ 水位阈值的
    格子判定为淹没。

    水位阈值 = base_elevation + rise_m（中心点高程 + 抬升水位）。中心点自身高程
    超过阈值或数据缺失时，直接返回全 False——中心都没淹着，任何格子都不应被标记。
    None 表示该点高程数据缺失，视为不可淹没且阻断遍历（不能假设缺失 = 可淹没，
    那是危险的默认值）。用队列做 BFS，避免递归深度。
    """
    n_rows = len(elevations)
    n_cols = len(elevations[0]) if n_rows else 0
    flooded = [[False] * n_cols for _ in range(n_rows)]
    if not (0 <= center_row < n_rows and 0 <= center_col < n_cols):
        return flooded

    threshold = base_elevation + rise_m
    center_elev = elevations[center_row][center_col]
    if center_elev is None or center_elev > threshold:
        return flooded

    queue: collections.deque[tuple[int, int]] = collections.deque([(center_row, center_col)])
    flooded[center_row][center_col] = True
    while queue:
        r, c = queue.popleft()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nr, nc = r + dr, c + dc
            if not (0 <= nr < n_rows and 0 <= nc < n_cols) or flooded[nr][nc]:
                continue
            elev = elevations[nr][nc]
            if elev is not None and elev <= threshold:
                flooded[nr][nc] = True
                queue.append((nr, nc))
    return flooded


# ══ 淹没格子转 GeoJSON ═══════════════════════════════════════════════════════

def flood_cells_to_features(grid: dict, flooded: list[list[bool]]) -> list[dict]:
    """把 flood_fill 的布尔网格转成 GeoJSON Feature 列表。

    每个淹没格输出一个矩形 Polygon（经纬度四角闭合环），不做平滑合并——逐格矩形
    拼成瓦片状淹没区是这类筛选级淹没图常见呈现方式。每个格子以自身采样点为中心
    各向外扩半步长，相邻格正好共边，连续拼成无缝淹没面。properties 带
    {"effect": "flood"}。
    """
    features: list[dict] = []
    res = len(flooded)
    if res == 0:
        return features
    if res > 1:
        step_lat = grid["lats"][1][0] - grid["lats"][0][0]
        step_lon = grid["lons"][0][1] - grid["lons"][0][0]
    else:
        step_lat = step_lon = 0.0
    half_lat, half_lon = step_lat / 2.0, step_lon / 2.0

    for r in range(res):
        for c in range(res):
            if not flooded[r][c]:
                continue
            lat_lo = grid["lats"][r][c] - half_lat
            lat_hi = grid["lats"][r][c] + half_lat
            lon_lo = grid["lons"][r][c] - half_lon
            lon_hi = grid["lons"][r][c] + half_lon
            # 西南 → 东南 → 东北 → 西北 → 闭合（首尾同一角点）
            ring = [[lon_lo, lat_lo], [lon_hi, lat_lo], [lon_hi, lat_hi],
                    [lon_lo, lat_hi], [lon_lo, lat_lo]]
            features.append({
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [ring]},
                "properties": {"effect": "flood"},
            })
    return features


# ══ 淹没面积 ═════════════════════════════════════════════════════════════════

def flood_area_km2(flooded: list[list[bool]], cell_km: float) -> float:
    """淹没面积 = 被淹格子数 × 单格面积（km²）。"""
    count = sum(1 for row in flooded for cell in row if cell)
    return count * cell_km ** 2


# ══ 淹没深度分级 ═════════════════════════════════════════════════════════════

def depth_category(local_elevation_m: float, base_elevation: float, rise_m: float) -> str:
    """按该点被淹没的深度（submersion = base + rise - local_elev）返回影响分级。

    用于人口/设施影响分级，不是精确水深图。边界值（<= 判据）归入较浅的一档。
    """
    submersion = base_elevation + rise_m - local_elevation_m
    if submersion <= 0:
        return "未淹没"
    if submersion <= 0.5:
        return "轻度积水（脚踝以下）"
    if submersion <= 1.5:
        return "中度积水（车辆/低层设施受影响）"
    if submersion <= 3.0:
        return "重度积水（一层建筑淹没）"
    return "深度淹没（多层建筑受影响）"


# ══ 洪水情景参考库 ═══════════════════════════════════════════════════════════

# **注意**：这是典型情景预设（供前端下拉选择），不是真实历史事件目录——洪水没有
# "当量"这种可比的单一数值，所以这里只列"水位抬升几米"的典型量级，并逐条注明
# 来源与性质，避免被误当成真实灾情的复现。
FLOOD_SCENARIOS: list[dict[str, Any]] = [
    {"id": "urban-rainwater-0.3m", "name": "城区内涝积水（0.3米）", "rise_m": 0.3,
     "note": "短历时强降雨在城市低洼处形成的浅积水，影响行人通行与低洼车库",
     "source": "公开防洪内涝风险评估方法学（筛选级情景预设）"},
    {"id": "river-flood-1m", "name": "河流漫堤（1米）", "rise_m": 1.0,
     "note": "河道洪峰漫过堤顶的典型浅漫情景",
     "source": "公开防洪风险评估方法学（筛选级情景预设）"},
    {"id": "extreme-rainfall-0.5m", "name": "极端短历时强降雨（0.5米）", "rise_m": 0.5,
     "note": "超出排水设计标准的极端降雨过程造成的短时积水",
     "source": "公开内涝风险评估方法学（筛选级情景预设）"},
    {"id": "flash-flood-2m", "name": "山洪暴发（2米急涨）", "rise_m": 2.0,
     "note": "短历时强降雨引发的山洪，水位快速上涨，量级参考",
     "source": "公开洪水风险评估方法学（筛选级情景预设）"},
    {"id": "tropical-cyclone-rain-1.5m", "name": "台风暴雨（1.5米）", "rise_m": 1.5,
     "note": "台风本体强降水叠加外围环流产生的持续性强降雨积水",
     "source": "公开洪水风险评估方法学（筛选级情景预设）"},
    {"id": "coastal-storm-surge-3m", "name": "沿海风暴潮（3米）", "rise_m": 3.0,
     "note": "台风过境叠加天文大潮引起的风暴潮增水",
     "source": "公开风暴潮风险评估方法学（筛选级情景预设）"},
    {"id": "dam-break-5m", "name": "溃坝情景（5米）", "rise_m": 5.0,
     "note": "大坝失事导致的突发高水位淹没，量级参考",
     "source": "公开溃坝风险分析方法学（筛选级情景预设）"},
]