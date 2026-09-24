import { describe, it, expect } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { DEFS } from "./FeatureLayers";

// 2026-09-24 真实事故：osint-cctv 的 circle-radius 在 case 两个分支里各放了一个 zoom interpolate，
// MapLibre 规定一个表达式只能有一个 zoom 插值 → addLayer 每次都抛错被 catch 吞掉：
// 监控画面 1 万余路点位在地图上从未显示过，且 reconcile 每秒重试约 25 次、每次都触发整图重绘。
// 这类错误只在运行时 addLayer 才暴露、控制台只有一行 map error，必须在测试里用官方规范校验挡住。
describe("FeatureLayers 图层定义符合 MapLibre 样式规范", () => {
  it.each(DEFS.map((d) => [d.id, d] as const))("%s", (_id, def) => {
    const style = {
      version: 8,
      sources: { s: { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
      layers: [{ id: "l", type: def.kind, source: "s", paint: def.paint }],
    };
    const errors = validateStyleMin(style as any).map((e: { message: string }) => e.message);
    expect(errors).toEqual([]);
  });
});
