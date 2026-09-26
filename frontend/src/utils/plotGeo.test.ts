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

import { insertVertex, midpoints, moveVertex, removeVertex } from "./plotGeo";
describe("顶点编辑", () => {
  const line: [number, number][] = [[0, 0], [2, 0], [2, 2]];
  it("线有 n-1 个中点，面有 n 个（含闭合边）", () => {
    expect(midpoints(line, false)).toEqual([[1, 0], [2, 1]]);
    expect(midpoints(line, true)).toEqual([[1, 0], [2, 1], [1, 1]]);
  });
  it("移动/插入/删除都不改原数组", () => {
    const copy = JSON.stringify(line);
    expect(moveVertex(line, 1, [9, 9])[1]).toEqual([9, 9]);
    expect(insertVertex(line, 1, [1, 0])).toHaveLength(4);
    expect(insertVertex(line, 1, [1, 0])[1]).toEqual([1, 0]);
    expect(removeVertex(line, 1, 2)).toHaveLength(2);
    expect(JSON.stringify(line)).toBe(copy);
  });
  it("删到下限时拒绝（线2点、面3点）", () => {
    expect(removeVertex([[0, 0], [1, 1]], 0, 2)).toHaveLength(2);
    expect(removeVertex(line, 0, 3)).toHaveLength(3);
  });
});
