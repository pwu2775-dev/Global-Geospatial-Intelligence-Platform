import { describe, expect, it } from "vitest";
import { twilightTimes } from "./astronomy";
import {
  applyNightCloud, astroCsv, bortleNumber, buildAstroSeries, darkWindowHours,
  hoursBetween, isGoodStargazingNight, stargazingScore, summariseAstroSeries,
  type AstroDayRow, type HourlyCloudPoint,
} from "./astroTopic";

/** 构造确定性的两行表（第 i 行暗窗 = 第 i 行昏影终 → 第 i+1 行晨影始），不依赖机器时区。 */
function twoRows(dusk: string | null = "20:00", dawn = "04:00", illumination = 10): AstroDayRow[] {
  return [
    { date: "2026-11-09", weekday: "周一", weekdayId: "mon", sunrise: "06:40", sunset: "17:45", daylightHours: 11.1,
      astroDusk: dusk, astroDawn: null, darkHours: hoursBetween(dusk, dawn), illumination, phase: "新月", phaseId: "new", nightCloud: null },
    { date: "2026-11-10", weekday: "周二", weekdayId: "tue", sunrise: "06:41", sunset: "17:44", daylightHours: 11,
      astroDusk: dusk, astroDawn: dawn, darkHours: hoursBetween(dusk, dawn), illumination, phase: "新月", phaseId: "new", nightCloud: null },
  ];
}

/** 生成从 startH 起 n 小时的地点本地 hourly（时间串 + 固定云量）。 */
function hourlyFrom(date: string, startH: number, n: number, cloud: number): HourlyCloudPoint[] {
  const day2 = date === "2026-11-09" ? "2026-11-10" : date;
  const out: HourlyCloudPoint[] = [];
  for (let i = 0; i < n; i++) {
    const h = startH + i;
    const d = h >= 24 ? day2 : date;
    const hh = h % 24;
    out.push({ time: `${d}T${String(hh).padStart(2, "0")}:00`, cloud_cover: cloud });
  }
  return out;
}

describe("hoursBetween", () => {
  it("同日区间与跨午区间都按真实时长计算", () => {
    expect(hoursBetween("06:00", "18:00")).toBe(12);
    expect(hoursBetween("20:30", "05:00")).toBe(8.5);
    expect(hoursBetween(null, "05:00")).toBeNull();
    expect(hoursBetween("06:00", null)).toBeNull();
  });
});

describe("buildAstroSeries", () => {
  it("生成连续逐日表：日期、日出日落、日长、暗窗、月照与月相", () => {
    const rows = buildAstroSeries(new Date(2026, 10, 9, 12), 7, 22.17, 113.61);
    expect(rows).toHaveLength(7);
    expect(rows[0].date).toBe("2026-11-09");
    expect(rows[6].date).toBe("2026-11-15");
    for (const r of rows) {
      expect(r.sunrise).toMatch(/^\d{1,2}:\d{2}$/);
      expect(r.sunset).toMatch(/^\d{1,2}:\d{2}$/);
      expect(r.daylightHours).toBeGreaterThan(9);
      expect(r.daylightHours).toBeLessThan(15);
      expect(r.darkHours).toBeGreaterThan(0);
      expect(r.illumination).toBeGreaterThanOrEqual(0);
      expect(r.illumination).toBeLessThanOrEqual(100);
      expect(r.phase.length).toBeGreaterThan(0);
    }
  });

  it("高纬夏季无天文夜时暗窗为 null，而不是补 0", () => {
    const rows = buildAstroSeries(new Date(2024, 5, 21, 12), 3, 51.5, -0.12);
    expect(rows.every((r) => r.darkHours === null)).toBe(true);
    expect(summariseAstroSeries(rows).noDarkNights).toBe(3);
    expect(darkWindowHours(twilightTimes(new Date(2024, 5, 21, 12), 51.5, -0.12))).toBeNull();
  });

  it("统计口径只基于有效暗窗，新月窗口按月照 ≤25% 计数", () => {
    const rows = buildAstroSeries(new Date(2026, 10, 9, 12), 30, 22.17, 113.61);
    const s = summariseAstroSeries(rows);
    expect(s.days).toBe(30);
    expect(s.meanDarkHours).not.toBeNull();
    expect(s.maxDarkHours).toBeGreaterThanOrEqual(s.meanDarkHours!);
    expect(s.newMoonDays).toBeGreaterThan(0);
    expect(s.newMoonDays).toBeLessThan(30);
  });
});

describe("bortleNumber / stargazingScore", () => {
  it("从区间字符串取起始等级；无法解析时返回 null", () => {
    expect(bortleNumber("≈B1–2")).toBe(1);
    expect(bortleNumber("≈B8–9")).toBe(8);
    expect(bortleNumber(null)).toBeNull();
    expect(bortleNumber("未知")).toBeNull();
  });

  it("暗夜 + 新月优于城市 + 满月，且始终落在 1–5", () => {
    const dark = stargazingScore("≈B1–2", 0)!;
    const city = stargazingScore("≈B8–9", 100)!;
    expect(dark).toBeGreaterThan(city);
    expect(dark).toBeLessThanOrEqual(5);
    expect(city).toBeGreaterThanOrEqual(1);
    expect(stargazingScore(null, 0)).toBeNull();
  });
});

describe("applyNightCloud / isGoodStargazingNight", () => {
  it("暗窗 [20:00, 04:00) 内 8 个小时全部命中并取均值（跨午夜）", () => {
    const rows = applyNightCloud(twoRows(), hourlyFrom("2026-11-09", 20, 10, 42), 0);
    expect(rows[0].nightCloud).toBe(42);
  });

  it("时区差把暗窗换算到地点本地：tzDeltaMin=+60 时窗口变为 [21:00, 05:00)", () => {
    // 20:00 的点在窗外、21:00-04:00 的 8 个点在窗内
    const pts = hourlyFrom("2026-11-09", 20, 10, 10);
    pts[0].cloud_cover = 90;                       // 20:00，tz 换算后不在窗内
    const rows = applyNightCloud(twoRows(), pts, 60);
    expect(rows[0].nightCloud).toBe(10);
  });

  it("预报只覆盖暗窗一部分时取已覆盖小时的均值；完全未覆盖为 null（不补 0）", () => {
    const partial = applyNightCloud(twoRows(), hourlyFrom("2026-11-09", 22, 3, 55), 0);
    expect(partial[0].nightCloud).toBe(55);        // 窗内 22/23/00 三小时
    const none = applyNightCloud(twoRows(), hourlyFrom("2026-11-09", 0, 5, 30), 0);
    expect(none[0].nightCloud).toBeNull();
  });

  it("cloud_cover 缺失的小时被跳过；全缺失时为 null", () => {
    const pts = hourlyFrom("2026-11-09", 20, 8, 40);
    pts[0].cloud_cover = null;
    pts[3].cloud_cover = "n/a";
    const rows = applyNightCloud(twoRows(), pts, 0);
    expect(rows[0].nightCloud).toBe(40);
    const allNull = applyNightCloud(twoRows(), pts.map((p) => ({ ...p, cloud_cover: null })), 0);
    expect(allNull[0].nightCloud).toBeNull();
  });

  it("末行无次日晨影始、缺天文夜或缺昏影终时均为 null", () => {
    const rows = applyNightCloud(twoRows(), hourlyFrom("2026-11-09", 20, 12, 20), 0);
    expect(rows[1].nightCloud).toBeNull();         // 末行
    const noDark = applyNightCloud(twoRows(null, "04:00"), hourlyFrom("2026-11-09", 20, 10, 20), 0);
    expect(noDark[0].nightCloud).toBeNull();       // astroDusk 为 null
  });

  it("宜观星判定：有暗窗 ∩ 月照 ≤25% ∩ 云量 ≤30%；云量未知不算", () => {
    expect(isGoodStargazingNight({ ...twoRows()[0], nightCloud: 25, darkHours: 8 })).toBe(true);
    expect(isGoodStargazingNight({ ...twoRows()[0], nightCloud: 60, darkHours: 8 })).toBe(false);
    expect(isGoodStargazingNight({ ...twoRows()[0], nightCloud: 25, darkHours: null })).toBe(false);
    expect(isGoodStargazingNight({ ...twoRows()[0], nightCloud: 25, darkHours: 8, illumination: 60 })).toBe(false);
    expect(isGoodStargazingNight({ ...twoRows()[0], nightCloud: null, darkHours: 8 })).toBe(false);
  });

  it("汇总统计宜观星夜数与已知夜均云量", () => {
    const rows = applyNightCloud(twoRows(), hourlyFrom("2026-11-09", 20, 10, 20), 0);
    const s = summariseAstroSeries(rows);
    expect(s.goodNights).toBe(1);
    expect(s.meanNightCloud).toBe(20);
    const allUnknown = summariseAstroSeries(buildAstroSeries(new Date(2026, 10, 9, 12), 7, 22.17, 113.61));
    expect(allUnknown.goodNights).toBe(0);         // 云量全部未知
    expect(allUnknown.meanNightCloud).toBeNull();
  });
});

describe("stargazingScore 天气修正", () => {
  it("不传云量时行为与旧两因子版一致；传入时计入天气因子", () => {
    // 暗夜+新月两因子基准：(lp 5 + moon 1)/2 = 3
    const base = stargazingScore("≈B1–2", 0)!;
    expect(base).toBe(3);
    expect(stargazingScore("≈B1–2", 0, null)).toBe(base);
    expect(stargazingScore("≈B1–2", 0, 0)).toBe(4);      // 晴空加分：(5+1+5)/3 ≈ 4
    expect(stargazingScore("≈B1–2", 0, 100)).toBe(2);    // 满云拉到 (5+1+1)/3 ≈ 2
    expect(stargazingScore("≈B1–2", 0, 0)!).toBeGreaterThan(stargazingScore("≈B1–2", 0, 90)!);
  });
});

describe("astroCsv", () => {
  it("元数据行以 # 开头、缺失值导出为空、含逗号与引号的单元格正确转义", () => {
    const csv = astroCsv(
      ["日期", "台址", "暗窗(h)"],
      [["2026-11-09", "Mauna Kea, 天文台群", null], ["2026-11-10", '含"引号"', 8.5]],
      ["GGIP 天文时序导出", "缺失值不补零"],
    );
    const lines = csv.split("\n");
    expect(lines[0]).toBe("# GGIP 天文时序导出");
    expect(lines[1]).toBe("# 缺失值不补零");
    expect(lines[2]).toBe("日期,台址,暗窗(h)");
    expect(lines[3]).toContain('"Mauna Kea, 天文台群"');
    expect(lines[3]).toContain(","); // 末尾空值不补 0
    expect(lines[3].endsWith(",")).toBe(true);
    expect(lines[4]).toContain('"含""引号"""');
    expect(lines[4]).toContain("8.5");
  });
});
