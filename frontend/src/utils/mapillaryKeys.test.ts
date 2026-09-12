import { describe, expect, it } from "vitest";
import { parseMapillaryKeys } from "./mapillaryKeys";

describe("parseMapillaryKeys", () => {
  it("splits comma-separated keys, trims whitespace, and drops empty entries", () => {
    expect(parseMapillaryKeys(" first, , second ,")).toEqual(["first", "second"]);
  });

  it("returns an empty array for a blank value", () => {
    expect(parseMapillaryKeys("")).toEqual([]);
  });
});
