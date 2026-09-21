import { describe, expect, it } from "vitest";
import type { StormPoint, StormSummary } from "./types";
import {
  ktToKmh, timeLabel, trackLineStrings, segmentFeatures, pointFeatures, trackBounds, stormStats, summarizeResults, peakIndex,
} from "./typhoonTrack";

const P = (t: string, lon: number, lat: number, wind: number | null, pres: number | null = null, color = "#fff"): StormPoint =>
  ({ t, lon, lat, wind_kt: wind, pres_mb: pres, sshs: null, category: "TS", color, nature: "TS", dist2land_km: null });

describe("基础换算", () => {
  it("kt->km/h：100kt=185km/h(185.2 取整)，null 保持 null", () => {
    expect(ktToKmh(100)).toBe(185);
    expect(ktToKmh(null)).toBeNull();
  });
  it("时间标签 MM-DD HH:MM", () => {
    expect(timeLabel("2013-11-05 12:00:00")).toBe("11-05 12:00");
    expect(timeLabel("2013-11-05T06:30:00")).toBe("11-05 06:30");
    expect(timeLabel("bad")).toBe("bad");
  });
});

describe("日期变更线断线", () => {
  it("178 -> -175 差 353>180 断成两段", () => {
    const pts = [P("a", 170, 20, 30), P("b", 178, 21, 40), P("c", -175, 22, 50), P("d", -170, 23, 45)];
    expect(trackLineStrings(pts)).toEqual([[[170, 20], [178, 21]], [[-175, 22], [-170, 23]]]);
  });
  it("分段特征跳过跨线段，剩 2 段，颜色取起点色", () => {
    const c = [P("a", 170, 20, 30, null, "#111"), P("b", 178, 21, 40, null, "#222"), P("c", -175, 22, 50, null, "#333"), P("d", -170, 23, 45, null, "#444")];
    expect(segmentFeatures(c).map((s) => s.properties!.color)).toEqual(["#111", "#333"]);
  });
  it("不跨线时为单段", () => {
    expect(trackLineStrings([P("a", 100, 10, 1), P("b", 101, 11, 1)]).length).toBe(1);
  });
});

describe("包围盒", () => {
  it("普通路径", () => {
    expect(trackBounds([P("a", 120, 10, 1), P("b", 130, 25, 1)])).toEqual([120, 10, 130, 25]);
  });
  it("跨日期变更线：负经度+360，-170 -> 190", () => {
    const pts = [P("a", 170, 20, 1), P("b", 178, 21, 1), P("c", -175, 22, 1), P("d", -170, 23, 1)];
    expect(trackBounds(pts)).toEqual([170, 20, 190, 23]);
  });
  it("空数组 null", () => { expect(trackBounds([])).toBeNull(); });
});

describe("路径点特征与统计", () => {
  const pts = [P("2020-01-01 00:00:00", 100, 10, 30, 1000), P("2020-01-01 06:00:00", 101, 11, null, null),
    P("2020-01-02 00:00:00", 102, 12, 90, 950), P("2020-01-02 12:00:00", 103, 13, 90, 960)];
  it("峰值取最早的最大风速，无风速点被跳过", () => { expect(peakIndex(pts)).toBe(2); });
  it("特征：无风速点 wind_kmh 为 null，峰值标记", () => {
    const f = pointFeatures(pts);
    expect(f[1].properties!.wind_kmh).toBeNull();
    expect(f[2].properties!.wind_kmh).toBe(167); // 90*1.852=166.68
    expect(f.map((x) => x.properties!.peak)).toEqual([false, false, true, false]);
    expect(f[0].properties!.label).toBe("01-01 00:00");
  });
  it("统计：最低气压 950，生命期 36h", () => {
    expect(stormStats(pts)).toMatchObject({ peakIdx: 2, peakWindKt: 90, minPresMb: 950, durationHours: 36, pointsWithWind: 3 });
  });
  it("全无风速：峰值 -1", () => {
    const s = stormStats([P("2020-01-01 00:00:00", 1, 1, null)]);
    expect(s.peakIdx).toBe(-1); expect(s.peakWindKt).toBeNull(); expect(s.durationHours).toBeNull();
  });
});

describe("检索统计", () => {
  const S = (season: number, w: number | null) => ({ sid: `${season}${w}`, season, max_wind_kt: w }) as unknown as StormSummary;
  it("平均 (100+50)/2=75，忽略 null；逐年升序", () => {
    const r = summarizeResults([S(2015, 100), S(2013, 50), S(2015, null)]);
    expect(r.count).toBe(3);
    expect(r.avgMaxWindKt).toBe(75);
    expect(r.byYear).toEqual([{ year: 2013, count: 1 }, { year: 2015, count: 2 }]);
  });
  it("空列表", () => { expect(summarizeResults([])).toEqual({ count: 0, avgMaxWindKt: null, byYear: [] }); });
});
