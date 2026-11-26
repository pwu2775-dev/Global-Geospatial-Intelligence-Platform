import { describe, expect, it } from "vitest";
import { LANDING_SITES, landingSiteName, sitesOf } from "./solarLandingSites";
import { LANDING_KIND_TEXT, LANDING_SITE_TEXT } from "../../i18n/catalogs/landingSites";
import { incompleteIds } from "../../i18n/catalog";

describe("landing sites", () => {
  it("requires names and notes in every language for all stable IDs", () => {
    expect(Object.keys(LANDING_SITE_TEXT).sort()).toEqual(LANDING_SITES.map((site) => site.id).sort());
    expect(incompleteIds(LANDING_KIND_TEXT)).toEqual([]);
    for (const site of LANDING_SITES) {
      expect(incompleteIds(LANDING_SITE_TEXT[site.id]), site.id).toEqual([]);
      expect(landingSiteName(site, "zh-CN"), site.id).toBe(site.zh);
      expect(landingSiteName(site, "en"), site.id).toBe(site.name);
    }
  });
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
