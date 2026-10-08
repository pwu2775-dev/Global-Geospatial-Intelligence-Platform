import { describe, it, expect } from "vitest";
import { notchesFromWheel, ZOOM_PER_NOTCH, smoothStep, accumulateZoom } from "./wheelZoom";

describe("notchesFromWheel：把不同浏览器/设备的滚轮增量换算成格数（正 = 缩小/拉远）", () => {
  it("像素模式（Chrome/Edge 一格 100）与行模式（Firefox 一格 3 行）都算 1 格", () => {
    expect(notchesFromWheel(100, 0)).toBeCloseTo(1, 9);
    expect(notchesFromWheel(-100, 0)).toBeCloseTo(-1, 9);
    expect(notchesFromWheel(3, 1)).toBeCloseTo(1, 9);
    expect(notchesFromWheel(-6, 1)).toBeCloseTo(-2, 9);
  });
  it("触控板的小增量得到小于 1 格的平滑值；快速连滚被合并成一个事件时不吞格（5 格 = deltaY 500），只截断异常值", () => {
    expect(notchesFromWheel(8, 0)).toBeCloseTo(0.08, 9);
    expect(notchesFromWheel(500, 0)).toBeCloseTo(5, 9);
    expect(notchesFromWheel(50000, 0)).toBe(10);
    expect(notchesFromWheel(1, 2)).toBe(10);   // 页模式按最大处理
  });
});

describe("缩放幅度（对标谷歌地球实测：放大 1/2/3/5 格总共 ×0.67/0.59/0.50/0.43）", () => {
  it("ZOOM_PER_NOTCH 取各档每格倍率 0.84/0.77/0.80/0.84 的中间值 0.8", () => {
    expect(ZOOM_PER_NOTCH).toBeGreaterThanOrEqual(0.77);
    expect(ZOOM_PER_NOTCH).toBeLessThanOrEqual(0.84);
  });
});

it("零页增量/无效事件不能污染相机动画", () => {
  expect(notchesFromWheel(0, 2)).toBe(0);
  expect(notchesFromWheel(NaN, 0)).toBe(0);
  expect(notchesFromWheel(Infinity, 0)).toBe(0);
});
it("反向滚动立即接管，而不是先消耗前一方向的余量", () => {
  expect(accumulateZoom(1, -0.2)).toBeCloseTo(-0.2);
  expect(accumulateZoom(-0.3, -0.2)).toBeCloseTo(-0.5);
  expect(Math.abs(accumulateZoom(10, 10))).toBeLessThanOrEqual(Math.log(4));
});

describe("smoothStep：剩余对数缩放量按时间常数指数趋近，帧率无关", () => {
  it("一帧取走 1-exp(-dt/τ) 的比例", () => {
    expect(smoothStep(1, 16, 80)).toBeCloseTo(1 - Math.exp(-16 / 80), 9);
  });
  it("两帧 8ms 与一帧 16ms 的累计效果相同", () => {
    const a = smoothStep(1, 16, 80);
    const s1 = smoothStep(1, 8, 80);
    const s2 = smoothStep(1 - s1, 8, 80);
    expect(s1 + s2).toBeCloseTo(a, 9);
  });
  it("dt 异常（负数/超大）时有界：不反向、不超过剩余量", () => {
    expect(smoothStep(0.5, -10, 80)).toBe(0);
    expect(smoothStep(0.5, 1e6, 80)).toBeCloseTo(0.5, 9);
  });
});
