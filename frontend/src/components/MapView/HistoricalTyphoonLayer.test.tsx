/** @vitest-environment jsdom */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./MapView", async () => {
  const React = await import("react");
  const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
vi.mock("../../hooks/useReconcile", () => ({ useReconcile: () => {} }));
vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));

import HistoricalTyphoonLayer, { HISTTC_SRC, HISTTC_HL_SRC } from "./HistoricalTyphoonLayer";
import { MapContext } from "./MapView";
import { useTyphoonHistoryStore } from "../../store/typhoonHistoryStore";
import { historyTyphoonClickClaimed, resetHistoryTyphoonClickGuard } from "../../utils/globalClimate/typhoonClickGuard";

function fakeMap() {
  const sources = new Map<string, { data: any; setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const handlers: Record<string, Set<(e: any) => void>> = {};
  const canvas = { style: { cursor: "" } };
  const map: any = {
    sources, layers, canvas,
    getSource: (id: string) => sources.get(id),
    addSource: (id: string, spec: any) => { const s = { data: spec.data, setData: vi.fn((d: any) => { s.data = d; }) }; sources.set(id, s); },
    removeSource: (id: string) => { sources.delete(id); },
    getLayer: (id: string) => (layers.has(id) ? {} : undefined),
    addLayer: (spec: any) => { layers.add(spec.id); },
    removeLayer: (id: string) => { layers.delete(id); },
    fitBounds: vi.fn(),
    getCanvas: () => canvas,
    project: () => ({ x: 10, y: 10 }),
    queryRenderedFeatures: vi.fn(() => [{}]),
    on: (t: string, ...a: any[]) => { (handlers[t + ":" + (typeof a[0] === "string" ? a[0] : "")] ??= new Set()).add(a[a.length - 1]); },
    off: (t: string, ...a: any[]) => { handlers[t + ":" + (typeof a[0] === "string" ? a[0] : "")]?.delete(a[a.length - 1]); },
  };
  return map;
}

const P = (t: string, lon: number, lat: number, wind: number | null) =>
  ({ t, lon, lat, wind_kt: wind, pres_mb: null, sshs: null, category: "TS", color: "#fff", nature: "TS", dist2land_km: null });
const storm: any = {
  sid: "S1", name: "HAIYAN", season: 2013, points: [P("2013-11-05 00:00:00", 130, 10, 60), P("2013-11-06 00:00:00", 125, 11, 150)],
};

const renderLayer = (map: any) => render(<MapContext.Provider value={map}><HistoricalTyphoonLayer /></MapContext.Provider>);

beforeEach(() => { useTyphoonHistoryStore.getState().reset(); resetHistoryTyphoonClickGuard(); });
afterEach(() => cleanup());

describe("HistoricalTyphoonLayer", () => {
  it("未选中时不加 source；选中后加入 ggip-histtc 前缀图层并飞到包围盒；清空后移除", () => {
    const map = fakeMap();
    renderLayer(map);
    expect(map.sources.size).toBe(0);
    act(() => { useTyphoonHistoryStore.setState({ selected: storm }); });
    expect(map.sources.has(HISTTC_SRC)).toBe(true);
    expect([...map.layers].every((id: string) => id.startsWith("ggip-histtc"))).toBe(true);
    expect(map.layers.size).toBeGreaterThan(3);
    expect(map.fitBounds).toHaveBeenCalledWith([[125, 10], [130, 11]], expect.any(Object));
    act(() => { useTyphoonHistoryStore.getState().clearSelection(); });
    expect(map.sources.size).toBe(0);
    expect(map.layers.size).toBe(0);
  });

  it("悬停曲线的下标写入高亮 source", () => {
    const map = fakeMap();
    renderLayer(map);
    act(() => { useTyphoonHistoryStore.setState({ selected: storm }); });
    act(() => { useTyphoonHistoryStore.getState().setHoverIndex(1); });
    expect(map.sources.get(HISTTC_HL_SRC)!.data.features[0].geometry.coordinates).toEqual([125, 11]);
    act(() => { useTyphoonHistoryStore.getState().setHoverIndex(null); });
    expect(map.sources.get(HISTTC_HL_SRC)!.data.features).toHaveLength(0);
  });

  it("点击认领：命中检测器返回 true 才认领，卸载后不再认领", () => {
    const map = fakeMap();
    const r = renderLayer(map);
    act(() => { useTyphoonHistoryStore.setState({ selected: storm }); });
    expect(historyTyphoonClickClaimed({ lng: 130, lat: 10 })).toBe(true);
    map.queryRenderedFeatures.mockReturnValue([]);
    expect(historyTyphoonClickClaimed({ lng: 0, lat: 0 })).toBe(false);
    r.unmount();
    map.queryRenderedFeatures.mockReturnValue([{}]);
    expect(historyTyphoonClickClaimed({ lng: 130, lat: 10 })).toBe(false);
  });
});
