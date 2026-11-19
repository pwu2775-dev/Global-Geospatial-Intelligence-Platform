import base64

import numpy as np
import pytest
from fastapi import HTTPException
from scipy.io import netcdf_file

from app.services import mars_dust as md


def _write_my(path, shape=(669, 60, 120)):
    nt, ny, nx = shape
    f = netcdf_file(str(path), "w")
    f.createDimension("Time", nt); f.createDimension("latitude", ny); f.createDimension("longitude", nx)
    lon = f.createVariable("longitude", "f", ("longitude",)); lon[:] = -180 + 3.0 * np.arange(nx)
    lat = f.createVariable("latitude", "f", ("latitude",)); lat[:] = -88.5 + 3.0 * np.arange(ny)
    ls = f.createVariable("Ls", "f", ("Time",)); ls[:] = np.linspace(0.24, 359.93, nt)
    cd = f.createVariable("cdod610", "f", ("Time", "latitude", "longitude"))
    t, j, i = np.meshgrid(np.arange(nt), np.arange(ny), np.arange(nx), indexing="ij")
    cd[:] = 0.2 + 0.001 * t + 0.002 * j  # 随时间和纬度线性增大，便于核对
    rel = f.createVariable("cdodrel", "f", ("Time", "latitude", "longitude")); rel[:] = 0.5
    f.close()


def _write_scenario(path, base):
    f = netcdf_file(str(path), "w")
    f.createDimension("Time", 669); f.createDimension("latitude", 36); f.createDimension("longitude", 72)
    lon = f.createVariable("longitude", "f", ("longitude",)); lon[:] = -180 + 5.0 * np.arange(72)
    lat = f.createVariable("latitude", "f", ("latitude",)); lat[:] = -87.5 + 5.0 * np.arange(36)
    ls = f.createVariable("Ls", "f", ("Time",)); ls[:] = np.linspace(0.25, 359.95, 669)
    cd = f.createVariable("cdod", "f", ("Time", "latitude", "longitude")); cd[:] = base
    f.close()


@pytest.fixture
def cache(tmp_path, monkeypatch):
    monkeypatch.setattr(md, "DATA_DIR", tmp_path)
    md._my_cache.clear(); md._scen_cache = None
    raw = tmp_path / "raw_my34.nc"
    _write_my(raw)
    md.convert_my_file(raw, md.npz_path(34))
    files = {}
    for key, base in {"clim": 0.2, "cold": 0.1, "warm": 0.4}.items():
        p = tmp_path / f"s_{key}.nc"; _write_scenario(p, base); files[key] = p
    md.convert_scenarios(files, md.scenario_path())
    return tmp_path


def test_convert_applies_visible_factor(cache):
    z = np.load(md.npz_path(34))
    # 第 0 火星日、纬度行 0：cdod610 = 0.2 → τ = 0.2 × 2.6 = 0.52
    assert z["tau"][0, 0, 0] == round(0.2 * 2.6 * md.TAU_SCALE)
    assert z["tau"].dtype == np.uint16 and z["rel"].dtype == np.uint8
    assert z["tau"].shape == (669, 60, 120)


def test_map_payload_roundtrip(cache):
    z = np.load(md.npz_path(34))
    p = md.map_payload(z, 34, 100)
    assert (p["nx"], p["ny"], p["my"], p["soy"]) == (120, 60, 34, 100)
    assert p["lon0"] == -180 and p["lat0"] == -88.5 and p["dlon"] == 3 and p["dlat"] == 3
    tau = np.frombuffer(base64.b64decode(p["tau"]), dtype="<u2").reshape(60, 120)
    assert tau[0, 0] == round((0.2 + 0.001 * 99) * 2.6 * md.TAU_SCALE)
    assert tau[59, 0] > tau[0, 0]  # 北端更浑浊（构造数据随纬度增大）
    assert len(base64.b64decode(p["rel"])) == 7200
    with pytest.raises(md.DustError):
        md.map_payload(z, 34, 0)


def test_bilinear_wraps_longitude_and_clamps_latitude(cache):
    z = np.load(md.npz_path(34))
    s_mid = md.series_at(z, -88.5, -180.0)
    s_wrap = md.series_at(z, -88.5, 180.0)          # 经度 180° 与 −180° 是同一点
    assert s_mid == s_wrap
    south = md.series_at(z, -90.0, 0.0)             # 比最南一行更靠南 → 夹在首行
    assert south[0] == md.series_at(z, -88.5, 0.0)[0]
    # 纬度行 0 与行 1 之间的点按比例插值：行间距 3°，中点 = 两行均值
    a, b, mid = md.series_at(z, -88.5, 0.0)[10], md.series_at(z, -85.5, 0.0)[10], md.series_at(z, -87.0, 0.0)[10]
    assert mid == pytest.approx((a + b) / 2, abs=0.002)


def test_scenarios_keep_order_cold_clim_warm(cache):
    s = md.scenario_series(np.load(md.scenario_path()), 10.0, 20.0)
    assert set(s) == {"clim", "cold", "warm"} and len(s["clim"]) == 669
    assert s["cold"][0] < s["clim"][0] < s["warm"][0]


@pytest.mark.asyncio
async def test_routes_use_cache_without_network(cache):
    from app.api.v1.mars_dust import dust_map, dust_meta, dust_series
    m = await dust_meta()
    assert m["my_range"] == [24, 36] and len(m["ls"]) == 669 and 34 in m["cached"]
    assert "CC BY-SA" in m["source"]["license"]
    r = await dust_map(soy=300, my=34, scenario=None)
    assert r["soy"] == 300 and r["ls"] > 100
    sc = await dust_map(soy=5, my=None, scenario="warm")
    assert (sc["nx"], sc["ny"], sc["rel"], sc["scenario"]) == (72, 36, None, "warm")
    with pytest.raises(HTTPException):
        await dust_map(soy=5, my=None, scenario=None)
    s = await dust_series(lat=-4.5, lon=137.4, my="34")
    assert len(s["years"]["34"]["tau"]) == 669 and len(s["scenarios"]["warm"]) == 669
    s2 = await dust_series(lat=0, lon=0, my="")
    assert s2["years"] == {}
    with pytest.raises(HTTPException) as e:
        await dust_series(lat=0, lon=0, my="99")
    assert e.value.status_code == 422
    with pytest.raises(HTTPException):
        await dust_series(lat=0, lon=0, my="24,25,26,27,28")


@pytest.mark.asyncio
async def test_missing_year_reports_upstream_failure(cache, monkeypatch):
    from app.api.v1.mars_dust import dust_map

    async def boom(url, dest):
        raise md.DustError("无法连接 LMD 服务器")
    monkeypatch.setattr(md, "_download", boom)
    with pytest.raises(HTTPException) as e:
        await dust_map(soy=10, my=30, scenario=None)
    assert e.value.status_code == 502


def test_descending_latitude_grid_like_real_files(tmp_path, monkeypatch):
    """真实的 LMD 文件纬度自北向南排列（lat0=88.5, dlat=-3）；采样与地图头信息都要按这个顺序对。"""
    monkeypatch.setattr(md, "DATA_DIR", tmp_path)
    lats = 88.5 - 3.0 * np.arange(60)
    lons = -180 + 3.0 * np.arange(120)
    tau = np.zeros((2, 60, 120), dtype=np.uint16)
    tau[:, :, :] = (np.arange(60)[:, None] * 100).astype(np.uint16)   # 行号越大越靠南，τ 越大
    z = {"tau": tau, "rel": np.full((2, 60, 120), 255, dtype=np.uint8), "ls": np.array([1.0, 2.0], dtype=np.float32), "lon": lons.astype(np.float32), "lat": lats.astype(np.float32)}
    north, south = md.series_at(z, 88.5, 0.0)[0], md.series_at(z, -88.5, 0.0)[0]
    assert north == 0.0 and south == pytest.approx(5.9)           # 北端 τ=0，南端 τ=5.9
    assert md.series_at(z, 0.0, 0.0)[0] == pytest.approx((29 + 0.5) * 0.1, abs=0.06)  # 赤道在第 29 与 30 行之间
    p = md.map_payload(z, 34, 1)
    assert p["lat0"] == 88.5 and p["dlat"] == -3.0
