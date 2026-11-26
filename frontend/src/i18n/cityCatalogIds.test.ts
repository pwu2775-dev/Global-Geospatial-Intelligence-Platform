import { expect, it } from "vitest";
import { CITY_LANDMARKS } from "../utils/cityLandmarks";
import { CITY_CATALOG } from "../utils/cityWatch";
import { incompleteIds } from "./catalog";
import { CITIES, LANDMARKS } from "./catalogs/cities";

it("requires translations for each stable city and landmark record ID", () => {
  expect(Object.keys(CITIES).sort()).toEqual(CITY_CATALOG.map(({ id }) => id).sort());
  expect(Object.keys(LANDMARKS).sort()).toEqual(Object.keys(CITY_LANDMARKS).sort());
  expect(incompleteIds(CITIES)).toEqual([]);
  expect(incompleteIds(LANDMARKS)).toEqual([]);
});
