import { describe, it, expect } from "vitest";
import { WIND_RAMP, OCEAN_RAMP, WAVE_RAMP, WIND_MAX_KMH, OCEAN_MAX_KMH, WAVE_MAX_M, rampStops, rampColor } from "./flowScales";

describe("flowScales", () => {
  it("rampStops 生成 CSS 渐变用的 rgb() 串，数量与色阶一致，首尾对应色阶端点", () => {
    const s = rampStops(WIND_RAMP);
    expect(s).toHaveLength(WIND_RAMP.length);
    expect(s[0]).toBe(`rgb(${WIND_RAMP[0].join(",")})`);
    expect(s[s.length - 1]).toBe(`rgb(${WIND_RAMP[WIND_RAMP.length - 1].join(",")})`);
  });

  it("rampColor 端点取端点色、中点线性插值、越界钳制", () => {
    const ramp: [number, number, number][] = [[0, 0, 0], [100, 200, 50]];
    expect(rampColor(ramp, 0)).toEqual([0, 0, 0]);
    expect(rampColor(ramp, 0.5)).toEqual([50, 100, 25]);
    expect(rampColor(ramp, -1)).toEqual([0, 0, 0]);
    expect(rampColor(ramp, 9)).toEqual(rampColor(ramp, 0.9999));
  });

  it("固定色阶上限是正的物理量（图例标注依赖它们）", () => {
    for (const v of [WIND_MAX_KMH, OCEAN_MAX_KMH, WAVE_MAX_M]) expect(v).toBeGreaterThan(0);
    expect(OCEAN_RAMP.length).toBeGreaterThan(2);
    expect(WAVE_RAMP.length).toBeGreaterThan(2);
  });
});
