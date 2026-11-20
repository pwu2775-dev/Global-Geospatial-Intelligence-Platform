import { describe, expect, it } from "vitest";
import { GROUP_COLOR, GROUP_ORDER, GROUP_ZH, layerGroupOf } from "./layerGroups";

describe("图层分组", () => {
  it("按 id 前缀归组，未知前缀归入实时数据", () => {
    expect(layerGroupOf("weather-wind")).toBe("Weather");
    expect(layerGroupOf("space-satellites")).toBe("Space");
    expect(layerGroupOf("astro-moon")).toBe("Space");
    expect(layerGroupOf("night-lights")).toBe("Environment");
    expect(layerGroupOf("geology-map")).toBe("Environment");
    expect(layerGroupOf("user-plot")).toBe("Annotations");
    expect(layerGroupOf("aircraft")).toBe("Real-time");
  });
  it("每个分组都有中文名和颜色，颜色互不相同", () => {
    for (const g of GROUP_ORDER) { expect(GROUP_ZH[g]).toBeTruthy(); expect(GROUP_COLOR[g]).toMatch(/^#/); }
    expect(new Set(GROUP_ORDER.map((g) => GROUP_COLOR[g])).size).toBe(GROUP_ORDER.length);
  });
});
