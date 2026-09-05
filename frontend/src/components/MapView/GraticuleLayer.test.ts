import { describe, expect, it } from "vitest";
import maplibregl from "maplibre-gl";
import { densityBucket, geoStep, padBounds } from "./GraticuleLayer";

describe("padBounds", () => {
  it("按视野宽高各外扩 60%（默认 factor）", () => {
    const b = new maplibregl.LngLatBounds([110, 20], [114, 24]); // 宽 4°，高 4°
    const padded = padBounds(b);
    expect(padded.getWest()).toBeCloseTo(110 - 4 * 0.6, 5);
    expect(padded.getEast()).toBeCloseTo(114 + 4 * 0.6, 5);
    expect(padded.getSouth()).toBeCloseTo(20 - 4 * 0.6, 5);
    expect(padded.getNorth()).toBeCloseTo(24 + 4 * 0.6, 5);
  });

  it("南北纬度扩展后夹在 ±90 以内，不产生非法纬度", () => {
    const b = new maplibregl.LngLatBounds([-10, 70], [10, 89]); // 高 19°，外扩后北界会超过 90
    const padded = padBounds(b);
    expect(padded.getNorth()).toBe(90);
    expect(padded.getNorth()).toBeLessThanOrEqual(90);
  });

  it("外扩后的区域完整包含原始视野（这是跳过重建判断的前提）", () => {
    const b = new maplibregl.LngLatBounds([30, -5], [40, 5]);
    const padded = padBounds(b, 0.3);
    expect(padded.getWest()).toBeLessThanOrEqual(b.getWest());
    expect(padded.getEast()).toBeGreaterThanOrEqual(b.getEast());
    expect(padded.getSouth()).toBeLessThanOrEqual(b.getSouth());
    expect(padded.getNorth()).toBeGreaterThanOrEqual(b.getNorth());
  });
});

describe("densityBucket", () => {
  it("grid-geo 的分档就是 geoStep 本身，缩放跨越网格间距阈值时分档必须变化", () => {
    expect(densityBucket("grid-geo", 2)).toBe(geoStep(2));
    expect(densityBucket("grid-geo", 6.9)).toBe(geoStep(6.9));
    expect(densityBucket("grid-geo", 6.9)).not.toBe(densityBucket("grid-geo", 7.1));
  });

  it("grid-mgrs 在 zoom<7 时不显示（哨兵值 -1），7/9/12 三个阈值对应 buildMGRS 的 gridM 档位", () => {
    expect(densityBucket("grid-mgrs", 6.9)).toBe(-1);
    expect(densityBucket("grid-mgrs", 7)).toBe(100000);
    expect(densityBucket("grid-mgrs", 8.9)).toBe(100000);
    expect(densityBucket("grid-mgrs", 9)).toBe(10000);
    expect(densityBucket("grid-mgrs", 11.9)).toBe(10000);
    expect(densityBucket("grid-mgrs", 12)).toBe(1000);
  });

  it("grid-utm（GZD）分档恒定，不随缩放变化", () => {
    expect(densityBucket("grid-utm", 2)).toBe(densityBucket("grid-utm", 15));
  });
});
