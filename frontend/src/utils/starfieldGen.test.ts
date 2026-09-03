import { describe, it, expect } from "vitest";
import { buildStarField, STAR_FIELD_COUNTS, BAND_NORMAL } from "./starfieldGen";

function unitLen(dirs: Float32Array, i: number): number {
  return Math.hypot(dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]);
}

describe("buildStarField", () => {
  it("基础模式点数与既有实现一致，全部为白色调", () => {
    const f = buildStarField(false);
    expect(f.count).toBe(STAR_FIELD_COUNTS.BASE_COUNT);
    expect(f.dirs.length).toBe(f.count * 3);
    expect(f.sizes.length).toBe(f.count);
    expect(f.bright.length).toBe(f.count);
    expect(f.tint.length).toBe(f.count * 3);
    expect(f.phase.length).toBe(f.count);
    for (let i = 0; i < f.count; i++) {
      expect(f.tint[i * 3]).toBe(1);
      expect(f.tint[i * 3 + 1]).toBe(1);
      expect(f.tint[i * 3 + 2]).toBe(1);
    }
  });

  it("高级模式点数更多（含银河带），且所有方向向量均为单位向量", () => {
    const f = buildStarField(true);
    expect(f.count).toBe(STAR_FIELD_COUNTS.ADVANCED_BASE_COUNT + STAR_FIELD_COUNTS.BAND_COUNT);
    for (let i = 0; i < f.count; i += 37) {
      expect(unitLen(f.dirs, i)).toBeCloseTo(1, 3);
    }
  });

  it("亮度/尺寸/色调均在合法范围内", () => {
    const f = buildStarField(true);
    for (let i = 0; i < f.count; i += 23) {
      expect(f.bright[i]).toBeGreaterThan(0);
      expect(f.bright[i]).toBeLessThanOrEqual(1);
      expect(f.sizes[i]).toBeGreaterThan(0);
      for (let c = 0; c < 3; c++) {
        expect(f.tint[i * 3 + c]).toBeGreaterThanOrEqual(0);
        expect(f.tint[i * 3 + c]).toBeLessThanOrEqual(1);
      }
      expect(f.phase[i]).toBeGreaterThanOrEqual(0);
      expect(f.phase[i]).toBeLessThan(Math.PI * 2 + 1e-6);
    }
  });

  it("银河带点群紧贴其所在大圆平面：|dot(dir, 带法向)| 均值远小于均匀球面分布期望(0.5)", () => {
    const f = buildStarField(true);
    const baseN = STAR_FIELD_COUNTS.ADVANCED_BASE_COUNT;
    let sumAbsDot = 0;
    for (let k = 0; k < STAR_FIELD_COUNTS.BAND_COUNT; k++) {
      const i = baseN + k;
      const dot = f.dirs[i * 3] * BAND_NORMAL[0] + f.dirs[i * 3 + 1] * BAND_NORMAL[1] + f.dirs[i * 3 + 2] * BAND_NORMAL[2];
      sumAbsDot += Math.abs(dot);
    }
    const meanAbsDot = sumAbsDot / STAR_FIELD_COUNTS.BAND_COUNT;
    expect(meanAbsDot).toBeLessThan(0.2);
  });

  it("非银河带（基础）点群相对法向的分布接近均匀球面期望(~0.5)，验证测试基线本身有效", () => {
    const f = buildStarField(true);
    let sumAbsDot = 0;
    const n = STAR_FIELD_COUNTS.ADVANCED_BASE_COUNT;
    for (let i = 0; i < n; i++) {
      const dot = f.dirs[i * 3] * BAND_NORMAL[0] + f.dirs[i * 3 + 1] * BAND_NORMAL[1] + f.dirs[i * 3 + 2] * BAND_NORMAL[2];
      sumAbsDot += Math.abs(dot);
    }
    const meanAbsDot = sumAbsDot / n;
    expect(meanAbsDot).toBeGreaterThan(0.35);
  });

  it("基础模式不生成银河带点", () => {
    const f = buildStarField(false);
    expect(f.count).toBe(STAR_FIELD_COUNTS.BASE_COUNT);
  });
});
