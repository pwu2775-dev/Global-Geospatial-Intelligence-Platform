import { describe, it, expect } from "vitest";
import { IMAGERY_OVERLAYS, POINT_LAYERS, daysAgoIso, pointStyle, infoRows, normalizeFeatures, gibsUrl } from "./overlays";

describe("daysAgoIso", () => {
  it("取 UTC 日期并往前推 n 天", () => {
    expect(daysAgoIso(1, Date.UTC(2026, 9, 7, 12))).toBe("2026-10-06");
    expect(daysAgoIso(16, Date.UTC(2026, 9, 7, 0))).toBe("2026-09-21");
  });
});

describe("IMAGERY_OVERLAYS", () => {
  const now = Date.UTC(2026, 9, 7);
  it("每个叠加影像都有 https 地址、层级与署名", () => {
    for (const o of IMAGERY_OVERLAYS) {
      const u = o.url(now);
      expect(u.startsWith("https://"), o.id).toBe(true);
      expect(o.maximumLevel).toBeGreaterThan(0);
      expect(o.credit.length).toBeGreaterThan(3);
    }
  });
  it("EEZ 用 Cesium 的 EPSG:3857 投影范围占位符（不是 MapLibre 的 bbox-epsg-3857）", () => {
    const u = IMAGERY_OVERLAYS.find((o) => o.id === "admin-eez")!.url(now);
    expect(u).toContain("{westProjected}");
    expect(u).not.toContain("bbox-epsg-3857");
  });
  it("GIBS 地址按给定日期与层级拼出 {z}/{y}/{x}", () => {
    expect(gibsUrl("VIIRS_X", "png", 8, "2026-10-06")).toBe(
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_X/default/2026-10-06/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png");
  });
  it("id 唯一", () => {
    const ids = IMAGERY_OVERLAYS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("POINT_LAYERS 样式", () => {
  const def = (id: string) => POINT_LAYERS.find((d) => d.id === id)!;
  it("事故点按遇难人数变大，未记载最小", () => {
    const d = def("osint-air-accidents");
    expect(pointStyle(d, { deaths: 500 }).size).toBeGreaterThan(pointStyle(d, { deaths: 20 }).size);
    expect(pointStyle(d, { deaths: null }).size).toBe(pointStyle(d, {}).size);
    expect(pointStyle(d, { deaths: null }).size).toBeLessThan(pointStyle(d, { deaths: 20 }).size);
  });
  it("地震点按震级变大，震级缺失按最小", () => {
    const d = def("osint-quakes");
    expect(pointStyle(d, { mag: 7 }).size).toBeGreaterThan(pointStyle(d, { mag: 3 }).size);
    expect(Number.isFinite(pointStyle(d, {}).size)).toBe(true);
  });
  it("港口点按在港船舶数分级", () => {
    const d = def("transport-ports");
    expect(pointStyle(d, { vessel_count_total: 900 }).size).toBeGreaterThan(pointStyle(d, { vessel_count_total: 5 }).size);
  });
  it("信息卡行：空值省略、数值带单位", () => {
    expect(infoRows(def("osint-air-accidents"), { name: "X", date: "1985-08-12", deaths: 520 }))
      .toEqual({ title: "X", rows: [["日期", "1985-08-12"], ["遇难人数", "520 人"]] });
    expect(infoRows(def("osint-air-accidents"), { name: "Y", deaths: null }).rows).toEqual([["遇难人数", "未记载"]]);
    expect(infoRows(def("osint-quakes"), { mag: 6.43, place: "Tokyo" }).title).toBe("M 6.4 地震");
  });
  it("图层 id 唯一，且都有接口地址", () => {
    const ids = POINT_LAYERS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of POINT_LAYERS) expect(d.endpoint.startsWith("/")).toBe(true);
  });
});

describe("normalizeFeatures", () => {
  it("提取点坐标并丢弃坏要素；地震深度不进入位置", () => {
    const out = normalizeFeatures(POINT_LAYERS.find((d) => d.id === "osint-quakes")!, {
      type: "FeatureCollection", features: [
        { type: "Feature", geometry: { type: "Point", coordinates: [139, 35, 10] }, properties: { mag: 5 } },
        { type: "Feature", geometry: null, properties: {} },
        { type: "Feature", geometry: { type: "Point", coordinates: [200, 35] }, properties: {} },
      ] } as GeoJSON.FeatureCollection);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ lon: 139, lat: 35 });
  });
});
