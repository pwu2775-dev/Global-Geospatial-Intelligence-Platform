import { describe, it, expect } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { DEFS } from "./FeatureLayers";
import { cameraIdFor } from "../../utils/cameraFilter";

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

const cctv = () => {
  const def = DEFS.find((d) => d.id === "osint-cctv");
  if (!def) throw new Error("缺少 osint-cctv 图层定义");
  return def;
};

const SNAP = { kind: "snapshot", name: "测试相机", source: "TfL 伦敦", city: "London",
               feed_url: "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/1.jpg" };
const AT: [number, number] = [-0.1, 51.5];

describe("监控画面弹窗的放大/下载入口", () => {
  it("快照弹窗带放大按钮与代理下载链接，且相机键与前端解析规则一致", () => {
    const html = cctv().popup(SNAP, AT);
    expect(html).toContain("data-cctv-open");
    expect(html).toContain("放大 / 历史");

    const cam = cameraIdFor("snapshot", SNAP.source, SNAP.name, AT[0], AT[1]);
    // 下载必须走服务端代理：跨域直链加 download 会被浏览器忽略
    expect(html).toContain(`/osint/cctv/snapshot?cam=${encodeURIComponent(cam)}`);
    expect(html).toContain("download=1");
    expect(html).toContain(" download");
  });

  it("直播弹窗只有窗口化播放，不给下载", () => {
    const html = cctv().popup({ ...SNAP, kind: "live", video_id: "abc123XYZ", feed_url: null }, AT);
    expect(html).toContain("data-cctv-open");
    expect(html).toContain("窗口化播放");
    expect(html).not.toContain("download=1");
  });

  it("快照没有画面地址时不渲染任何操作入口", () => {
    const html = cctv().popup({ ...SNAP, feed_url: null }, AT);
    expect(html).not.toContain("data-cctv-open");
    expect(html).not.toContain("download=1");
  });

  it("其它图层的模板在不传坐标时照旧可用（弹窗签名的第二个参数是可选扩展）", () => {
    const def = DEFS.find((d) => d.id !== "osint-cctv")!;
    expect(typeof def.popup({ name: "x" })).toBe("string");
  });
});

