import { describe, expect, it } from "vitest";
import { angleToEclipticDeg, axisInfo, axisNorthLabel } from "./solarAxis";

describe("自转轴与轴倾角", () => {
  it("相对黄道的夹角：火星由 IAU 极轴算出约 26.8°，月球取公布值 1.54°", () => {
    expect(axisInfo("moon").toEclipticDeg).toBe(1.54);
    expect(axisInfo("mars").toEclipticDeg).toBeGreaterThan(26.5);
    expect(axisInfo("mars").toEclipticDeg).toBeLessThan(27.1);
  });
  it("公布的轴倾角：火星 25.19°，月球 6.68°（相对月球轨道面）", () => {
    expect(axisInfo("mars").toOrbitDeg).toBe(25.19);
    expect(axisInfo("moon").toOrbitDeg).toBe(6.68);
    expect(axisInfo("moon").orbitRef).toContain("月球轨道面");
  });
  it("几何自检：黄道北极本身夹角为 0，赤道北极为黄赤交角 23.44°", () => {
    const e = (23.4392911 * Math.PI) / 180;
    expect(angleToEclipticDeg([0, -Math.sin(e), Math.cos(e)])).toBeCloseTo(0, 6);
    expect(angleToEclipticDeg([0, 0, 1])).toBeCloseTo(23.4392911, 6);
  });
  it("标注文字含两个角度", () => {
    const t = axisNorthLabel(axisInfo("mars"));
    expect(t).toContain("25.19°");
    expect(t).toContain("相对黄道");
  });
});
