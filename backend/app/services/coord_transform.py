"""GCJ-02（国测局/火星坐标）↔ WGS-84 点坐标转换（纯函数，无外部依赖）。

背景：中国规定国内出版的电子地图（含天地图/高德/腾讯）必须对地理坐标做
GCJ-02 加密。本项目的地图本体（MapLibre + 各类国外底图）使用的是 WGS-84，
当把「天地图」这类国内坐标系的数据叠加到 WGS-84 底图上时，中国境内会产生
约 300–500 米的系统性偏移。

本模块只做「点」的经纬度转换（业界公开的国测局加密/解密算法，与 wandergis/
coordtransform、gcoord 等开源库一致）。**它不能修正瓦片级（栅格像素）的偏移**
——天地图影像瓦片是整张按 GCJ-02 切图，无法用本函数逐像素对齐；正确的做法是
在界面上诚实标注偏移，并用本函数做「单个定位点」的换算辅助。

诚实口径（务必保留）：

- GCJ-02 → WGS-84 是「近似反解」，官方算法本身非精确可逆，误差约 1–5 m；
- 「境外不偏移」只是约定（out-of-china 判定），不代表天地图境外一定提供 WGS-84
  无偏影像——境外覆盖与加偏情况需按实际图层确认；
- 经纬度来自调用方，本模块不涉及任何领土主张。
"""

from __future__ import annotations

import math

# 国测局 GCJ-02 加密椭球参数（公开常量）
_A = 6378245.0
_EE = 0.00669342162296594323

# 境外判定边界（经纬度）：73.66°E–135.05°E、3.86°N–53.55°N 之外视为「不在中国」，
# 不做偏移（这是各开源库共用的约定，并非精确的国界判定）。
_CHINA_LNG = (73.66, 135.05)
_CHINA_LAT = (3.86, 53.55)


def _out_of_china(lng: float, lat: float) -> bool:
    return not (_CHINA_LNG[0] < lng < _CHINA_LNG[1] and _CHINA_LAT[0] < lat < _CHINA_LAT[1])


def _transform_lat(lng: float, lat: float) -> float:
    """GCJ-02 纬度偏移量（公开公式）。"""
    ret = (-100.0 + 2.0 * lng + 3.0 * lat + 0.2 * lat * lat
           + 0.1 * lng * lat + 0.2 * math.sqrt(abs(lng)))
    ret += (20.0 * math.sin(6.0 * lng * math.pi) + 20.0 * math.sin(2.0 * lng * math.pi)) * 2.0 / 3.0
    ret += (20.0 * math.sin(lat * math.pi) + 40.0 * math.sin(lat / 3.0 * math.pi)) * 2.0 / 3.0
    ret += (160.0 * math.sin(lat / 12.0 * math.pi) + 320.0 * math.sin(lat * math.pi / 30.0)) * 2.0 / 3.0
    return ret


def _transform_lng(lng: float, lat: float) -> float:
    """GCJ-02 经度偏移量（公开公式）。"""
    ret = (300.0 + lng + 2.0 * lat + 0.1 * lng * lng
           + 0.1 * lng * lat + 0.1 * math.sqrt(abs(lng)))
    ret += (20.0 * math.sin(6.0 * lng * math.pi) + 20.0 * math.sin(2.0 * lng * math.pi)) * 2.0 / 3.0
    ret += (20.0 * math.sin(lng * math.pi) + 40.0 * math.sin(lng / 3.0 * math.pi)) * 2.0 / 3.0
    ret += (150.0 * math.sin(lng / 12.0 * math.pi) + 300.0 * math.sin(lng / 30.0 * math.pi)) * 2.0 / 3.0
    return ret


def _delta(lng: float, lat: float) -> tuple[float, float]:
    """WGS-84 → GCJ-02 的偏移量 (dlng, dlat)。"""
    rad_lat = lat / 180.0 * math.pi
    magic = math.sin(rad_lat)
    magic = 1 - _EE * magic * magic
    sqrt_magic = math.sqrt(magic)
    dlat = (_transform_lat(lng - 105.0, lat - 35.0) * 180.0
            / ((_A * (1 - _EE)) / (magic * sqrt_magic) * math.pi))
    dlng = (_transform_lng(lng - 105.0, lat - 35.0) * 180.0
            / (_A / sqrt_magic * math.cos(rad_lat) * math.pi))
    return dlng, dlat


def wgs84_to_gcj02(lng: float, lat: float) -> tuple[float, float]:
    """WGS-84 → GCJ-02（火星坐标）。境外直接原样返回。返回 (lng, lat)。"""
    lng, lat = float(lng), float(lat)
    if _out_of_china(lng, lat):
        return lng, lat
    dlng, dlat = _delta(lng, lat)
    return lng + dlng, lat + dlat


def gcj02_to_wgs84(lng: float, lat: float) -> tuple[float, float]:
    """GCJ-02（火星坐标）→ WGS-84。境外直接原样返回。返回 (lng, lat)。

    极近似反解：GCJ-02 加偏非精确可逆，误差约 1–5 m，够定位辅助但不够瓦片级对齐。
    """
    lng, lat = float(lng), float(lat)
    if _out_of_china(lng, lat):
        return lng, lat
    dlng, dlat = _delta(lng, lat)
    mglng = lng + dlng
    mglat = lat + dlat
    return lng * 2 - mglng, lat * 2 - mglat