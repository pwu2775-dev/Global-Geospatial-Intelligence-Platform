import numpy as np
import pytest

from app.services import rainpath as rp

Z = 12


def tiles_from(fn, tx=range(0, 3), ty=range(0, 3)):
    """按全局像素函数 fn(px,py)->高程 生成 3x3 瓦片。"""
    out = {}
    for x in tx:
        for y in ty:
            gx, gy = np.meshgrid(np.arange(256) + x * 256, np.arange(256) + y * 256)
            out[(x, y)] = fn(gx, gy).astype(np.float32)
    return out


def run(tiles, start, **kw):
    st = rp.TraceState(path=[(start[0], start[1], rp._elev(tiles, *start))])
    st.visited.add(start)
    rp.trace(tiles, Z, st, **kw)
    return st


def test_slope_east_reaches_sea():
    # 向东降低，x=600 处海平面
    tiles = tiles_from(lambda x, y: np.maximum(600 - x, 0) * 2.0)
    st = run(tiles, (100, 300))
    assert st.stop == "sea"
    assert st.path[-1][0] >= 600 and abs(st.path[-1][1] - 300) <= 1


def test_pit_is_crossed_via_lowest_saddle():
    # 向东下降的斜面，中间挖一个坑，坑的东侧有一道高 3 的低脊
    def f(x, y):
        h = np.maximum(600 - x, 0) * 2.0
        pit = (abs(x - 300) < 4) & (abs(y - 300) < 4)
        return np.where(pit, h - 30, h)
    tiles = tiles_from(f)
    st = run(tiles, (290, 300))
    assert st.pits >= 1
    assert st.stop == "sea"


def test_closed_basin_reports_sink():
    # 碗形：中心低，四周高，半径 90 像素内无出口
    tiles = tiles_from(lambda x, y: 1000 - 5 * np.exp(-((x - 300) ** 2 + (y - 300) ** 2) / 4000.0) * 100 + 5 * np.hypot(x - 300, y - 300))
    st = run(tiles, (330, 300))
    assert st.stop == "sink"


def test_missing_tile_raises_need_and_resumes():
    full = tiles_from(lambda x, y: np.maximum(700 - x, 0) * 2.0)
    partial = {k: v for k, v in full.items() if k[0] < 2}
    st = rp.TraceState(path=[(100, 300, rp._elev(partial, 100, 300))])
    with pytest.raises(rp.NeedTile) as ei:
        rp.trace(partial, Z, st)
    assert ei.value.key == (2, 1)
    partial[ei.value.key] = full[ei.value.key]
    rp.trace(partial, Z, st)
    assert st.stop == "sea"


def test_nodata_stops():
    tiles = tiles_from(lambda x, y: np.maximum(700 - x, 0) * 2.0)
    tiles[(2, 1)] = False
    st = run(tiles, (100, 300))
    assert st.stop == "no_data"


def test_max_steps():
    tiles = tiles_from(lambda x, y: np.maximum(700 - x, 0) * 2.0)
    st = run(tiles, (10, 300), max_steps=50)
    assert st.stop == "max_steps"


def test_summarize_stats():
    tiles = tiles_from(lambda x, y: np.maximum(600 - x, 0) * 2.0)
    st = run(tiles, (100, 300))
    s = rp.summarize(st, Z)
    assert s["stop"] == "sea" and s["drop_m"] > 900 and s["length_km"] > 1
    assert len(s["coords"][0]) == 3


def test_pixel_lonlat_roundtrip():
    px, py = rp.lonlat_to_pixel(114.17, 22.32, 12)
    lon, lat = rp.pixel_to_lonlat(px, py, 12)
    assert abs(lon - 114.17) < 0.01 and abs(lat - 22.32) < 0.01


def test_chunk_returns_early_and_resumes():
    tiles = tiles_from(lambda x, y: np.maximum(700 - x, 0) * 2.0)
    st = rp.TraceState(path=[(10, 300, rp._elev(tiles, 10, 300))])
    rp.trace(tiles, Z, st, chunk=50)
    assert st.stop is None and 50 <= len(st.path) <= 52
    rp.trace(tiles, Z, st)
    assert st.stop == "sea"


def test_lowland_pit_stops_instead_of_spilling():
    def f(x, y):
        h = np.maximum(600 - x, 0) * 0.05 + 1.0
        return np.where((abs(x - 300) < 4) & (abs(y - 300) < 4), h - 3, h)  # 低地(≈5–11 m)里的小坑
    tiles = tiles_from(f)
    st = rp.TraceState(path=[(290, 300, rp._elev(tiles, 290, 300))])
    rp.trace(tiles, Z, st, lowland_m=20.0)
    assert st.stop == "lowland_flat" and st.pits == 0
    # 不设 lowland_m 则照旧穿越
    st2 = rp.TraceState(path=[(290, 300, rp._elev(tiles, 290, 300))])
    rp.trace(tiles, Z, st2)
    assert st2.pits >= 1
