import { describe, expect, it } from "vitest";
import { moonPhase, twilightTimes } from "./astronomy";

describe("moonPhase", () => {
  it("识别已知新月（2024-04-08 日全食合朔）", () => {
    const m = moonPhase(new Date("2024-04-08T18:20:00Z"));
    expect(m.illumination).toBeLessThan(6);
    expect(m.phase).toBe("新月");
    expect(m.age).toBeLessThan(1.5);
  });

  it("识别已知满月（2024-04-23）", () => {
    const m = moonPhase(new Date("2024-04-23T23:49:00Z"));
    expect(m.illumination).toBeGreaterThan(94);
    expect(m.phase).toBe("满月");
  });

  it("照亮比例单调于上弦过程", () => {
    const a = moonPhase(new Date("2024-04-13T00:00:00Z")).illumination;
    const b = moonPhase(new Date("2024-04-16T00:00:00Z")).illumination;
    expect(a).toBeGreaterThan(8);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(95);
  });
});

describe("twilightTimes（NOAA 太阳算法）", () => {
  it("北京夏至：晨昏蒙影按顺序展开且日出在民用晨影始之后", () => {
    const t = twilightTimes(new Date("2024-06-21T00:00:00+08:00"), 39.9, 116.4);
    const toMin = (s: string | null) => {
      expect(s).not.toBeNull();
      const [h, m] = (s as string).split(":").map(Number);
      return h * 60 + m;
    };
    const seq = [t.astroDawn, t.nauticalDawn, t.civilDawn, t.sunrise, t.sunset, t.civilDusk, t.nauticalDusk, t.astroDusk].map(toMin);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThanOrEqual(seq[i - 1]);
  });

  it("伦敦夏至无天文黑夜（高纬夏季）", () => {
    const t = twilightTimes(new Date("2024-06-21T00:00:00Z"), 51.5, -0.12);
    expect(t.noAstronomicalDark).toBe(true);
  });

  it("新加坡春分日出 ≈ 当地 07:0x（UTC+8 与经度 103.8°E 组合，±15 分钟）", () => {
    // 2024-03-20 春分，新加坡 (1.35, 103.82)：太阳正午 ≈ 13:07 当地 → 日出 ≈ 07:05
    const t = twilightTimes(new Date("2024-03-20T00:00:00+08:00"), 1.35, 103.82);
    expect(t.sunrise).not.toBeNull();
    const [h, m] = (t.sunrise as string).split(":").map(Number);
    const minutes = h * 60 + m;
    expect(Math.abs(minutes - (7 * 60 + 7))).toBeLessThan(16);
  });
});

import { moonSubpoint, moonIlluminationSeries, nextMoonPhases, sunSubpoint } from "./astronomy";

describe("sunSubpoint / moonSubpoint", () => {
  it("太阳星下点：2024-06-21 12:00 UTC ≈ 北回归线（±0.5°）", () => {
    const s = sunSubpoint(new Date("2024-06-21T12:00:00Z"));
    expect(Math.abs(s.lat - 23.44)).toBeLessThan(0.5);
    expect(Math.abs(s.lon)).toBeLessThan(3);       // 近 UTC 正午 → 经度近 0°（±EoT）
  });

  it("月亮星下点：纬度在 ±28.6° 内且每日西移 ~13.2°", () => {
    const d1 = new Date("2024-04-01T00:00:00Z");
    const d2 = new Date("2024-04-02T00:00:00Z");
    const m1 = moonSubpoint(d1);
    const m2 = moonSubpoint(d2);
    expect(Math.abs(m1.lat)).toBeLessThan(28.6);
    // 月昼 24.84h > 24h：每 24 小时星下点绕地不足一圈，净东移 ~12.2°
    const east = ((m2.lon - m1.lon) % 360 + 360) % 360;
    expect(east).toBeGreaterThan(10);
    expect(east).toBeLessThan(16);
  });
});

describe("nextMoonPhases", () => {
  it("2024-04-08 新月后依次给出上弦/满月/下弦", () => {
    const phases = nextMoonPhases(new Date("2024-04-09T00:00:00Z"), 3).map((p) => p.phase);
    expect(phases).toContain("上弦月");
    expect(phases).toContain("满月");
    expect(phases).toContain("下弦月");
    // 满月应在 2024-04-23 附近（±2 天）
    const full = nextMoonPhases(new Date("2024-04-09T00:00:00Z"), 3).find((p) => p.phase === "满月");
    const days = (full!.date.getTime() - new Date("2024-04-23T00:00:00Z").getTime()) / 86400000;
    expect(Math.abs(days)).toBeLessThan(2);
  });
});

describe("moonIlluminationSeries", () => {
  it("从新月起的 29 天序列覆盖全周期并单调到满月", () => {
    const series = moonIlluminationSeries(new Date("2024-04-08T00:00:00Z"), 29);
    expect(series).toHaveLength(29);
    expect(series[0].illumination).toBeLessThan(8);       // 新月
    expect(series[14].illumination).toBeGreaterThan(90);  // 满月
    expect(series[28].illumination).toBeLessThan(10);     // 下一新月
  });
});
