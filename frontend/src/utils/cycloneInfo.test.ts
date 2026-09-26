import { describe, expect, it } from "vitest";
import { fmtAge, fmtChange, fmtIsoUtc, fmtTau } from "./cycloneInfo";

describe("cycloneInfo", () => {
  it("UTC 时刻格式与缺失", () => {
    expect(fmtIsoUtc("2026-09-26T12:00Z")).toBe("09-26 12:00 UTC");
    expect(fmtIsoUtc(null)).toBe("—");
    expect(fmtIsoUtc("bad")).toBe("—");
  });
  it("持续时间", () => {
    expect(fmtAge(0.5)).toBe("12 小时");
    expect(fmtAge(6.24)).toBe("6.2 天");
    expect(fmtAge(null)).toBe("—");
  });
  it("强度变化带符号，0 不加正号，缺失为破折号", () => {
    expect(fmtChange(37)).toBe("+37 km/h");
    expect(fmtChange(-20)).toBe("-20 km/h");
    expect(fmtChange(0)).toBe("0 km/h");
    expect(fmtChange(undefined)).toBe("—");
  });
  it("预报时效", () => {
    expect(fmtTau(0)).toBe("现在");
    expect(fmtTau(48)).toBe("+48 h");
  });
});
