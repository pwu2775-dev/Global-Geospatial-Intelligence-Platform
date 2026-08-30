import { describe, expect, it } from "vitest";
import {
  analyzeRegionPoints,
  countFeaturesInRings,
  nearestCrossSourcePairs,
  pointInRing,
  spatialPointsFromFeature,
  type SpatialAnalysisPoint,
} from "./spatialAnalysis";

const point = (source: string, lon: number, lat: number): SpatialAnalysisPoint => ({ source, lon, lat });

describe("spatialPointsFromFeature", () => {
  it("uses each coordinate from a MultiPoint and preserves feature identity", () => {
    const points = spatialPointsFromFeature({
      type: "Feature",
      properties: { id: "ports-1", name: "港口群" },
      geometry: { type: "MultiPoint", coordinates: [[120, 30], [121, 31]] },
    }, "港口", "id", "name");

    expect(points).toMatchObject([
      { source: "港口", lon: 120, lat: 30, id: "ports-1", label: "港口群" },
      { source: "港口", lon: 121, lat: 31, id: "ports-1", label: "港口群" },
    ]);
  });

  it("uses one representative centroid approximation for polygons and multipolygons", () => {
    const polygon = spatialPointsFromFeature({
      type: "Feature",
      properties: { name: "设施 A" },
      geometry: { type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 2], [0, 2], [0, 0]]] },
    }, "基础设施", "id", "name");
    const multipolygon = spatialPointsFromFeature({
      type: "Feature",
      properties: {},
      geometry: { type: "MultiPolygon", coordinates: [
        [[[10, 10], [12, 10], [12, 12], [10, 12], [10, 10]]],
        [[[20, 20], [22, 20], [22, 22], [20, 22], [20, 20]]],
      ] },
    }, "基础设施", "id", "name");

    expect(polygon).toMatchObject([{ source: "基础设施", lon: 2, lat: 1, label: "设施 A" }]);
    expect(multipolygon).toMatchObject([{ source: "基础设施", lon: 16, lat: 16 }]);
  });
});
describe("analyzeRegionPoints", () => {
  it("computes diversity, dominant source and centroid", () => {
    const result = analyzeRegionPoints([
      point("aircraft", 0, 0), point("aircraft", 2, 0),
      point("ships", 0, 2), point("earthquakes", 2, 2),
    ]);

    expect(result.total).toBe(4);
    expect(result.sourceCount).toBe(3);
    expect(result.dominant).toEqual({ source: "aircraft", count: 2, share: 0.5 });
    expect(result.centroid).toEqual([1, 1]);
    expect(result.diversity).toBeCloseTo(8 / 3, 5);
  });

  it("reports quadrant distribution around the selected-region center", () => {
    const result = analyzeRegionPoints([
      point("a", -1, 1), point("a", 1, 1), point("b", -1, -1), point("b", 1, -1),
      point("b", 0.2, 0.2),
    ], [0, 0]);

    expect(result.quadrants).toEqual({ nw: 1, ne: 2, sw: 1, se: 1 });
  });

  it("returns stable empty metrics", () => {
    expect(analyzeRegionPoints([])).toMatchObject({
      total: 0, sourceCount: 0, diversity: 0, dominant: null, centroid: null,
      quadrants: { nw: 0, ne: 0, sw: 0, se: 0 },
    });
  });
});

describe("nearestCrossSourcePairs", () => {
  it("finds nearest cross-source pairs within threshold without same-source matches", () => {
    const result = nearestCrossSourcePairs([
      point("aircraft", 0, 0), point("aircraft", 0.01, 0),
      point("ships", 0.02, 0), point("earthquakes", 10, 10),
    ], 3, 10);

    expect(result.totalWithinThreshold).toBe(2);
    expect(result.pairs).toHaveLength(2);
    expect(result.pairs[0].sourceA).not.toBe(result.pairs[0].sourceB);
    expect(result.pairs[0].distanceKm).toBeLessThan(result.pairs[1].distanceKm);
  });

  it("enforces pair output limit while retaining full threshold count", () => {
    const points = [
      point("a", 0, 0), point("b", 0.001, 0), point("c", 0.002, 0), point("d", 0.003, 0),
    ];
    const result = nearestCrossSourcePairs(points, 1, 2);

    expect(result.totalWithinThreshold).toBe(6);
    expect(result.pairs).toHaveLength(2);
  });
});

describe("pointInRing", () => {
  const square = [[0, 0], [4, 0], [4, 2], [0, 2], [0, 0]];

  it("classifies inside, outside and boundary-adjacent points", () => {
    expect(pointInRing([2, 1], square)).toBe(true);
    expect(pointInRing([5, 1], square)).toBe(false);
    expect(pointInRing([-0.001, 1], square)).toBe(false);
  });

  it("handles concave rings", () => {
    const notch = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 0.5], [0, 0.5], [0, 0]];
    expect(pointInRing([1, 0.2], notch)).toBe(true);   // 底部横条
    expect(pointInRing([3, 1], notch)).toBe(true);     // 右上块
    expect(pointInRing([1, 1], notch)).toBe(false);    // 被挖掉的缺口
  });
});

describe("countFeaturesInRings", () => {
  const ring = [[85, 28], [85.1, 28], [85.1, 28.1], [85, 28.1], [85, 28]];

  it("counts features whose representative point falls in any ring", () => {
    const features: GeoJSON.Feature[] = [
      { type: "Feature", properties: { name: "范围内建筑" },
        geometry: { type: "Point", coordinates: [85.05, 28.05] } },
      { type: "Feature", properties: { name: "范围外建筑" },
        geometry: { type: "Point", coordinates: [86, 29] } },
      { type: "Feature", properties: { name: "范围内设施" },
        geometry: { type: "Polygon", coordinates: [[[85.02, 28.02], [85.03, 28.02], [85.03, 28.03], [85.02, 28.03], [85.02, 28.02]]] } },
    ];

    const result = countFeaturesInRings(features, [ring], "建筑", "id", "name");
    expect(result.total).toBe(2);
    expect(result.labels).toEqual(["范围内建筑", "范围内设施"]);
  });

  it("returns zero for empty rings", () => {
    const result = countFeaturesInRings(
      [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [85.05, 28.05] } }],
      [], "建筑",
    );
    expect(result).toEqual({ total: 0, labels: [] });
  });
});
