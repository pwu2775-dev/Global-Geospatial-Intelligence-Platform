import { describe, expect, it } from "vitest";
import { ageBucket, countInBounds, fmtAge, qualityLabel, toFeatures, type Strike } from "./lightning";

describe("lightning utils", () => {
  it("分档边界：59s→0，60s→1，3600s→5", () => {
    expect(ageBucket(0)).toBe(0);
    expect(ageBucket(59.9)).toBe(0);
    expect(ageBucket(60)).toBe(1);
    expect(ageBucket(899)).toBe(2);
    expect(ageBucket(3600)).toBe(5);
    expect(ageBucket(99999)).toBe(5);
  });

  it("视野计数含跨日界线与 since 过滤", () => {
    const s: Strike[] = [[1000, 10, 179.5, 5], [2000, 10, -179.5, 5], [3000, 10, 0, 5], [4000, 50, 179.9, 5]];
    expect(countInBounds(s, { west: 170, south: 0, east: -170, north: 20 })).toBe(2);
    expect(countInBounds(s, { west: -10, south: 0, east: 10, north: 20 })).toBe(1);
    expect(countInBounds(s, { west: 170, south: 0, east: -170, north: 20 }, 1500)).toBe(1);
  });

  it("toFeatures 按年龄半开区间切分，且 fresh 标记", () => {
    const now = 1_000_000;
    const s: Strike[] = [[now - 10_000, 1, 2, 7], [now - 100_000, 3, 4, 7], [now - 2000, 5, 6, 7]];
    const recent = toFeatures(s, now, 0, 90, now - 5000);
    expect(recent.map((f) => f.properties!.t)).toEqual([now - 10_000, now - 2000]);
    expect(recent.map((f) => f.properties!.f)).toEqual([0, 1]);
    const aged = toFeatures(s, now, 90, Infinity);
    expect(aged).toHaveLength(1);
    expect(aged[0].geometry.coordinates).toEqual([4, 3]);
    expect(aged[0].properties!.b).toBe(1);
  });

  it("文案", () => {
    expect(fmtAge(30)).toBe("30 秒前");
    expect(fmtAge(600)).toBe("10 分钟前");
    expect(fmtAge(null)).toBe("—");
    expect(qualityLabel(8, 3000)).toContain("0.9 km");
    expect(qualityLabel(null, null)).toBe("—");
  });
});
