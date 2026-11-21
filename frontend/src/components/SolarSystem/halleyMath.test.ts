import { describe, expect, it } from "vitest";
import { meteorDates, tailVector } from "./halleyMath";
import { elementPositionAu, type OrbitElements } from "./solarKepler";

/** JPL SBDB 1P/Halley（与目录接口一致）。 */
const HALLEY: OrbitElements = { frame: "ECLIPJ2000", center: 10, epoch_jd: 2439875.5, e: 0.9679359956953211, q_au: 0.5748638313743413,
  i: 162.1905300439129, om: 59.09894720612437, w: 112.2414314637764, tp_jd: 2446469.9736161465 };

describe("哈雷彗星", () => {
  it("近日点 0.575 AU，远日点约 35 AU", () => {
    const p = elementPositionAu(HALLEY, 2446469.9736161465)!;
    expect(Math.hypot(...p)).toBeCloseTo(0.575, 3);
    const half = 27728.046 / 2;
    expect(Math.hypot(...elementPositionAu(HALLEY, 2446469.97 + half)!)).toBeCloseTo(35.1, 0);
  });
  it("地球离轨道最近的两天：5 月初（宝瓶座 η）与 10 月下旬（猎户座）", () => {
    const [a, b] = meteorDates(HALLEY, 2026);
    const da = new Date(a.ms), db = new Date(b.ms);
    expect(da.getUTCMonth()).toBe(4); expect(da.getUTCDate()).toBeGreaterThanOrEqual(1); expect(da.getUTCDate()).toBeLessThanOrEqual(10);
    expect(db.getUTCMonth()).toBe(9); expect(db.getUTCDate()).toBeGreaterThanOrEqual(15);
    expect(Math.min(a.au, b.au)).toBeLessThan(0.1);
  });
  it("彗尾背向太阳，远处无尾", () => {
    const t = tailVector([1, 0, 0])!;
    expect(t[0]).toBeGreaterThan(0);
    expect(tailVector([10, 0, 0])).toBeNull();
  });
});
