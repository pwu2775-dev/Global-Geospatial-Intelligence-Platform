"""城市热环境分析输入拼装测试（上游网络全部 mock）。"""

from __future__ import annotations

import io
import math
from datetime import date, timedelta

import httpx
import numpy as np
import pytest
from fastapi import FastAPI, HTTPException
from PIL import Image

from app.api.v1 import urban_thermal as api
from app.services import urban_thermal_inputs as uti

LAT, LON, R = 39.909, 116.397, 10.0


def _tiff(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8), mode="L").save(buf, format="TIFF")
    return buf.getvalue()


def _resp(*, json=None, content=None, status=200):
    req = httpx.Request("GET", "https://example.test")
    if content is not None:
        return httpx.Response(status, content=content, request=req)
    return httpx.Response(status, json=json, request=req)


@pytest.fixture(autouse=True)
def clear_cache():
    api._cache.clear()
    yield
    api._cache.clear()


# ── 纯函数 ─────────────────────────────────────────────────────────────


@pytest.mark.parametrize("radius,cell,n", [(5, 250, 40), (10, 500, 40), (15, 750, 40), (25, 1250, 40)])
def test_grid_spec_cells(radius, cell, n):
    g = uti.grid_spec(LAT, LON, radius)
    assert (g["cols"], g["rows"], g["cell_m"]) == (n, n, cell)
    w, s, e, nn = g["bbox"]
    assert nn - s == pytest.approx(2 * radius / 111.32, abs=1e-5)
    assert e - w == pytest.approx(2 * radius / (111.32 * math.cos(math.radians(LAT))), abs=1e-5)
    assert g["center"] == [LON, LAT]


def test_grid_spec_odd_radius_stays_within_40():
    g = uti.grid_spec(0, 0, 7)
    assert g["cols"] <= 40 and g["cols"] == g["rows"]


def test_parse_landcover_tiff_roundtrip_and_bad_bytes():
    arr = np.array([[1, 2, 5], [7, 8, 11]], dtype=np.uint8)
    out = uti.parse_landcover_tiff(_tiff(arr))
    assert out.dtype == np.uint8 and (out == arr).all()
    with pytest.raises(ValueError):
        uti.parse_landcover_tiff(b'{"error":"nope"}')


def _grid_of(cell_classes, cols, rows):
    g = np.zeros((rows * 4, cols * 4), dtype=np.uint8)
    for r in range(rows):
        for c in range(cols):
            g[r * 4:(r + 1) * 4, c * 4:(c + 1) * 4] = cell_classes[r][c]
    return g


def test_landcover_class_mapping_and_sum_to_one():
    g = _grid_of([[7, 2, 4], [8, 1, 11]], 3, 2)
    f = uti.landcover_fractions(g, 3, 2)
    assert f["impervious"][0, 0] == 1
    assert f["tree"][0, 1] == 1 and f["tree"][0, 2] == 1  # 类别 2 与 4 都是 tree
    assert f["grass_crop"][1, 2] == 1 and f["bare"][1, 0] == 1 and f["water"][1, 1] == 1
    total = sum(f[k] for k in ("impervious", "tree", "grass_crop", "bare", "water"))
    assert np.allclose(total, 1.0)


def test_landcover_crop_and_grass_merge():
    g = np.full((4, 4), 11, dtype=np.uint8)
    g[0, :] = 5
    f = uti.landcover_fractions(g, 1, 1)
    assert f["grass_crop"][0, 0] == pytest.approx(1.0)


def test_landcover_missing_9_10_filled_by_remaining_proportions():
    g = np.full((4, 4), 7, dtype=np.uint8)
    g[0, :] = 10  # 云
    g[1, :2] = 9  # 雪
    g[2:, :2] = 2
    f = uti.landcover_fractions(g, 1, 1)
    valid = g[~np.isin(g, (9, 10))]
    assert f["tree"][0, 0] == pytest.approx((valid == 2).mean())
    assert f["impervious"][0, 0] == pytest.approx((valid == 7).mean())
    assert f["impervious"][0, 0] + f["tree"][0, 0] == pytest.approx(1.0)


def test_landcover_fully_missing_cell_uses_domain_mix_and_all_missing_raises():
    g = np.full((4, 8), 7, dtype=np.uint8)
    g[:, 4:] = 10
    f = uti.landcover_fractions(g, 2, 1)
    assert f["impervious"][0, 1] == pytest.approx(1.0)
    with pytest.raises(ValueError):
        uti.landcover_fractions(np.full((4, 4), 10, dtype=np.uint8), 1, 1)


def test_landcover_water_split_by_kind():
    g = np.full((4, 8), 1, dtype=np.uint8)
    kind = np.zeros((4, 8), dtype=np.int8)
    kind[:, :4] = 1
    f = uti.landcover_fractions(g, 2, 1, water_kind_px=kind)
    assert f["water_sea"][0].tolist() == [1.0, 0.0]
    assert f["water_lake"][0].tolist() == [0.0, 1.0]


def test_rasterize_lines_length_and_area():
    bbox = (0.0, 0.0, 0.1, 0.1)
    y = 0.1 - 0.1 * 1.5 / 4  # 落在第 2 行（row 1）
    length, area = uti.rasterize_lines([[(0.0, y), (0.1, y)]], bbox, 4, 4, widths_m=[60.0])
    assert length[1].sum() == pytest.approx(0.1 * 111320, rel=0.01)
    assert length.sum() == pytest.approx(length[1].sum())
    assert area[1].sum() == pytest.approx(length[1].sum() * 60.0)


def test_rasterize_polygons_fraction_and_orientation():
    from shapely.geometry import box
    bbox = (0.0, 0.0, 4.0, 4.0)
    frac = uti.rasterize_polygons([box(0, 3, 2, 4)], bbox, 4, 4)  # 西北角两格
    assert frac[0, :2].tolist() == [1.0, 1.0] and frac.sum() == 2.0
    half = uti.rasterize_polygons([box(0, 3, 0.5, 4)], bbox, 4, 4)
    assert half[0, 0] == pytest.approx(0.5)


def _way(tags, coords):
    return {"type": "way", "tags": tags, "geometry": [{"lon": x, "lat": y} for x, y in coords]}


def test_osm_river_widths_and_corridor():
    bbox = (116.0, 39.0, 116.2, 39.2)
    y = 39.1
    els = [
        _way({"waterway": "river", "width": "150"}, [(116.0, y), (116.2, y)]),
        _way({"waterway": "canal"}, [(116.0, 39.035), (116.2, 39.035)]),
        _way({"waterway": "stream"}, [(116.0, 39.15), (116.2, 39.15)]),  # 忽略
    ]
    parsed = uti.parse_osm(els)
    assert [w for _, w in parsed["rivers"]] == [150.0, 20.0]
    f = uti.osm_factors(parsed, bbox, 20, 20)
    row_wide = int((39.2 - y) / 0.2 * 20)
    assert f["river_corridor"][row_wide].all()
    assert f["river_corridor"].sum() >= 20 * 3  # 宽河所在行及相邻行
    row_canal = int((39.2 - 39.035) / 0.2 * 20)
    assert f["river_corridor"][row_canal].sum() == 0  # 20 m 运河不算宽河
    assert f["river_frac"][row_canal].max() > 0
    assert f["river_frac"].max() <= 1.0


def test_osm_default_river_width_and_road_p95_normalisation():
    bbox = (116.0, 39.0, 116.2, 39.2)
    els = [_way({"waterway": "river"}, [(116.0, 39.1), (116.2, 39.1)])]
    els += [_way({"highway": "primary"}, [(116.0, 39.0 + 0.01 * i), (116.2, 39.0 + 0.01 * i)])
            for i in range(1, 6)]
    els.append(_way({"highway": "residential"}, [(116.0, 39.19), (116.2, 39.19)]))  # 忽略
    parsed = uti.parse_osm(els)
    assert parsed["rivers"][0][1] == 60.0 and len(parsed["roads"]) == 5
    f = uti.osm_factors(parsed, bbox, 10, 10)
    assert f["road_density"].max() == pytest.approx(1.0) and f["road_density"].min() >= 0


def test_osm_industrial_polygon_fraction():
    bbox = (116.0, 39.0, 116.2, 39.2)
    ring = [(116.0, 39.1), (116.1, 39.1), (116.1, 39.2), (116.0, 39.2), (116.0, 39.1)]
    parsed = uti.parse_osm([_way({"landuse": "industrial"}, ring)])
    f = uti.osm_factors(parsed, bbox, 4, 4)
    assert f["industrial"].sum() == pytest.approx(4.0)  # 西北象限 = 2x2 个整格
    assert f["industrial"][:2, :2].sum() == pytest.approx(f["industrial"].sum())


def test_large_water_sea_vs_lake_and_fields():
    bbox = (116.0, 39.0, 116.4, 39.4)
    mask = np.zeros((40, 40), dtype=bool)
    mask[:, :12] = True  # 西侧大水体
    mask[5:7, 30:32] = True  # 小池塘不算大水体
    coast = np.zeros((40, 40), dtype=bool)
    coast[:, 12] = True
    sea = uti.large_water_fields(mask, coast, bbox)
    assert (sea["kind"][:, :12] == 1).all() and sea["kind"][5:7, 30:32].sum() == 0
    lake = uti.large_water_fields(mask, None, bbox)
    assert (lake["kind"][:, :12] == 2).all()
    assert sea["dist_km"][20, 5] == 0 and sea["dist_km"][20, 12] < 1.5
    assert sea["bearing_deg"][20, 25] == pytest.approx(270.0, abs=1.0)  # 水在西
    assert sea["kind_nearest"][20, 25] == 1
    assert sea["dist_km"][20, 30] > sea["dist_km"][20, 20]
    assert sea["dist_km"][20, 20] == pytest.approx(9 * sea["px_dx_km"], rel=0.05)


def test_large_water_bearing_north_south():
    bbox = (0.0, 0.0, 0.5, 0.5)
    north = np.zeros((20, 20), dtype=bool)
    north[:6, :] = True
    f = uti.large_water_fields(north, None, bbox, min_area_km2=1.0)
    assert f["bearing_deg"][15, 10] == pytest.approx(0.0, abs=1.0)
    south = np.zeros((20, 20), dtype=bool)
    south[14:, :] = True
    f2 = uti.large_water_fields(south, None, bbox, min_area_km2=1.0)
    assert f2["bearing_deg"][3, 10] == pytest.approx(180.0, abs=1.0)


def test_large_water_none_present():
    f = uti.large_water_fields(np.zeros((10, 10), dtype=bool), None, (0, 0, 0.1, 0.1))
    assert f["has_large"] is False and (f["kind_nearest"] == 0).all()


def test_merge_water_and_land_sums_to_one():
    z = np.zeros((1, 3))
    lc = {"impervious": np.array([[0.5, 0.2, 0.0]]), "tree": np.array([[0.2, 0.4, 0.0]]),
          "grass_crop": z + 0.0, "bare": z + 0.0, "water_sea": z + 0.0,
          "water_lake": np.array([[0.3, 0.4, 1.0]])}
    out = uti.merge_water_and_land(lc, np.array([[0.2, 0.0, 0.0]]), np.array([[0.0, 0.5, 1.0]]))
    total = sum(out[k] for k in out)
    assert np.allclose(total, 1.0)
    assert out["water_river"][0, 0] == pytest.approx(0.2)
    assert out["water_lake"][0, 0] == pytest.approx(0.1)  # 河从湖里扣
    assert out["water_lake"][0, 1] == pytest.approx(0.5)  # OSM 水面多出的并入湖
    assert out["impervious"][0, 2] == 0


def _weather_payload(n=96):
    times = [f"2026-09-{17 + i // 24:02d}T{i % 24:02d}:00" for i in range(n)]
    return {"utc_offset_seconds": 28800, "hourly": {
        "time": times, "temperature_2m": [10.0] * 72 + [20.0] * 24,
        "relative_humidity_2m": [50] * n, "wind_speed_10m": [3.0] * n,
        "wind_direction_10m": [90] * n, "shortwave_radiation": [0] * n, "cloud_cover": [40] * n}}


def test_parse_weather_windows_and_units():
    m = uti.parse_weather(_weather_payload(), None, "forecast")
    assert m["time"][0] == "2026-09-20T00:00" and len(m["time"]) == 24
    assert m["temperature_2m"] == [20.0] * 24
    assert m["air_mean_24h"] == 10.0 and m["air_mean_72h"] == 10.0
    assert m["cloud"][0] == 0.4 and m["utc_offset_s"] == 28800
    m2 = uti.parse_weather(_weather_payload(), "2026-09-19", "archive")
    assert m2["temperature_2m"][0] == 10.0 and m2["air_mean_24h"] == 10.0


def test_parse_weather_missing_values_raise():
    p = _weather_payload(24)
    p["hourly"]["temperature_2m"] = [None] + [1.0] * 23
    with pytest.raises(uti.InputsUnavailable):
        uti.parse_weather(p, None, "forecast")
    with pytest.raises(uti.InputsUnavailable):
        uti.parse_weather({"hourly": {}}, None, "forecast")


def test_resolve_mode():
    today = date.today()
    assert uti.resolve_mode(None) == ("forecast", None)
    assert uti.resolve_mode(today)[0] == "forecast"
    assert uti.resolve_mode(today - timedelta(days=10))[0] == "archive"


# ── 总装（网络 mock） ─────────────────────────────────────────────────


class FakeUpstream:
    """按 URL 路由的上游替身；可开关各源失败。"""

    def __init__(self, *, sea=False, fail=()):
        self.sea = sea
        self.fail = set(fail)
        self.calls: list[str] = []
        self.posts: list[dict] = []

    def _lc(self, size: str) -> bytes:
        w, h = (int(v) for v in size.split(","))
        g = np.full((h, w), 7, dtype=np.uint8)
        g[: h // 4, : w // 4] = 2  # 西北角为树
        if w == uti.CTX_SIZE and self.sea:
            g[:, : w * 3 // 10] = 1  # 上下文西侧 30% 是水
        return _tiff(g)

    async def get(self, url, params=None):
        self.calls.append(url)
        for name, marker in (("landcover", "ImageServer"), ("weather", "open-meteo.com/v1/forecast"),
                             ("weather", "archive-api"), ("sst", "marine-api")):
            if marker in url and name in self.fail:
                raise httpx.ConnectError("boom")
        if "ImageServer" in url:
            assert params["format"] == "tiff" and params["pixelType"] == "U8"
            assert params["bboxSR"] == 4326 and params["imageSR"] == 4326
            return _resp(content=self._lc(params["size"]))
        if "open-meteo.com/v1/forecast" in url or "archive-api" in url:
            assert params["wind_speed_unit"] == "ms"
            n = 96
            times = [f"2026-09-{17 + i // 24:02d}T{i % 24:02d}:00" for i in range(n)]
            if "archive-api" in url:
                d0 = date.fromisoformat(params["start_date"])
                times = [f"{(d0 + timedelta(days=i // 24)).isoformat()}T{i % 24:02d}:00"
                         for i in range(n)]
            return _resp(json={"utc_offset_seconds": 28800, "hourly": {
                "time": times, "temperature_2m": [20.0 + (i % 24) / 4 for i in range(n)],
                "relative_humidity_2m": [60] * n, "wind_speed_10m": [2.5] * n,
                "wind_direction_10m": [180] * n,
                "shortwave_radiation": [max(0, 500 - abs(i % 24 - 13) * 60) for i in range(n)],
                "cloud_cover": [20] * n}})
        if "marine-api" in url:
            day = params["start_date"]
            return _resp(json={"hourly": {
                "time": [f"{day}T{h:02d}:00" for h in range(24)],
                "sea_surface_temperature": [26.5] * 24}})
        if "elevation-tiles" in url:
            return _resp(content=b"png")
        raise AssertionError(f"未预期的 GET {url}")

    async def post(self, url, data=None, headers=None):
        self.calls.append(url)
        self.posts.append({"data": data, "headers": headers})
        if "osm" in self.fail:
            raise httpx.ConnectError("overpass down")
        elements = [
            _way({"waterway": "river", "width": "120"}, [(LON - 0.05, LAT), (LON + 0.05, LAT)]),
            _way({"highway": "primary"}, [(LON - 0.05, LAT + 0.02), (LON + 0.05, LAT + 0.02)]),
            _way({"landuse": "industrial"}, [
                (LON, LAT), (LON + 0.02, LAT), (LON + 0.02, LAT - 0.02), (LON, LAT - 0.02),
                (LON, LAT)]),
        ]
        if self.sea:
            cb = uti.context_bbox(LAT, LON, R)
            x = cb[0] + (cb[2] - cb[0]) * 0.3
            elements.append(_way({"natural": "coastline"}, [(x, cb[1]), (x, cb[3])]))
        return _resp(json={"elements": elements})


def _install(monkeypatch, up):
    async def fget(self, url, params=None, **kw):
        return await up.get(url, params)

    async def fpost(self, url, data=None, headers=None, **kw):
        return await up.post(url, data, headers)

    monkeypatch.setattr(httpx.AsyncClient, "get", fget)
    monkeypatch.setattr(httpx.AsyncClient, "post", fpost)


@pytest.fixture
def stub_terrarium(monkeypatch):
    def install(ok=True):
        monkeypatch.setattr(uti.terrarium, "pick_zoom", lambda bbox, cols: 10)
        monkeypatch.setattr(uti.terrarium, "tiles_for_bbox", lambda bbox, z: [(1, 2), (2, 2)])
        monkeypatch.setattr(uti.terrarium, "decode_terrarium",
                            lambda b: np.full((256, 256), 50.0, dtype=np.float32))

        def sample(tiles, z, bbox, cols, rows):
            assert set(tiles) == {(1, 2), (2, 2)}
            e = np.full((rows, cols), 50.0, dtype=np.float32)
            if not ok:
                e[0, 0] = np.nan
            return e

        monkeypatch.setattr(uti.terrarium, "sample_elevation", sample)
    return install


TOP_KEYS = {"grid", "factors", "meteo", "sources", "notes"}
FACTOR_KEYS = {
    "impervious", "tree", "grass_crop", "bare", "water_sea", "water_lake", "water_river",
    "road_density", "industrial", "pop_index", "dist_water_km", "bearing_to_water_deg",
    "water_kind_nearest", "river_corridor", "elev_m",
}
METEO_KEYS = {
    "time", "utc_offset_s", "mode", "temperature_2m", "humidity", "wind_speed", "wind_dir",
    "shortwave", "cloud", "sst", "air_mean_24h", "air_mean_72h",
}
SOURCE_KEYS = {"landcover", "osm", "weather", "sst", "dem", "coast"}


async def _call(**kw):
    args = {"lat": LAT, "lon": LON, "radius_km": R, "date": None}
    args.update(kw)
    return await api.urban_thermal_inputs(**args)


async def test_full_assembly_shape_and_values(monkeypatch, stub_terrarium):
    stub_terrarium()
    up = FakeUpstream()
    _install(monkeypatch, up)
    r = await _call()

    assert set(r) == TOP_KEYS
    assert set(r["factors"]) == FACTOR_KEYS and set(r["meteo"]) == METEO_KEYS
    assert set(r["sources"]) == SOURCE_KEYS
    assert r["grid"]["cols"] == r["grid"]["rows"] == 40 and r["grid"]["cell_m"] == 500
    assert all(len(v) == 1600 for v in r["factors"].values())
    for k in ("time", "temperature_2m", "humidity", "wind_speed", "wind_dir", "shortwave", "cloud"):
        assert len(r["meteo"][k]) == 24
    assert r["meteo"]["mode"] == "forecast" and r["meteo"]["sst"] is None
    assert max(r["meteo"]["cloud"]) <= 1.0
    assert set(r["sources"].values()) == {"ok"}
    assert "人口强度为建成区比例估算" in r["notes"]

    f = {k: np.array(v) for k, v in r["factors"].items()}
    total = (f["impervious"] + f["tree"] + f["grass_crop"] + f["bare"]
             + f["water_sea"] + f["water_lake"] + f["water_river"])
    assert np.allclose(total, 1.0, atol=0.004)
    assert f["pop_index"].max() == pytest.approx(1.0) and f["pop_index"].min() >= 0
    assert f["elev_m"].min() == 50.0
    assert f["water_river"].max() > 0 and f["river_corridor"].sum() > 0
    assert f["industrial"].max() > 0 and f["road_density"].max() == pytest.approx(1.0)
    assert (f["water_kind_nearest"] == 0).all()
    tree = f["tree"].reshape(40, 40)  # row 0 = 北、col 0 = 西
    assert tree[0, 0] > 0.9 and tree[39, 39] == 0
    assert up.posts[0]["headers"]["User-Agent"] == "GGIP/1.0"
    assert all(round(v, 3) == v for v in r["factors"]["impervious"][:50])


async def test_sea_detection_and_sst(monkeypatch, stub_terrarium):
    stub_terrarium()
    _install(monkeypatch, FakeUpstream(sea=True))
    r = await _call()
    f = {k: np.array(v) for k, v in r["factors"].items()}
    assert (f["water_kind_nearest"] == 1).all()
    assert r["meteo"]["sst"] == [26.5] * 24 and r["sources"]["sst"] == "ok"
    assert f["dist_water_km"].max() > f["dist_water_km"].min()
    assert f["bearing_to_water_deg"].reshape(40, 40)[20, 39] == pytest.approx(270, abs=15)


async def test_osm_unavailable_degrades_not_fails(monkeypatch, stub_terrarium):
    stub_terrarium()
    _install(monkeypatch, FakeUpstream(fail={"osm"}))
    r = await _call()
    assert r["sources"]["osm"] == "unavailable" and r["sources"]["coast"] == "unavailable"
    f = r["factors"]
    assert max(f["road_density"]) == 0 and max(f["industrial"]) == 0
    assert max(f["water_river"]) == 0 and max(f["river_corridor"]) == 0
    assert any("人为热项缺失，结果偏保守" in n for n in r["notes"])
    assert "人口强度为建成区比例估算" in r["notes"]


async def test_dem_unavailable_zero_elevation(monkeypatch):
    def boom(*a, **k):
        raise NotImplementedError

    monkeypatch.setattr(uti.terrarium, "pick_zoom", boom)
    _install(monkeypatch, FakeUpstream())
    r = await _call()
    assert r["sources"]["dem"] == "unavailable" and max(r["factors"]["elev_m"]) == 0
    assert any("DEM" in n for n in r["notes"])


async def test_dem_missing_tile_is_unavailable_not_zero_filled(monkeypatch, stub_terrarium):
    stub_terrarium(ok=False)  # 采样结果含 NaN
    _install(monkeypatch, FakeUpstream())
    r = await _call()
    assert r["sources"]["dem"] == "unavailable" and max(r["factors"]["elev_m"]) == 0


async def test_sst_unavailable_when_sea_present(monkeypatch, stub_terrarium):
    stub_terrarium()
    _install(monkeypatch, FakeUpstream(sea=True, fail={"sst"}))
    r = await _call()
    assert r["meteo"]["sst"] is None and r["sources"]["sst"] == "unavailable"
    assert any("海温" in n for n in r["notes"])


@pytest.mark.parametrize("failing", ["landcover", "weather"])
async def test_critical_sources_missing_return_503(monkeypatch, stub_terrarium, failing):
    stub_terrarium()
    _install(monkeypatch, FakeUpstream(fail={failing}))
    with pytest.raises(HTTPException) as exc:
        await _call()
    assert exc.value.status_code == 503 and "无法估算" in exc.value.detail
    assert not api._cache  # 失败不缓存


async def test_landcover_garbage_response_is_503(monkeypatch, stub_terrarium):
    stub_terrarium()
    up = FakeUpstream()

    async def fget(self, url, params=None, **kw):
        if "ImageServer" in url:
            return _resp(json={"error": {"code": 400}})
        return await up.get(url, params)

    async def fpost(self, url, data=None, headers=None, **kw):
        return await up.post(url, data, headers)

    monkeypatch.setattr(httpx.AsyncClient, "get", fget)
    monkeypatch.setattr(httpx.AsyncClient, "post", fpost)
    with pytest.raises(HTTPException) as exc:
        await _call()
    assert exc.value.status_code == 503


async def test_archive_mode_for_past_date(monkeypatch, stub_terrarium):
    stub_terrarium()
    up = FakeUpstream()
    _install(monkeypatch, up)
    past = (date.today() - timedelta(days=30)).isoformat()
    r = await _call(date=past)
    assert r["meteo"]["mode"] == "archive" and r["meteo"]["time"][0].startswith(past)
    assert any("archive-api" in c for c in up.calls)


async def test_cache_hit_does_not_refetch(monkeypatch, stub_terrarium):
    stub_terrarium()
    up = FakeUpstream()
    _install(monkeypatch, up)
    a = await _call()
    n = len(up.calls)
    assert n > 0
    b = await _call(lat=LAT + 0.001)  # 0.01° 取整内命中
    assert b is a and len(up.calls) == n
    await _call(radius_km=15)
    assert len(up.calls) > n  # 半径不同 → 新请求


# ── 参数校验 ───────────────────────────────────────────────────────────


@pytest.fixture
async def client():
    from httpx import ASGITransport, AsyncClient

    app = FastAPI()
    app.include_router(api.router, prefix="/api/v1")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        yield c


@pytest.mark.parametrize("qs", [
    "lat=39.9&lon=116.4&radius_km=4.9",
    "lat=39.9&lon=116.4&radius_km=25.1",
    "lat=91&lon=116.4&radius_km=10",
    "lat=39.9&lon=181&radius_km=10",
    "lat=39.9&lon=116.4&radius_km=10&date=2026-13-01",
    "lat=39.9&lon=116.4&radius_km=10&date=yesterday",
    "lat=39.9&lon=116.4&radius_km=10&date=1900-01-01",
    "lat=39.9&radius_km=10",
])
async def test_out_of_range_params_are_422(client, qs):
    r = await client.get(f"/api/v1/urban-thermal/inputs?{qs}")
    assert r.status_code == 422


def test_router_registered_in_root_router():
    from fastapi import FastAPI
    from app.api.router import api_v1_router

    app = FastAPI()
    app.include_router(api_v1_router)
    paths = set(app.openapi()["paths"])
    assert "/api/v1/urban-thermal/inputs" in paths


# ── 手动选区（bbox 模式） ─────────────────────────────────────────────


def test_bbox_grid_spec_non_square_and_square():
    g = uti.bbox_grid_spec((116.30, 39.85, 116.50, 39.97))  # ≈17.0 × 13.4 km
    assert g["cols"] > g["rows"] and g["cols"] <= 40 and g["rows"] <= 40
    assert g["center"] == [116.4, 39.91] and g["bbox"] == [116.30, 39.85, 116.50, 39.97]
    # 5 km × 20 km 竖条：南北长
    dlat = 20 / 111.32
    dlon = 5 / (111.32 * math.cos(math.radians(10.0)))
    t = uti.bbox_grid_spec((100.0, 10.0, 100.0 + dlon, 10.0 + dlat))
    assert (t["cols"], t["rows"]) == (10, 40) and t["cell_m"] == pytest.approx(500.0)
    # 小范围：cell_m 下限 250 m
    small = uti.bbox_grid_spec((100.0, 10.0, 100.0 + 2 / 111.32, 10.0 + 1.5 / 111.32))
    assert small["cell_m"] == 250.0 and (small["cols"], small["rows"]) == (8, 6)


def test_context_bbox_for_bbox_margin():
    b = (100.0, 10.0, 100.0 + 5 / 111.32, 10.0 + 20 / 111.32)
    c = uti.context_bbox_for_bbox(b)
    cw, ch = uti.bbox_size_km(c)
    assert cw == pytest.approx(5 + 2 * 10, rel=0.01) and ch == pytest.approx(20 + 2 * 10, rel=0.01)


class _Shape:
    """记录各上游请求的栅格尺寸，用于检查非方形下不混用 cols/rows。"""


BBOX_TALL = (LON - 0.03, LAT - 0.09, LON + 0.03, LAT + 0.09)  # ≈5.1 × 20 km，南北长


async def test_bbox_non_square_assembly(monkeypatch, stub_terrarium):
    stub_terrarium()
    up = FakeUpstream()
    sizes = []
    orig = up.get

    async def spy(url, params=None):
        if "ImageServer" in url:
            sizes.append((params["size"], params["bbox"]))
        return await orig(url, params)

    up.get = spy
    _install(monkeypatch, up)
    bb = ",".join(str(v) for v in BBOX_TALL)
    r = await api.urban_thermal_inputs(bbox=bb)
    g = r["grid"]
    assert g["cols"] != g["rows"] and g["cols"] < g["rows"] and g["rows"] <= 40
    n = g["cols"] * g["rows"]
    assert all(len(v) == n for v in r["factors"].values())
    assert g["center"] == pytest.approx([LON, LAT], abs=1e-6)
    assert g["bbox"] == pytest.approx(list(BBOX_TALL), abs=1e-6)
    assert f"{g['cols'] * 4},{g['rows'] * 4}" == sizes[0][0] or any(
        s == f"{g['cols'] * 4},{g['rows'] * 4}" for s, _ in sizes)
    f = {k: np.array(v) for k, v in r["factors"].items()}
    total = (f["impervious"] + f["tree"] + f["grass_crop"] + f["bare"]
             + f["water_sea"] + f["water_lake"] + f["water_river"])
    assert np.allclose(total, 1.0, atol=0.004)
    assert f["pop_index"].max() == pytest.approx(1.0)
    for k in ("impervious", "tree", "road_density", "industrial", "pop_index"):
        assert f[k].min() >= 0 and f[k].max() <= 1
    tree = f["tree"].reshape(g["rows"], g["cols"])  # row 0 = 北、col 0 = 西
    assert tree[0, 0] > 0.9 and tree[-1, -1] == 0
    assert f["elev_m"].min() == 50.0
    assert set(r["sources"].values()) == {"ok"}


async def test_bbox_non_square_sea_orientation(monkeypatch, stub_terrarium):
    stub_terrarium()
    _install(monkeypatch, FakeUpstream(sea=True))
    bb = (LON - 0.03, LAT - 0.09, LON + 0.03, LAT + 0.09)
    r = await api.urban_thermal_inputs(bbox=",".join(str(v) for v in bb))
    g = r["grid"]
    f = {k: np.array(v).reshape(g["rows"], g["cols"]) for k, v in r["factors"].items()}
    assert (f["water_kind_nearest"] == 1).all()
    assert f["bearing_to_water_deg"][g["rows"] // 2, -1] == pytest.approx(270, abs=20)


async def test_bbox_cache_hit_and_key(monkeypatch, stub_terrarium):
    stub_terrarium()
    up = FakeUpstream()
    _install(monkeypatch, up)
    a = await api.urban_thermal_inputs(bbox="116.30,39.85,116.50,39.97")
    n = len(up.calls)
    b = await api.urban_thermal_inputs(bbox="116.3001,39.8501,116.5001,39.9701")
    assert b is a and len(up.calls) == n
    await api.urban_thermal_inputs(bbox="116.30,39.85,116.50,39.98")
    assert len(up.calls) > n
    assert (116.3, 39.85, 116.5, 39.97, None) in api._cache


@pytest.mark.parametrize("qs,needle", [
    ("bbox=116.3,39.85,116.5,39.97&lat=39.9&lon=116.4&radius_km=10", "互斥"),
    ("bbox=116.3,39.85,116.5,39.97&radius_km=10", "互斥"),
    ("radius_km=10", "lat"),
    ("date=2026-09-01", "lat"),
    ("bbox=116.5,39.85,116.3,39.97", "bbox"),
    ("bbox=116.3,39.97,116.5,39.85", "bbox"),
    ("bbox=-181,0,0,10", "bbox"),
    ("bbox=0,-91,1,0", "bbox"),
    ("bbox=1,2,3", "bbox"),
    ("bbox=a,b,c,d", "bbox"),
    ("bbox=116.0,39.0,116.7,39.2", "范围过大：最长边 60.5 km，上限 50 km"),
    ("bbox=116.30,39.85,116.305,39.97", "范围过小：最短边 0.4 km，下限 1 km"),
])
async def test_bbox_mode_422(client, qs, needle):
    r = await client.get(f"/api/v1/urban-thermal/inputs?{qs}")
    assert r.status_code == 422
    assert needle in str(r.json()["detail"])


async def test_bbox_too_large_checked_before_too_small(client):
    # 长边 >50 km 同时短边 <1 km：先报过大
    r = await client.get("/api/v1/urban-thermal/inputs?bbox=116.0,39.0,116.001,39.6")
    assert r.status_code == 422 and r.json()["detail"].startswith("范围过大：最长边 66.8 km")
