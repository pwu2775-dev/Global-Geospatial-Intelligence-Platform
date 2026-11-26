import { expect, it } from "vitest";
import { LAUNCH_SITES, localizeLaunchSite } from "../utils/launchSites";
import { incompleteIds } from "./catalog";
import { LAUNCH_SITE_TEXT } from "./catalogs/launchSites";

it("requires complete translations for each launch site and every field", () => {
  expect(Object.keys(LAUNCH_SITE_TEXT).sort()).toEqual(LAUNCH_SITES.map(({ id }) => id).sort());
  for (const site of LAUNCH_SITES) {
    expect(incompleteIds(LAUNCH_SITE_TEXT[site.id]), site.id).toEqual([]);
    expect(localizeLaunchSite(site, "en").name, site.id).toBe(site.nameEn);
    expect(localizeLaunchSite(site, "zh-CN"), site.id).toEqual(site);
  }
});
