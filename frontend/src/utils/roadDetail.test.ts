import { describe, expect, it } from "vitest";
import { LANE_WIDTH_M, crosswalkStripes, dashPath, laneLines, offsetPath, type P2 } from "./roadDetail";

const M = 111320;
// 沿正北走的直线，长约 100 m
const north: P2[] = [[0, 0], [0, 100 / M]];

describe("offsetPath", () => {
  it("向左平移 = 沿北向行进时往西（经度减小），平移量约等于给定米数", () => {
    const o = offsetPath(north, 5);
    expect(o[0][0] * M).toBeCloseTo(-5, 1);
    expect(o[1][0] * M).toBeCloseTo(-5, 1);
    expect(o[0][1]).toBeCloseTo(0, 9);
  });
  it("负值向右；0 原样；不改入参", () => {
    expect(offsetPath(north, -3)[0][0] * M).toBeCloseTo(3, 1);
    expect(offsetPath(north, 0)).toEqual(north);
    const copy = JSON.stringify(north); offsetPath(north, 2); expect(JSON.stringify(north)).toBe(copy);
  });
  it("直角弯：顶点处斜接，偏移距离不塌陷", () => {
    const L: P2[] = [[0, 0], [0, 50 / M], [50 / M, 50 / M]];
    const o = offsetPath(L, 2);
    // 拐角内外侧外推约 2/cos45° ≈ 2.83m
    const dx = (o[1][0] - L[1][0]) * M, dy = (o[1][1] - L[1][1]) * M;
    expect(Math.hypot(dx, dy)).toBeGreaterThan(2.5);
    expect(Math.hypot(dx, dy)).toBeLessThan(3.1);
  });
});

describe("dashPath", () => {
  it("100m 线、4m 实/6m 空 → 10 段，每段约 4m", () => {
    const d = dashPath(north, 4, 6);
    expect(d).toHaveLength(10);
    const len = (s: P2[]) => Math.abs(s[s.length - 1][1] - s[0][1]) * M;
    expect(len(d[0])).toBeCloseTo(4, 1);
    expect(len(d[3])).toBeCloseTo(4, 1);
  });
  it("短于一个实段的线保持原样一段；拐点被保留", () => {
    expect(dashPath([[0, 0], [0, 2 / M]], 4, 6)).toHaveLength(1);
    const L: P2[] = [[0, 0], [0, 3 / M], [3 / M, 3 / M]];
    expect(dashPath(L, 5, 5)[0]).toHaveLength(3);
  });
});

describe("laneLines", () => {
  it("双向 4 车道：3 条线，中间是实线中线，两侧虚线，间距 = 车道宽", () => {
    const l = laneLines(north, 4, false);
    expect(l.map((x) => x.kind)).toEqual(["divider", "center", "divider"]);
    expect(Math.abs((l[1].path[0][0] - l[0].path[0][0]) * M)).toBeCloseTo(LANE_WIDTH_M, 1);
    expect(l[1].path[0][0] * M).toBeCloseTo(0, 5);
  });
  it("单行 3 车道：2 条虚线，无中线", () => {
    expect(laneLines(north, 3, true).map((x) => x.kind)).toEqual(["divider", "divider"]);
  });
  it("单车道 / 双向 2 车道", () => {
    expect(laneLines(north, 1, true)).toEqual([]);
    expect(laneLines(north, 1, false)).toEqual([]);
    expect(laneLines(north, 2, false).map((x) => x.kind)).toEqual(["center"]);
  });
});

describe("crosswalkStripes", () => {
  const c = { lon: 0, lat: 0, walk_bearing: 90, length_m: 10, elevation: 0 };
  it("10m 过街 → 约 10 条条纹，沿过街方向（东西）均布，条纹自身沿车流方向（南北）长 3m", () => {
    const s = crosswalkStripes(c);
    expect(s.length).toBeGreaterThanOrEqual(9);
    expect(s.length).toBeLessThanOrEqual(10);
    const st = s[0];
    expect(Math.abs(st[1][1] - st[0][1]) * M).toBeCloseTo(3, 1);
    expect(Math.abs(st[1][0] - st[0][0]) * M).toBeCloseTo(0, 3);
    const xs = s.map((q) => q[0][0] * M);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-5);
    expect(Math.max(...xs)).toBeLessThanOrEqual(5);
  });
});
