import { Cartesian3 } from "cesium";
import { describe, expect, it } from "vitest";
import { SolarMotion } from "./solarMotion";

describe("SolarMotion", () => {
  it("按模拟时刻在采样间连续内插并沿速度外推", () => {
    let sim = 0;
    const m = new SolarMotion(() => sim, () => 0);
    m.update(1, new Cartesian3(0, 0, 0), 0, 0);
    expect(m.position(1)?.x).toBe(0);
    sim = 900;
    m.update(1, new Cartesian3(90, 0, 0), 900, 1000);
    // 第一个采样没有速度可用，位置先停在原处；第二个采样到达后用 400ms 平滑赶上
    expect(m.position(1, 900, 1000)?.x).toBeCloseTo(0);
    expect(m.position(1, 900, 1400)?.x).toBeCloseTo(90);
    expect(m.position(1, 1350, 5000)?.x).toBeCloseTo(135);   // 外推半个间隔
    expect(m.position(1, 450, 5000)?.x).toBeCloseTo(45);     // 同一速度也能回看
  });
  it("新采样偏离预测时，画面位置不跳变，随后平滑收敛", () => {
    let sim = 0;
    const m = new SolarMotion(() => sim, () => 0);
    m.update(1, new Cartesian3(0, 0, 0), 0, 0);
    sim = 900; m.update(1, new Cartesian3(100, 0, 0), 900, 0);
    sim = 1800;
    const before = m.position(1, 1800, 0)!.x;             // 预测 200
    m.update(1, new Cartesian3(180, 0, 0), 1800, 0);       // 实际 180：偏差 −20
    expect(m.position(1, 1800, 0)!.x).toBeCloseTo(before); // 衔接处不跳
    expect(m.position(1, 1800, 400)!.x).toBeCloseTo(180);  // 渐渐收敛到采样
  });
  it("暂停（模拟时刻不动）时停在采样；跳时清空后不连线", () => {
    const m = new SolarMotion(() => 5000, () => 0);
    m.update(1, new Cartesian3(10, 0, 0), 5000, 0);
    expect(m.position(1)?.x).toBe(10);
    m.clear();
    expect(m.position(1)).toBeUndefined();
  });
});

describe("帧冻结（freeze）", () => {
  it("同一帧内多次读取返回同一份位置，不随现实时钟漂移", () => {
    let real = 0;
    const motion = new SolarMotion(() => 1000, () => real);
    motion.update(1, new Cartesian3(0, 0, 0), 0, 0);
    motion.update(1, new Cartesian3(100, 0, 0), 500, 10);
    motion.freeze();
    const a = motion.position(1)!;
    real += 50; // 同一帧里现实时钟前进（平滑混合权重会变）
    const b = motion.position(1)!;
    expect(b).toBe(a);
    expect(Cartesian3.equals(a, b)).toBe(true);
  });

  it("下一帧 freeze 后重新计算；新采样到达会作废当前帧缓存", () => {
    let real = 0;
    const motion = new SolarMotion(() => 1000, () => real);
    motion.update(1, new Cartesian3(0, 0, 0), 0, 0);
    motion.freeze();
    const first = motion.position(1)!;
    motion.update(1, new Cartesian3(50, 0, 0), 1000, 5);
    // 新采样到达后缓存作废（混合刚开始，数值上仍与旧位置连续，但不再是缓存里的同一个对象）
    expect(motion.position(1)).not.toBe(first);
    real += 1000; motion.freeze();
    expect(motion.position(1)!.x).toBeGreaterThan(0);
  });
});
