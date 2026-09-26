import { describe, expect, it } from "vitest";
import { subsolarInfo, subsolarTrack, fmtLat, fmtLon } from "./subsolar";

const T = (iso: string) => Date.parse(iso);

describe("subsolar", () => {
  it("夏至（北半球）日下点纬度≈23.4°N；冬至≈23.4°S；春分≈0°", () => {
    expect(subsolarInfo(T("2026-06-21T12:00:00Z")).lat).toBeGreaterThan(23.3);
    expect(subsolarInfo(T("2026-06-21T12:00:00Z")).lat).toBeLessThan(23.5);
    expect(subsolarInfo(T("2026-12-21T12:00:00Z")).lat).toBeLessThan(-23.3);
    expect(Math.abs(subsolarInfo(T("2026-03-20T15:00:00Z")).lat)).toBeLessThan(0.6);
  });

  it("UTC 正午日下点在本初子午线附近（±4°，受均时差影响），每小时西移约 15°", () => {
    const a = subsolarInfo(T("2026-09-26T12:00:00Z")).lon;
    expect(Math.abs(a)).toBeLessThan(4);
    const b = subsolarInfo(T("2026-09-26T13:00:00Z")).lon;
    const d = ((a - b + 540) % 360) - 180;          // 西移量
    expect(d).toBeGreaterThan(14.9);
    expect(d).toBeLessThan(15.1);
  });

  it("与回归线的关系描述：回归线之间有直射，之外没有", () => {
    expect(subsolarInfo(T("2026-06-21T12:00:00Z")).tropic).toMatch(/北回归线/);
    expect(subsolarInfo(T("2026-09-23T12:00:00Z")).hemisphere).toMatch(/赤道|北|南/);
  });

  it("轨迹：24 小时、10 分钟一点；跨 ±180° 时拆成多段，段内相邻经度差 <180", () => {
    const segs = subsolarTrack(T("2026-09-26T00:00:00Z"), 24, 10);
    const total = segs.reduce((n, s) => n + s.length, 0);
    expect(total).toBe(24 * 6 + 1);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    for (const s of segs) for (let i = 1; i < s.length; i++) expect(Math.abs(s[i][0] - s[i - 1][0])).toBeLessThan(180);
    // 纬度在一天内几乎不变（<0.5°）
    const lats = segs.flat().map((p) => p[1]);
    expect(Math.max(...lats) - Math.min(...lats)).toBeLessThan(0.5);
  });

  it("坐标格式：N/S E/W，保留 2 位", () => {
    expect(fmtLat(23.456)).toBe("23.46° N");
    expect(fmtLat(-3.2)).toBe("3.20° S");
    expect(fmtLon(-100)).toBe("100.00° W");
    expect(fmtLon(0)).toBe("0.00° E");
  });
});
