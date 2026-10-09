import { describe, expect, it } from "vitest";
import {
  FLIGHT_CATEGORIES,
  FLIGHT_CATEGORY_COLORS,
  FLIGHT_CATEGORY_ZH,
  HAZARD_COLORS,
  HAZARD_ZH,
  UNKNOWN_HAZARD_COLOR,
  categoryColor,
  categoryNameZh,
  hazardColor,
  hazardFillOpacity,
  hazardNameZh,
  isFlightCategory,
  normalizeCategory,
} from "./aviationWeather";

describe("aviationWeather", () => {
  it("给四个飞行类别各一种不同的颜色", () => {
    const colors = Object.values(FLIGHT_CATEGORY_COLORS);
    expect(new Set(colors).size).toBe(4);
    expect(categoryColor("LIFR")).toBe(FLIGHT_CATEGORY_COLORS.LIFR);
  });

  it("四类都有中文名，且与类别一一对应", () => {
    expect(FLIGHT_CATEGORIES).toHaveLength(4);
    for (const c of FLIGHT_CATEGORIES) {
      expect(FLIGHT_CATEGORY_ZH[c]).toBeTruthy();
    }
    expect(categoryNameZh("IFR")).toBe(FLIGHT_CATEGORY_ZH.IFR);
  });

  it("缺失的类别返回 null 颜色，绝不回退成 VFR", () => {
    for (const missing of [null, undefined, "", "null", "NULL", "n/a", "-"]) {
      expect(categoryColor(missing)).toBeNull();
      expect(normalizeCategory(missing)).toBeNull();
      expect(isFlightCategory(missing)).toBe(false);
    }
    expect(categoryColor("WHATEVER")).toBeNull();
    expect(categoryNameZh("null")).toBe("无类别");
  });

  it("大小写与空白不影响识别", () => {
    expect(normalizeCategory(" vfr ")).toBe("VFR");
    expect(categoryColor("Mvfr")).toBe(FLIGHT_CATEGORY_COLORS.MVFR);
  });

  it("危险区未收录时回退原始代码，不编造中文名", () => {
    expect(hazardNameZh("VA")).toBe(HAZARD_ZH.VA);
    expect(hazardNameZh("ZZ")).toBe("ZZ");
    expect(hazardNameZh(null)).toBe("未知危险区");
  });

  it("未知危险区给稳定的中性色，而不是某个已知类别的颜色", () => {
    const c = hazardColor("ZZ");
    expect(c).toBe(UNKNOWN_HAZARD_COLOR);
    expect(Object.values(HAZARD_COLORS)).not.toContain(UNKNOWN_HAZARD_COLOR);
  });

  it("危险区配色键与中文名键一致", () => {
    expect(Object.keys(HAZARD_COLORS).sort()).toEqual(Object.keys(HAZARD_ZH).sort());
  });

  it("火山灰与热带气旋更醒目", () => {
    expect(hazardFillOpacity("VA")).toBeGreaterThan(hazardFillOpacity("TS"));
    expect(hazardFillOpacity("TC")).toBeGreaterThan(hazardFillOpacity("TURB"));
  });
});
