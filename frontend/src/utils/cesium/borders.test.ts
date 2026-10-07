import { describe, it, expect } from "vitest";
import { extractRings } from "./borders";

const fc = (...geoms: unknown[]) => ({ type: "FeatureCollection", features: geoms.map((g) => ({ type: "Feature", properties: {}, geometry: g })) }) as GeoJSON.FeatureCollection;

describe("extractRings", () => {
  it("多边形每个环、多多边形每个多边形的每个环各出一条折线", () => {
    const r = extractRings(fc(
      { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]], [[0.2, 0.2], [0.4, 0.2], [0.2, 0.4]]] },
      { type: "MultiPolygon", coordinates: [[[[5, 5], [6, 5], [6, 6], [5, 5]]], [[[7, 7], [8, 7], [8, 8], [7, 7]]]] },
    ));
    expect(r).toHaveLength(4);
    expect(r[0]).toEqual([0, 0, 1, 0, 1, 1, 0, 0]);
  });
  it("丢弃少于 2 个有效点的线、忽略海拔分量与非法坐标，空几何不报错", () => {
    const r = extractRings(fc(
      { type: "LineString", coordinates: [[1, 2, 99], [3, 4, 99]] },
      { type: "LineString", coordinates: [[1, 2]] },
      { type: "LineString", coordinates: [[1, 2], [NaN, 3], [5, 6]] },
      null,
    ));
    expect(r).toEqual([[1, 2, 3, 4], [1, 2, 5, 6]]);
    expect(extractRings(undefined)).toEqual([]);
  });
});
