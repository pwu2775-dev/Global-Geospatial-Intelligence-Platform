import { describe, it, expect } from "vitest";
import { filterAccidents, EMPTY_QUERY } from "./accidentSearch";
import type { AccidentFeature } from "../api/aviation";

const mk = (name: string, year: number | null, deaths: number | null): AccidentFeature => ({
  type: "Feature", geometry: { type: "Point", coordinates: [0, 0] },
  properties: { qid: "Q" + name, name, date: year ? `${year}-01-01` : null, year, deaths, kind: "aviation", url: "" },
});
const DATA = [mk("甲", 1985, 520), mk("乙", 2010, 96), mk("丙", 2020, null), mk("丁", null, 3)];

describe("filterAccidents", () => {
  it("按名称子串（忽略大小写）", () => {
    expect(filterAccidents([mk("JAL 123", 1985, 520), mk("乙", 2000, 1)], { ...EMPTY_QUERY, q: "jal" }, "deaths").map((f) => f.properties.name)).toEqual(["JAL 123"]);
  });
  it("最少遇难人数：缺失的不算达标", () => {
    expect(filterAccidents(DATA, { ...EMPTY_QUERY, minDeaths: 50 }, "deaths").map((f) => f.properties.name)).toEqual(["甲", "乙"]);
  });
  it("年份范围：没有年份的被排除", () => {
    expect(filterAccidents(DATA, { ...EMPTY_QUERY, yearFrom: 2000 }, "recent").map((f) => f.properties.name)).toEqual(["丙", "乙"]);
    expect(filterAccidents(DATA, { ...EMPTY_QUERY, yearTo: 2000 }, "recent").map((f) => f.properties.name)).toEqual(["甲"]);
  });
  it("排序：遇难人数降序（缺失排最后）/ 时间降序（无日期排最后）", () => {
    expect(filterAccidents(DATA, EMPTY_QUERY, "deaths").map((f) => f.properties.name)).toEqual(["甲", "乙", "丁", "丙"]);
    expect(filterAccidents(DATA, EMPTY_QUERY, "recent").map((f) => f.properties.name)).toEqual(["丙", "乙", "甲", "丁"]);
  });
  it("limit 截断", () => {
    expect(filterAccidents(DATA, EMPTY_QUERY, "deaths", 2)).toHaveLength(2);
  });
});
