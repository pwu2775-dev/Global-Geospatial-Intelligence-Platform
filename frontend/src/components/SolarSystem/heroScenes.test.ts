import { describe, expect, it } from "vitest";
import { APOLLO_AXIS, CASSINI_V, apolloBasis, basisFrom, cassiniBasis, composeApolloStack, type Basis, type V3, type Wire } from "./heroScenes";
import csmWire from "./apolloCsmWire.json";
import lmWire from "./lunarModuleWire.json";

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
  });
  it("卡西尼与阿波罗 13 号的姿态在任意时刻都是正交基", () => {
    for (const t of [0, 1.7, 33.3, 250]) { orthonormal(cassiniBasis(t)); orthonormal(apolloBasis(t)); }
  });
  it("卡西尼顺着前进方向扎下去：磁强计桁架（模型 −Z）拖在身后，高增益天线（模型 +Y）朝上", () => {
    const b = cassiniBasis(0);
    expect(dot(b.z, CASSINI_V)).toBeGreaterThan(0.95);
    expect(b.y[1]).toBeGreaterThan(0.6);
  });
  it("阿波罗 13 号组合体长轴始终指向屏幕深处的地球，只做小幅滚动", () => {
    for (const t of [0, 5, 20]) expect(dot(apolloBasis(t).x, APOLLO_AXIS)).toBeCloseTo(1, 6);
    expect(dot(apolloBasis(0).y, apolloBasis(14).y)).toBeGreaterThan(0.9);
  });
});

describe("官方模型拼成的阿波罗对接组合体", () => {
  const csm = csmWire as unknown as Wire, lm = lmWire as unknown as Wire;
  const stack = composeApolloStack(csm, lm);
  it("线段索引都落在顶点范围内，服务舱破口单独成组", () => {
    const n = stack.points.length / 3;
    expect(stack.lines.every(i => i >= 0 && i < n)).toBe(true);
    expect(stack.damage!.length).toBeGreaterThan(10);
    expect(stack.lines.length).toBe(csm.lines.length + lm.lines.length);
  });
  it("登月舱接在指令舱舱头前方，整体长约 20 米", () => {
    const xs = stack.points.filter((_, i) => i % 3 === 0);
    const lmXs = xs.slice(csm.points.length / 3);
    expect(Math.min(...lmXs)).toBeGreaterThan(-0.5);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(17);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(23);
  });
});
