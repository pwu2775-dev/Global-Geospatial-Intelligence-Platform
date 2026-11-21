import { describe, expect, it } from "vitest";
import {
  auroraBoundaryLines, auroraBoundaryMlat, drapHaf, flareClassToFlux, fluxToClass, gScale, geomagToGeo, rScale, sScale, zenithDeg,
} from "./spaceWeatherEffects";

describe("spaceWeatherEffects", () => {
  it("D-RAP：X1 直射约 25 MHz、M1 15 MHz；天顶角增大衰减；夜侧为 0", () => {
    expect(drapHaf(1e-4, 0)).toBeCloseTo(25, 9);
    expect(drapHaf(1e-5, 0)).toBeCloseTo(15, 9);
    expect(drapHaf(1e-4, 60)).toBeCloseTo(25 * Math.pow(0.5, 0.75), 9);
    expect(drapHaf(1e-4, 90)).toBe(0);
    expect(drapHaf(1e-7, 0)).toBe(0);
    expect(drapHaf(0, 0)).toBe(0);
  });

  it("耀斑等级与通量互换", () => {
    expect(flareClassToFlux("X1.2")).toBeCloseTo(1.2e-4, 12);
    expect(flareClassToFlux("m5")).toBeCloseTo(5e-5, 12);
    expect(flareClassToFlux("Z1")).toBeNull();
    expect(fluxToClass(3.9e-4)).toBe("X3.9");
    expect(fluxToClass(2.5e-6)).toBe("C2.5");
  });

  it("NOAA 等级边界", () => {
    expect(rScale(9e-6)).toBe(0);
    expect(rScale(1e-5)).toBe(1);
    expect(rScale(1e-4)).toBe(3);
    expect(rScale(2e-3)).toBe(5);
    expect(sScale(10)).toBe(1);
    expect(sScale(9.9)).toBe(0);
    expect(gScale(5)).toBe(1);
    expect(gScale(8.67)).toBe(4);          // 9− 仍是 G4
    expect(gScale(9)).toBe(5);
    expect(gScale(null)).toBe(0);
  });

  it("极光边界随 Kp 单调南移，Kp 9 约 48° 地磁纬度", () => {
    expect(auroraBoundaryMlat(0)).toBe(66);
    expect(auroraBoundaryMlat(9)).toBe(48);
    expect(auroraBoundaryMlat(5)).toBeLessThan(auroraBoundaryMlat(3));
    const { north, south } = auroraBoundaryLines(5, 73);
    expect(north).toHaveLength(73);
    expect(north.every(([, lat]) => lat > 30)).toBe(true);
    expect(south.every(([, lat]) => lat < -30)).toBe(true);
  });

  it("地磁北极映射到偶极北极位置", () => {
    const p = geomagToGeo(90, 0);
    expect(p.lat).toBeCloseTo(80.8, 6);
    expect(p.lon).toBeCloseTo(-72.8, 6);
  });

  it("天顶角：直射点处 0°，对跖点 180°", () => {
    expect(zenithDeg(10, 20, { lat: 10, lon: 20 })).toBeCloseTo(0, 4);
    expect(zenithDeg(-10, -160, { lat: 10, lon: 20 })).toBeCloseTo(180, 4);
  });
});
