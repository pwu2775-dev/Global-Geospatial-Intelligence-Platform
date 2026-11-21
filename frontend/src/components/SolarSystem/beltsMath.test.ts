import { describe, expect, it } from "vitest";
import { KIRKWOOD, NEPTUNE_RES, asteroidClass, histogram, lightTime, oortPoints, propagate } from "./beltsMath";

describe("小天体带", () => {
  it("柯克伍德空隙与海王星共振位置", () => {
    const k = Object.fromEntries(KIRKWOOD.map((r) => [r.label, r.a]));
    expect(k["3:1"]).toBeCloseTo(2.50, 2);
    expect(k["5:2"]).toBeCloseTo(2.82, 2);
    expect(k["2:1"]).toBeCloseTo(3.28, 2);
    expect(k["3:2"]).toBeCloseTo(3.97, 2);
    const n = Object.fromEntries(NEPTUNE_RES.map((r) => [r.label, r.a]));
    expect(n["3:2"]).toBeCloseTo(39.4, 1);
    expect(n["2:1"]).toBeCloseTo(47.7, 1);
  });
  it("圆轨道传播：半径守恒，零倾角落在黄道面", () => {
    const rows = new Float32Array([2.5, 0, 0, 0, 0, 0, 2451545, 2.5, 0, 0, 0, 0, 90, 2451545]);
    const out = new Float64Array(6);
    propagate(rows, 7, 2451545 + 100, out);
    expect(Math.hypot(out[0], out[1], out[2])).toBeCloseTo(2.5, 5);
    // 黄道面法向（ICRF）为 (0, −sinε, cosε)
    const eps = 23.4392911 * Math.PI / 180;
    expect(out[1] * -Math.sin(eps) + out[2] * Math.cos(eps)).toBeCloseTo(0, 6);
    // 周期 = 2.5^1.5 年：传播一个周期回到原处
    const P = 365.2568983 * Math.pow(2.5, 1.5);
    const back = new Float64Array(6);
    propagate(rows, 7, 2451545 + P, back);
    expect(back[0]).toBeCloseTo(2.5, 2);
  });
  it("分类", () => {
    expect(asteroidClass(1.46, 0.22)).toBe(0);   // 爱神星：近地
    expect(asteroidClass(2.77, 0.08)).toBe(3);   // 谷神星：中区
    expect(asteroidClass(5.2, 0.1)).toBe(6);
  });
  it("奥尔特云示意点半径在推断范围内", () => {
    const { xyz, inner } = oortPoints(200, 300);
    for (let k = 0; k < 500; k++) {
      const r = Math.hypot(xyz[3 * k], xyz[3 * k + 1], xyz[3 * k + 2]);
      if (inner[k]) { expect(r).toBeGreaterThanOrEqual(2000); expect(r).toBeLessThanOrEqual(20000); }
      else { expect(r).toBeGreaterThanOrEqual(20000); expect(r).toBeLessThanOrEqual(100000); }
    }
  });
  it("光行时与直方图", () => {
    expect(lightTime(1)).toBe("8.3 光分");
    expect(lightTime(268770)).toBe("4.25 光年");
    expect(histogram([0.1, 0.2, 0.9, 2], 0, 1, 2)).toEqual([2, 1]);
  });
});

import { splatDensity } from "./beltsMath";
describe("密度撒点", () => {
  it("集中处最亮、远处为零，范围 [0,1]", () => {
    const xyz = new Float64Array(300);
    for (let k = 0; k < 100; k++) { xyz[3 * k] = 2 + (k % 3) * 0.01; }
    const g = splatDensity(xyz, 5, 64, 1);
    const at = (x: number, y: number) => g[Math.floor((y + 5) * 6.4) * 64 + Math.floor((x + 5) * 6.4)];
    expect(at(2, 0)).toBeGreaterThan(0.5);
    expect(at(-3, -3)).toBe(0);
    expect(Math.max(...g)).toBeLessThanOrEqual(1);
  });
});

import { KeplerBatch } from "./beltsMath";
describe("批量开普勒传播器", () => {
  it("与逐个传播一致（含连续推进的热启动与大跳）", () => {
    const rows = new Float32Array([2.77, 0.079, 10.6, 80.3, 73.6, 145.0, 2461000.5, 3.4,
      5.2, 0.15, 25.0, 300.0, 10.0, 350.0, 2461000.5, 9.0,
      43.0, 0.25, 17.0, 110.0, 113.0, 40.0, 2461000.5, 0.1]);
    const kb = new KeplerBatch(rows, 8);
    const a = new Float64Array(9), b = new Float64Array(9);
    for (const jd of [2461000.5, 2461001.5, 2461002.7, 2461400, 2470000, 2440000]) {
      kb.propagate(jd, a); propagate(rows, 8, jd, b);
      for (let k = 0; k < 9; k++) expect(a[k]).toBeCloseTo(b[k], 8);
    }
  });
});
