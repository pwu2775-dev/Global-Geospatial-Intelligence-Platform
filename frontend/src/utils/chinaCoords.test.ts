import { describe, it, expect } from "vitest";
import { wgs84ToGcj02, gcj02ToBd09, wgs84ToBd09 } from "./chinaCoords";

// 天安门附近，境内坐标——用于验证纠偏确实产生了合理量级的偏移
const BEIJING: [number, number] = [116.397428, 39.90923];
// 纽约，境外坐标——用于验证 outOfChina 透传逻辑
const NEW_YORK: [number, number] = [-74.006, 40.7128];

function distanceDeg(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

describe("wgs84ToGcj02", () => {
  it("leaves out-of-China coordinates unchanged", () => {
    const [lon, lat] = wgs84ToGcj02(NEW_YORK[0], NEW_YORK[1]);
    expect(lon).toBeCloseTo(NEW_YORK[0], 10);
    expect(lat).toBeCloseTo(NEW_YORK[1], 10);
  });

  it("shifts an in-China coordinate by a plausible GCJ-02 offset (roughly 0.001-0.01 degrees)", () => {
    const shifted = wgs84ToGcj02(BEIJING[0], BEIJING[1]);
    const d = distanceDeg(BEIJING, shifted);
    expect(d).toBeGreaterThan(0.001);
    expect(d).toBeLessThan(0.01);
  });
});

describe("gcj02ToBd09", () => {
  it("shifts a GCJ-02 coordinate by a small additional BD-09 offset", () => {
    const gcj = wgs84ToGcj02(BEIJING[0], BEIJING[1]);
    const bd = gcj02ToBd09(gcj[0], gcj[1]);
    const d = distanceDeg(gcj, bd);
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThan(0.01);
  });
});

describe("wgs84ToBd09", () => {
  it("composes both offsets and differs from the raw GCJ-02 result", () => {
    const gcj = wgs84ToGcj02(BEIJING[0], BEIJING[1]);
    const bd = wgs84ToBd09(BEIJING[0], BEIJING[1]);
    expect(bd).not.toEqual(gcj);
    const d = distanceDeg(BEIJING, bd);
    expect(d).toBeGreaterThan(0.001);
    expect(d).toBeLessThan(0.02);
  });

  it("leaves out-of-China coordinates unchanged end to end", () => {
    const [lon, lat] = wgs84ToBd09(NEW_YORK[0], NEW_YORK[1]);
    expect(lon).toBeCloseTo(NEW_YORK[0], 4);
    expect(lat).toBeCloseTo(NEW_YORK[1], 4);
  });
});
