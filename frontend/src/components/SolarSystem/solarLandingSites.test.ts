import { describe, expect, it } from "vitest";
import { LANDING_SITES, sitesOf } from "./solarLandingSites";

describe("landing sites", () => {
  it("ids are unique and coordinates are valid", () => {
    expect(new Set(LANDING_SITES.map(s => s.id)).size).toBe(LANDING_SITES.length);
    for (const s of LANDING_SITES) {
      expect(Math.abs(s.lat)).toBeLessThanOrEqual(90);
      expect(s.lon).toBeGreaterThanOrEqual(-180);
      expect(s.lon).toBeLessThanOrEqual(180);
    }
  });
  it("has Tranquility Base and Zhurong", () => {
    expect(sitesOf("moon").some(s => s.zh.includes("静海基地"))).toBe(true);
    expect(sitesOf("mars").some(s => s.zh.includes("祝融"))).toBe(true);
  });
});
