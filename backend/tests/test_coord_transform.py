"""GCJ-02 ↔ WGS-84 点坐标转换测试。

基准值取自业界开源库（wandergis/coordtransform README 的同一组示例），
用于验证本项目的纯函数实现与主流实现在同一套公开算法下结果一致。
"""

from __future__ import annotations

import pytest

from app.services.coord_transform import gcj02_to_wgs84, wgs84_to_gcj02

# 北京天安门附近一组 WGS-84 坐标
_BJ_LNG, _BJ_LAT = 116.404, 39.915


def test_wgs84_to_gcj02_matches_reference():
    # coordtransform README：wgs84togcj02(116.404, 39.915) ≈ [116.4102445, 39.9164043]
    lng, lat = wgs84_to_gcj02(_BJ_LNG, _BJ_LAT)
    assert lng == pytest.approx(116.4102445, abs=1e-6)
    assert lat == pytest.approx(39.9164043, abs=1e-6)


def test_gcj02_to_wgs84_matches_reference():
    # coordtransform README：gcj02towgs84(116.404, 39.915) ≈ [116.3977555, 39.9135957]
    lng, lat = gcj02_to_wgs84(_BJ_LNG, _BJ_LAT)
    assert lng == pytest.approx(116.3977555, abs=1e-6)
    assert lat == pytest.approx(39.9135957, abs=1e-6)


def test_roundtrip_approximate():
    """GCJ-02 → WGS-84 → GCJ-02 应基本还原。反解非精确可逆，误差在米级
    （1e-5 度经度 ≈ 0.85 m at 40°N），故容差放宽到 2e-5 度。"""
    gj_lng, gj_lat = wgs84_to_gcj02(_BJ_LNG, _BJ_LAT)
    back_lng, back_lat = gcj02_to_wgs84(gj_lng, gj_lat)
    assert back_lng == pytest.approx(_BJ_LNG, abs=2e-5)
    assert back_lat == pytest.approx(_BJ_LAT, abs=2e-5)


def test_out_of_china_unchanged():
    """境外不做偏移：纽约坐标原样返回。"""
    ny_lng, ny_lat = -74.006, 40.7128
    assert wgs84_to_gcj02(ny_lng, ny_lat) == (ny_lng, ny_lat)
    assert gcj02_to_wgs84(ny_lng, ny_lat) == (ny_lng, ny_lat)


def test_offset_is_on_order_of_hundreds_of_meters():
    """中国境内偏移量级应在数百米（约 0.00x 度），用于确认不是零偏移也不是离谱。"""
    gj_lng, gj_lat = wgs84_to_gcj02(_BJ_LNG, _BJ_LAT)
    dlng = abs(gj_lng - _BJ_LNG)
    dlat = abs(gj_lat - _BJ_LAT)
    # 1 度经度在 40°N 约 85 km，1 度纬度约 111 km；数百米 ≈ 0.002–0.006 度
    assert 0.001 < dlng < 0.01
    assert 0.001 < dlat < 0.01