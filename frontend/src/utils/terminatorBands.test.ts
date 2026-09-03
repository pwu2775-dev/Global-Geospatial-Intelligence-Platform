import { describe, it, expect } from "vitest";
import {
  solveLatForElevation, sunElevationDeg,
  computeElevationBoundary, computeTerminator, computeTwilightBands, TWILIGHT_ELEVATIONS,
} from "./terminatorBands";

const D2R = Math.PI / 180;

describe("solveLatForElevation", () => {
  it("往返一致：解出的纬度代入太阳高度角公式应还原出目标 elev（覆盖多组时角/赤纬/高度角）", () => {
    const decs = [-20, -10, 0, 10, 20];
    const has = [-150, -90, -30, 0, 45, 100, 170];
    const elevs = [0, -6, -12, -18];
    let checked = 0;
    for (const decDeg of decs) {
      for (const haDeg of has) {
        for (const elevDeg of elevs) {
          const lat = solveLatForElevation(haDeg * D2R, decDeg * D2R, elevDeg * D2R);
          if (lat === null) continue; // 极区无解，允许
          const back = sunElevationDeg(lat, haDeg * D2R, decDeg * D2R);
          expect(back).toBeCloseTo(elevDeg, 3);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(50); // 确保绝大多数组合都真正跑到了断言，不是全被 null 跳过
  });

  it("elev=0 时与经典晨昏线公式 atan(-cos(ha)/tan(dec)) 一致", () => {
    const decDeg = 15, haDeg = 40;
    const lat = solveLatForElevation(haDeg * D2R, decDeg * D2R, 0);
    const classic = Math.atan(-Math.cos(haDeg * D2R) / Math.tan(decDeg * D2R));
    expect(lat).not.toBeNull();
    expect(lat!).toBeCloseTo(classic, 6);
  });

  it("R 退化为 0（dec=0 且 cos(ha)=0）时返回 null 而不是 NaN", () => {
    const lat = solveLatForElevation(90 * D2R, 0, 10 * D2R);
    expect(lat).toBeNull();
  });
});

describe("computeElevationBoundary / computeTerminator", () => {
  const now = Date.UTC(2026, 8, 3, 6, 0, 0);

  it("生成的多边形闭合、经度覆盖 -180..180", () => {
    const { night, line } = computeTerminator(now);
    expect(line.length).toBeGreaterThan(100);
    expect(night[0]).toEqual(night[night.length - 1]);
    expect(line[0][0]).toBe(-180);
    expect(line[line.length - 1][0]).toBe(180);
  });

  it("纬度值均在合法范围 [-90,90] 内", () => {
    const { line } = computeElevationBoundary(now, -18);
    for (const [, lat] of line) {
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
    }
  });
});

describe("computeTwilightBands", () => {
  const now = Date.UTC(2026, 8, 3, 6, 0, 0);

  it("按 TWILIGHT_ELEVATIONS 顺序返回 4 条带", () => {
    const bands = computeTwilightBands(now);
    expect(bands.map((b) => b.elevDeg)).toEqual(TWILIGHT_ELEVATIONS);
  });

  it("固定经线上，各条带边界纬度随 elevDeg 单调变化（elev 越负、边界纬度越靠近夜极）", () => {
    const bands = computeTwilightBands(now);
    const lonIdx = 90; // 对应 lon = -180 + 90*2 = 0
    const lats = TWILIGHT_ELEVATIONS.map((elevDeg) => bands.find((x) => x.elevDeg === elevDeg)!.night[lonIdx][1]);
    for (let i = 1; i < lats.length; i++) {
      expect(lats[i]).toBeLessThanOrEqual(lats[i - 1] + 1e-6);
    }
  });

  it("回归：相邻经度采样点之间纬度连续，不出现自相交尖劈（2026-09-04 南极附近黑色扇形拉丝的成因）", () => {
    // 覆盖两至附近（|dec| 接近极值 23.4°）——原先按方程精确求解 -18°等深阈值时，
    // 靠近两极的经线可能有两个高度角交点，相邻经度采样在两支间跳变，产生远超
    // "经度步长 2° 应有的连续曲线变化量"的巨大纬度跳变；改用平移近似后不应再出现。
    const dates = [
      Date.UTC(2026, 5, 21, 12, 0, 0),  // 北半球夏至附近，dec≈+23.4°
      Date.UTC(2026, 11, 21, 12, 0, 0), // 北半球冬至附近，dec≈-23.4°
      Date.UTC(2026, 8, 3, 6, 0, 0),
    ];
    for (const now of dates) {
      const bands = computeTwilightBands(now);
      for (const b of bands) {
        // 最后 3 个点是收尾的极点闭合段（人为跳到 darkPole），不参与连续性检查
        const curve = b.night.slice(0, b.night.length - 3);
        for (let i = 1; i < curve.length; i++) {
          const dLat = Math.abs(curve[i][1] - curve[i - 1][1]);
          expect(dLat).toBeLessThan(15); // 经度步长仅 2°，正常曲线相邻点纬度差远小于此
        }
      }
    }
  });
});
