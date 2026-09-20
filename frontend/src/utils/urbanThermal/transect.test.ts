import { describe, it, expect } from "vitest";
import { sampleTransect, sampleField } from "./transect";
import type { ThermalGrid } from "./types";
import { makeSyntheticInputs } from "./fixtures";

describe("sampleTransect", () => {
  const grid: ThermalGrid = {
    cols: 4, rows: 3, cell_m: 500,
    bbox: [0, 0, 0.3, 0.2],
    center: [0.15, 0.1],
  };

  it("returns n points", () => {
    const samples = sampleTransect(grid, [0, 0], [0.3, 0.2], 10);
    expect(samples.length).toBe(10);
  });

  it("first and last points match endpoints", () => {
    const a: [number, number] = [0.1, 0.05];
    const b: [number, number] = [0.3, 0.2];
    const samples = sampleTransect(grid, a, b, 20);
    expect(samples[0].lng).toBeCloseTo(a[0], 10);
    expect(samples[0].lat).toBeCloseTo(a[1], 10);
    expect(samples[samples.length - 1].lng).toBeCloseTo(b[0], 10);
    expect(samples[samples.length - 1].lat).toBeCloseTo(b[1], 10);
  });

  it("distKm starts at 0 and is monotonically non-decreasing", () => {
    const samples = sampleTransect(grid, [0, 0], [0.3, 0.2], 60);
    expect(samples[0].distKm).toBeCloseTo(0, 10);
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i].distKm).toBeGreaterThanOrEqual(samples[i - 1].distKm);
    }
  });

  it("distance on equator [0,0] to [0.09,0] is ~10.0075 km", () => {
    const gridEq: ThermalGrid = {
      cols: 100, rows: 1, cell_m: 500,
      bbox: [0, 0, 0.09, 0],
      center: [0.045, 0],
    };
    const samples = sampleTransect(gridEq, [0, 0], [0.09, 0], 60);
    expect(samples[samples.length - 1].distKm).toBeCloseTo(10.0075, 2);
  });

  it("n=1 returns 2 points", () => {
    const samples = sampleTransect(grid, [0, 0], [0.3, 0.2], 1);
    expect(samples.length).toBe(2);
  });

  it("cell is valid for points inside bbox, null outside", () => {
    const gridBig: ThermalGrid = {
      cols: 10, rows: 10, cell_m: 500,
      bbox: [0, 0, 1, 1],
      center: [0.5, 0.5],
    };
    const samples = sampleTransect(gridBig, [-0.1, -0.1], [1.5, 1.5], 5);
    let anyCell: number | null = null;
    let nullCell = false;
    for (let i = 0; i < samples.length; i++) {
      const inside = samples[i].lng >= 0 && samples[i].lng <= 1 &&
                     samples[i].lat >= 0 && samples[i].lat <= 1;
      if (inside) {
        expect(samples[i].cell).not.toBe(null);
        anyCell = samples[i].cell;
      } else {
        expect(samples[i].cell).toBe(null);
        nullCell = true;
      }
    }
    expect(anyCell).not.toBe(null);
    expect(nullCell).toBe(true);
  });
});

describe("sampleField", () => {
  it("constant field returns the constant for all bbox-internal samples", () => {
    const grid: ThermalGrid = {
      cols: 4, rows: 3, cell_m: 500,
      bbox: [0, 0, 0.3, 0.2],
      center: [0.15, 0.1],
    };
    const field = new Float32Array(12).fill(42);
    const samples = sampleTransect(grid, [0.05, 0.05], [0.25, 0.15], 5);
    const values = sampleField(grid, field, samples);
    for (const v of values) {
      expect(v).toBeCloseTo(42, 10);
    }
  });

  it("linear field (field = col) at midpoint between col 1 and col 2 gives 1.5", () => {
    const grid: ThermalGrid = {
      cols: 4, rows: 2, cell_m: 500,
      bbox: [0, 0, 0.3, 0.1],
      center: [0.15, 0.05],
    };
    const field = new Float32Array(8).fill(0);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        field[r * 4 + c] = c;
      }
    }
    const midLng = 0 + (2.0 / 4) * 0.3;
    const midLat = 0.1;
    const samples = sampleTransect(grid, [midLng, midLat], [midLng, midLat + 0.0001], 2);
    const values = sampleField(grid, field, samples);
    expect(values[0]).toBeCloseTo(1.5, 5);
  });

  it("linear field along rows (field = row) interpolates to row + 0.5 at row midpoint", () => {
    const cols = 4;
    const rows = 5;
    const grid: ThermalGrid = {
      cols, rows, cell_m: 500,
      bbox: [0, 0, 0.3, 0.4],
      center: [0.15, 0.2],
    };
    const field = new Float32Array(rows * cols).fill(0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        field[r * cols + c] = r;
      }
    }
    const midLng = (0 + 0.3) / 2;
    const midLat = 0.16;
    const samples = sampleTransect(grid, [midLng, midLat], [midLng, midLat + 0.0001], 2);
    const values = sampleField(grid, field, samples);
    expect(values[0]).toBeCloseTo(2.5, 5);
  });

  it("at centroid of col 1, row 2 gives exact field value 2 for row-field", () => {
    const cols = 4;
    const rows = 5;
    const grid: ThermalGrid = {
      cols, rows, cell_m: 500,
      bbox: [0, 0, 0.3, 0.4],
      center: [0.15, 0.2],
    };
    const field = new Float32Array(rows * cols).fill(0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        field[r * cols + c] = r;
      }
    }
    const midLng = 0.1125;
    const midLat = 0.2;
    const samples = sampleTransect(grid, [midLng, midLat], [midLng + 0.0001, midLat], 2);
    const values = sampleField(grid, field, samples);
    expect(values[0]).toBeCloseTo(2, 5);
  });

  it("samples outside bbox get null, edge extension gives edge value", () => {
    const grid: ThermalGrid = {
      cols: 4, rows: 3, cell_m: 500,
      bbox: [0, 0, 0.3, 0.2],
      center: [0.15, 0.1],
    };
    const field = new Float32Array(12).fill(0);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        field[r * 4 + c] = c;
      }
    }

    const outsideSamples = sampleTransect(grid, [-0.01, 0.1], [-0.005, 0.1], 2);
    const outsideValues = sampleField(grid, field, outsideSamples);
    expect(outsideValues[0]).toBe(null);

    const nearEdgeSamples = sampleTransect(grid, [0, 0.1], [0.001, 0.1], 2);
    const nearValues = sampleField(grid, field, nearEdgeSamples);
    expect(nearValues[0]).toBeCloseTo(0, 5);
  });

  it("return array length equals samples length", () => {
    const grid: ThermalGrid = {
      cols: 4, rows: 3, cell_m: 500,
      bbox: [0, 0, 0.3, 0.2],
      center: [0.15, 0.1],
    };
    const samples = sampleTransect(grid, [0.1, 0.1], [0.2, 0.1], 7);
    const values = sampleField(grid, new Float32Array(12), samples);
    expect(values.length).toBe(samples.length);
  });
});

describe("sampleTransect + sampleField integration", () => {
  it("values along diagonal all within [min, max] of impervious", () => {
    const inputs = makeSyntheticInputs(12, 12);
    const grid = inputs.grid;
    const impField = inputs.factors.impervious;

    const a: [number, number] = [grid.bbox[0], grid.bbox[1]];
    const b: [number, number] = [grid.bbox[2], grid.bbox[3]];

    const samples = sampleTransect(grid, a, b, 20);
    const values = sampleField(grid, impField, samples);

    const impMin = Math.min(...impField);
    const impMax = Math.max(...impField);

    expect(samples.length).toBe(20);
    for (let i = 0; i < values.length; i++) {
      if (samples[i].cell !== null) {
        expect(values[i]).not.toBe(null);
        expect(values![i]).toBeGreaterThanOrEqual(impMin);
        expect(values![i]).toBeLessThanOrEqual(impMax);
      }
    }
  });
});
