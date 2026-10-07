import { describe, it, expect } from "vitest";
import { parsePortRows, searchPorts, summarizeChokepoints, type ChokepointRow } from "./maritimeStats";

const pt = (id: string, name: string, country: string, v: number, lon = 0, lat = 0): GeoJSON.Feature => ({
  type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { portid: id, portname: name, country, vessel_count_total: v, vessel_count_container: Math.floor(v / 2) },
});
const ROWS = parsePortRows([pt("a", "Shanghai", "China", 900), pt("b", "Shantou", "China", 40), pt("c", "Rotterdam", "Netherlands", 500),
  pt("d", "Port Shanghai Annex", "China", 5), { type: "Feature", geometry: null as never, properties: { portname: "bad" } }]);

describe("parsePortRows", () => {
  it("丢弃没有坐标的要素并解析数值", () => {
    expect(ROWS).toHaveLength(4);
    expect(ROWS[0]).toMatchObject({ name: "Shanghai", country: "China", vessels: 900, container: 450 });
  });
});

describe("searchPorts", () => {
  it("名称前缀优先于包含，再按在港船舶数", () => {
    expect(searchPorts(ROWS, "shang").map((r) => r.name)).toEqual(["Shanghai", "Port Shanghai Annex"]);
  });
  it("也能按国家检索", () => {
    expect(searchPorts(ROWS, "netherlands").map((r) => r.name)).toEqual(["Rotterdam"]);
  });
  it("空查询返回船舶最多的港口；无匹配返回空", () => {
    expect(searchPorts(ROWS, "", 2).map((r) => r.name)).toEqual(["Shanghai", "Rotterdam"]);
    expect(searchPorts(ROWS, "zzz")).toEqual([]);
  });
});

describe("summarizeChokepoints", () => {
  const mk = (id: string, tot: number | null, tk: number | null, ct: number | null, util: number | null): ChokepointRow =>
    ({ portid: id, name: id, lat: 0, lon: 0, n_total: tot, n_tanker: tk, n_container: ct, capacity: 100, utilization: util });
  it("汇总船型、排序并找出拥堵（utilization>1）", () => {
    const s = summarizeChokepoints([mk("suez", 50, 10, 20, 0.5), mk("pan", 30, null, 5, 1.2), mk("mal", 90, 40, 30, 0.9)]);
    expect(s).toMatchObject({ count: 3, total: 170, tanker: 50, container: 55, other: 65 });
    expect(s.ranked.map((r) => r.portid)).toEqual(["mal", "suez", "pan"]);
    expect(s.congested.map((r) => r.portid)).toEqual(["pan"]);
  });
  it("空数组不出 NaN", () => {
    expect(summarizeChokepoints([])).toMatchObject({ count: 0, total: 0, other: 0 });
  });
});
