import { describe, expect, it } from "vitest";
import { solarLabelOffset, solarLabelVisible } from "./solarLabels";

describe("太阳系标签", () => {
  it("名字沿太阳到天体的方向贴在天体旁边", () => {
    const earth = solarLabelOffset(399, 180, 0);
    expect(earth.x).toBeCloseTo(16);
    expect(Math.abs(earth.y)).toBeLessThan(1e-9);
    const jupiter = solarLabelOffset(599, 0, 180);
    expect(Math.hypot(jupiter.x, jupiter.y)).toBeCloseTo(16);
    const moon = solarLabelOffset(301, 180, 0);
    expect(Math.abs(moon.y)).toBeGreaterThanOrEqual(20);
  });

  it("挤进太阳光晕的行星隐藏名字，不再在光晕外排成一列", () => {
    const sun = { x: 400, y: 300 };
    expect(solarLabelVisible(199, { x: 410, y: 305 }, sun)).toBe(false);
    expect(solarLabelVisible(599, { x: 520, y: 300 }, sun)).toBe(true);
    // 选中目标始终显示
    expect(solarLabelVisible(399, { x: 402, y: 300 }, sun, undefined, true)).toBe(true);
  });

  it("月球贴着地球时隐藏，拉开后显示；航天器不受太阳距离限制", () => {
    const sun = { x: 0, y: 0 };
    expect(solarLabelVisible(301, { x: 205, y: 4 }, sun, { x: 200, y: 0 })).toBe(false);
    expect(solarLabelVisible(301, { x: 260, y: 0 }, sun, { x: 200, y: 0 })).toBe(true);
    expect(solarLabelVisible(-96, { x: 4, y: 0 }, sun)).toBe(true);
    expect(solarLabelVisible(399, undefined, sun)).toBe(false);
  });
});
