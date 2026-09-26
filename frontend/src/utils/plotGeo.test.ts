import { describe, expect, it } from "vitest";
import { bearingDeg, pathLengthM, polygonAreaM2 } from "./plotGeo";

describe("plotGeo", () => {
  it("方位角：正北/正东/正南", () => {
    expect(bearingDeg([0, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(bearingDeg([0, 0], [1, 0])).toBeCloseTo(90, 5);
    expect(bearingDeg([0, 1], [0, 0])).toBeCloseTo(180, 5);
  });
  it("赤道上 1° 经度约 111.19 km", () => {
    expect(pathLengthM([[0, 0], [1, 0]])).toBeGreaterThan(111000);
    expect(pathLengthM([[0, 0], [1, 0]])).toBeLessThan(111400);
  });
  it("赤道处 1°×1° 方格面积约 12364 km²，顶点顺序不影响符号", () => {
    const sq: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const a = polygonAreaM2(sq) / 1e6;
    expect(a).toBeGreaterThan(12300);
    expect(a).toBeLessThan(12430);
    expect(polygonAreaM2([...sq].reverse())).toBeCloseTo(polygonAreaM2(sq), 0);
  });
});
