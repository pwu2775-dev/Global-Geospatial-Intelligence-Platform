"""光污染分级纯函数测试（阈值来自实测标定：太平洋 6 / 乡村 25 / 城区 216 / 核心 255）。"""

from app.api.v1.weather import _lp_classify


def test_classes_match_calibrated_anchors():
    cases = [
        (6, "原始暗夜"),
        (25, "乡村暗区"),
        (50, "县域辉光"),
        (150, "城市近郊辉光"),
        (230, "城市核心亮区"),
        (255, "城市核心亮区"),
    ]
    for lum, label in cases:
        got, _ = _lp_classify(lum)
        assert got == label, f"lum={lum}: {got} != {label}"


def test_bortle_always_present_and_ordered():
    seen = []
    for lum in (6, 25, 50, 150, 230):
        _, bortle = _lp_classify(lum)
        assert bortle.startswith("≈B")
        seen.append(int(bortle[2:].split("–")[0]))
    assert seen == sorted(seen)
