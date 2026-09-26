import { describe, it, expect } from "vitest";
import { buildRoadPaths, roadColorForElevation } from "./road3dPath";

describe("roadColorForElevation", () => {
  it("负值(隧道)为紫色系", () => {
    expect(roadColorForElevation(-6)).toEqual([130, 100, 210, 190]);
  });

  it("0(地面)为灰色系", () => {
    expect(roadColorForElevation(0)).toEqual([150, 160, 172, 175]);
  });

  it("低层高架为橙色，随层级升高偏向品红", () => {
    const low = roadColorForElevation(6);
    const mid = roadColorForElevation(12);
    const high = roadColorForElevation(18);
    expect(low).toEqual([255, 179, 0, 220]);
    expect(mid).toEqual([255, 96, 64, 230]);
    expect(high).toEqual([255, 45, 130, 240]);
  });
});

describe("buildRoadPaths", () => {
  function fc(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
    return { type: "FeatureCollection", features };
  }

  it("把 LineString 转成带高度的 3D path，并注入到每个顶点", () => {
    const out = buildRoadPaths(fc([{
      type: "Feature",
      properties: { elevation: 6, width: 12, bridge: true, tunnel: false, name: "Test Ave" },
      geometry: { type: "LineString", coordinates: [[116.4, 39.9], [116.41, 39.91]] },
    }]));
    expect(out).toHaveLength(1);
    expect(out[0].path).toEqual([[116.4, 39.9, 6], [116.41, 39.91, 6]]);
    expect(out[0].width).toBe(12);
    expect(out[0].bridge).toBe(true);
    expect(out[0].tunnel).toBe(false);
    expect(out[0].name).toBe("Test Ave");
    expect(out[0].color).toEqual(roadColorForElevation(6));
  });

  it("忽略非 LineString 几何", () => {
    const out = buildRoadPaths(fc([{
      type: "Feature", properties: {},
      geometry: { type: "Point", coordinates: [116.4, 39.9] },
    }]));
    expect(out).toEqual([]);
  });

  it("过滤掉非法坐标点，剩余点不足 2 个时整条丢弃", () => {
    const out = buildRoadPaths(fc([{
      type: "Feature", properties: { elevation: 0 },
      geometry: { type: "LineString", coordinates: [[116.4, 39.9], [NaN, NaN]] as any },
    }]));
    expect(out).toEqual([]);
  });

  it("缺省 elevation/width 时给出安全默认值", () => {
    const out = buildRoadPaths(fc([{
      type: "Feature", properties: {},
      geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] },
    }]));
    expect(out[0].path).toEqual([[0, 0, 0], [1, 1, 0]]);
    expect(out[0].width).toBe(5);
    expect(out[0].bridge).toBe(false);
    expect(out[0].tunnel).toBe(false);
    expect(out[0].name).toBeNull();
  });

  it("width<=0 或非法时回退默认值", () => {
    const out = buildRoadPaths(fc([{
      type: "Feature", properties: { width: -3 },
      geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] },
    }]));
    expect(out[0].width).toBe(5);
  });

  it("空/未定义输入返回空数组", () => {
    expect(buildRoadPaths(null)).toEqual([]);
    expect(buildRoadPaths(undefined)).toEqual([]);
    expect(buildRoadPaths(fc([]))).toEqual([]);
  });
});

import { buildLaneMarkings, buildCrosswalks, realRoadWidth } from "./road3dPath";

const road = (props: Record<string, unknown>) => buildRoadPaths({
  type: "FeatureCollection",
  features: [{ type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [0, 0.001]] }, properties: { elevation: 6, width: 6, ...props } }],
});

describe("车道线/人行横道数据", () => {
  it("lanes/oneway/lanesTagged 透传，缺省 2 车道", () => {
    expect(road({ lanes: 3, oneway: true, lanes_tagged: true })[0]).toMatchObject({ lanes: 3, oneway: true, lanesTagged: true });
    expect(road({})[0]).toMatchObject({ lanes: 2, oneway: false, lanesTagged: false });
  });
  it("真实路宽 = 车道数 × 3.25", () => {
    expect(realRoadWidth(road({ lanes: 4 })[0])).toBeCloseTo(13, 5);
  });
  it("双向 4 车道：1 条连续中线 + 若干虚线段，高度 = 路面高 + 抬升", () => {
    const m = buildLaneMarkings(road({ lanes: 4 }));
    expect(m.filter((x) => x.kind === "center")).toHaveLength(1);
    expect(m.filter((x) => x.kind === "divider").length).toBeGreaterThan(2);
    expect(m[0].path[0][2]).toBeGreaterThan(6);
    expect(m[0].path[0][2]).toBeLessThan(7);
  });
  it("隧道与单车道不画车道线", () => {
    expect(buildLaneMarkings(road({ lanes: 1 }))).toEqual([]);
    expect(buildLaneMarkings(road({ lanes: 4, tunnel: true, elevation: -6 }))).toEqual([]);
  });
  it("斑马线只取 kind=crossing 的点要素，忽略线要素", () => {
    const fc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { kind: "crossing", walk_bearing: 90, length_m: 8, elevation: 0 } },
      { type: "Feature", geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] }, properties: {} },
      { type: "Feature", geometry: { type: "Point", coordinates: [5, 5] }, properties: { kind: "other" } },
    ] };
    const z = buildCrosswalks(fc);
    expect(z.length).toBeGreaterThanOrEqual(7);
    expect(z.every((s) => s.kind === "zebra" && s.path.length === 2)).toBe(true);
  });
});
