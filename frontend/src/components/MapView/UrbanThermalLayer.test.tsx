/** @vitest-environment jsdom */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./MapView", async () => {
  const React = await import("react");
  const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
vi.mock("../../hooks/useReconcile", () => ({ useReconcile: () => {} }));
vi.mock("../../utils/urbanThermal/polygonMask", () => {
  const ringBBox = (r: [number, number][]) => [
    Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])),
    Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1])),
  ];
  const bboxSizeKm = (b: number[]) => ({
    widthKm: (b[2] - b[0]) * 111.32 * Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180),
    heightKm: (b[3] - b[1]) * 111.32,
  });
  return {
    MAX_SIDE_KM: 50, MIN_SIDE_KM: 1,
    ringBBox, bboxSizeKm,
    validateAreaBBox: (b: any) => {
      const { widthKm, heightKm } = bboxSizeKm(b);
      if (Math.max(widthKm, heightKm) > 50) return { ok: false, reason: `范围过大：最长边 ${Math.max(widthKm, heightKm).toFixed(1)} km，上限 50 km` };
      if (Math.min(widthKm, heightKm) < 1) return { ok: false, reason: "范围过小" };
      return { ok: true };
    },
    ringAreaKm2: () => 12.3,
    pointInRing: () => true,
    maskFromRing: (g: any) => new Uint8Array(g.cols * g.rows).fill(1),
  };
});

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
    doubleClickZoom: { enable: vi.fn(), disable: vi.fn() },
    getCanvas: () => canvas,
    on: (t: string, f: any) => { (handlers[t] ??= new Set()).add(f); },
    off: (t: string, f: any) => { handlers[t]?.delete(f); },
    fire: (t: string, e: any) => handlers[t]?.forEach((f) => f(e)),
  };
  return map;
}

const renderLayer = (map: any) => render(<MapContext.Provider value={map}><UrbanThermalLayer /></MapContext.Provider>);
// 工具退出后源整个被撤掉（不再常驻空源），视同"格网为空"
const grid = (map: any) => map.sources.get("ggip-uth-grid")?.data.features.length ?? 0;

describe("UrbanThermalLayer", () => {
  beforeEach(() => {
    useUrbanThermalStore.getState().clear();
    useUrbanThermalStore.setState({ areaMode: "circle", drawnArea: null, drawingArea: null, draftRing: [], center: null, hour: 14, showWind: true, showUpdraft: false, colorMode: "relative", dashboardOpen: false });
  });
  afterEach(cleanup);

  it("工具未启用时不挂任何源与图层（空源也要每帧参与瓦片/地形计算）；启用后建齐；卸载清理全部", () => {
    const map = fakeMap();
    const { unmount } = renderLayer(map);
    expect(map.layers.size).toBe(0);
    expect(map.sources.size).toBe(0);
    act(() => { useUrbanThermalStore.setState({ center: { lat: 39.9, lon: 116.4 } }); });
    expect(map.layers.size).toBe(11);
    expect(map.sources.size).toBe(8);
    expect(grid(map)).toBe(0);
    act(() => { useUrbanThermalStore.getState().clear(); useUrbanThermalStore.setState({ center: null }); });
    expect(map.sources.size).toBe(0);
    act(() => { useUrbanThermalStore.setState({ center: { lat: 39.9, lon: 116.4 } }); });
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

  it("有结果时地图上常驻状态条；点「退出分析」清除格网、关闭看板并撤掉状态条；无结果时不显示", () => {
    const map = fakeMap();
    const { container } = renderLayer(map);
    const chip = () => container.querySelector('[aria-label="城市热环境分析状态"]');
    expect(chip()).toBeNull();
    const a = makeSyntheticInputs(12, 12);
    act(() => {
      useUrbanThermalStore.setState({ inputs: a, result: computeThermal(a, DEFAULT_SCENARIO), status: "ready", dashboardOpen: true });
    });
    expect(chip()).not.toBeNull();
    expect(grid(map)).toBe(144);
    const exit = [...container.querySelectorAll("button")].find((b) => b.textContent === "退出分析")!;
    act(() => { exit.click(); });
    expect(chip()).toBeNull();
    expect(grid(map)).toBe(0);
    expect(useUrbanThermalStore.getState().dashboardOpen).toBe(false);
    expect(useUrbanThermalStore.getState().status).toBe("idle");
  });

  it("加载中也显示状态条，点「退出分析」能取消加载", () => {
    const map = fakeMap();
    const { container } = renderLayer(map);
    act(() => { useUrbanThermalStore.setState({ status: "loading" }); });
    const exit = [...container.querySelectorAll("button")].find((b) => b.textContent === "退出分析");
    expect(exit).toBeTruthy();
    act(() => { exit!.click(); });
    expect(useUrbanThermalStore.getState().status).toBe("idle");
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

  describe("手动选区", () => {
    const S = useUrbanThermalStore;
    const click = (map: any, lng: number, lat: number, x = lng * 1000, y = lat * 1000) =>
      act(() => { map.fire("click", { lngLat: { lng, lat }, point: { x, y } }); });
    // 工具退出后源整个被撤掉（不再常驻空源），视同"草稿为空"
    const draft = (map: any) => map.sources.get("ggip-uth-draft")?.data.features ?? [];

    it("rect：第一次点击记角点并出现顶点；第二次点击写 drawnArea 并退出绘制", () => {
      const map = fakeMap();
      renderLayer(map);
      act(() => { S.getState().setAreaMode("rect"); S.getState().setDrawingArea("rect"); });
      expect(map.canvas.style.cursor).toBe("crosshair");
      click(map, 116.5, 39.95);
      expect(S.getState().draftRing).toEqual([[116.5, 39.95]]);
      expect(S.getState().drawnArea).toBeNull();
      expect(draft(map).filter((f: any) => f.properties.kind === "vertex")).toHaveLength(1);
      act(() => { map.fire("mousemove", { lngLat: { lng: 116.3, lat: 39.85 } }); });
      expect(draft(map).some((f: any) => f.properties.kind === "fill")).toBe(true); // 矩形预览
      click(map, 116.3, 39.85);
      const st = S.getState();
      expect(st.drawnArea?.kind).toBe("rect");
      expect(st.drawnArea?.bbox).toEqual([116.3, 39.85, 116.5, 39.95]);
      expect(st.drawnArea?.ring).toHaveLength(4);
      expect(st.drawingArea).toBeNull();
      expect(map.canvas.style.cursor).toBe("");
      expect(map.sources.get("ggip-uth-area").data.features).toHaveLength(1);
      expect(draft(map)).toHaveLength(0);
    });

    it("只显示当前 areaMode 的范围轮廓（圆形与已画矩形不并存）", () => {
      const map = fakeMap();
      renderLayer(map);
      const ring: [number, number][] = [[116.3, 39.85], [116.5, 39.85], [116.5, 39.95], [116.3, 39.95]];
      act(() => { S.setState({ center: { lat: 39.9, lon: 116.4 }, areaMode: "rect", drawnArea: { kind: "rect", bbox: [116.3, 39.85, 116.5, 39.95], ring } }); });
      const a = makeSyntheticInputs(12, 12);
      act(() => { S.setState({ inputs: a, result: computeThermal(a, DEFAULT_SCENARIO) }); });
      expect(map.sources.get("ggip-uth-area").data.features).toHaveLength(1);
      expect(map.sources.get("ggip-uth-range").data.features).toHaveLength(0);
      act(() => { S.getState().setAreaMode("circle"); });
      expect(map.sources.get("ggip-uth-area").data.features).toHaveLength(0);
      expect(map.sources.get("ggip-uth-range").data.features).toHaveLength(1);
    });

    it("polygon：顶点累计；双击闭合不多加重复顶点；绘制期间禁用双击缩放，结束后恢复", () => {
      const map = fakeMap();
      renderLayer(map);
      act(() => { S.getState().setAreaMode("polygon"); S.getState().setDrawingArea("polygon"); });
      expect(map.doubleClickZoom.disable).toHaveBeenCalled();
      click(map, 116.3, 39.85, 10, 10);
      click(map, 116.5, 39.85, 200, 10);
      expect(S.getState().draftRing).toHaveLength(2);
      act(() => { map.fire("mousemove", { lngLat: { lng: 116.4, lat: 39.99 } }); });
      expect(draft(map).some((f: any) => f.properties.kind === "line")).toBe(true);
      // 双击 = click, click(同位置), dblclick
      click(map, 116.4, 39.95, 100, 200);
      click(map, 116.4, 39.95, 100, 200);
      expect(S.getState().draftRing).toHaveLength(3);
      act(() => { map.fire("dblclick", { lngLat: { lng: 116.4, lat: 39.95 }, point: { x: 100, y: 200 } }); });
      const st = S.getState();
      expect(st.drawnArea?.kind).toBe("polygon");
      expect(st.drawnArea?.ring).toHaveLength(3);
      expect(st.drawnArea?.bbox).toEqual([116.3, 39.85, 116.5, 39.95]);
      expect(st.drawingArea).toBeNull();
      expect(st.draftRing).toEqual([]);
      expect(map.doubleClickZoom.enable).toHaveBeenCalled();
    });

    it("polygon：顶点 < 3 时双击不闭合；Esc 取消并清空草稿", () => {
      const map = fakeMap();
      renderLayer(map);
      act(() => { S.getState().setAreaMode("polygon"); S.getState().setDrawingArea("polygon"); });
      click(map, 116.3, 39.85, 10, 10);
      act(() => { map.fire("dblclick", { lngLat: { lng: 116.3, lat: 39.85 }, point: { x: 10, y: 10 } }); });
      expect(S.getState().drawnArea).toBeNull();
      expect(S.getState().drawingArea).toBe("polygon");
      act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
      expect(S.getState().drawingArea).toBeNull();
      expect(S.getState().draftRing).toEqual([]);
      expect(S.getState().drawnArea).toBeNull();
      expect(draft(map)).toHaveLength(0);
    });

    it("掩膜外的格不绘制；点击掩膜外的格不选中、不开看板", () => {
      const map = fakeMap();
      renderLayer(map);
      const a = makeSyntheticInputs(12, 12);
      const mask = new Uint8Array(144).fill(1);
      for (let r = 0; r < 12; r++) for (let c = 0; c < 6; c++) mask[r * 12 + c] = 0; // 西半边在选区外
      a.mask = mask;
      act(() => { S.setState({ inputs: a, result: computeThermal(a, DEFAULT_SCENARIO) }); });
      expect(grid(map)).toBe(72);
      const [w, so, e, n] = a.grid.bbox;
      const lat = (so + n) / 2;
      click(map, w + (e - w) * 0.1, lat); // 掩膜外
      expect(S.getState().selectedCell).toBeNull();
      expect(S.getState().dashboardOpen).toBe(false);
      click(map, w + (e - w) * 0.9, lat); // 掩膜内
      expect(S.getState().selectedCell).not.toBeNull();
      expect(S.getState().dashboardOpen).toBe(true);
    });

    it("绘制范围的点击被 clickGuard 认领（含完成这一次），随后恢复", () => {
      resetThermalClickGuard();
      const map = fakeMap();
      renderLayer(map);
      act(() => { S.getState().setAreaMode("rect"); S.getState().setDrawingArea("rect"); });
      click(map, 116.5, 39.95);
      click(map, 116.3, 39.85); // 完成并退出绘制
      expect(S.getState().drawingArea).toBeNull();
      expect(thermalClickClaimed()).toBe(true);
    });
  });
});
