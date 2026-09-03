import { describe, it, expect } from "vitest";
import { fmtUtcOffset } from "./timezoneFormat";

describe("fmtUtcOffset", () => {
  it("formats whole-hour positive offsets", () => {
    expect(fmtUtcOffset(28800)).toBe("UTC+8");
  });

  it("formats whole-hour negative offsets", () => {
    expect(fmtUtcOffset(-18000)).toBe("UTC-5");
  });

  it("formats zero as UTC+0", () => {
    expect(fmtUtcOffset(0)).toBe("UTC+0");
  });

  it("formats half-hour offsets (e.g. India UTC+5:30)", () => {
    expect(fmtUtcOffset(19800)).toBe("UTC+5:30");
  });

  it("formats 45-minute offsets (e.g. Nepal UTC+5:45)", () => {
    expect(fmtUtcOffset(20700)).toBe("UTC+5:45");
  });

  it("formats negative half-hour offsets (e.g. Newfoundland UTC-3:30)", () => {
    expect(fmtUtcOffset(-12600)).toBe("UTC-3:30");
  });
});
