import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import solar_system
from app.services import local_data
from app.services.body_dem import lola_uint16_to_meters, shift_longitude_origin_to_west_180


@pytest.fixture
def terrain_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(local_data, "LOCAL_DATA_DIR", tmp_path)
    return tmp_path / "solar" / "terrain"


def test_lola_unsigned_half_meters_match_the_svs_offset():
    dn = np.array([2037, 20000, 41371], dtype=np.uint16)
    meters = lola_uint16_to_meters(dn)
    assert meters.tolist() == [-8981.5, 0.0, 10685.5]


def test_mola_longitude_moves_the_antimeridian_to_the_west_edge():
    grid = np.arange(8, dtype=np.int16).reshape(2, 4)
    shifted = shift_longitude_origin_to_west_180(grid)
    assert shifted.tolist() == [[2, 3, 0, 1], [6, 7, 4, 5]]


def test_terrain_endpoint_serves_only_known_bodies(terrain_dir):
    terrain_dir.mkdir(parents=True)
    payload = np.array([1.5, -2.0], dtype="<f4").tobytes()
    (terrain_dir / "moon_lola_16ppd.f32").write_bytes(payload)
    (terrain_dir / "moon_lola_16ppd.json").write_text('{"body":"moon","width":2}', encoding="utf-8")
    app = FastAPI()
    app.include_router(solar_system.router)
    client = TestClient(app)
    assert client.get("/solar-system/terrain/phobos").status_code == 404
    assert client.get("/solar-system/terrain/mars").status_code == 404
    grid = client.get("/solar-system/terrain/moon")
    assert grid.status_code == 200 and grid.content == payload
    assert client.get("/solar-system/terrain/moon/meta").json()["body"] == "moon"
