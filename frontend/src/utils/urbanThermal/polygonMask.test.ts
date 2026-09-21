import { describe, expect, test } from "vitest";
import {
  pointInRing,
  ringBBox,
  bboxSizeKm,
  validateAreaBBox,
  maskFromRing,
  ringAreaKm2,
} from "./polygonMask";
import type { ThermalGrid } from "./types";

describe("pointInRing", () => {
  const sq = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] as [number, number][];

  test("inside / outside / boundary / vertex", () => {
    expect(pointInRing(0.5, 0.5, sq)).toBe(true);
    expect(pointInRing(1.5, 0.5, sq)).toBe(false);
    expect(pointInRing(-0.1, 0.5, sq)).toBe(false);
    expect(pointInRing(0, 0.5, sq)).toBe(true);
    expect(pointInRing(0, 0, sq)).toBe(true);
  });

  test("closed ring gives same results", () => {
    const closed = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ] as [number, number][];
    expect(pointInRing(0.5, 0.5, closed)).toBe(true);
    expect(pointInRing(1.5, 0.5, closed)).toBe(false);
    expect(pointInRing(-0.1, 0.5, closed)).toBe(false);
    expect(pointInRing(0, 0.5, closed)).toBe(true);
    expect(pointInRing(0, 0, closed)).toBe(true);
  });

  const l = [
    [0, 0],
    [2, 0],
    [2, 1],
    [1, 1],
    [1, 2],
    [0, 2],
  ] as [number, number][];

  test("L-shape concave polygon", () => {
    expect(pointInRing(0.5, 1.5, l)).toBe(true);
    expect(pointInRing(1.5, 1.5, l)).toBe(false);
    expect(pointInRing(1.5, 0.5, l)).toBe(true);
  });

  test("fewer than 3 vertices always false", () => {
    expect(pointInRing(0.5, 0.5, [[0, 0], [1, 1]] as [number, number][])).toBe(false);
  });
});

describe("ringBBox", () => {
  test("basic", () => {
    expect(
      ringBBox([
        [116.3, 39.9],
        [116.5, 39.85],
        [116.4, 39.97],
      ] as [number, number][]),
    ).toEqual([116.3, 39.85, 116.5, 39.97]);
  });
  test("empty ring throws", () => {
    expect(() => ringBBox([] as [number, number][])).toThrow();
  });
});

describe("bboxSizeKm", () => {
  test("[0,0,0.09,0.09]", () => {
    const { widthKm, heightKm } = bboxSizeKm([0, 0, 0.09, 0.09]);
    expect(heightKm).toBeCloseTo(10.0188, 3);
    expect(widthKm).toBeCloseTo(10.0188, 3);
    expect(Math.abs(widthKm - heightKm)).toBeLessThanOrEqual(1e-4);
  });

  test("[0,59.9,1,60.1]", () => {
    const { widthKm, heightKm } = bboxSizeKm([0, 59.9, 1, 60.1]);
    expect(widthKm).toBeCloseTo(55.66, 1);
    expect(heightKm).toBeCloseTo(22.264, 2);
  });
});

describe("validateAreaBBox", () => {
  test("too large", () => {
    expect(validateAreaBBox([0, 0, 0.5, 0.2])).toEqual({
      ok: false,
      reason: "范围过大：最长边 55.7 km，上限 50 km",
    });
  });
  test("too small", () => {
    expect(validateAreaBBox([0, 0, 0.005, 0.2])).toEqual({
      ok: false,
      reason: "范围过小：最短边 0.6 km，下限 1 km",
    });
  });
  test("valid", () => {
    expect(validateAreaBBox([0, 0, 0.2, 0.1])).toEqual({ ok: true });
  });
  test("just inside boundary (width ~48.98 km)", () => {
    expect(validateAreaBBox([0, 0, 0.44, 0.1])).toEqual({ ok: true });
  });
});

describe("maskFromRing", () => {
  const grid: ThermalGrid = {
    cols: 4,
    rows: 4,
    cell_m: 500,
    bbox: [0, 0, 4, 4],
    center: [2, 2],
  };

  test("square ring", () => {
    const ring = [
      [1, 1],
      [3, 1],
      [3, 3],
      [1, 3],
    ] as [number, number][];
    const mask = maskFromRing(grid, ring);
    expect(mask.length).toBe(16);
    expect(mask[5]).toBe(1);
    expect(mask[6]).toBe(1);
    expect(mask[9]).toBe(1);
    expect(mask[10]).toBe(1);
    for (let i = 0; i < 16; i++) {
      if (i === 5 || i === 6 || i === 9 || i === 10) continue;
      expect(mask[i]).toBe(0);
    }
  });

  test("ring null → all ones", () => {
    const mask = maskFromRing(grid, null);
    expect(mask).toEqual(new Uint8Array(16).fill(1));
  });

  test("fewer than 3 vertices → all ones", () => {
    const ring = [
      [0, 0],
      [4, 4],
    ] as [number, number][];
    const mask = maskFromRing(grid, ring);
    expect(mask).toEqual(new Uint8Array(16).fill(1));
  });

  test("L-shape ring", () => {
    const ring = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ] as [number, number][];
    const mask = maskFromRing(grid, ring);
    // 格心 (col+0.5, 4-(row+0.5))；idx = row*4 + col。
    // L 形内的格心：(0.5,1.5) → row 2, col 0 → idx 8；(0.5,0.5) → row 3, col 0 → idx 12；(1.5,0.5) → row 3, col 1 → idx 13。
    const inside = new Set([8, 12, 13]);
    for (let i = 0; i < 16; i++) {
      expect(mask[i]).toBe(inside.has(i) ? 1 : 0);
    }
  });
});

describe("ringAreaKm2", () => {
  test("square 0.09 degree", () => {
    const ring = [
      [0, 0],
      [0.09, 0],
      [0.09, 0.09],
      [0, 0.09],
    ] as [number, number][];
    expect(ringAreaKm2(ring)).toBeCloseTo(100.38, 1);

    // Reverse order should give same result
    const rev = [
      [0, 0.09],
      [0.09, 0.09],
      [0.09, 0],
      [0, 0],
    ] as [number, number][];
    expect(ringAreaKm2(rev)).toBeCloseTo(100.38, 1);
  });
  test("square at 60 deg lat", () => {
    const ring = [
      [0, 59.9],
      [1, 59.9],
      [1, 60.1],
      [0, 60.1],
    ] as [number, number][];
    expect(ringAreaKm2(ring)).toBeCloseTo(1239.2, -1);
  });
  test("fewer than 3 vertices → 0", () => {
    expect(ringAreaKm2([] as [number, number][])).toBe(0);
    expect(ringAreaKm2([[0, 0]] as [number, number][])).toBe(0);
  });
});
