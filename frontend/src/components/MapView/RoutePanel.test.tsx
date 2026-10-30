import { describe, expect, it } from "vitest";
import { unwrap } from "./RoutePanel";

describe("unwrap 航向环向展开", () => {
  it("跨越正北（359→1）时展开为连续值，不产生 0/360 断崖", () => {
    // 向北走（0°），然后在正北附近从 359° 转向 1°（继续向北），
    // 再转回 350°。原值相邻差 358° 会被误判为回头。
    const out = unwrap([0, 359, 1, 350]);
    // 相邻差都应落在 ±180 以内（这是展开的核心不变量）
    for (let i = 1; i < out.length; i++) {
      expect(Math.abs(out[i] - out[i - 1])).toBeLessThanOrEqual(180);
    }
    // 359→1 应被展开为 359→361（或等价），而不是 359→1
    expect(out[2] - out[1]).toBeGreaterThan(0); // 仍是"继续增加"而非跳回
  });

  it("一直直行（值不变）保持原样", () => {
    expect(unwrap([90, 90, 90])).toEqual([90, 90, 90]);
  });

  it("空数组返回空", () => {
    expect(unwrap([])).toEqual([]);
  });
});