/**
 * source/端点 → 逻辑图层 的解析断言。
 *
 * 这层映射错了的后果很隐蔽：错误会被标到无关图层上，或者干脆丢失，
 * 而"图层没数据"本来就看不出异常——正是这次要消除的那种静默。
 */

import { describe, it, expect } from "vitest";
import { layerIdForSource, endpointToLayerIds } from "./layerRegistry";

describe("layerIdForSource", () => {
  it("按后缀约定还原批量图层", () => {
    expect(layerIdForSource("osint-fires-rsrc")).toBe("osint-fires");       // 栅格
    expect(layerIdForSource("energy-wind-fsrc")).toBe("energy-wind");       // FeatureLayers
    expect(layerIdForSource("routes-air-src")).toBe("routes-air");          // 航线网
  });

  it("显式登记的自定义 source", () => {
    expect(layerIdForSource("ggip-frontline-src")).toBe("conflict-frontlines");
    expect(layerIdForSource("ggip-conflict-src")).toBe("conflict-zones");
    expect(layerIdForSource("ggip-wxalert-src")).toBe("weather-alerts");
    expect(layerIdForSource("tide-src")).toBe("weather-tides");
    expect(layerIdForSource("bld-src")).toBe("infrastructure-buildings");
    expect(layerIdForSource("ggip-ooni-countries-src")).toBe("osint-ooni");
    expect(layerIdForSource("ggip-sentinel2-scenes")).toBe("osint-sentinel2-scenes");
    expect(layerIdForSource("ggip-cbers4a-scenes")).toBe("osint-cbers4a-scenes");
    expect(layerIdForSource("ggip-vantor-events")).toBe("osint-vantor-events");
    expect(layerIdForSource("ggip-traffic-flow")).toBe("road-congestion");
    expect(layerIdForSource("ggip-traffic-incidents")).toBe("road-incidents");
    expect(layerIdForSource("ggip-traffic-signals")).toBe("road-signals");
    expect(layerIdForSource("transport-bikeshare-networks-src")).toBe("transport-bikeshare");
    expect(layerIdForSource("transport-bikeshare-stations-src")).toBe("transport-bikeshare");
  });

  it("显式表优先于后缀推导", () => {
    // 若走后缀会得到 "ggip-frontline"，那不是任何真实图层 id
    expect(layerIdForSource("ggip-frontline-src")).not.toBe("ggip-frontline");
  });

  it("同一图层的多个 source 都归到该图层", () => {
    expect(layerIdForSource("ggip-ap-src-major")).toBe("infrastructure-airports");
    expect(layerIdForSource("ggip-ap-src-full")).toBe("infrastructure-airports");
    expect(layerIdForSource("ggip-aero-src")).toBe("infrastructure-airports");
    expect(layerIdForSource("ggip-sats")).toBe("space-satellites");
    expect(layerIdForSource("ggip-sat-orbit")).toBe("space-satellites");
  });

  it("FeatureLayers 通用后缀覆盖新增的航天发射事件图层", () => {
    expect(layerIdForSource("space-launch-events-fsrc")).toBe("space-launch-events");
  });

  it("用户交互产生的 source 不进图层面板", () => {
    for (const s of ["ggip-measure", "ggip-sel", "ggip-track",
                     "ggip-query-heat", "ggip-query-shape", "ggip-overpass-src"]) {
      expect(layerIdForSource(s)).toBeNull();
    }
  });

  it("底图与未知 source 返回 null，不误标到图层上", () => {
    expect(layerIdForSource("rt")).toBeNull();          // 栅格底图
    expect(layerIdForSource(undefined)).toBeNull();
    expect(layerIdForSource("carto-dark")).toBeNull();
    expect(layerIdForSource("openmaptiles")).toBeNull();
  });
});

describe("endpointToLayerIds", () => {
  it("单图层端点", () => {
    expect(endpointToLayerIds("/osint/earthquakes")).toEqual(["osint-quakes"]);
    expect(endpointToLayerIds("/humanitarian/who")).toEqual(["osint-outbreaks"]);
    expect(endpointToLayerIds("/space/satellites")).toEqual(["space-satellites"]);
    expect(endpointToLayerIds("/osint/ooni/countries?window=7d")).toEqual(["osint-ooni"]);
    expect(endpointToLayerIds("/humanitarian/sentinel2-scenes")).toEqual(["osint-sentinel2-scenes"]);
    expect(endpointToLayerIds("/humanitarian/cbers4a-scenes")).toEqual(["osint-cbers4a-scenes"]);
    expect(endpointToLayerIds("/humanitarian/vantor-events?west=100&east=120"))
      .toEqual(["osint-vantor-events"]);
    expect(endpointToLayerIds("/transport/bikeshare/networks")).toEqual(["transport-bikeshare"]);
    expect(endpointToLayerIds("/transport/bikeshare/stations?network=abu-dhabi-careem-bike"))
      .toEqual(["transport-bikeshare"]);
    expect(endpointToLayerIds("/space/launches?days=14")).toEqual(["space-launch-events"]);
    expect(endpointToLayerIds("/osint/roads3d?bbox=116.3,39.8,116.5,40.0")).toEqual(["infrastructure-roads-3d"]);
    expect(endpointToLayerIds("/map/traffic-incidents?south=22&west=113&north=23&east=114"))
      .toEqual(["road-incidents"]);
  });

  it("共用端点牵连多个图层 —— 一次失败要全部标红", () => {
    expect(endpointToLayerIds("/weather/marine-grid"))
      .toEqual(["weather-ocean-current", "weather-waves"]);
    expect(endpointToLayerIds("/weather/grid")).toContain("weather-wind");
    expect(endpointToLayerIds("/weather/grid").length).toBeGreaterThan(1);
  });

  it("忽略查询串", () => {
    expect(endpointToLayerIds("/osint/earthquakes?period=day&min_mag=2.5"))
      .toEqual(["osint-quakes"]);
  });

  it("面板专用端点不归属任何图层", () => {
    for (const ep of ["/economy/fred", "/broadcast/tv/search", "/atc/vatsim",
                      "/status/services", "/places/reverse"]) {
      expect(endpointToLayerIds(ep)).toEqual([]);
    }
    expect(endpointToLayerIds(undefined)).toEqual([]);
  });
});
