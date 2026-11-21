import { describe, expect, it } from "vitest";
import { axisIndex, colorRange, contourLevels, contourSegments, defaultDepartureRange, rampColor, synodicDays } from "./dynamicsMath";

describe("dynamicsMath", () => {
  it("等值线：线性场 v = i 在 1.5 处给出竖直线段", () => {
    const g = [0, 1, 2, 3].map((i) => [i, i, i]);
    const segs = contourSegments(g, 1.5);
    expect(segs).toHaveLength(2);
    for (const [i0, , i1] of segs) { expect(i0).toBeCloseTo(1.5, 9); expect(i1).toBeCloseTo(1.5, 9); }
  });

  it("等值线跳过含 null 的方格", () => {
    expect(contourSegments([[0, null], [2, 2]], 1)).toHaveLength(0);
  });

  it("等值线级别为整值且在数据范围内", () => {
    const g = Array.from({ length: 10 }, (_, i) => Array.from({ length: 10 }, (_, j) => 10 + i * 3 + j * 2));
    const lv = contourLevels(g);
    expect(lv.length).toBeGreaterThan(2);
    expect(lv.every((v) => v > 10 && v <= 35)).toBe(true);        // 上限 = min(中位数 ~29, 3·10+5)
  });

  it("色标两端与范围", () => {
    expect(rampColor(0)).toEqual([255, 236, 120]);
    expect(rampColor(1)).toEqual([28, 32, 78]);
    expect(colorRange([[null, 4], [8, 100]])).toEqual([4, 8]);
    expect(colorRange([[null]])).toBeNull();
  });

  it("轴映射与会合周期、默认范围", () => {
    expect(axisIndex([0, 10, 20], 15)).toBeCloseTo(1.5);
    expect(axisIndex([0, 10, 20], 25)).toBeNull();
    expect(synodicDays(399, 499)).toBeCloseTo(780, -1);
    const [a, b] = defaultDepartureRange(399, 499, 0);
    expect((b - a) / 86_400_000).toBeCloseTo(858, -1);
  });
});
