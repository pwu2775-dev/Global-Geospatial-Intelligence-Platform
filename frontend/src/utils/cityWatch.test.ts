import { describe, expect, it } from "vitest";
import { CITY_CATALOG, cityClock, normalizeCityIds, weatherLabel } from "./cityWatch";

describe("city watch", () => {
  it("城市时钟使用所在地时区，跨日期与夏令时均正确", () => {
    const winter = Date.parse("2026-01-15T23:30:00Z");
    expect(cityClock("Asia/Shanghai", winter).time).toBe("07:30:00");
    expect(cityClock("Asia/Shanghai", winter).date).toContain("2026/1/16");
    expect(cityClock("America/New_York", winter).time).toBe("18:30:00");
    expect(cityClock("America/New_York", Date.parse("2026-07-15T23:30:00Z")).time).toBe("19:30:00");
    expect(cityClock("Asia/Kathmandu", winter).time).toBe("05:15:00");
  });
  it("城市目录没有重复 ID，坐标和 IANA 时区都有效", () => {
    expect(new Set(CITY_CATALOG.map(c => c.id)).size).toBe(CITY_CATALOG.length);
    for (const city of CITY_CATALOG) {
      expect(Math.abs(city.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(city.lon)).toBeLessThanOrEqual(180);
      expect(() => cityClock(city.timeZone, Date.now())).not.toThrow();
    }
  });
  it("恢复持久化配置时过滤未知 ID、去重并限制请求数量", () => {
    expect(normalizeCityIds(["shenzhen", "bad", "shenzhen", "london"])).toEqual(["shenzhen", "london"]);
    expect(normalizeCityIds(null)).toEqual([]);
    expect(normalizeCityIds(CITY_CATALOG.map(c => c.id))).toHaveLength(6);
  });
  it("晴天的 0 代码与缺失天气分开，零值不能当成缺失", () => {
    expect(weatherLabel(0)).toBe("晴");
    expect(weatherLabel(null)).toBe("天气未知");
    expect(weatherLabel(95)).toBe("雷暴");
  });
});
