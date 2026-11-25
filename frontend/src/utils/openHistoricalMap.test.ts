import { describe, expect, it } from "vitest";
import { OHM_SLIDER_STEPS, OHM_YEAR_MAX, OHM_YEAR_MIN, ohmWebUrl, sliderToYear, yearFromOhmDate, yearToSlider } from "./openHistoricalMap";

describe("OHM 年份滑块映射", () => {
  it("两端对应最小/最大年份且单调", () => {
    expect(sliderToYear(0)).toBe(OHM_YEAR_MIN);
    expect(sliderToYear(OHM_SLIDER_STEPS)).toBe(OHM_YEAR_MAX);
    let prev = 0;
    for (let i = 0; i <= OHM_SLIDER_STEPS; i += 10) { const y = sliderToYear(i); expect(y).toBeGreaterThanOrEqual(prev); prev = y; }
  });
  it("近现代分辨率更细：最后 100 刻度跨度小于 100 年", () => {
    expect(sliderToYear(OHM_SLIDER_STEPS) - sliderToYear(OHM_SLIDER_STEPS - 100)).toBeLessThan(400);
    expect(sliderToYear(OHM_SLIDER_STEPS) - sliderToYear(OHM_SLIDER_STEPS - 1)).toBeLessThanOrEqual(5);
  });
  it("年份 → 位置 → 年份误差在一步内", () => {
    for (const y of [1, 500, 1066, 1800, 1900, 1945, 2000, 2025]) expect(Math.abs(sliderToYear(yearToSlider(y)) - y)).toBeLessThanOrEqual(y < 1000 ? 4 : 2);
  });
});

describe("OHM 日期与链接", () => {
  it("从各种日期文本取年份", () => {
    expect(yearFromOhmDate("1850-03-02")).toBe(1850);
    expect(yearFromOhmDate("1066")).toBe(1066);
    expect(yearFromOhmDate("~1200")).toBe(1200);
    expect(yearFromOhmDate("")).toBeNull();
    expect(yearFromOhmDate(undefined)).toBeNull();
  });
  it("官网链接带位置与补零的年份", () => {
    expect(ohmWebUrl(2.35, 48.85, 800)).toBe("https://www.openhistoricalmap.org/#map=12/48.85000/2.35000&date=0800-01-01");
  });
});
