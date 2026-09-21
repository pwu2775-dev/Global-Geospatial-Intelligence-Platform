/** @vitest-environment jsdom */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./MapView", async () => {
  const React = await import("react");
  const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
vi.mock("../../hooks/useReconcile", () => ({ useReconcile: () => {} }));
vi.mock("../../utils/sharedPopup", () => ({ showSharedPopup: vi.fn(), closeSharedPopup: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));

import AirQualityLayer from "./AirQualityLayer";
import { MapContext } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { resetClimateStore, useClimateStore } from "../../store/climateStore";
import { showSharedPopup } from "../../utils/sharedPopup";

function fakeMap() {
  const sources = new Map<string, { data: any; setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const handlers: Record<string, Set<(e: any) => void>> = {};
  const map: any = {
    sources, layers,
    getSource: (id: string) => sources.get(id),
    addSource: (id: string, spec: any) => { const s = { data: spec.data, setData: vi.fn((d: any) => { s.data = d; }) }; sources.set(id, s); },
    removeSource: (id: string) => { sources.delete(id); },
    getLayer: (id: string) => (layers.has(id) ? {} : undefined),
    addLayer: (spec: any) => { layers.add(spec.id); },
    removeLayer: (id: string) => { layers.delete(id); },
    getCanvas: () => ({ style: { cursor: "" } }),
    on: (t: string, a: any, b?: any) => { const k = b ? `${t}:${a}` : t; (handlers[k] ??= new Set()).add(b ?? a); },
    off: (t: string, a: any, b?: any) => { handlers[b ? `${t}:${a}` : t]?.delete(b ?? a); },
    fire: (k: string, e: any) => handlers[k]?.forEach((f) => f(e)),
  };
  return map;
}
const CITY = { name: "Beijing", name_zh: "北京", country: "中国", lat: 39.9, lon: 116.4, pm2_5: 55.5, us_aqi: 150, level: "中度污染", color: "#ff7e00", time: "2026-09-21T10:00" };
const renderLayer = (map: any) => render(<MapContext.Provider value={map}><AirQualityLayer /></MapContext.Provider>);

beforeEach(() => {
  resetClimateStore();
  useClimateStore.setState({ airQuality: { status: "ready", data: { generated_at: "t", source: "s", cities: [CITY] }, error: null } });
  useMapStore.setState({ activeLayerIds: new Set<string>() });
  vi.mocked(showSharedPopup).mockClear();
});
afterEach(cleanup);

describe("AirQualityLayer", () => {
  it("未开启时不添加任何源/图层", () => {
    const map = fakeMap();
    renderLayer(map);
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
  });

  it("开启后添加气泡+标注图层并写入 40 城数据；关闭后清理", () => {
    const map = fakeMap();
    renderLayer(map);
    act(() => { useMapStore.setState({ activeLayerIds: new Set(["climate-air-quality"]) }); });
    expect(map.layers.has("ggip-air-quality-circle")).toBe(true);
    expect(map.layers.has("ggip-air-quality-label")).toBe(true);
    const feats = map.sources.get("ggip-air-quality-src").data.features;
    expect(feats).toHaveLength(1);
    expect(feats[0].properties.color).toBe("#ff7e00");
    act(() => { useMapStore.setState({ activeLayerIds: new Set<string>() }); });
    expect(map.layers.size).toBe(0);
  });

  it("点击气泡弹出详情，且 HTML 已转义", () => {
    const map = fakeMap();
    renderLayer(map);
    act(() => { useMapStore.setState({ activeLayerIds: new Set(["climate-air-quality"]) }); });
    map.fire("click:ggip-air-quality-circle", {
      features: [{ geometry: { type: "Point", coordinates: [116.4, 39.9] }, properties: { ...CITY, name_zh: "<b>北京</b>" } }],
    });
    const html = vi.mocked(showSharedPopup).mock.calls[0][2];
    expect(html).toContain("&lt;b&gt;北京&lt;/b&gt;");
    expect(html).toContain("55.5");
    expect(html).toContain("中度污染");
  });
});
