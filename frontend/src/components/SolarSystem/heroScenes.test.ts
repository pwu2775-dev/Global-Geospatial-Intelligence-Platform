import { describe, expect, it } from "vitest";
import { VENT_ORIGIN, apolloBasis, basisFrom, buildCsm, cassiniBasis, type Basis, type V3 } from "./heroScenes";

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const orthonormal = (b: Basis) => {
  for (const v of [b.x, b.y, b.z]) expect(Math.hypot(...v)).toBeCloseTo(1, 6);
  expect(dot(b.x, b.y)).toBeCloseTo(0, 6); expect(dot(b.y, b.z)).toBeCloseTo(0, 6); expect(dot(b.x, b.z)).toBeCloseTo(0, 6);
};

describe("目录页画面的姿态基", () => {
  it("basisFrom 给出右手正交基，+Y 沿指定方向", () => {
    const b = basisFrom([0, 2, 0], [0.3, 0.5, 1]);
    orthonormal(b);
    expect(b.y).toEqual([0, 1, 0]);
    const c: V3 = [b.y[1] * b.z[2] - b.y[2] * b.z[1], b.y[2] * b.z[0] - b.y[0] * b.z[2], b.y[0] * b.z[1] - b.y[1] * b.z[0]];
    c.forEach((v, i) => expect(v).toBeCloseTo(b.x[i], 6));
  });
  it("卡西尼与阿波罗 13 号的姿态在任意时刻都是正交基", () => {
    for (const t of [0, 1.7, 33.3, 250]) { orthonormal(cassiniBasis(t)); orthonormal(apolloBasis(t)); }
  });
  it("卡西尼的高增益天线朝上（指向地球一侧），不朝向土星", () => expect(cassiniBasis(0).y[1]).toBeGreaterThan(0.5));
  it("阿波罗 13 号组合体绕长轴滚转：长轴方向基本不变，横轴随时间转动", () => {
    const a = apolloBasis(0), b = apolloBasis(4);
    expect(dot(a.y, b.y)).toBeGreaterThan(0.99);
    expect(dot(a.z, b.z)).toBeLessThan(0.9);
  });
});

describe("程序化的指令 / 服务舱", () => {
  const { skin, damage } = buildCsm();
  it("生成了蒙皮与破口两组线段，坐标都是有限数", () => {
    expect(skin.length % 6).toBe(0); expect(damage.length % 6).toBe(0);
    expect(skin.length).toBeGreaterThan(600); expect(damage.length).toBeGreaterThan(200);
    expect([...skin, ...damage].every(Number.isFinite)).toBe(true);
  });
  it("4 号扇区（200°–260°）的服务舱蒙皮上没有环向线段，喷气口在破口中央", () => {
    const angle = (x: number, z: number) => ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360;
    const r = Math.hypot(VENT_ORIGIN[0], VENT_ORIGIN[2]);
    expect(angle(VENT_ORIGIN[0], VENT_ORIGIN[2])).toBeCloseTo(230, 3);
    let inside = 0;
    for (let k = 0; k < skin.length; k += 6) {
      const sameY = Math.abs(skin[k + 1] - skin[k + 4]) < 1e-6, y = skin[k + 1];
      const onSkin = Math.abs(Math.hypot(skin[k], skin[k + 2]) - r) < 1e-4 && Math.abs(Math.hypot(skin[k + 3], skin[k + 5]) - r) < 1e-4;
      const a0 = angle(skin[k], skin[k + 2]), a1 = angle(skin[k + 3], skin[k + 5]);
      if (sameY && onSkin && y > 0.8 && y < 1.5 && a0 > 201 && a0 < 259 && a1 > 201 && a1 < 259) inside++;
    }
    expect(inside).toBe(0);
  });
});
