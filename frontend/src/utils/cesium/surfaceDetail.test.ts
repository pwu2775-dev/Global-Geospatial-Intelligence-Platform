import { describe, it, expect } from "vitest";
import { sseForHeight, SSE_FAR, SSE_NEAR, SSE_FAR_FROM_M, SSE_NEAR_BELOW_M } from "./surfaceDetail";

describe("sseForHeight：按相机高度给地表屏幕空间误差阈值", () => {
  it("远景用更小的阈值（更高层级的瓦片）：默认 2 时全球视角只渲染第 2–3 级，Sentinel-2 被放大成颗粒状", () => {
    expect(sseForHeight(SSE_FAR_FROM_M)).toBe(SSE_FAR);
    expect(sseForHeight(20e6)).toBe(SSE_FAR);
    expect(SSE_FAR).toBeLessThan(SSE_NEAR);
  });
  it("近地回到 Cesium 默认值 2", () => {
    expect(sseForHeight(SSE_NEAR_BELOW_M)).toBe(SSE_NEAR);
    expect(sseForHeight(100)).toBe(SSE_NEAR);
    expect(SSE_NEAR).toBe(2);
  });
  it("中间平滑过渡：单调不减（越近阈值越大）且落在两端之间", () => {
    let prev = -Infinity;
    for (let h = SSE_FAR_FROM_M; h >= SSE_NEAR_BELOW_M; h *= 0.9) {
      const s = sseForHeight(h);
      expect(s).toBeGreaterThanOrEqual(prev);
      expect(s).toBeGreaterThanOrEqual(SSE_FAR);
      expect(s).toBeLessThanOrEqual(SSE_NEAR);
      prev = s;
    }
  });
  it("NaN/负数按近地处理（保守，不多请求瓦片）", () => {
    expect(sseForHeight(NaN)).toBe(SSE_NEAR);
    expect(sseForHeight(-5)).toBe(SSE_NEAR);
  });
});
