import { describe, it, expect, vi } from "vitest";
import { darkenStyleBackground, DARK_BASEMAP_BACKGROUND, BACKGROUND_DARKEN_PITCH } from "./mapSky";

function fakeMap(layers: { id: string; type: string }[], currentColors: Record<string, unknown> = {}) {
  const setPaintProperty = vi.fn((id: string, _prop: string, value: unknown) => {
    currentColors[id] = value;
  });
  const getPaintProperty = vi.fn((id: string) => currentColors[id]);
  const getStyle = vi.fn(() => ({ layers }));
  return { setPaintProperty, getPaintProperty, getStyle } as any;
}

const ORIGINAL_EXPR = ["interpolate", ["linear"], ["zoom"], 6, "hsl(216,37%,24%)"];

describe("darkenStyleBackground", () => {
  it("俯仰角 >= 阈值时，把每一个 type=background 的图层压成统一暗色", () => {
    const map = fakeMap([
      { id: "Background", type: "background" },
      { id: "water", type: "fill" },
    ], { Background: ORIGINAL_EXPR });

    darkenStyleBackground(map, BACKGROUND_DARKEN_PITCH);

    expect(map.setPaintProperty).toHaveBeenCalledWith("Background", "background-color", DARK_BASEMAP_BACKGROUND);
    expect(map.setPaintProperty).toHaveBeenCalledTimes(1); // 只碰 background 类型，不碰 fill
  });

  it("俯仰角低于阈值时不压暗——默认全球俯视图不该被强行改暗（真实回归：整个地球被压成死黑）", () => {
    const map = fakeMap([{ id: "Background", type: "background" }], { Background: ORIGINAL_EXPR });

    darkenStyleBackground(map, 0);

    expect(map.setPaintProperty).not.toHaveBeenCalled();
  });

  it("俯仰角从高回落到低于阈值时，撤销覆盖、显式复位为 undefined（回退样式表原始值）", () => {
    const map = fakeMap([{ id: "Background", type: "background" }], { Background: DARK_BASEMAP_BACKGROUND });

    darkenStyleBackground(map, 30);

    expect(map.setPaintProperty).toHaveBeenCalledWith("Background", "background-color", undefined);
  });

  it("已经是目标色时跳过，不重复触发 setPaintProperty（轮询兜底每秒调用，必须幂等）", () => {
    const map = fakeMap(
      [{ id: "Background", type: "background" }],
      { Background: DARK_BASEMAP_BACKGROUND },
    );

    darkenStyleBackground(map, BACKGROUND_DARKEN_PITCH);

    expect(map.setPaintProperty).not.toHaveBeenCalled();
  });

  it("已经是原始值、俯仰角又低于阈值时也不重复触发复位", () => {
    const map = fakeMap([{ id: "Background", type: "background" }], { Background: ORIGINAL_EXPR });

    darkenStyleBackground(map, 0);

    expect(map.setPaintProperty).not.toHaveBeenCalled();
  });

  it("没有 background 图层时安静地什么都不做", () => {
    const map = fakeMap([{ id: "water", type: "fill" }]);
    expect(() => darkenStyleBackground(map, 70)).not.toThrow();
    expect(map.setPaintProperty).not.toHaveBeenCalled();
  });

  it("getStyle 抛错或返回空（样式未就绪）时不抛出，交给下一次轮询重试", () => {
    const map = { getStyle: () => { throw new Error("not ready"); }, setPaintProperty: vi.fn(), getPaintProperty: vi.fn() } as any;
    expect(() => darkenStyleBackground(map, 70)).not.toThrow();
  });
});
