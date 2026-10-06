import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createGeoid, GEOID_W, GEOID_H } from "./geoid";

describe("createGeoid：EGM96 起伏 N（椭球高 = 海拔 + N）", () => {
  it("长度不对抛错", () => {
    expect(() => createGeoid(new Int16Array(10))).toThrow();
  });

  it("格点取值精确、格点之间双线性；单位 0.1 m", () => {
    const g = new Int16Array(GEOID_W * GEOID_H);
    // 第 0 行北纬 90°；在 (lon -180, lat 90) 放 100（=10 m），(lon -179.5, lat 90) 放 200（=20 m）
    g[0] = 100; g[1] = 200;
    const n = createGeoid(g);
    expect(n(-180, 90)).toBeCloseTo(10, 6);
    expect(n(-179.5, 90)).toBeCloseTo(20, 6);
    expect(n(-179.75, 90)).toBeCloseTo(15, 6);
  });

  it("经度环绕：180° 与 -180° 同一列，179.75° 在最后一列与第一列之间插值", () => {
    const g = new Int16Array(GEOID_W * GEOID_H);
    g[0] = 100;                 // lon -180
    g[GEOID_W - 1] = 300;       // lon 179.5
    const n = createGeoid(g);
    expect(n(180, 90)).toBeCloseTo(10, 6);
    expect(n(179.75, 90)).toBeCloseTo(20, 6);
    expect(n(540, 90)).toBeCloseTo(10, 6);
  });

  it("真实数据（public/geoid/egm96-30m.i16）：东京约 +37 m、印度南端约 -98 m（全球最低区）、两极有限", () => {
    const buf = readFileSync(resolve(__dirname, "../../../public/geoid/egm96-30m.i16"));
    const n = createGeoid(new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2));
    expect(n(139.77, 35.68)).toBeGreaterThan(35);
    expect(n(139.77, 35.68)).toBeLessThan(39);
    expect(n(77.5, 8)).toBeLessThan(-90);
    expect(Number.isFinite(n(0, 90))).toBe(true);
    expect(Number.isFinite(n(0, -90))).toBe(true);
  });
});
