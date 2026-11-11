import { describe, expect, it } from "vitest";
import { RATE_OPTIONS, SIM_MAX_MS, SIM_MIN_MS, clampSim, rateLabel, simClock, simDate, simFromInput, simToInput } from "./solarClock";

describe("模拟时钟边界与格式", () => {
  it("时间被夹在 1950–2050，避免越出 DE440/NASA 对照范围", () => {
    expect(clampSim(Date.UTC(1900, 0, 1))).toBe(SIM_MIN_MS);
    expect(clampSim(Date.UTC(2200, 0, 1))).toBe(SIM_MAX_MS);
    expect(clampSim(Date.UTC(2026, 0, 1))).toBe(Date.UTC(2026, 0, 1));
  });
  it("日期/时钟与 datetime-local 往返一致", () => {
    const ms = Date.parse("2015-07-14T11:49:00Z");
    expect(simDate(ms)).toBe("2015-07-14");
    expect(simClock(ms)).toBe("11:49:00");
    expect(simToInput(ms)).toBe("2015-07-14T11:49");
    expect(simFromInput("2015-07-14T11:49")).toBe(ms);
    expect(simFromInput("not-a-date")).toBeNull();
  });
  it("倍率档位覆盖实时与倒放，标签不混淆", () => {
    expect(RATE_OPTIONS[0].value).toBe(1);
    expect(rateLabel(1)).toBe("实时 1×");
    expect(rateLabel(-86400)).toContain("倒放");
    expect(rateLabel(86400)).not.toContain("倒放");
  });
});
