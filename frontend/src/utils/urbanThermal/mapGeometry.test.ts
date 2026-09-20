import { describe, expect, it } from "vitest";
import {
  circlePolygon, colorForValue, computeColorRange, divergingColor, gridToFeatureCollection,
  selectedCellFeatures, sequentialColor, transectFeatures, updraftFeatures, windArrowFeatures,
  windStride, WIND_MAX_ARROWS,
} from "./mapGeometry";
import { emptyResult, type ThermalGrid } from "./types";
import { makeSyntheticInputs } from "./fixtures";

const grid = (cols: number, rows: number, cell_m = 500): ThermalGrid => ({
  cols, rows, cell_m, bbox: [116.3, 39.85, 116.5, 39.95], center: [116.4, 39.9],
});

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

describe("色阶", () => {
  it("发散色阶端点与中点", () => {
    expect(divergingColor(-1)).toBe("#2c7bb6");
    expect(divergingColor(1)).toBe("#d7191c");
    expect(divergingColor(0)).toBe("#f7f7f7");
    expect(divergingColor(-5)).toBe(divergingColor(-1));
    expect(divergingColor(NaN)).toBe("#f7f7f7");
  });
  it("顺序色阶端点与中点", () => {
    expect(sequentialColor(0)).toBe("#fef0d9");
    expect(sequentialColor(0.5)).toBe("#fd8d3c");
    expect(sequentialColor(1)).toBe("#7f2704");
    expect(sequentialColor(2)).toBe(sequentialColor(1));
  });
  it("colorForValue 按模式取量程", () => {
    expect(colorForValue(2, "relative", { min: -2, max: 2 })).toBe("#d7191c");
    expect(colorForValue(10, "absolute", { min: 10, max: 30 })).toBe("#fef0d9");
    expect(colorForValue(30, "absolute", { min: 10, max: 30 })).toBe("#7f2704");
  });
  it("量程取全 24 小时：relative 对称、absolute 取全天极值", () => {
    const r = emptyResult(makeSyntheticInputs(4, 4));
    r.anom[3][2] = -3; r.anom[20][5] = 1.5;
    r.temp[3][2] = 12; r.temp[20][5] = 31;
    expect(computeColorRange(r, "relative")).toEqual({ min: -3, max: 3 });
    const abs = computeColorRange(r, "absolute");
    expect(abs.min).toBe(0); // 其余格为 0
    expect(abs.max).toBe(31);
  });
  it("全零结果量程不退化为 0 宽度", () => {
    const r = emptyResult(makeSyntheticInputs(4, 4));
    const rel = computeColorRange(r, "relative");
    expect(rel.max).toBeGreaterThan(0);
    const abs = computeColorRange(r, "absolute");
    expect(abs.max - abs.min).toBeGreaterThan(0);
  });
});

describe("格网 FeatureCollection", () => {
  it("每格一个多边形并带颜色", () => {
    const g = grid(3, 2);
    const fc = gridToFeatureCollection(g, new Float32Array([0, 1, -1, 0, 0, 1]), "relative", { min: -1, max: 1 });
    expect(fc.features).toHaveLength(6);
    expect(fc.features[1].properties!.color).toBe("#d7191c");
    expect(fc.features[2].properties!.color).toBe("#2c7bb6");
  });
});

describe("风矢量", () => {
  const g = grid(4, 4, 1000);
  const n = 16;
  const vec = (u: number, v: number) => ({ u: new Float32Array(n).fill(u), v: new Float32Array(n).fill(v) });
  const first = (u: number, v: number) => {
    const { u: U, v: V } = vec(u, v);
    const f = windArrowFeatures(g, U, V).features[0];
    const [shaft, w1, w2] = (f.geometry as GeoJSON.MultiLineString).coordinates;
    return { f, shaft, w1, w2 };
  };

  it("方向：东风箭头尖在杆东端，北风在北端", () => {
    const e = first(3, 0);
    expect(e.shaft[1][0]).toBeGreaterThan(e.shaft[0][0]);
    expect(e.shaft[1][1]).toBeCloseTo(e.shaft[0][1], 9);
    expect(e.f.properties!.dir).toBeCloseTo(90, 5);
    const nn = first(0, 3);
    expect(nn.shaft[1][1]).toBeGreaterThan(nn.shaft[0][1]);
    expect(nn.f.properties!.dir).toBeCloseTo(0, 5);
  });
  it("箭头短线从箭头尖回折（两翼位于杆的反方向侧）", () => {
    const e = first(3, 0);
    expect(e.w1[0][0]).toBeCloseTo(e.shaft[1][0], 9); // 起点为箭头尖
    expect(e.w1[1][0]).toBeLessThan(e.shaft[1][0]);
    expect(e.w2[1][0]).toBeLessThan(e.shaft[1][0]);
    expect(e.w1[1][1] - e.shaft[1][1]).toBeCloseTo(-(e.w2[1][1] - e.shaft[1][1]), 9);
  });
  it("长度正比于风速，且饱和", () => {
    const len = (s: number) => {
      const { shaft } = first(s, 0);
      return haversineKm(shaft[0] as [number, number], shaft[1] as [number, number]);
    };
    expect(len(2.5) / len(1.25)).toBeCloseTo(2, 2);
    expect(len(50)).toBeCloseTo(len(5), 6);
    // 5 m/s、k=1、1000 m 格 → 0.9 km
    expect(len(5)).toBeCloseTo(0.9, 1);
  });
  it("静风格不产生箭头", () => {
    expect(windArrowFeatures(g, new Float32Array(n), new Float32Array(n)).features).toHaveLength(0);
  });
  it("抽稀：数量不超过上限", () => {
    for (const [c, r] of [[12, 12], [16, 16], [30, 30], [40, 40], [40, 25]]) {
      const gg = grid(c, r);
      const m = c * r;
      const fc = windArrowFeatures(gg, new Float32Array(m).fill(2), new Float32Array(m).fill(1));
      expect(fc.features.length).toBeLessThanOrEqual(WIND_MAX_ARROWS);
      expect(fc.features.length).toBeGreaterThan(0);
    }
    expect(windStride(12, 12)).toBe(1);
    expect(windStride(40, 40)).toBe(3);
    expect(windArrowFeatures(grid(40, 40), new Float32Array(1600).fill(2), new Float32Array(1600).fill(1), 50).features.length).toBeLessThanOrEqual(50);
  });
});

describe("上升气流 / 选中格 / 剖面", () => {
  it("上升橙、下沉紫，量级过小的格被略去", () => {
    const g = grid(2, 2);
    const fc = updraftFeatures(g, new Float32Array([10, -10, 0.1, 0]), 10);
    expect(fc.features).toHaveLength(2);
    expect(fc.features[0].properties!.color).toBe("#d95f02");
    expect(fc.features[1].properties!.color).toBe("#7570b3");
  });
  it("selectedCell 越界/空得到空集合", () => {
    const g = grid(3, 3);
    expect(selectedCellFeatures(g, null).features).toHaveLength(0);
    expect(selectedCellFeatures(g, 9).features).toHaveLength(0);
    expect(selectedCellFeatures(g, -1).features).toHaveLength(0);
    expect(selectedCellFeatures(g, 4).features).toHaveLength(1);
  });
  it("剖面线：1 点只有端点，2 点含连线", () => {
    expect(transectFeatures([[1, 2]]).features).toHaveLength(1);
    const fc = transectFeatures([[1, 2], [3, 4]]);
    expect(fc.features).toHaveLength(3);
    expect(fc.features.some((f) => f.geometry.type === "LineString")).toBe(true);
  });
});

describe("分析范围圆", () => {
  it.each([[0, 5], [39.9, 10], [60, 25]])("纬度 %s 半径 %s km：各顶点到中心距离 ≈ 半径", (lat, R) => {
    const c: [number, number] = [116.4, lat];
    const ring = circlePolygon(c, R, 72).geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const p of ring) expect(Math.abs(haversineKm(c, p as [number, number]) - R) / R).toBeLessThan(0.01);
  });
});
