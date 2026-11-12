import { describe, expect, it } from "vitest";
import { orbiterAt, orbiterInclinationDeg, type OrbiterSample } from "./solarOrbiters";

describe("orbiterInclinationDeg", () => {
  // 惯性系里半径 R、倾角 i 的圆轨道，转到以 Ω 自转的天体固连系，再采样成 [t, lon, lat, alt]
  const R = 3689.5, radius = 3389.5, mu = 42828.37, n = Math.sqrt(mu / R ** 3), omega = (350.89 * Math.PI) / 180 / 86400;
  const track = (incDeg: number) => {
    const i = (incDeg * Math.PI) / 180, out: OrbiterSample[] = [];
    for (let t = 0; t <= 7200; t += 60) {
      const u = n * t, x = R * Math.cos(u), y = R * Math.sin(u) * Math.cos(i), z = R * Math.sin(u) * Math.sin(i);
      const c = Math.cos(omega * t), s = Math.sin(omega * t); // 固连系 = 惯性系绕 Z 反向转 Ωt
      const bx = c * x + s * y, by = -s * x + c * y;
      out.push([t, (Math.atan2(by, bx) * 180) / Math.PI, (Math.asin(z / R) * 180) / Math.PI, R - radius]);
    }
    return out;
  };
  it("还原顺行、近极与逆行轨道的倾角", () => {
    for (const inc of [30, 74, 93, 150]) expect(orbiterInclinationDeg(track(inc), 3600_000, radius, omega)).toBeCloseTo(inc, 0);
  });
  it("窗口外返回 null", () => expect(orbiterInclinationDeg(track(74), 99_999_000, radius, omega)).toBeNull());
});

describe("orbiterAt", () => {
  const samples: OrbiterSample[] = [[0, 170, 10, 300], [60, -170, 10, 300]];
  it("interpolates across the antimeridian without jumping", () => {
    const fix = orbiterAt(samples, 30_000, 3389.5)!;
    expect(Math.abs(Math.abs(fix.lon) - 180)).toBeLessThan(1);
    expect(fix.altKm).toBeGreaterThan(290);
  });
  it("returns null outside the sampled window", () => {
    expect(orbiterAt(samples, 120_000, 3389.5)).toBeNull();
    expect(orbiterAt(samples, -1000, 3389.5)).toBeNull();
  });
});
