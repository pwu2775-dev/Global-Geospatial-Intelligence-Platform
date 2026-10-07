import { describe, it, expect } from "vitest";
import { gradeFor, lightDirection, LOOK_NEAR_M, LOOK_FAR_M } from "./look";

describe("gradeFor：随相机高度渐进调色", () => {
  it("近处完全是原图色", () => {
    expect(gradeFor(LOOK_NEAR_M)).toEqual({ hue: -0, saturation: 1, brightness: 1 });
    expect(gradeFor(100)).toMatchObject({ saturation: 1, brightness: 1 });
  });
  it("远处色相推向蓝紫、饱和度降低、略提亮", () => {
    const g = gradeFor(LOOK_FAR_M * 3);
    expect(g.hue).toBeCloseTo(-0.4, 9);
    expect(g.saturation).toBeCloseTo(0.75, 9);
    expect(g.brightness).toBeCloseTo(1.1, 9);
  });
  it("中间高度介于两者之间且单调", () => {
    const a = gradeFor(5e6).saturation, b = gradeFor(9e6).saturation;
    expect(a).toBeLessThan(1); expect(b).toBeLessThan(a);
  });
  it("非法高度按近处处理", () => {
    expect(gradeFor(NaN).saturation).toBe(1);
  });
});

describe("lightDirection：左上方打光", () => {
  const f: [number, number, number] = [0, 0, -1], r: [number, number, number] = [1, 0, 0], u: [number, number, number] = [0, 1, 0];
  it("是单位向量", () => {
    expect(Math.hypot(...lightDirection(f, r, u))).toBeCloseTo(1, 9);
  });
  it("视野中心法线（朝向相机 = -forward）受光，右侧边缘法线（= right）背光，左侧受光", () => {
    const L = lightDirection(f, r, u);
    const lit = (n: [number, number, number]) => -(L[0] * n[0] + L[1] * n[1] + L[2] * n[2]);   // 朝光源的程度
    expect(lit([0, 0, 1])).toBeGreaterThan(0.3);
    expect(lit([1, 0, 0])).toBeLessThan(0);
    expect(lit([-1, 0, 0])).toBeGreaterThan(0);
  });
});
