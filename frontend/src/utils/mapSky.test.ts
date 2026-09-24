import { describe, it, expect } from "vitest";
import { GLOBE_SKY, GLOBE_SKY_ADVANCED } from "./mapSky";

/** 只需求值本文件用到的 ["interpolate", ["linear"], ["zoom"], z0, v0, z1, v1, ...] 形式（数值）。 */
function atZoom(v: unknown, zoom: number): number {
  if (typeof v === "number") return v;
  const e = v as any[];
  const stops = e.slice(3);
  for (let i = 0; i < stops.length - 2; i += 2) {
    const [z0, v0, z1, v1] = [stops[i], stops[i + 1], stops[i + 2], stops[i + 3]];
    if (zoom <= z0) return v0;
    if (zoom <= z1) return v0 + ((zoom - z0) / (z1 - z0)) * (v1 - v0);
  }
  return stops[stops.length - 1];
}

// MapLibre terrain.fragment：雾只画在 v_fog_depth > fog-ground-blend 的地面上（depth 0=地图中心，1=地平线），
// 远端再按 horizon-fog-blend 往 horizon-color 过渡。两者都是"越小雾越多"——此前误当成"越小雾越淡"压到
// 0.02/0.05，结果从画面中心起整片亮蓝，正是用户截图里的样子。
describe.each([["GLOBE_SKY", GLOBE_SKY], ["GLOBE_SKY_ADVANCED", GLOBE_SKY_ADVANCED]])("%s 高倍率地面雾", (_n, sky) => {
  it.each([12, 13, 15, 18])("z%s 时雾从中景之后才开始（fog-ground-blend >= 0.45）", (z) => {
    expect(atZoom(sky["fog-ground-blend"], z)).toBeGreaterThanOrEqual(0.45);
  });

  it.each([12, 13, 15, 18])("z%s 时只有最远一带染地平线色（horizon-fog-blend >= 0.8）", (z) => {
    expect(atZoom(sky["horizon-fog-blend"], z)).toBeGreaterThanOrEqual(0.8);
  });
});
