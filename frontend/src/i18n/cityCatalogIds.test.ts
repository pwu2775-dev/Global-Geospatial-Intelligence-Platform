import { expect, it } from "vitest";
import { CITY_LANDMARKS } from "../utils/cityLandmarks";
import { CITY_CATALOG } from "../utils/cityWatch";
import { incompleteIds } from "./catalog";
import { CITIES } from "./catalogs/cities";
import { LANDMARK_NAMES } from "./catalogs/cityLandmarks";

it("requires translations for each stable city and landmark record ID", () => {
  expect(Object.keys(CITIES).sort()).toEqual(CITY_CATALOG.map(({ id }) => id).sort());
  expect(Object.keys(LANDMARK_NAMES).sort()).toEqual(Object.keys(CITY_LANDMARKS).sort());
  expect(incompleteIds(CITIES)).toEqual([]);
  expect(incompleteIds(LANDMARK_NAMES)).toEqual([]);
});
