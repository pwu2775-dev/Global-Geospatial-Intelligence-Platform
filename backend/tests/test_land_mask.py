"""陆地掩膜：Natural Earth 国家面 → 0.25° 位图（粒子流场用它避免海流/海浪窜到陆地上）。"""

import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import weather
from app.services import land_mask, local_data

W, H = land_mask.WIDTH, land_mask.HEIGHT


def bit(mask: bytes, lon: float, lat: float) -> int:
    x = int((lon + 180) / land_mask.CELL)
    y = int((90 - lat) / land_mask.CELL)
    i = y * W + x
    return (mask[i >> 3] >> (7 - (i & 7))) & 1


def poly(*rings):
    return {"type": "Polygon", "coordinates": [list(r) for r in rings]}


def box(w, s, e, n):
    return [[w, s], [e, s], [e, n], [w, n], [w, s]]


def test_mask_has_fixed_size_and_is_all_water_when_empty():
    m = land_mask.rasterize([])
    assert len(m) == W * H // 8
    assert not any(m)


def test_polygon_interior_is_land_and_outside_is_water():
    m = land_mask.rasterize([poly(box(0, 0, 10, 10))])
    assert bit(m, 5, 5) == 1
    assert bit(m, -5, 5) == 0
    assert bit(m, 5, -5) == 0
    assert bit(m, 15, 5) == 0


def test_row_zero_is_north_and_column_zero_is_west_180():
    m = land_mask.rasterize([poly(box(-180, 85, -170, 90))])
    assert bit(m, -175, 87) == 1
    assert bit(m, 175, 87) == 0     # 同一纬度另一端
    assert bit(m, -175, -87) == 0   # 南极同经度


def test_holes_are_water_such_as_inland_seas():
    m = land_mask.rasterize([poly(box(0, 0, 20, 20), box(5, 5, 15, 15))])
    assert bit(m, 2, 2) == 1
    assert bit(m, 10, 10) == 0


def test_multipolygon_and_ignores_non_polygon_geometry():
    m = land_mask.rasterize([
        {"type": "MultiPolygon", "coordinates": [[box(0, 0, 4, 4)], [box(20, 20, 24, 24)]]},
        {"type": "Point", "coordinates": [100, 50]},
        None,
    ])
    assert bit(m, 2, 2) == 1 and bit(m, 22, 22) == 1
    assert bit(m, 100, 50) == 0


def test_build_from_geojson_file(tmp_path):
    p = tmp_path / "c.geojson"
    p.write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {}, "geometry": poly(box(0, 0, 10, 10))}]}), encoding="utf-8")
    assert bit(land_mask.build_from_geojson(p), 5, 5) == 1


# ── 接口 ──────────────────────────────────────────────────────────────────────

@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    land_mask._cache.clear()
    app = FastAPI()
    app.include_router(weather.router)
    return TestClient(app), tmp_path


def _write_countries(tmp):
    (tmp / "ne_50m_admin_0_countries.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {}, "geometry": poly(box(0, 0, 10, 10))}]}), encoding="utf-8")


def test_endpoint_serves_raw_bits_with_dimensions_and_etag(client):
    c, tmp = client
    _write_countries(tmp)
    r = c.get("/weather/land-mask")
    assert r.status_code == 200
    assert len(r.content) == W * H // 8 and bit(r.content, 5, 5) == 1
    assert r.headers["content-type"].startswith("application/octet-stream")
    assert (r.headers["x-mask-width"], r.headers["x-mask-height"], r.headers["x-mask-cell"]) == (str(W), str(H), "0.25")
    assert "max-age" in r.headers["cache-control"] and r.headers["etag"].startswith('"')


def test_endpoint_304_on_matching_etag(client):
    c, tmp = client
    _write_countries(tmp)
    etag = c.get("/weather/land-mask").headers["etag"]
    r = c.get("/weather/land-mask", headers={"If-None-Match": etag})
    assert r.status_code == 304 and r.content == b""


def test_endpoint_reports_missing_base_data_honestly(client):
    c, _ = client
    r = c.get("/weather/land-mask")
    assert r.status_code == 503
    assert "国家" in r.json()["detail"] or "本地数据" in r.json()["detail"]
