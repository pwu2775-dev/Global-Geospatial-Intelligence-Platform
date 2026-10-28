import { describe, it, expect } from "vitest";
import { parseImportGeoJSON } from "./importGeoJSON";

describe("parseImportGeoJSON", () => {
  it("解析 FeatureCollection：点/线/面各计 1 条，属性保留", () => {
    const r = parseImportGeoJSON({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { name: "A", val: 1 }, geometry: { type: "Point", coordinates: [10, 20] } },
        { type: "Feature", properties: { name: "B" }, geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] } },
        { type: "Feature", properties: { name: "C" }, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } },
      ],
    });
    expect(r.count).toBe(3);
    expect(r.geomTypes.sort()).toEqual(["LineString", "Point", "Polygon"]);
    expect(r.features[0].properties).toEqual({ name: "A", val: 1 });
    expect(r.bounds).toEqual([0, 0, 10, 20]);
    expect(r.propertyKeys).toContain("name");
  });

  it("MultiLineString 拆成多条线，且各自保留属性、边界正确", () => {
    const r = parseImportGeoJSON({
      type: "Feature",
      properties: { highway: "primary" },
      geometry: {
        type: "MultiLineString",
        coordinates: [[[0, 0], [1, 1]], [[2, 2], [3, 3]]],
      },
    } as unknown);
    expect(r.count).toBe(2);
    expect(r.features.every((f) => f.geometry.type === "LineString")).toBe(true);
    expect(r.features[0].properties).toEqual({ highway: "primary" });
    expect(r.bounds).toEqual([0, 0, 3, 3]);
  });

  it("MultiPolygon 拆成多个面", () => {
    const r = parseImportGeoJSON({
      type: "GeometryCollection",
      geometries: [
        { type: "MultiPolygon", coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[2, 2], [3, 2], [3, 3], [2, 2]]]] },
      ],
    } as unknown);
    expect(r.count).toBe(2);
    expect(r.features.every((f) => f.geometry.type === "Polygon")).toBe(true);
  });

  it("单个 Geometry 直接解析（无 Feature 包裹）", () => {
    const r = parseImportGeoJSON({ type: "Point", coordinates: [116.4, 39.9] } as unknown);
    expect(r.count).toBe(1);
    expect(r.geomTypes).toEqual(["Point"]);
    expect(r.bounds).toEqual([116.4, 39.9, 116.4, 39.9]);
  });

  it("非法输入抛出可读错误", () => {
    expect(() => parseImportGeoJSON({ foo: 1 })).toThrow(/GeoJSON/);
    expect(() => parseImportGeoJSON(null)).toThrow(/GeoJSON/);
    expect(() => parseImportGeoJSON({ type: "FeatureCollection", features: "x" })).toThrow(/数组/);
  });

  it("空要素与无有效坐标的要素被跳过，空集合 bounds 为 null", () => {
    const r = parseImportGeoJSON({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: {}, geometry: null },
        { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: ["bad", 1] } },
      ],
    } as unknown);
    expect(r.count).toBe(0);
    expect(r.bounds).toBeNull();
  });
});