import { describe, it, expect } from "vitest";
import { cloudOpacity, CLOUD_FADE_START_M, CLOUD_FADE_END_M, CLOUD_MAX_OPACITY, cloudImageUrl, CLOUD_REFRESH_MS } from "./clouds";

describe("cloudOpacity：云层随相机高度渐隐（对标谷歌地球：远景有云，拉近消失）", () => {
  it("高于 FADE_END 全不透明（取上限），低于 FADE_START 完全消失", () => {
    expect(cloudOpacity(CLOUD_FADE_END_M * 2)).toBeCloseTo(CLOUD_MAX_OPACITY, 9);
    expect(cloudOpacity(CLOUD_FADE_END_M)).toBeCloseTo(CLOUD_MAX_OPACITY, 9);
    expect(cloudOpacity(CLOUD_FADE_START_M)).toBe(0);
    expect(cloudOpacity(1000)).toBe(0);
  });
  it("中间平滑单调递增（smoothstep），无突变", () => {
    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const h = CLOUD_FADE_START_M + ((CLOUD_FADE_END_M - CLOUD_FADE_START_M) * i) / 20;
      const o = cloudOpacity(h);
      expect(o).toBeGreaterThanOrEqual(prev);
      prev = o;
    }
    const mid = cloudOpacity((CLOUD_FADE_START_M + CLOUD_FADE_END_M) / 2);
    expect(mid).toBeCloseTo(CLOUD_MAX_OPACITY / 2, 6);
  });
  it("非法输入（NaN/负数）不产生 NaN，按完全消失处理", () => {
    expect(cloudOpacity(NaN)).toBe(0);
    expect(cloudOpacity(-5)).toBe(0);
  });
  it("渐隐区间落在 Cesium 允许的缩放范围内（最远 2.5e7 m），否则永远看不到云", () => {
    expect(CLOUD_FADE_END_M).toBeLessThan(2.5e7);
    expect(CLOUD_FADE_START_M).toBeLessThan(CLOUD_FADE_END_M);
  });
});

describe("cloudImageUrl：每 3 小时更新一次，用时间槽做缓存穿透", () => {
  it("同一个 3 小时槽内 URL 相同，跨槽不同", () => {
    const t0 = Date.UTC(2026, 9, 7, 3, 0, 0);
    expect(cloudImageUrl(t0)).toBe(cloudImageUrl(t0 + CLOUD_REFRESH_MS - 1));
    expect(cloudImageUrl(t0)).not.toBe(cloudImageUrl(t0 + CLOUD_REFRESH_MS));
    expect(cloudImageUrl(t0)).toContain("clouds.matteason.co.uk");
    expect(cloudImageUrl(t0)).toContain("4096x2048");
  });
});
