import { describe, expect, it } from "vitest";
import { filterFeaturesByHours, distinctHourSteps, sortedUniqueSteps } from "./timeStepFilter";

function feature(hours: number): GeoJSON.Feature {
  return { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { hours } };
}

describe("filterFeaturesByHours", () => {
  const fc: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [feature(1), feature(3), feature(6), feature(12)],
  };

  it("keeps only features at or before the given step", () => {
    const result = filterFeaturesByHours(fc, 6);
    expect(result.features.map((f) => (f.properties as any).hours)).toEqual([1, 3, 6]);
  });

  it("returns everything when stepValue is null (no filtering)", () => {
    const result = filterFeaturesByHours(fc, null);
    expect(result.features).toHaveLength(4);
  });

  it("keeps features without an hours property regardless of step (e.g. an origin marker)", () => {
    const withOrigin: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [...fc.features, { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { effect: "origin" } }],
    };
    const result = filterFeaturesByHours(withOrigin, 1);
    expect(result.features).toHaveLength(2); // hours:1 关卡 + 无 hours 的起点标记
  });

  it("returns an empty collection when step is below every feature's hours", () => {
    const result = filterFeaturesByHours(fc, 0.5);
    expect(result.features).toHaveLength(0);
  });
});

describe("distinctHourSteps", () => {
  it("extracts sorted unique hours values from a feature collection", () => {
    const fc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [feature(6), feature(1), feature(3), feature(3)],
    };
    expect(distinctHourSteps(fc)).toEqual([1, 3, 6]);
  });

  it("returns an empty array when no feature carries an hours property", () => {
    const fc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
    expect(distinctHourSteps(fc)).toEqual([]);
  });
});

describe("sortedUniqueSteps", () => {
  it("sorts ascending regardless of input order (e.g. a descending 'outer-to-inner' array)", () => {
    // 海啸到达时间环的 features 数组本来就按大到小生成（外圈先画不遮挡内圈），
    // 这个真实场景曾经因为进度条直接按索引取值而对应到错误的时间点
    expect(sortedUniqueSteps([8, 4, 2, 1, 0.5])).toEqual([0.5, 1, 2, 4, 8]);
  });

  it("deduplicates repeated values", () => {
    expect(sortedUniqueSteps([3, 1, 3, 6, 1])).toEqual([1, 3, 6]);
  });

  it("returns an empty array for empty input", () => {
    expect(sortedUniqueSteps([])).toEqual([]);
  });
});
