import { describe, it, expect } from "vitest";
import {
  dblClickZoomLn, keyAction, isClick, CLICK_MAX_MOVE_PX, CLICK_MAX_MS,
} from "./mapControls";

describe("dblClickZoomLn：与二维 MapLibre 一致——双击放大一级，Shift+双击缩小一级", () => {
  it("一级 = 视距 ×0.5（zoom 每加 1，米/像素减半）", () => {
    expect(dblClickZoomLn(false)).toBeCloseTo(Math.log(0.5), 12);
    expect(dblClickZoomLn(true)).toBeCloseTo(Math.log(2), 12);
  });
});

describe("keyAction：与二维 MapLibre 键盘行为一致", () => {
  it("方向键平移 100 像素（屏幕方向）；无 Shift", () => {
    expect(keyAction("ArrowLeft", false)).toEqual({ type: "pan", dx: -100, dy: 0 });
    expect(keyAction("ArrowRight", false)).toEqual({ type: "pan", dx: 100, dy: 0 });
    expect(keyAction("ArrowUp", false)).toEqual({ type: "pan", dx: 0, dy: -100 });
    expect(keyAction("ArrowDown", false)).toEqual({ type: "pan", dx: 0, dy: 100 });
  });
  it("Shift+左右旋转方位 15°，Shift+上下调俯仰 10°（上 = 放平更接近地平线）", () => {
    expect(keyAction("ArrowLeft", true)).toEqual({ type: "bearing", deg: -15 });
    expect(keyAction("ArrowRight", true)).toEqual({ type: "bearing", deg: 15 });
    expect(keyAction("ArrowUp", true)).toEqual({ type: "pitch", deg: 10 });
    expect(keyAction("ArrowDown", true)).toEqual({ type: "pitch", deg: -10 });
  });
  it("+/= 放大一级、- 缩小一级；Shift 两级", () => {
    expect(keyAction("=", false)).toEqual({ type: "zoom", levels: 1 });
    expect(keyAction("+", true)).toEqual({ type: "zoom", levels: 2 });
    expect(keyAction("-", false)).toEqual({ type: "zoom", levels: -1 });
    expect(keyAction("_", true)).toEqual({ type: "zoom", levels: -2 });
  });
  it("其他键不处理", () => {
    expect(keyAction("a", false)).toBeNull();
    expect(keyAction("Enter", false)).toBeNull();
  });
});

describe("isClick：右键按下到抬起只有很小位移与很短时间才算点击（否则是缩放拖动）", () => {
  it("小位移短时间 = 点击", () => {
    expect(isClick(2, 3, 120)).toBe(true);
  });
  it("位移超过阈值或时间太长 = 拖动", () => {
    expect(isClick(CLICK_MAX_MOVE_PX + 1, 0, 100)).toBe(false);
    expect(isClick(0, 0, CLICK_MAX_MS + 1)).toBe(false);
  });
});
