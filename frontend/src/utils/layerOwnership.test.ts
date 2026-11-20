import { describe, expect, it } from "vitest";
import { buildOwnerLookup, normalizeStyleLayerId } from "./layerOwnership";

describe("样式图层归属", () => {
  const lookup = buildOwnerLookup({
    "osint-ooni": ["ggip-ooni-countries-fill", "ggip-ooni-countries-line"],
    "ships": ["ggip-ships-circle", "ships-cluster-12"],
    "ships-local": ["ggip-ships-circle"],
  });
  it("精确匹配；同一样式图层出现在多个图层下时先登记者优先", () => {
    expect(lookup("ggip-ooni-countries-fill")).toBe("osint-ooni");
    expect(lookup("ggip-ships-circle")).toBe("ships");
  });
  it("动态后缀（序号/哈希）归一后仍能匹配", () => {
    expect(normalizeStyleLayerId("ships-cluster-12")).toBe("ships-cluster");
    expect(lookup("ships-cluster-37")).toBe("ships");
    expect(lookup("track-9f8e7d6c5b")).toBeNull();
  });
  it("未登记的（底图等）返回 null", () => {
    expect(lookup("water")).toBeNull();
    expect(lookup("road-label")).toBeNull();
  });
});
