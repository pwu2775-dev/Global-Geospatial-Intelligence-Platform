import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CITY_CATALOG } from "./cityWatch";
import { CITY_LANDMARKS } from "./cityLandmarks";

describe("city landmark photographs", () => {
  it("52 个城市均有对应的本地真实照片和作者/许可来源", () => {
    expect(Object.keys(CITY_LANDMARKS)).toHaveLength(CITY_CATALOG.length);
    for (const city of CITY_CATALOG) {
      const photo = CITY_LANDMARKS[city.id];
      expect(photo.landmarkId).toBeTruthy();
      expect(photo.author).toBeTruthy();
      expect(photo.author).not.toMatch(/[]/);
      expect(photo.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File/);
      expect(photo.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\//);
      const bytes = readFileSync(new URL(`../../public${photo.src}`, import.meta.url));
      expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
      expect(bytes.length).toBeGreaterThan(1000);
    }
  });
});
