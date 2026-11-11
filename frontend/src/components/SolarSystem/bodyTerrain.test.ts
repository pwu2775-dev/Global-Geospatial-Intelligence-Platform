import { describe, expect, it } from "vitest";
import { Ellipsoid, GeographicTilingScheme } from "cesium";
import { BODY_TERRAIN_MAX_LEVEL, createBodyTerrainProvider, heightsForBodyTile, sampleElevation, type ElevationGrid } from "./bodyTerrain";

function grid(): ElevationGrid {
  const meters = new Float32Array(4 * 2);
  meters[0] = 100;
  meters[3] = 40;
  return {
    body: "moon", width: 4, height: 2, samplesPerDegree: 4 / 360,
    westEdgeDeg: -180, northEdgeDeg: 90, meters,
    minM: 0, maxM: 100, sourceName: "test", verticalDatum: "test",
  };
}

describe("sampleElevation", () => {
  it("reads the cell center and wraps the antimeridian", () => {
    const g = grid();
    expect(sampleElevation(g, -135, 45)).toBeCloseTo(100, 5);
    expect(sampleElevation(g, 180, 45)).toBeCloseTo(70, 5);
    expect(sampleElevation(g, -180, 45)).toBeCloseTo(70, 5);
  });

  it("clamps the poles to the outer rows", () => {
    const g = grid();
    expect(sampleElevation(g, -135, 90)).toBeCloseTo(100, 5);
    expect(sampleElevation(g, -135, -90)).toBe(0);
  });
});

describe("heightsForBodyTile", () => {
  it("shares the same height on the meridian between the two level-zero tiles", () => {
    const g = grid();
    const west = heightsForBodyTile(g, 0, 0, 0, 3);
    const east = heightsForBodyTile(g, 1, 0, 0, 3);
    expect(west[2]).toBeCloseTo(east[0], 5);
    expect(west[8]).toBeCloseTo(east[6], 5);
  });
});

describe("createBodyTerrainProvider", () => {
  it("stops requesting tiles past the 16 samples-per-degree grid", () => {
    const provider = createBodyTerrainProvider(grid(), Ellipsoid.MOON);
    const scheme = new GeographicTilingScheme({ ellipsoid: Ellipsoid.MOON, numberOfLevelZeroTilesX: 2, numberOfLevelZeroTilesY: 1 });
    expect(provider.tilingScheme.ellipsoid).toBe(Ellipsoid.MOON);
    expect(scheme.getNumberOfXTilesAtLevel(0)).toBe(2);
    expect(provider.getTileDataAvailable(0, 0, BODY_TERRAIN_MAX_LEVEL)).toBe(true);
    expect(provider.getTileDataAvailable(0, 0, BODY_TERRAIN_MAX_LEVEL + 1)).toBe(false);
  });
});
