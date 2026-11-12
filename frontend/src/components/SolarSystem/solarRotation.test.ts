import { describe, expect, it } from "vitest";
import { Cartesian3, Matrix3 } from "cesium";
import { bodyRotation, earthRotationAngleDeg } from "./solarRotation";

describe("天体自转姿态", () => {
  it("地球自转角：J2000.0 为 280.46°", () => {
    expect(earthRotationAngleDeg(Date.UTC(2000, 0, 1, 12))).toBeCloseTo(280.4606, 3);
  });

  it("地球极轴 = +Z，0° 经线随自转角转动", () => {
    const ms = Date.UTC(2026, 10, 12, 15, 11);
    const r = bodyRotation(399, ms);
    const pole = Matrix3.multiplyByVector(r, Cartesian3.UNIT_Z, new Cartesian3());
    expect(pole.z).toBeCloseTo(1, 9);
    const lon0 = Matrix3.multiplyByVector(r, Cartesian3.UNIT_X, new Cartesian3());
    const era = (earthRotationAngleDeg(ms) * Math.PI) / 180;
    expect(lon0.x).toBeCloseTo(Math.cos(era), 9);
    expect(lon0.y).toBeCloseTo(Math.sin(era), 9);
  });

  it("2026-11-12 15:11 UTC 太阳直射点在西经 50° 附近（东亚是深夜）", () => {
    // 同刻地球日心位置约 (0.64, 0.68, 0.30) AU，太阳在地球看来的方向取其反向
    const toSun = Cartesian3.normalize(new Cartesian3(-0.64, -0.68, -0.30), new Cartesian3());
    const r = bodyRotation(399, Date.UTC(2026, 10, 12, 15, 11));
    const local = Matrix3.multiplyByVector(Matrix3.transpose(r, new Matrix3()), toSun, new Cartesian3());
    const lon = (Math.atan2(local.y, local.x) * 180) / Math.PI;
    expect(lon).toBeGreaterThan(-60);
    expect(lon).toBeLessThan(-40);
    const lat = (Math.asin(local.z) * 180) / Math.PI;
    expect(lat).toBeLessThan(-14);
    expect(lat).toBeGreaterThan(-20);
  });

  it("旋转矩阵正交，火星极轴偏离 +Z 约 37°", () => {
    const r = bodyRotation(499, Date.UTC(2026, 10, 12));
    const pole = Matrix3.multiplyByVector(r, Cartesian3.UNIT_Z, new Cartesian3());
    expect(Cartesian3.magnitude(pole)).toBeCloseTo(1, 9);
    expect((Math.acos(pole.z) * 180) / Math.PI).toBeCloseTo(37.11, 1);
  });
});
