import { describe, expect, it } from "vitest";
import { SOLAR_STORIES } from "./solarStories";
import { RATE_OPTIONS, SIM_MAX_MS, SIM_MIN_MS } from "./solarClock";

describe("导览故事", () => {
  it("标题唯一，时间在模拟时钟范围内，速率落在时钟档位上", () => {
    const titles = SOLAR_STORIES.map(s => s.title);
    expect(new Set(titles).size).toBe(titles.length);
    const rates = new Set(RATE_OPTIONS.map(o => o.value));
    for (const s of SOLAR_STORIES) {
      if (s.date) {
        const ms = Date.parse(`${s.date}:00Z`);
        expect(Number.isFinite(ms), s.title).toBe(true);
        expect(ms).toBeGreaterThanOrEqual(SIM_MIN_MS);
        expect(ms).toBeLessThanOrEqual(SIM_MAX_MS);
      }
      if (s.rate) expect(rates.has(s.rate), s.title).toBe(true);
    }
  });
  it("最后一项是「回到现在」，其余都有日期", () => {
    expect(SOLAR_STORIES[SOLAR_STORIES.length - 1].title).toBe("回到现在");
    expect(SOLAR_STORIES.slice(0, -1).every(s => s.date)).toBe(true);
  });
});
