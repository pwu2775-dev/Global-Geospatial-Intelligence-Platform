"""FAA CIFP（Coded Instrument Flight Procedures）航路航点解析。

从 FAA 公开的 CIFP 数据包里的 ``FAACIFP18`` 文件（ARINC 424-20 固定宽度
132 列纯文本）中提取「航路航点」（EA = Enroute Waypoint），转为 GeoJSON。

数据源：美国联邦航空管理局（FAA）CIFP，Public Domain（美国联邦政府作品，
公有领域）。下载：``https://aeronav.faa.gov/Upload_313-d/cifp/CIFP_YYMMDD.zip``，
AIRAC 周期（28 天）更新一次。

诚实口径：
- 仅覆盖美国（含阿拉斯加/夏威夷领区，以及少量关联国际航路点）；
- 航点标识符为 FAA 编码（5 字符），不是 ICAO 命名；
- 坐标来自 FAA ARINC 424 编码，参考 WGS-84（FAA CIFP 用 WGS-84）；
- 本数据是航路航点（enroute waypoint），不含进近/离场程序点（那些在 section P）。
"""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

# FAACIFP18 里 EA 记录的字段（0-based 列位，实测自 2026-10 数据样本）：
#   [0]     记录类型 'S'（standard）
#   [4:6]   "EA" = Enroute Waypoint
#   [13:18] 航点标识符（5 字符）
#   [32]    纬度方向 N/S
#   [33:41] 纬度数字 8 位 = DD MM SS ss（度2 分2 秒2 小数秒2）
#   [41]    经度方向 E/W
#   [42:51] 经度数字 9 位 = DDD MM SS ss（度3 分2 秒2 小数秒2）
#   [98:123] 航点名称（waypoint description，可含 -MIL 军用后缀）
#
# 注：航点与航线的*关联*在 ER（enroute airway segment）记录里，不在 EA 记录里，
# 这里不解析航线关联（航点图层核心是位置 + 标识符）。
_WP_IDENT = slice(13, 18)
_LAT_HEMI = 32
_LAT_DIGITS = slice(33, 41)
_LON_HEMI = 41
_LON_DIGITS = slice(42, 51)
_WP_NAME = slice(98, 123)


def _parse_coord(hemi: str, digits: str) -> float | None:
    """ARINC 424 纬/经 → 十进制度；无效返回 None。"""
    hemi = hemi.strip()
    if hemi not in "NSEW":
        return None
    is_lat = hemi in "NS"
    deg_digits = 2 if is_lat else 3
    body = digits.strip()
    if len(body) < deg_digits + 4:
        return None
    try:
        d = int(body[:deg_digits])
        mm = int(body[deg_digits:deg_digits + 2])
        ss_str = body[deg_digits + 2:]
        ss_int = int(ss_str[:2])
        ss_frac = float("0." + ss_str[2:]) if len(ss_str) > 2 else 0.0
    except ValueError:
        return None
    deg = d + mm / 60.0 + (ss_int + ss_frac) / 3600.0
    return -deg if hemi in "SW" else deg


def parse_waypoint_line(line: str) -> dict | None:
    """解析一行 EA 航路点记录；不是 EA 航点或坐标无效返回 None。"""
    if len(line) < 117 or line[0] != "S" or line[4:6] != "EA":
        return None
    ident = line[_WP_IDENT].strip()
    if not ident:
        return None
    lat = _parse_coord(line[_LAT_HEMI], line[_LAT_DIGITS])
    lon = _parse_coord(line[_LON_HEMI], line[_LON_DIGITS])
    if lat is None or lon is None:
        return None
    name = line[_WP_NAME].strip() or ident
    return {"ident": ident, "name": name, "latitude": lat, "longitude": lon}


def parse_faacifp18(text: str) -> list[dict]:
    """解析 FAACIFP18 全文，返回航路航点列表（按出现顺序）。"""
    out: list[dict] = []
    for line in text.splitlines():
        item = parse_waypoint_line(line)
        if item is not None:
            out.append(item)
    return out


def build_waypoints_geojson(waypoints: list[dict]) -> dict:
    """航点列表 → GeoJSON FeatureCollection（供图层 URL source 加载）。"""
    features = []
    for w in waypoints:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(w["longitude"], 6), round(w["latitude"], 6)]},
            "properties": {
                "ident": w["ident"], "name": w["name"],
            },
        })
    return {
        "type": "FeatureCollection",
        "features": features,
        "meta": {"count": len(features), "source": "FAA CIFP · Public Domain",
                 "note": "美国航路航点（enroute waypoint）；FAA 编码，坐标 WGS-84，参考数据非运行状态。"},
    }


def extract_waypoints_from_zip(zip_bytes: bytes) -> list[dict]:
    """从 CIFP zip 提取并解析 FAACIFP18 → 航点列表。"""
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        # FAACIFP18 是主数据文件；可能有多个，取第一个
        name = next((n for n in zf.namelist() if n.upper().endswith("FAACIFP18")), None)
        if name is None:
            raise ValueError("CIFP 压缩包内未找到 FAACIFP18")
        text = zf.read(name).decode("latin-1")
    return parse_faacifp18(text)


def write_geojson(waypoints: list[dict], target: Path) -> int:
    """航点列表 → 写 GeoJSON 到磁盘；返回要素数。"""
    fc = build_waypoints_geojson(waypoints)
    target.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(fc["features"])