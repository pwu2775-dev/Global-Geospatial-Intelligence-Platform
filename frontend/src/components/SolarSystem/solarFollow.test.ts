import { describe, expect, it } from "vitest";
import { Cartesian3, Matrix4 } from "cesium";
import { follow, newFollow, pixelSizeAt } from "./solarFollow";

// 相机在原点，竖直视场 1 rad，画布高 1000 px
const viewer = { camera: { positionWC: new Cartesian3(0, 0, 0), frustum: { fovy: 1 } }, scene: { canvas: { clientHeight: 1000 } } } as never;

describe("亚像素跟随节流", () => {
  it("像素尺寸随距离线性增长", () => {
    const px = pixelSizeAt(viewer, new Cartesian3(1000, 0, 0));
    expect(px).toBeCloseTo((2 * 1000 * Math.tan(0.5)) / 1000, 6);
  });
  it("首次必设；挪动不到阈值跳过；超过才更新", () => {
    const t = { modelMatrix: Matrix4.clone(Matrix4.IDENTITY) }, st = newFollow();
    const p = new Cartesian3(1000, 0, 0);                 // 这里 1 px ≈ 1.09 单位，阈值 0.3 px ≈ 0.33
    expect(follow(viewer, t, st, p)).toBe(true);
    expect(t.modelMatrix[12]).toBe(1000);
    expect(follow(viewer, t, st, new Cartesian3(1000.2, 0, 0))).toBe(false);
    expect(t.modelMatrix[12]).toBe(1000);
    expect(follow(viewer, t, st, new Cartesian3(1000.5, 0, 0))).toBe(true);
    expect(t.modelMatrix[12]).toBeCloseTo(1000.5, 6);
  });
  it("缩放变化同样按像素判断", () => {
    const t = { modelMatrix: Matrix4.clone(Matrix4.IDENTITY) }, st = newFollow();
    const o = new Cartesian3(1000, 0, 0);
    follow(viewer, t, st, o, 100);
    expect(follow(viewer, t, st, o, 100.1)).toBe(false);
    expect(follow(viewer, t, st, o, 101)).toBe(true);
  });
});
