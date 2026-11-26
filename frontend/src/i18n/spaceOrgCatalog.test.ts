import { expect, it } from "vitest";
import { SPACE_ORGS, localizeSpaceOrg } from "../utils/spaceOrgs";
import { incompleteIds } from "./catalog";
import { SPACE_ORG_KINDS, SPACE_ORG_TEXT } from "./catalogs/spaceOrgs";

it("covers each organization, field and organization type", () => {
  expect(Object.keys(SPACE_ORG_TEXT).sort()).toEqual(SPACE_ORGS.map(({ id }) => id).sort());
  expect(incompleteIds(SPACE_ORG_KINDS)).toEqual([]);
  for (const org of SPACE_ORGS) {
    expect(incompleteIds(SPACE_ORG_TEXT[org.id]), org.id).toEqual([]);
    expect(localizeSpaceOrg(org, "zh-CN"), org.id).toEqual(org);
    expect(localizeSpaceOrg(org, "en").providers, org.id).toBe(org.providers);
  }
});
