import { describe, expect, it } from "vitest";
import {
  AU_KM, angleDeg, earthHelioIcrf, heeqBasis, heeqToIcrf, icrfToHeeq, parseSourceLocation, norm, dot,
} from "./helioCoords";
import { DBM_GAMMA, R0_KM, dbmArrival, dbmDistanceKm, dbmSpeed } from "./helioDbm";
import { footpointHeeqLon, lonSeparation, parkerLine, wrap180 } from "./helioParker";
import { HIT_HOURS, verify } from "./helioVerify";

const EQUINOX_2024 = Date.UTC(2024, 2, 20, 3, 6);     // 2024 春分：太阳视黄经 0°，地球在 180°
const SOLSTICE_2024 = Date.UTC(2024, 5, 20, 20, 51);  // 2024 夏至：太阳视黄经 90°

describe("helioCoords", () => {
  it("春分时地球在 ICRF −X 方向、距离约 0.996 AU", () => {
    const e = earthHelioIcrf(EQUINOX_2024);
    expect(e[0]).toBeLessThan(-0.99);
    expect(Math.abs(e[1])).toBeLessThan(0.01);
    expect(Math.abs(e[2])).toBeLessThan(0.005);
  });

  it("夏至时地球在 −Y 偏南（黄道相对赤道倾斜 23.44°）", () => {
    const e = earthHelioIcrf(SOLSTICE_2024);
    const lat = Math.asin(e[2] / norm(e)) * 180 / Math.PI;
    expect(lat).toBeCloseTo(-23.44, 0);
    expect(e[1]).toBeLessThan(-0.9);
  });

  it("HEEQ 基正交；经度 0 指向地球一侧，偏离不超过 B0 角 7.25°", () => {
    const ms = Date.UTC(2024, 4, 10);
    const b = heeqBasis(ms);
    expect(dot(b.x, b.y)).toBeCloseTo(0, 10);
    expect(dot(b.x, b.z)).toBeCloseTo(0, 10);
    const toEarth = earthHelioIcrf(ms);
    expect(angleDeg(heeqToIcrf(0, 0, ms), toEarth)).toBeLessThan(7.3);
    expect(Math.abs(icrfToHeeq(toEarth, ms).lon)).toBeLessThan(1e-9);
  });

  it("heeqToIcrf 与 icrfToHeeq 互逆", () => {
    const ms = Date.UTC(2017, 8, 6);
    const v = heeqToIcrf(-37, 12, ms);
    const back = icrfToHeeq(v, ms);
    expect(back.lon).toBeCloseTo(-37, 9);
    expect(back.lat).toBeCloseTo(12, 9);
  });

  it("解析日面位置：S12W45 → 南纬 12、西经为正 45；E 为负", () => {
    expect(parseSourceLocation("S12W45")).toEqual({ lat: -12, lon: 45 });
    expect(parseSourceLocation("n09e81")).toEqual({ lat: 9, lon: -81 });
    expect(parseSourceLocation("")).toBeNull();
    expect(parseSourceLocation("S12")).toBeNull();
    expect(parseSourceLocation(null)).toBeNull();
  });
});

describe("helioDbm", () => {
  it("t=0 时距离为 r0、速度为 v0；速度单调趋向太阳风速", () => {
    expect(dbmDistanceKm(0, 1000, 400)).toBe(R0_KM);
    expect(dbmSpeed(0, 1000, 400)).toBeCloseTo(1000, 9);
    const v1 = dbmSpeed(86400, 1000, 400), v3 = dbmSpeed(3 * 86400, 1000, 400);
    expect(v1).toBeLessThan(1000);
    expect(v3).toBeLessThan(v1);
    expect(v3).toBeGreaterThan(400);
    expect(dbmSpeed(2 * 86400, 300, 450)).toBeGreaterThan(300);          // 慢 CME 被太阳风加速
    expect(dbmSpeed(2 * 86400, 300, 450)).toBeLessThan(450);
  });

  it("v0 = w 时匀速；距离是速度的积分（数值微分一致）", () => {
    expect(dbmDistanceKm(1000, 500, 500)).toBeCloseTo(R0_KM + 500_000, 3);
    const t = 40_000, h = 1;
    const deriv = (dbmDistanceKm(t + h, 1200, 400) - dbmDistanceKm(t - h, 1200, 400)) / (2 * h);
    expect(deriv).toBeCloseTo(dbmSpeed(t, 1200, 400), 3);
  });

  it("到达 1 AU：快 CME 早于慢 CME；在锥外不命中；结果代回距离公式成立", () => {
    const fast = dbmArrival(1500, 400, 40, AU_KM, 10)!;
    const slow = dbmArrival(600, 400, 40, AU_KM, 10)!;
    expect(fast.tSec).toBeLessThan(slow.tSec);
    expect(dbmDistanceKm(fast.tSec, 1500, 400)).toBeCloseTo(AU_KM, -2);
    // 量级检查：1500 km/s、γ=0.2e-7 下约 1.5–2.5 天（典型 DBM 结果）
    expect(fast.tSec / 86400).toBeGreaterThan(1.3);
    expect(fast.tSec / 86400).toBeLessThan(2.6);
    expect(dbmArrival(1500, 400, 40, AU_KM, 41)).toBeNull();
    expect(DBM_GAMMA).toBe(0.2e-7);
  });
});

describe("helioParker", () => {
  it("400 km/s 下 1 AU 观测者的足点在其西侧约 61°（Ω·r/V）", () => {
    const ms = Date.UTC(2024, 4, 10);
    const earth = earthHelioIcrf(ms);
    const foot = footpointHeeqLon(earth, 400, ms);
    expect(foot).toBeGreaterThan(58);
    expect(foot).toBeLessThan(64);
    expect(footpointHeeqLon(earth, 800, ms)).toBeLessThan(foot);           // 风越快螺旋越直
  });

  it("场线从太阳表面连到观测者", () => {
    const ms = Date.UTC(2024, 4, 10);
    const obs = earthHelioIcrf(ms);
    const line = parkerLine(obs, 400, ms, 32);
    expect(line).toHaveLength(32);
    expect(norm(line[0]) * AU_KM).toBeCloseTo(695_700, -2);
    expect(angleDeg(line[31], obs)).toBeLessThan(1e-6);
    expect(Math.abs(norm(line[31]) - norm(obs))).toBeLessThan(1e-9);
  });

  it("经度差回绕到 ±180", () => {
    expect(wrap180(190)).toBe(-170);
    expect(lonSeparation(170, -170)).toBe(-20);
    expect(lonSeparation(-170, 170)).toBe(20);
  });
});

describe("helioVerify", () => {
  it("偏差、MAE、样本标准差、命中率与手算一致", () => {
    const s = verify([10, -20, 40, NaN]);
    expect(s.n).toBe(3);
    expect(s.bias).toBeCloseTo(10, 9);
    expect(s.mae).toBeCloseTo(70 / 3, 9);
    expect(s.sd).toBeCloseTo(30, 9);
    expect(s.hitRate).toBeCloseTo(2 / 3, 9);
    expect(HIT_HOURS).toBe(30);
    expect(verify([])).toEqual({ n: 0, bias: null, mae: null, sd: null, hitRate: null });
  });
});
