import { describe, it, expect } from "vitest";
import {
  pressureToY, yToPressure, unskewedX, skewedX, unskewTemp,
  interpolateAtY, windBarbGeometry, kmhToKt,
} from "./skewT";

const geom = { plotWidth: 400, plotHeight: 500, tMin: -40, tMax: 40, pTop: 100, pBottom: 1050, skewPxPerPxY: 1 };

describe("pressureToY / yToPressure", () => {
  it("maps pBottom to plotHeight and pTop to 0", () => {
    expect(pressureToY(geom.pBottom, geom)).toBeCloseTo(geom.plotHeight, 5);
    expect(pressureToY(geom.pTop, geom)).toBeCloseTo(0, 5);
  });

  it("is monotonically decreasing y as pressure decreases", () => {
    const y1000 = pressureToY(1000, geom);
    const y500 = pressureToY(500, geom);
    const y200 = pressureToY(200, geom);
    expect(y1000).toBeGreaterThan(y500);
    expect(y500).toBeGreaterThan(y200);
  });

  it("yToPressure inverts pressureToY", () => {
    for (const p of [1013, 850, 500, 250, 100]) {
      const y = pressureToY(p, geom);
      expect(yToPressure(y, geom)).toBeCloseTo(p, 3);
    }
  });
});

describe("unskewedX / skewedX / unskewTemp", () => {
  it("maps tMin to x=0 and tMax to x=plotWidth", () => {
    expect(unskewedX(geom.tMin, geom)).toBeCloseTo(0, 5);
    expect(unskewedX(geom.tMax, geom)).toBeCloseTo(geom.plotWidth, 5);
  });

  it("at the bottom of the plot (y=plotHeight), skewedX equals unskewedX (no offset)", () => {
    const t = 10;
    expect(skewedX(t, geom.plotHeight, geom)).toBeCloseTo(unskewedX(t, geom), 5);
  });

  it("higher up (smaller y) shifts the isotherm to the right by skewPxPerPxY per px", () => {
    const t = 10;
    const xBottom = skewedX(t, geom.plotHeight, geom);
    const xMid = skewedX(t, geom.plotHeight / 2, geom);
    expect(xMid - xBottom).toBeCloseTo(geom.plotHeight / 2, 5);
  });

  it("unskewTemp inverts skewedX for any y", () => {
    for (const t of [-30, -10, 0, 15, 35]) {
      for (const y of [0, 100, 250, 500]) {
        const x = skewedX(t, y, geom);
        expect(unskewTemp(x, y, geom)).toBeCloseTo(t, 5);
      }
    }
  });
});

describe("interpolateAtY", () => {
  // 约定：levelsAsc/ys 按像素 y 升序传入——y 越小越靠图顶（高空/低气压），
  // 越大越靠图底（地面/高气压），与 pressureToY 的映射方向一致。
  const levels = [
    { pressure_hpa: 500, height_m: 5500, temp_c: -5, dewpoint_c: -15, wind_speed_kmh: 40, wind_dir_deg: 270 },
    { pressure_hpa: 850, height_m: 1500, temp_c: 18, dewpoint_c: 15, wind_speed_kmh: 20, wind_dir_deg: 10 },
    { pressure_hpa: 1000, height_m: 100, temp_c: 30, dewpoint_c: 25, wind_speed_kmh: 10, wind_dir_deg: 350 },
  ];
  const ys = [50, 300, 500];

  it("returns exact level values when y matches a level exactly", () => {
    const r = interpolateAtY(levels, ys, 300);
    expect(r?.temp_c).toBe(18);
    expect(r?.height_m).toBe(1500);
  });

  it("linearly interpolates between two bracketing levels", () => {
    const r = interpolateAtY(levels, ys, 400); // 介于 y=300(温18) 和 y=500(温30) 之间
    expect(r?.temp_c).toBeCloseTo(24, 5); // t=0.5 -> (18+30)/2
    expect(r?.height_m).toBeCloseTo(800, 5);
  });

  it("wind direction interpolation takes the shortest angular path across 0/360", () => {
    // 10° -> 350°：跨 0 点最短路径是 -20°，不是直接线性插成 180°
    const r = interpolateAtY(levels, ys, 400);
    expect(r?.wind_dir_deg).toBeCloseTo(0, 1); // (10+350)/2 走最短路径应为 0(=360)
  });

  it("clamps to the nearest level outside the data range (no extrapolation)", () => {
    const rTop = interpolateAtY(levels, ys, 0);
    expect(rTop?.temp_c).toBe(-5);
    const rBottom = interpolateAtY(levels, ys, 999);
    expect(rBottom?.temp_c).toBe(30);
  });

  it("returns null for mismatched array lengths or empty input", () => {
    expect(interpolateAtY([], [], 100)).toBeNull();
    expect(interpolateAtY(levels, [1, 2], 100)).toBeNull();
  });
});

describe("windBarbGeometry", () => {
  it("returns calm (no staff) for null or near-zero speed", () => {
    expect(windBarbGeometry(null)).toBeNull();
    expect(windBarbGeometry(3)?.calm).toBe(true); // ~1.6kt rounds to 0
  });

  it("10 kt (~18.5 km/h) produces exactly one full tick and no pennants", () => {
    const g = windBarbGeometry(18.52); // 10 kt
    expect(g?.calm).toBe(false);
    expect(g?.pennants.length).toBe(0);
    expect(g?.ticks.length).toBe(1);
  });

  it("55 kt (~101.9 km/h) produces one pennant + one full tick", () => {
    const g = windBarbGeometry(101.86); // 55 kt
    expect(g?.pennants.length).toBe(1);
    expect(g?.ticks.length).toBe(1);
  });

  it("staff always points due north in local coordinates (rotation applied by caller)", () => {
    const g = windBarbGeometry(37);
    expect(g?.staff).toEqual({ x1: 0, y1: 0, x2: 0, y2: expect.any(Number) });
    expect(g!.staff!.y2).toBeLessThan(0);
  });
});

describe("kmhToKt", () => {
  it("converts km/h to knots", () => {
    expect(kmhToKt(18.52)).toBe(10);
    expect(kmhToKt(null)).toBeNull();
  });
});
