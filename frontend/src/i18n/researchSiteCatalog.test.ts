import { expect, it } from "vitest";
import { RESEARCH_FACILITIES, localizeResearchSite } from "../utils/researchSites";
import { incompleteIds } from "./catalog";
import { RESEARCH_SITE_KINDS, RESEARCH_SITE_TEXT } from "./catalogs/researchSites";

it("provides complete text for every research facility and category", () => {
  expect(Object.keys(RESEARCH_SITE_TEXT).sort()).toEqual(RESEARCH_FACILITIES.map(({ id }) => id).sort());
  expect(incompleteIds(RESEARCH_SITE_KINDS)).toEqual([]);
  for (const site of RESEARCH_FACILITIES) {
    expect(incompleteIds(RESEARCH_SITE_TEXT[site.id]), site.id).toEqual([]);
    expect(localizeResearchSite(site, "zh-CN"), site.id).toEqual(site);
    expect(localizeResearchSite(site, "en").desc, site.id).not.toMatch(/\p{Script=Han}/u);
  }
});
