import { describe, expect, it } from "vitest";
import { GM, ROUTH_MU, collinearPoints, jacobi, lagrangePoints, massRatio, placePoints, systemStats } from "./lagrangeMath";

const AU = 149_597_870.7;

describe("拉格朗日点", () => {
  it("日–地（地月合计质量）L1/L2 距地月质心约 150 万 km", () => {
    const s = systemStats(GM.sun, GM.earthMoon, AU);
    expect(s.l1 / 1e6).toBeCloseTo(1.498, 2);
    expect(s.l2 / 1e6).toBeCloseTo(1.508, 2);
    expect(s.hill / 1e6).toBeCloseTo(1.503, 2);
  });
  it("地–月 L1 约 5.8 万 km、L2 约 6.45 万 km（距月）", () => {
    const s = systemStats(GM.earth, GM.moon, 384_400);
    expect(s.l1 / 1000).toBeCloseTo(58.0, 0);
    expect(s.l2 / 1000).toBeCloseTo(64.5, 0);
    expect(s.stable45).toBe(true);
  });
  it("日–木 μ 与希尔半径", () => {
    const mu = massRatio(GM.sun, GM.jupiter);
    expect(mu).toBeCloseTo(9.537e-4, 6);
    expect(systemStats(GM.sun, GM.jupiter, 5.2 * AU).hill / AU).toBeCloseTo(0.355, 2);
  });
  it("共线点满足平衡方程，L3 在主天体另一侧", () => {
    const mu = 0.01215;
    const [x1, x2, x3] = collinearPoints(mu);
    expect(x1).toBeGreaterThan(-mu); expect(x1).toBeLessThan(1 - mu);
    expect(x2).toBeGreaterThan(1 - mu); expect(x3).toBeLessThan(-mu);
    const h = 1e-6;
    for (const [x, y] of lagrangePoints(mu)) {
      expect((jacobi(mu, x + h, y) - jacobi(mu, x - h, y)) / (2 * h)).toBeCloseTo(0, 4);
      expect((jacobi(mu, x, y + h) - jacobi(mu, x, y - h)) / (2 * h)).toBeCloseTo(0, 4);
    }
  });
  it("雅可比常数 C1 > C2 > C3 > C4 = C5 = 3 − μ(1−μ)", () => {
    const mu = 0.01215, c = lagrangePoints(mu).map(([x, y]) => jacobi(mu, x, y));
    expect(c[0]).toBeGreaterThan(c[1]); expect(c[1]).toBeGreaterThan(c[2]); expect(c[2]).toBeGreaterThan(c[3]);
    expect(c[3]).toBeCloseTo(3 - mu * (1 - mu), 10); expect(c[4]).toBeCloseTo(c[3], 10);
  });
  it("Routh 临界值", () => { expect(ROUTH_MU).toBeCloseTo(0.03852, 5); });
  it("惯性系放置：L4 领先 60°，到两天体等距", () => {
    const p = placePoints([0, 0, 0], [1, 0, 0], 0.001, [0, 0, 1]);
    expect(p[3][1]).toBeGreaterThan(0);        // 顺行（+z 法向）领先方向为 +y
    expect(Math.hypot(...p[3])).toBeCloseTo(1, 10);
    expect(Math.hypot(p[3][0] - 1, p[3][1], p[3][2])).toBeCloseTo(1, 10);
  });
});
