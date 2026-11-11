import { describe, expect, it } from "vitest";
import { eventName, formatAu, formatAuRange, formatDistance, shiftUtcDays, utcMinuteIso } from "./solarFormat";

describe("太阳系 UTC 时间", () => {
  it("分钟与带秒的 datetime-local 都按 UTC 解析", () => {
    expect(utcMinuteIso("2026-01-01T00:00")).toBe("2026-01-01T00:00:00.000Z");
    expect(utcMinuteIso("2026-01-01T00:00:30")).toBe("2026-01-01T00:00:30.000Z");
    expect(utcMinuteIso("2026-01-01T00:00Z")).toBe("2026-01-01T00:00:00.000Z");
  });
  it("空值或非法输入返回 null，不会产生 Invalid Date", () => {
    expect(utcMinuteIso("")).toBeNull();
    expect(utcMinuteIso("not-a-date")).toBeNull();
    expect(utcMinuteIso("2026-13-45T99:99")).toBeNull();
  });
  it("跨月、跨年、倒放都按 UTC 日推进", () => {
    expect(shiftUtcDays("2026-01-01T12:30", -1)).toBe("2025-12-31T12:30");
    expect(shiftUtcDays("2026-01-31T00:00", 1)).toBe("2026-02-01T00:00");
    expect(shiftUtcDays("bad", 1)).toBeNull();
  });
});

describe("JPL 距离字段的空值", () => {
  it("null / undefined / 空串显示为破折号，绝不能变成 0 AU 或 NaN AU", () => {
    expect(formatAu(null)).toBe("—");
    expect(formatAu(undefined)).toBe("—");
    expect(formatAu("")).toBe("—");
    expect(formatAu("0.011108104337949")).toBe("0.01111");
    expect(formatAuRange(null, null)).toBe("上游未提供不确定度");
    expect(formatAuRange("0.0109", "0.0113")).toBe("0.0109–0.0113 AU");
  });
  it("目标名称去掉前导空格与包裹括号", () => {
    expect(eventName({ des: "2015 VH65", fullname: "       (2015 VH65)" })).toBe("2015 VH65");
    expect(eventName({ des: "2026 VT3", fullname: "  C/2026 VT3  " })).toBe("C/2026 VT3");
    expect(eventName({ des: "2026 AB", fullname: "   " })).toBe("2026 AB");
  });
});

describe("距离单位切换", () => {
  it("AU 用定长小数，公里用科学计数，且换算系数与后端一致", () => {
    expect(formatDistance(1, "au")).toBe("1.000 AU");
    expect(formatDistance(1, "km")).toBe("1.50e+8 km");
    expect(formatDistance(0.0111, "au", 4)).toBe("0.0111 AU");
    expect(formatDistance(29.877, "au", 2)).toBe("29.88 AU");
  });
});
