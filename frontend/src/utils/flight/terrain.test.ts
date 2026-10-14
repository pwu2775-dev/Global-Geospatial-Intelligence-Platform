import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../cesium/terrariumTerrain', () => ({
  defaultTileUrl: () => 'https://example.test/tile', TERRARIUM_URL: 'https://aws.example/{z}/{x}/{y}', tileUrl: () => 'https://aws.example/tile', loadTilePixels: vi.fn(), decodeTerrarium: () => new Float32Array([100, 100, 100, 100]),
  sampleTile: vi.fn(() => 100), mercatorLocate: () => ({ tx: 0, ty: 0, fx: .5, fy: .5 }),
}));
vi.mock('../cesium/geoid', () => ({ GEOID_URL: '/geoid', createGeoid: () => () => 20 }));
import { loadTilePixels, sampleTile } from '../cesium/terrariumTerrain';
import { createFlightTerrain, corridorValid } from './terrain';
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('reuses a bounded tile cache and accounts for displayed exaggeration and datum', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) }));
  vi.mocked(loadTilePixels).mockResolvedValue({ width: 2, height: 2, rgba: new Uint8ClampedArray(16) });
  const terrain = createFlightTerrain(), state = { lon: 0, lat: 0, heading: 0, speed: 65 };
  const c = await terrain.corridor(state, 1.5, 0);
  expect(c.rows[0].visualMsl).toBe(160); // (100 MSL + 20 datum) × 1.5 - 20.
  expect(loadTilePixels).toHaveBeenCalledTimes(1);
  expect(corridorValid(c, state, c.sampled + 60000)).toBe(true);
  expect(corridorValid(c, { ...state, heading: 180 }, c.sampled)).toBe(true);
  expect(corridorValid(c, { ...state, lon: 1 }, c.sampled)).toBe(false);
  terrain.dispose();
});
it('missing terrain is rejected instead of mapped to zero', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) }));
  vi.mocked(loadTilePixels).mockResolvedValue(null);
  const terrain = createFlightTerrain();
  await expect(terrain.corridor({ lon: 0, lat: 0, heading: 0, speed: 65 }, 1, 0)).rejects.toThrow('缺失');
  terrain.dispose();
});
it('retries actual AWS data when primary ocean tiles are missing', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) }));
  vi.mocked(loadTilePixels).mockResolvedValueOnce(null).mockResolvedValue({ width: 2, height: 2, rgba: new Uint8ClampedArray(16) });
  const terrain = createFlightTerrain();
  const c = await terrain.corridor({ lon: 94, lat: 0, heading: 270, speed: 65 }, 1, 0);
  expect(c.rows[0].msl).toBe(100);
  expect(vi.mocked(loadTilePixels).mock.calls[1][0]).toBe('https://aws.example/tile');
  terrain.dispose();
});

it('keeps negative bathymetry from placing an airborne start below mean sea level', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) }));
  vi.mocked(loadTilePixels).mockResolvedValue({ width: 2, height: 2, rgba: new Uint8ClampedArray(16) });
  vi.mocked(sampleTile).mockReturnValue(-5000);
  const terrain = createFlightTerrain();
  const c = await terrain.corridor({ lon: 0, lat: 0, heading: 0, speed: 180 }, 1, 0);
  expect(c.rows[0].visualMsl).toBe(-5000); expect(c.max).toBe(0); terrain.dispose(); vi.mocked(sampleTile).mockReturnValue(100);
});
