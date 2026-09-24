import { describe, it, expect, vi } from "vitest";
import { createStrokeStyleCache } from "./strokeStyleCache";

describe("createStrokeStyleCache", () => {
  const colorOf = (t: number): [number, number, number] => [Math.round(255 * t), 0, 0];
  const alphaOf = (_t: number, seg: number) => 0.1 + 0.8 * seg;

  it("与原逐段公式一致：颜色按比例、透明度按轨迹位置 k/cnt", () => {
    const style = createStrokeStyleCache(colorOf, alphaOf, 8);
    expect(style(1, 4, 8)).toBe(`rgba(255,0,0,${(0.1 + 0.8 * 0.5).toFixed(3)})`);
    expect(style(0, 0, 8)).toBe("rgba(0,0,0,0.100)");
  });

  it("同一档位只拼一次字符串——原先每帧近 2 万次拼接+颜色解析，是画布 JS 开销的一半", () => {
    const spy = vi.fn(colorOf);
    const style = createStrokeStyleCache(spy, alphaOf, 8);
    for (let i = 0; i < 1000; i++) style(0.5, 3, 8);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("速度比例量化到 64 档（肉眼不可分），越界钳制", () => {
    const style = createStrokeStyleCache(colorOf, alphaOf, 8);
    expect(style(0.5, 1, 2)).toBe(style(0.5 + 1 / 1000, 1, 2));
    expect(style(1.7, 1, 2)).toBe(style(1, 1, 2));
    expect(style(-3, 1, 2)).toBe(style(0, 1, 2));
  });
});
