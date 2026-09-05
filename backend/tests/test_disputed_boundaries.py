"""南海争议声索线图层：/osint/disputed-boundaries 路由（纯静态数据，无外部依赖）。"""

from __future__ import annotations

from app.api.v1 import osint


async def test_disputed_boundaries_returns_nine_segments():
    result = await osint.disputed_boundaries()
    assert result["type"] == "FeatureCollection"
    assert len(result["features"]) == 9


async def test_disputed_boundaries_coordinates_within_south_china_sea_bounds():
    # 锚点断言：九段线全部落在南海地理范围内(粗略盒：东经105-122，北纬0-22)，
    # 而不是随便返回了 9 条随便什么坐标的折线——这条断言能捕获坐标输入错误
    # （比如经纬度写反、单位错误）。
    result = await osint.disputed_boundaries()
    for feat in result["features"]:
        assert feat["geometry"]["type"] == "LineString"
        coords = feat["geometry"]["coordinates"]
        assert len(coords) >= 2
        for lon, lat in coords:
            assert 105 <= lon <= 122
            assert 0 <= lat <= 22


async def test_disputed_boundaries_features_carry_claimant_and_source():
    result = await osint.disputed_boundaries()
    for feat in result["features"]:
        props = feat["properties"]
        assert props["claimant"] == "CN-TW"
        assert props["disputed"] is True
        assert "OpenStreetMap" in props["source"]


async def test_disputed_boundaries_meta_carries_neutrality_disclaimer():
    result = await osint.disputed_boundaries()
    assert "不代表本平台" in result["meta"]["disclaimer"]
    assert result["meta"]["sources"]


async def test_disputed_boundaries_discloses_missing_2023_taiwan_segment():
    # 2023-08 中国自然资源部标准地图在台湾以东新增一段("十段线")，但本图层
    # 暂无该段的可核实坐标源——disclaimer 与要素名称必须如实标注这一差异，
    # 不能让人误以为这是中方现行标准地图的完整状态。
    result = await osint.disputed_boundaries()
    assert "十段线" in result["meta"]["disclaimer"]
    assert "2023" in result["meta"]["disclaimer"]
    for feat in result["features"]:
        assert "2023" in feat["properties"]["name_zh"]
