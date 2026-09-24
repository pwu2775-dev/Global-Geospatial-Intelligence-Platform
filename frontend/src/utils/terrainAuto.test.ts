import { describe, it, expect } from "vitest";
import { terrainVisiblePx, shouldRenderTerrain } from "./terrainAuto";

const EX = 1.5;

describe("terrainVisiblePx", () => {
  it("大陆级俯视（z4 正俯视）地形既不产生位移、开关也不引起可见缩放跳变 → 小于 1.5px", () => {
    expect(terrainVisiblePx({ zoom: 4, pitch: 0, lat: 39, exaggeration: EX })).toBeLessThan(1.5);
  });

  it("区域级（z8）即使正俯视，开关地形也会引起明显缩放跳变 → 必须保留地形", () => {
    expect(terrainVisiblePx({ zoom: 8, pitch: 0, lat: 30, exaggeration: EX })).toBeGreaterThan(10);
  });

  it("低倍率但大俯仰（z4 / 60°）起伏位移可见 → 保留地形", () => {
    expect(terrainVisiblePx({ zoom: 4, pitch: 60, lat: 30, exaggeration: EX })).toBeGreaterThan(2);
  });

  it("随缩放单调增大（越近越需要地形）", () => {
    const a = terrainVisiblePx({ zoom: 3, pitch: 20, lat: 30, exaggeration: EX });
    const b = terrainVisiblePx({ zoom: 6, pitch: 20, lat: 30, exaggeration: EX });
    expect(b).toBeGreaterThan(a);
  });
});

describe("shouldRenderTerrain（滞回，防止阈值附近反复开关闪烁）", () => {
  it("关着时要超过 2px 才开", () => {
    expect(shouldRenderTerrain(1.8, false)).toBe(false);
    expect(shouldRenderTerrain(2.1, false)).toBe(true);
  });
  it("开着时要跌破 1.2px 才关", () => {
    expect(shouldRenderTerrain(1.5, true)).toBe(true);
    expect(shouldRenderTerrain(1.1, true)).toBe(false);
  });
});
