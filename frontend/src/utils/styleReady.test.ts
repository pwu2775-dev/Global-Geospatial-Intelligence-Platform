import { describe, it, expect } from "vitest";
import { styleReady } from "./styleReady";

describe("styleReady", () => {
  it("样式本体已加载即可增删源/图层——即使瓦片还在流式加载（isStyleLoaded 此时为 false）", () => {
    const map = { style: { _loaded: true }, isStyleLoaded: () => false } as any;
    expect(styleReady(map)).toBe(true);
  });

  it("样式本体未加载（setStyle 进行中）时为 false——此时 addSource/addLayer 会抛 'Style is not done loading'", () => {
    const map = { style: { _loaded: false }, isStyleLoaded: () => false } as any;
    expect(styleReady(map)).toBe(false);
  });

  it("拿不到内部样式对象时退回 isStyleLoaded（兼容测试替身与未来版本）", () => {
    expect(styleReady({ isStyleLoaded: () => true } as any)).toBe(true);
    expect(styleReady({ isStyleLoaded: () => false } as any)).toBe(false);
  });

  it("map 为空安全返回 false", () => {
    expect(styleReady(null)).toBe(false);
    expect(styleReady(undefined)).toBe(false);
  });
});
