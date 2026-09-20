/** @vitest-environment jsdom */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./MapView", async () => {
  const React = await import("react");
  const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
vi.mock("../../hooks/useReconcile", () => ({ useReconcile: () => {} }));

import UrbanThermalLayer from "./UrbanThermalLayer";
import { MapContext } from "./MapView";
import { useUrbanThermalStore } from "../../store/urbanThermalStore";
import { makeSyntheticInputs } from "../../utils/urbanThermal/fixtures";
import { computeThermal } from "../../utils/urbanThermal/model";
import { thermalClickClaimed, resetThermalClickGuard } from "../../utils/urbanThermal/clickGuard";
import { DEFAULT_SCENARIO } from "../../utils/urbanThermal/types";

function fakeMap() {
  const sources = new Map<string, { data: any; setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const handlers: Record<string, Set<(e: any) => void>> = {};
  const canvas = { style: { cursor: "" } };
  const map: any = {
    sources, layers, canvas,
    getSource: (id: string) => sources.get(id),
    addSource: (id: string, spec: any) => {
      const s = { data: spec.data, setData: vi.fn((d: any) => { s.data = d; }) };
      sources.set(id, s);
    },
    removeSource: (id: string) => { sources.delete(id); },
    getLayer: (id: string) => (layers.has(id) ? {} : undefined),
    addLayer: (spec: any) => { layers.add(spec.id); },
    removeLayer: (id: string) => { layers.delete(id); },
    fitBounds: vi.fn(),
    getCanvas: () => canvas,
    on: (t: string, f: any) => { (handlers[t] ??= new Set()).add(f); },
    off: (t: string, f: any) => { handlers[t]?.delete(f); },
    fire: (t: string, e: any) => handlers[t]?.forEach((f) => f(e)),
  };
  return map;
}

const renderLayer = (map: any) => render(<MapContext.Provider value={map}><UrbanThermalLayer /></MapContext.Provider>);
const grid = (map: any) => map.sources.get("ggip-uth-grid").data.features.length;

describe("UrbanThermalLayer", () => {
  beforeEach(() => {
    useUrbanThermalStore.getState().clear();
    useUrbanThermalStore.setState({ center: null, hour: 14, showWind: true, showUpdraft: false, colorMode: "relative", dashboardOpen: false });
  });
  afterEach(cleanup);

  it("无结果时挂载空图层不崩溃；卸载清理全部图层与源", () => {
    const map = fakeMap();
    const { unmount } = renderLayer(map);
    expect(map.layers.size).toBe(7);
    expect(map.sources.size).toBe(6);
    expect(grid(map)).toBe(0);
    unmount();
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
  });

  it("result 驱动格网；换 inputs 后旧数据被替换；越界 selectedCell 不崩溃；clear 后清空", () => {
    const map = fakeMap();
    renderLayer(map);
    const a = makeSyntheticInputs(12, 12);
    act(() => {
      useUrbanThermalStore.setState({ center: { lat: 39.9, lon: 116.4 }, inputs: a, result: computeThermal(a, DEFAULT_SCENARIO), selectedCell: 9999 });
    });
    expect(grid(map)).toBe(144);
    expect(map.sources.get("ggip-uth-selected").data.features).toHaveLength(0);
    expect(map.sources.get("ggip-uth-range").data.features).toHaveLength(1);
    act(() => { useUrbanThermalStore.setState({ selectedCell: 5, showUpdraft: true }); });
    expect(map.sources.get("ggip-uth-selected").data.features).toHaveLength(1);
    const b = makeSyntheticInputs(8, 8);
    act(() => { useUrbanThermalStore.setState({ inputs: b, result: computeThermal(b, DEFAULT_SCENARIO) }); });
    expect(grid(map)).toBe(64);
    act(() => { useUrbanThermalStore.getState().clear(); });
    expect(grid(map)).toBe(0);
  });

  it("inputs 与 result 形状不一致的瞬间不渲染格网", () => {
    const map = fakeMap();
    renderLayer(map);
    const a = makeSyntheticInputs(12, 12), b = makeSyntheticInputs(8, 8);
    act(() => { useUrbanThermalStore.setState({ inputs: a, result: computeThermal(b, DEFAULT_SCENARIO) }); });
    expect(grid(map)).toBe(0);
  });

  it("点击：选点设中心并退出（光标恢复）；画线两次点击写 transect；格内点击选格并开看板；格外不动", () => {
    const map = fakeMap();
    renderLayer(map);
    const s = useUrbanThermalStore;
    act(() => { s.getState().setPickingCenter(true); });
    expect(map.canvas.style.cursor).toBe("crosshair");
    act(() => { map.fire("click", { lngLat: { lng: 116.4, lat: 39.9 } }); });
    expect(s.getState().center).toEqual({ lat: 39.9, lon: 116.4 });
    expect(s.getState().pickingCenter).toBe(false);
    expect(map.canvas.style.cursor).toBe("");

    act(() => { s.getState().setDrawingTransect(true); });
    act(() => { map.fire("click", { lngLat: { lng: 116.35, lat: 39.88 } }); });
    expect(s.getState().transect).toBeNull();
    act(() => { map.fire("click", { lngLat: { lng: 116.45, lat: 39.92 } }); });
    expect(s.getState().transect).toEqual([[116.35, 39.88], [116.45, 39.92]]);
    expect(s.getState().drawingTransect).toBe(false);

    const a = makeSyntheticInputs(12, 12);
    act(() => { s.setState({ inputs: a, result: computeThermal(a, DEFAULT_SCENARIO) }); });
    const [w, so, e, n] = a.grid.bbox;
    act(() => { map.fire("click", { lngLat: { lng: (w + e) / 2, lat: (so + n) / 2 } }); });
    expect(s.getState().selectedCell).not.toBeNull();
    expect(s.getState().dashboardOpen).toBe(true);
    act(() => { s.setState({ selectedCell: null, dashboardOpen: false }); });
    act(() => { map.fire("click", { lngLat: { lng: w - 5, lat: so - 5 } }); });
    expect(s.getState().selectedCell).toBeNull();
  });

  it("新 inputs 才 fitBounds 一次；recompute / 换小时不再飞", () => {
    const map = fakeMap();
    renderLayer(map);
    const a = makeSyntheticInputs(12, 12);
    act(() => { useUrbanThermalStore.setState({ inputs: a, result: computeThermal(a, DEFAULT_SCENARIO) }); });
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.fitBounds).toHaveBeenCalledWith(a.grid.bbox, { padding: 60, duration: 800, maxZoom: 13 });
    act(() => { useUrbanThermalStore.getState().setScenario({ green_delta: 0.2 }); useUrbanThermalStore.getState().setHour(3); });
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    act(() => { useUrbanThermalStore.setState({ inputs: makeSyntheticInputs(8, 8) }); });
    expect(map.fitBounds).toHaveBeenCalledTimes(2);
  });

  it("选点这次点击结束后，位置检查器（thermalClickClaimed）仍认领该点击，之后恢复", () => {
    resetThermalClickGuard();
    const map = fakeMap();
    renderLayer(map);
    expect(thermalClickClaimed()).toBe(false);
    act(() => { useUrbanThermalStore.getState().setPickingCenter(true); });
    // 模拟「图层先处理、MapInteractions 后处理」：图层已把模式置回 false
    act(() => { map.fire("click", { lngLat: { lng: 116.4, lat: 39.9 } }); });
    expect(useUrbanThermalStore.getState().pickingCenter).toBe(false);
    expect(thermalClickClaimed()).toBe(true);
    const real = Date.now;
    Date.now = () => real() + 1000;
    try { expect(thermalClickClaimed()).toBe(false); } finally { Date.now = real; }
  });
});
