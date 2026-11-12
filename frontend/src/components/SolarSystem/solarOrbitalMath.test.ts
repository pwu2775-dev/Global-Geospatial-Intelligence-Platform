import { describe, expect, it } from "vitest";
import { hermiteState, inclinationDeg, parseTle, precessionToJ2000, rangeOf, speedOf, tleState, type InertialSample } from "./solarOrbitalMath";

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

describe("岁差矩阵", () => {
  it("J2000 当天是单位矩阵", () => {
    const m = precessionToJ2000(J2000_MS);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => expect(m[i]).toBeCloseTo(v, 9));
  });
  it("26 年后仍是正交矩阵，且只转动约 0.36°", () => {
    const m = precessionToJ2000(Date.UTC(2026, 10, 12));
    const col = [m[0], m[3], m[6]];
    expect(Math.hypot(...col)).toBeCloseTo(1, 9);
    const angle = Math.acos(Math.max(-1, Math.min(1, m[0]))) * (180 / Math.PI);
    expect(angle).toBeGreaterThan(0.2);
    expect(angle).toBeLessThan(0.5);
  });
});

describe("Hermite 插值", () => {
  // 半径 7000 km 的圆轨道，周期 5800 s，每 120 s 一个样本
  const R = 7000, w = (2 * Math.PI) / 5800;
  const sample = (t: number): InertialSample => [t, R * Math.cos(w * t), R * Math.sin(w * t), 0, -R * w * Math.sin(w * t), R * w * Math.cos(w * t), 0];
  const samples = Array.from({ length: 40 }, (_, i) => sample(1_000_000 + i * 120));
  it("样本之间的位置误差远小于线性插值", () => {
    const t = 1_000_000 + 7 * 120 + 61;
    const s = hermiteState(samples, t * 1000)!;
    expect(Math.hypot(s.r[0] - R * Math.cos(w * t), s.r[1] - R * Math.sin(w * t))).toBeLessThan(0.01);
    expect(speedOf(s.v)).toBeCloseTo(R * w, 3);
  });
  it("窗口外返回 null", () => {
    expect(hermiteState(samples, 10)).toBeNull();
    expect(hermiteState(samples, 2_000_000 * 1000)).toBeNull();
  });
});

describe("TLE → SGP4 → ICRF", () => {
  // 国际空间站（2026-11-12 取自 Celestrak）：半径约 6.8e3 km、速度约 7.7 km/s
  const body = parseTle("1 25544U 98067A   26316.17460339  .00008107  00000+0  15334-3 0  9995", "2 25544  51.6324 287.7668 0007312  16.4277 343.6947 15.49327857594697")!;
  it("轨道周期约 93 分钟", () => {
    expect(body.periodMin).toBeGreaterThan(92);
    expect(body.periodMin).toBeLessThan(94);
  });
  it("与 JPL Horizons 同一时刻的地心向量差小于 2 km", () => {
    const s = tleState(body, Date.UTC(2026, 10, 12, 4, 0, 0))!;
    const hz = [-1364.010927, -5524.655432, -3719.400920]; // Horizons VECTORS，500@399，REF_PLANE=FRAME，2026-Nov-12 04:00 UT
    expect(Math.hypot(s.r[0] - hz[0], s.r[1] - hz[1], s.r[2] - hz[2])).toBeLessThan(2);
    expect(rangeOf(s.r)).toBeGreaterThan(6700);
    expect(speedOf(s.v)).toBeGreaterThan(7.5);
  });
  it("损坏的 TLE 返回 null", () => expect(parseTle("bad", "line")).toBeNull());
});

describe("轨道倾角", () => {
  const circular = (incDeg: number) => {
    const i = (incDeg * Math.PI) / 180, R = 7000, v = 7.5;
    return { r: [R, 0, 0] as [number, number, number], v: [0, v * Math.cos(i), v * Math.sin(i)] as [number, number, number] };
  };
  it("赤道轨道 0°、极轨 90°、倾斜轨道还原输入", () => {
    const pole: [number, number, number] = [0, 0, 1];
    expect(inclinationDeg(circular(0), pole)).toBeCloseTo(0, 6);
    expect(inclinationDeg(circular(90), pole)).toBeCloseTo(90, 6);
    expect(inclinationDeg(circular(51.64), pole)).toBeCloseTo(51.64, 6);
    expect(inclinationDeg(circular(98), pole)).toBeCloseTo(98, 6); // 逆行轨道 > 90°
  });
  it("速度为零时无法定义", () => {
    expect(inclinationDeg({ r: [7000, 0, 0], v: [0, 0, 0] }, [0, 0, 1])).toBeNull();
  });
  it("国际空间站 TLE 的平均倾角约 51.6°", () => {
    const body = parseTle("1 25544U 98067A   26316.17460339  .00008107  00000+0  15334-3 0  9995", "2 25544  51.6324 287.7668 0007312  16.4277 343.6947 15.49327857594697")!;
    expect(body.inclinationDeg).toBeCloseTo(51.6324, 3);
  });
});
