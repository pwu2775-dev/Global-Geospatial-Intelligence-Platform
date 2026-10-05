import { describe, it, expect } from "vitest";
import { roadDetailLabel, roadDetailNote } from "./regionRoads";

describe("regionRoads 分级说明（与后端 DETAILS 阈值一致）", () => {
  it("按跨度分三级，边界值归入较详细的一级", () => {
    expect(roadDetailLabel(0.1)).toBe("全部道路");
    expect(roadDetailLabel(0.3)).toBe("全部道路");
    expect(roadDetailLabel(0.31)).toContain("机动车");
    expect(roadDetailLabel(1.0)).toContain("机动车");
    expect(roadDetailLabel(1.01)).toContain("主干");
    expect(roadDetailLabel(3)).toContain("主干");
  });
  it("大选区提示会说明降级与如何取全部道路", () => {
    expect(roadDetailNote(0.2)).toContain("将下载全部道路");
    const n = roadDetailNote(2.5);
    expect(n).toContain("只下载主干道路");
    expect(n).toContain("0.3°");
  });
});
