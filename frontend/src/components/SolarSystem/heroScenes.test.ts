import { describe, expect, it } from "vitest";
import { APOLLO_AXIS, CASSINI_V, SM_STRETCH, foldLanderLeg, stretchServiceModuleX, apolloBasis, basisFrom, cassiniBasis, composeApolloStack, type Basis, type V3, type Wire } from "./heroScenes";
import smWire from "./apolloSmWire.json";
import cmWire from "./apolloCmWire.json";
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
  it("卡西尼最后俯冲的姿态：INMS（模型 +X）正对来流，高增益天线（模型 +Y）朝上方地球一侧，桁架横在侧面", () => {
    const b = cassiniBasis(0);
    expect(dot(b.x, CASSINI_V)).toBeGreaterThan(0.99);
    expect(b.y[1]).toBeGreaterThan(0.6);
    expect(Math.abs(dot(b.z, CASSINI_V))).toBeLessThan(0.05);
  });
  it("阿波罗 13 号组合体长轴始终指向屏幕深处的地球，只做小幅滚动", () => {
    for (const t of [0, 5, 20]) expect(dot(apolloBasis(t).x, APOLLO_AXIS)).toBeCloseTo(1, 6);
    expect(dot(apolloBasis(0).y, apolloBasis(14).y)).toBeGreaterThan(0.9);
  });
});

describe("官方模型拼成的阿波罗对接组合体", () => {
  const sm = smWire as unknown as Wire, cm = cmWire as unknown as Wire, lm = lmWire as unknown as Wire;
  const stack = composeApolloStack(sm, cm, lm);
  it("线段索引都落在顶点范围内，服务舱破口单独成组", () => {
    const n = stack.points.length / 3;
    expect(stack.lines.every(i => i >= 0 && i < n)).toBe(true);
    expect(stack.damage!.length).toBeGreaterThan(6);
    expect(stack.lines.length).toBe(sm.lines.length + cm.lines.length + lm.lines.length);
  });
  it("顺序是服务舱 → 指令舱 → 登月舱，指令舱与服务舱同粗", () => {
    const nSm = sm.points.length / 3, nCm = cm.points.length / 3, nLm = lm.points.length / 3;
    const xs = (from: number, to: number) => { const out: number[] = []; for (let i = from; i < to; i++) out.push(stack.points[i * 3]); return out; };
    const smX = xs(0, nSm), cmX = xs(nSm, nSm + nCm), lmX = xs(nSm + nCm, nSm + nCm + nLm);
    expect(Math.max(...smX)).toBeLessThan(Math.min(...cmX) + 0.6);
    expect(Math.max(...cmX)).toBeLessThan(Math.min(...lmX) + 0.2);
    let r = 0;
    for (let i = nSm; i < nSm + nCm; i++) r = Math.max(r, Math.hypot(stack.points[i * 3 + 1] - 0.25, stack.points[i * 3 + 2] + 0.03));
    expect(r).toBeGreaterThan(2.3);
    expect(r).toBeLessThan(2.8);
  });
});

describe("服务舱按真实长径比拉长", () => {
  it("顶端不动、筒身按 SM_STRETCH 拉长，喷管只平移不拉伸", () => {
    expect(stretchServiceModuleX(-3.7)).toBeCloseTo(-3.7, 6);
    expect(stretchServiceModuleX(-9.6) - stretchServiceModuleX(-3.7)).toBeCloseTo(-5.9 * SM_STRETCH, 6);
    expect(stretchServiceModuleX(-12.26) - stretchServiceModuleX(-9.6)).toBeCloseTo(-2.66, 6);
  });
});

describe("登月舱着陆腿收起", () => {
  it("下降级本体不动，脚垫翻到铰链上方（朝对接口一侧）", () => {
    expect(foldLanderLeg(1.0, 1.0, 0.5)).toEqual([1.0, 1.0, 0.5]);
    const [x, y, z] = foldLanderLeg(3.3, 0.2, 0.1); // 展开状态的脚垫位置
    expect(y).toBeGreaterThan(2.5);
    expect(Math.abs(x)).toBeLessThan(2.8);
    expect(z).toBeCloseTo(0.1, 6);
  });
  it("四条腿对称：沿 −X、±Z 方向的腿同样翻折", () => {
    const a = foldLanderLeg(3.3, 0.2, 0.1), b = foldLanderLeg(-3.3, 0.2, 0.1), c = foldLanderLeg(0.1, 0.2, 3.3);
    expect(b[1]).toBeCloseTo(a[1], 6);
    expect(b[0]).toBeCloseTo(-a[0], 6);
    expect(c[1]).toBeCloseTo(a[1], 6);
  });
});
