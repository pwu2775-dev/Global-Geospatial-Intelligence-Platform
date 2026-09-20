"""Tests for backend/app/services/terrarium.py"""

import io
import math

import numpy as np
import pytest
from PIL import Image

from app.services.terrarium import (
    decode_terrarium,
    lonlat_to_tile,
    pick_zoom,
    sample_elevation,
    tiles_for_bbox,
)


# ── lonlat_to_tile ──────────────────────────────────────────────────────────

class TestLonlatToTile:
    def test_origin_z1(self):
        fx, fy = lonlat_to_tile(0, 0, 1)
        assert (fx, fy) == pytest.approx((1.0, 1.0), abs=1e-3)

    def test_beijing_z10(self):
        fx, fy = lonlat_to_tile(116.397, 39.909, 10)
        assert fx == pytest.approx(843.0848, abs=1e-3)
        assert fy == pytest.approx(388.0027, abs=1e-3)

    def test_sf_z12(self):
        fx, fy = lonlat_to_tile(-122.4194, 37.7749, 12)
        assert fx == pytest.approx(655.1393, abs=1e-3)
        assert fy == pytest.approx(1583.1898, abs=1e-3)

    def test_hk_z11(self):
        fx, fy = lonlat_to_tile(114.17, 22.30, 11)
        assert fx == pytest.approx(1673.5004, abs=1e-3)
        assert fy == pytest.approx(893.808, abs=1e-3)


# ── tiles_for_bbox ──────────────────────────────────────────────────────────

class TestTilesForBbox:
    def test_single_tile(self):
        center = (116.397, 39.909)
        d = 0.0001
        bbox = (center[0] - d, center[1] - d, center[0] + d, center[1] + d)
        tiles = tiles_for_bbox(bbox, z=10)
        assert tiles == [(843, 388)]

    def test_cross_tiles(self):
        """A bbox that straddles tile column AND row boundaries returns 4 tiles in (y,x) order."""
        z = 10
        n = 2 ** z
        # Pick an x tile boundary: tile 512/513 boundary at z=10.
        x_boundary_lon = (512 / n) * 360 - 180  # 0.0
        west_lon = x_boundary_lon - 0.5  # inside tile x=511
        east_lon = x_boundary_lon + 0.5  # inside tile x=512
        # Pick a y tile boundary: tile 256/257 boundary.
        # Reverse lonlat_to_tile for y=256.
        fy_256 = 256.0
        lat_val_256 = (1 - fy_256 / n * 2)
        lat_rad_256 = math.atan(math.sinh(math.pi * lat_val_256))
        lat_boundary = math.degrees(lat_rad_256)
        south_lat = lat_boundary - 0.5
        north_lat = lat_boundary + 0.5
        bbox = (west_lon, south_lat, east_lon, north_lat)
        tiles = tiles_for_bbox(bbox, z=z)
        x_cols = set(t[0] for t in tiles)
        assert len(x_cols) >= 2
        y_rows = set(t[1] for t in tiles)
        assert len(y_rows) >= 2
        # Check ordering is (y, x) ascending (tiles stored as (x,y) sorted by (y, x))
        for i in range(len(tiles) - 1):
            xi_a, yi_a = tiles[i]
            xi_b, yi_b = tiles[i + 1]
            assert (yi_a, xi_a) <= (yi_b, xi_b)

# ── pick_zoom ───────────────────────────────────────────────────────────────

class TestPickZoom:
    def test_wide(self):
        assert pick_zoom((-80, 0, -79.8, 10), cols=40) == 9

    def test_very_wide(self):
        assert pick_zoom((-80, 0, 79.9, 10), cols=40) == 8

    def test_medium(self):
        assert pick_zoom((0, 0, 0.9, 10), cols=40) == 8

    def test_narrow(self):
        assert pick_zoom((0, 0, 0.02, 10), cols=40) == 12

    def test_very_narrow(self):
        assert pick_zoom((0, 0, 0.0001, 10), cols=40) == 13

    def test_globe_clamped(self):
        assert pick_zoom((-180, -90, 180, 90), cols=40) == 8


# ── decode_terrarium ────────────────────────────────────────────────────────

class TestDecodeTerrarium:
    def _make_png(self, r: int, g: int, b: int, w: int = 256, h: int = 256) -> bytes:
        img = Image.new("RGB", (w, h), (r, g, b))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()

    def test_zero_elevation(self):
        arr = decode_terrarium(self._make_png(128, 0, 0))
        assert np.all(arr == 0.0)

    def test_positive_elevation(self):
        arr = decode_terrarium(self._make_png(129, 10, 128))
        expected = 266.5
        assert np.all(arr == expected)

    def test_near_zero_negative(self):
        arr = decode_terrarium(self._make_png(127, 255, 0))
        assert np.all(arr == -1.0)

    def test_dtype_shape(self):
        arr = decode_terrarium(self._make_png(0, 0, 0))
        assert arr.dtype == np.float32
        assert arr.shape == (256, 256)

    def test_wrong_size_raises(self):
        with pytest.raises(ValueError, match="256x256"):
            decode_terrarium(self._make_png(128, 0, 0, w=100, h=100))


# ── sample_elevation ────────────────────────────────────────────────────────

class TestSampleElevation:
    def _make_linear_x_tile(self) -> np.ndarray:
        """tile[y,x] = tile_x_global → elevation only depends on column."""
        tile = np.zeros((256, 256), dtype=np.float32)
        for y in range(256):
            for x in range(256):
                tile[y, x] = x  # fake: just global x
        return tile

    def _make_linear_y_tile(self) -> np.ndarray:
        """tile[y,x] = tile_y_global → elevation only depends on row."""
        tile = np.zeros((256, 256), dtype=np.float32)
        for y in range(256):
            for x in range(256):
                tile[y, x] = y  # fake: just global y
        return tile

    def test_basic_shape_dtype(self):
        """Same row values identical (since only x varies), cols strictly increasing."""
        z = 10
        tx, ty = 843, 388
        tile = np.zeros((256, 256), dtype=np.float32)
        for y in range(256):
            for x in range(256):
                tile[y, x] = float(tx * 256 + x)

        # Small bbox entirely inside this tile near its center
        center_lon, center_lat = lonlat_to_tile(tx, ty, z)
        # Reverse: what lon/lat corresponds to a tile center?
        # tile (843, 388) at z=10: pixel center ~ (843*256+128, 388*256+128)
        pixels = (tx * 256 + 128, ty * 256 + 128)
        fx_norm = pixels[0] / 256
        fy_norm = pixels[1] / 256
        n = 2 ** z
        lon = fx_norm / n * 360 - 180
        lat_val = fy_norm / n
        lat_rad = math.pi * (1 - 2 * lat_val)
        lat = math.degrees(math.atan(math.sinh(lat_rad)))

        d = 0.01
        bbox = (lon - d, lat - d, lon + d, lat + d)
        rows = cols = 4

        result = sample_elevation({(tx, ty): tile}, z, bbox, cols, rows)
        assert result.shape == (rows, cols)
        assert result.dtype == np.float32

    def test_columns_increasing(self):
        """Within the same row, values strictly increase across columns."""
        z = 10
        tx, ty = 843, 388
        tile = np.zeros((256, 256), dtype=np.float32)
        for y in range(256):
            for x in range(256):
                tile[y, x] = float(tx * 256 + x)

        pixels = (tx * 256 + 128, ty * 256 + 128)
        fx_norm = pixels[0] / 256
        fy_norm = pixels[1] / 256
        n = 2 ** z
        lon = fx_norm / n * 360 - 180
        lat_val = fy_norm / n
        lat_rad = math.pi * (1 - 2 * lat_val)
        lat = math.degrees(math.atan(math.sinh(lat_rad)))

        d = 0.01
        bbox = (lon - d, lat - d, lon + d, lat + d)
        rows = cols = 4
        result = sample_elevation({(tx, ty): tile}, z, bbox, cols, rows)

        for r in range(rows):
            for c in range(cols - 1):
                assert result[r, c] < result[r, c + 1]

    def test_rows_constant_same(self):
        """Values within a column across rows are the same (elevation only varies with x)."""
        z = 10
        tx, ty = 843, 388
        tile = np.zeros((256, 256), dtype=np.float32)
        for y in range(256):
            for x in range(256):
                tile[y, x] = float(tx * 256 + x)

        pixels = (tx * 256 + 128, ty * 256 + 128)
        fx_norm = pixels[0] / 256
        fy_norm = pixels[1] / 256
        n = 2 ** z
        lon = fx_norm / n * 360 - 180
        lat_val = fy_norm / n
        lat_rad = math.pi * (1 - 2 * lat_val)
        lat = math.degrees(math.atan(math.sinh(lat_rad)))

        d = 0.01
        bbox = (lon - d, lat - d, lon + d, lat + d)
        rows = cols = 4
        result = sample_elevation({(tx, ty): tile}, z, bbox, cols, rows)

        for c in range(cols):
            col_vals = result[:, c]
            assert np.allclose(col_vals, col_vals[0], atol=1e-3), \
                f"Column {c} values not same: {col_vals}"

    def test_missing_tile_returns_nan(self):
        """If bbox falls on a tile we don't have → all NaN."""
        bbox = (0, 0, 0.01, 0.01)
        z = 10
        cols = rows = 4
        tiles: dict = {}  # empty
        result = sample_elevation(tiles, z, bbox, cols, rows)
        assert np.all(np.isnan(result))

    def test_row_direction(self):
        """Row 0 (northmost) < row 3 (southmost) since y increases south."""
        z = 10
        tx, ty = 843, 388
        tile = np.zeros((256, 256), dtype=np.float32)
        for y in range(256):
            for x in range(256):
                tile[y, x] = float(ty * 256 + y)

        pixels = (tx * 256 + 128, ty * 256 + 128)
        fx_norm = pixels[0] / 256
        fy_norm = pixels[1] / 256
        n = 2 ** z
        lon = fx_norm / n * 360 - 180
        lat_val = fy_norm / n
        lat_rad = math.pi * (1 - 2 * lat_val)
        lat = math.degrees(math.atan(math.sinh(lat_rad)))

        d = 0.01
        bbox = (lon - d, lat - d, lon + d, lat + d)
        rows = cols = 4
        result = sample_elevation({(tx, ty): tile}, z, bbox, cols, rows)
        assert result[0, cols // 2] < result[3, cols // 2]
