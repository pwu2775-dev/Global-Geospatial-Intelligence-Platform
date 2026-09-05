import { describe, it, expect } from "vitest";
import {
  subsolarPoint, destinationPoint, boundaryLatOnMeridian, computeTerminator, computeTwilightBands, TWILIGHT_ELEVATIONS,
} from "./terminatorBands";

/** 两点间球面角距离（度）。 */
function angularDistanceDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const p1 = lat1 * D2R, p2 = lat2 * D2R;
  const cos = Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos((lon1 - lon2) * D2R);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * R2D;
}

function antisolarOf(now: number): { lat: number; lon: number } {
  const sun = subsolarPoint(now);
  return { lat: -sun.lat, lon: ((sun.lon + 180 + 540) % 360) - 180 };
}

describe("destinationPoint", () => {
  it("往返一致：从起点出发走 distDeg，落点到起点的实际角距离应等于 distDeg（覆盖多组起点/方位角/距离）", () => {
    const starts: [number, number][] = [[0, 0], [10, 50], [-15, -120], [23.4, 179], [-23.4, -179], [1, 0]];
    const bearings = [0, 45, 90, 135, 180, 225, 270, 315, 33];
    const dists = [72, 78, 84, 90];
    let checked = 0;
    for (const [lat0, lon0] of starts) {
      for (const brng of bearings) {
        for (const d of dists) {
          const { lat, lon } = destinationPoint(lat0, lon0, brng, d);
          expect(lat).toBeGreaterThanOrEqual(-90);
          expect(lat).toBeLessThanOrEqual(90);
          const back = angularDistanceDeg(lat0, lon0, lat, lon);
          expect(back).toBeCloseTo(d, 2);
          checked++;
        }
      }
    }
    expect(checked).toBe(starts.length * bearings.length * dists.length);
  });
});

describe("boundaryLatOnMeridian", () => {
  it("求出的纬度到圆心的角距离恰等于目标半径（覆盖多组满足'capPole 在圈内'前提的圆心/半径/经度组合）", () => {
    // centerLat 必须让 90-|centerLat| < radiusDeg（capPole 在圈内）才满足二分前提，
    // 这里用 |centerLat|>=19° 搭配 radii 里最小的 72°（90-19=71<72）保证恒成立
    const centers: [number, number][] = [[20, 50], [-23.4, -120], [19.5, 179], [-20, -179]];
    const radii = [72, 78, 84, 90];
    const lons = [-180, -90, -30, 0, 17, 90, 145, 180];
    let checked = 0;
    for (const [centerLat, centerLon] of centers) {
      const capPole = centerLat >= 0 ? 90 : -90;
      for (const radiusDeg of radii) {
        for (const lonDeg of lons) {
          const lat = boundaryLatOnMeridian(centerLat, centerLon, radiusDeg, lonDeg, capPole);
          const p1 = lat * Math.PI / 180, p2 = centerLat * Math.PI / 180;
          const cos = Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos((lonDeg - centerLon) * Math.PI / 180);
          const d = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
          expect(d).toBeCloseTo(radiusDeg, 2);
          expect(lat).toBeGreaterThanOrEqual(-90);
          expect(lat).toBeLessThanOrEqual(90);
          checked++;
        }
      }
    }
    expect(checked).toBe(centers.length * radii.length * lons.length);
  });
});

describe("subsolarPoint / computeTerminator", () => {
  it("日下点纬度量级在合理范围内（|lat| <= 23.5°）", () => {
    const { lat } = subsolarPoint(Date.UTC(2026, 8, 3, 6, 0, 0));
    expect(Math.abs(lat)).toBeLessThanOrEqual(23.5);
  });

  it("生成的多边形闭合、纬度均合法", () => {
    const now = Date.UTC(2026, 8, 3, 6, 0, 0);
    const { night, line } = computeTerminator(now);
    expect(night[0]).toEqual(night[night.length - 1]);
    expect(line.length).toBeGreaterThan(100);
    for (const [, lat] of line) {
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
    }
  });

  it("回归：晨昏线折线上每个点到日下点的角距离恰为 90°——覆盖两至与春秋分附近（2026-09-04 报告的南极黑色扇形拉丝发生在接近秋分时）", () => {
    const dates = [
      Date.UTC(2026, 5, 21, 12, 0, 0),
      Date.UTC(2026, 11, 21, 12, 0, 0),
      Date.UTC(2026, 8, 3, 6, 0, 0),
      Date.UTC(2026, 8, 22, 12, 0, 0),  // 接近秋分（dec≈0）
      Date.UTC(2026, 2, 20, 12, 0, 0),  // 接近春分（dec≈0）
    ];
    for (const now of dates) {
      const sun = subsolarPoint(now);
      const { line } = computeTerminator(now);
      for (const [lon, lat] of line) {
        const d = angularDistanceDeg(lat, lon, sun.lat, sun.lon);
        expect(d).toBeCloseTo(90, 1);
      }
    }
  });
});

describe("computeTwilightBands", () => {
  it("按 TWILIGHT_ELEVATIONS 顺序返回 4 条带，每条带每个点到对日点角距离恰为 90+elevDeg", () => {
    const now = Date.UTC(2026, 8, 3, 6, 0, 0);
    const antisolar = antisolarOf(now);
    const bands = computeTwilightBands(now);
    expect(bands.map((b) => b.elevDeg)).toEqual(TWILIGHT_ELEVATIONS);
    for (const b of bands) {
      const expectedRadius = 90 + b.elevDeg;
      // 含极点的带最后 3 个点是收尾用的极点闭合段，不参与半径校验；
      // 不含极点的带（春秋分附近的深阈值带）整个环都是采样点，全部校验
      const containsPole = b.night.length > 182;
      const curve = containsPole ? b.night.slice(0, -3) : b.night;
      for (const [lon, lat] of curve) {
        const d = angularDistanceDeg(lat, lon, antisolar.lat, antisolar.lon);
        expect(d).toBeCloseTo(expectedRadius, 1);
      }
    }
  });

  it("回归：接近春秋分（深阈值带可能完全不含极点）时依然生成合法、半径正确的闭合环，不崩溃不出 NaN", () => {
    // 2026-09-04 用户报告的南极伪影场景：太阳赤纬接近 0，-18°带（半径72°）此时
    // 到最近极的距离（90°-|dec|，接近 0 时约等于 90°）大于 72°，球冠根本不含极点
    const dates = [
      Date.UTC(2026, 8, 22, 12, 0, 0),
      Date.UTC(2026, 2, 20, 12, 0, 0),
      Date.UTC(2026, 8, 3, 6, 0, 0),
      Date.UTC(2026, 8, 4, 8, 30, 0),
    ];
    for (const now of dates) {
      const antisolar = antisolarOf(now);
      const bands = computeTwilightBands(now);
      for (const b of bands) {
        expect(b.night.length).toBeGreaterThan(3);
        for (const [lon, lat] of b.night) {
          expect(Number.isFinite(lon)).toBe(true);
          expect(Number.isFinite(lat)).toBe(true);
          expect(lat).toBeGreaterThanOrEqual(-90 - 1e-6);
          expect(lat).toBeLessThanOrEqual(90 + 1e-6);
        }
        // 首尾闭合
        expect(b.night[0][0]).toBeCloseTo(b.night[b.night.length - 1][0], 6);
        expect(b.night[0][1]).toBeCloseTo(b.night[b.night.length - 1][1], 6);
        // 抽样校验半径（不含极点收尾段的普通采样点，取前几个必然是真实边界点）
        for (const [lon, lat] of b.night.slice(0, 5)) {
          const d = angularDistanceDeg(lat, lon, antisolar.lat, antisolar.lon);
          expect(d).toBeCloseTo(90 + b.elevDeg, 1);
        }
      }
    }
  });

  it("固定环上，elev 越负半径越小（90+elevDeg 单调递减）", () => {
    const bands = computeTwilightBands(Date.UTC(2026, 11, 21, 12, 0, 0)); // 冬至，保证所有带都含极点，几何最规整
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const antisolar = antisolarOf(now);
    for (const b of bands) {
      const [lon, lat] = b.night[0];
      const d = angularDistanceDeg(lat, lon, antisolar.lat, antisolar.lon);
      expect(d).toBeCloseTo(90 + b.elevDeg, 1);
    }
  });
});
