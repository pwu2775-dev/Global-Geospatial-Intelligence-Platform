/** @vitest-environment jsdom */

import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { registerMapDisposer } from "../../utils/mapLifecycle";
import { useMapStore } from "../../store/mapStore";

const mockState = vi.hoisted(() => ({
  instances: [] as any[],
  calls: [] as string[],
}));

// hasAnyMaptilerKey: true 让 mapStore 默认底图仍为 carto-dark（本文件验证的是 CARTO 出错后切到 Protomaps）
vi.mock("../../utils/maptilerKeys", () => ({ activeMaptilerKey: () => null, advanceMaptilerKey: vi.fn(), hasAnyMaptilerKey: () => true }));
vi.mock("../../utils/protomaps", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../utils/protomaps")>(),
  buildProtomapsStyle: () => ({ version: 8, sources: {}, layers: [], name: "Protomaps fallback" }),
  showBasemapNotice: vi.fn(),
}));

vi.mock("maplibre-gl", () => {
  class FakeMap {
    private handlers = new Map<string, Set<(...args: any[]) => void>>();
    private canvas = document.createElement("canvas");

    constructor(public options: any) {
      mockState.instances.push(this);
    }

    on(event: string, handler: (...args: any[]) => void) {
      if (!this.handlers.has(event)) this.handlers.set(event, new Set());
      this.handlers.get(event)!.add(handler);
      return this;
    }
    off(event: string, handler: (...args: any[]) => void) {
      this.handlers.get(event)?.delete(handler);
      return this;
    }
    fire(event: string, payload?: any) {
      for (const handler of [...(this.handlers.get(event) ?? [])]) handler(payload);
    }
    getCanvas() { return this.canvas; }
    getContainer() { return this.canvas; }
    getCenter() { return { lng: 0, lat: 0 }; }
    getZoom() { return 2; }
    getBearing() { return 0; }
    getPitch() { return 0; }
    getMinZoom() { return 1; }
    getMaxZoom() { return 24; }
    getMaxPitch() { return 85; }
    stop = vi.fn();
    jumpTo = vi.fn(() => { this.fire("move"); this.fire("moveend"); });
    isStyleLoaded() { return false; }
    getSource() { return undefined; }
    getLayer() { return undefined; }
    addControl() { return this; }
    setProjection() { return this; }
    setMaxZoom() { return this; }
    setStyle = vi.fn();
    scrollZoom = { setZoomRate: vi.fn(), setWheelZoomRate: vi.fn() };
    remove() { mockState.calls.push("remove"); }
  }

  return {
    default: {
      Map: FakeMap,
      NavigationControl: class {},
      AttributionControl: class {},
      // protomaps.ts 在模块加载时注册 pmtiles 协议，缺这个 mock 会让整个测试文件加载失败
      addProtocol: vi.fn(),
    },
    addProtocol: vi.fn(),
  };
});

import MapView from "./MapView";

describe("MapView teardown", () => {
  it("Cesium 底图切换后重挂载二维，临时备用样式也不会覆盖二维偏好", async () => {
    const original = useMapStore.getState();
    useMapStore.setState({ activeBasemapId: "carto-positron", cesiumBasemapId: "carto-dark" });
    const first = render(<MapView />);
    first.unmount();
    useMapStore.getState().setCesiumBasemap("esri-satellite");
    const returned = render(<MapView />);
    try {
      const map = mockState.instances[mockState.instances.length - 1];
      expect(map.options.style).toContain("positron-gl-style");
      act(() => map.fire("error", { error: new Error("AJAXError: Forbidden (403): https://basemaps.cartocdn.com/gl/positron-gl-style/style.json") }));
      expect(map.setStyle).toHaveBeenCalledWith(expect.objectContaining({ name: "Protomaps fallback" }), { diff: false });
      expect(useMapStore.getState().activeBasemapId).toBe("carto-positron");
      expect(useMapStore.getState().cesiumBasemapId).toBe("esri-satellite");
      const saved = JSON.parse(localStorage.getItem("ggip-map-settings")!).state;
      expect(saved).toMatchObject({ activeBasemapId: "carto-positron", cesiumBasemapId: "esri-satellite" });
    } finally {
      returned.unmount();
      await Promise.resolve();
      useMapStore.setState({ activeBasemapId: original.activeBasemapId, cesiumBasemapId: original.cesiumBasemapId });
    }
  });

  it("自定义角度拖动每帧一次相机更新，松手才持久化视角", async () => {
    mockState.instances.length = 0;
    const original = useMapStore.getState().setViewport;
    const setViewport = vi.fn();
    useMapStore.setState({ setViewport });
    const view = render(<MapView />);
    try {
      const map = mockState.instances[0];
      map.getCanvas().dispatchEvent(new MouseEvent("mousedown", { button: 1, clientX: 100, clientY: 100 }));
      for (let i = 1; i <= 10; i++) window.dispatchEvent(new MouseEvent("mousemove", { clientX: 100 + i, clientY: 100 - i }));
      await new Promise(resolve => requestAnimationFrame(resolve));
      expect(map.jumpTo).toHaveBeenCalledTimes(1);
      expect(setViewport).not.toHaveBeenCalled();
      window.dispatchEvent(new MouseEvent("mouseup", { button: 1 }));
      expect(setViewport).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
      await Promise.resolve();
      useMapStore.setState({ setViewport: original });
    }
  });

  it("首次加载直接使用用户保存的卫星底图，不加载默认矢量底图", async () => {
    mockState.instances.length = 0;
    const original = useMapStore.getState().activeBasemapId;
    useMapStore.setState({ activeBasemapId: "esri-satellite" });
    const view = render(<MapView />);
    try {
      const map = mockState.instances[0];
      expect(map.options.style).toMatchObject({
        sources: { rt: { type: "raster" } },
        layers: [{ id: "rt", type: "raster", source: "rt" }],
      });
      expect(map.options.style.sources.rt.tiles[0]).toContain("World_Imagery");
      expect(map.options.style.sources.rt.tiles[0]).toContain("blankTile=false");
      expect(map.setStyle).not.toHaveBeenCalled();
      expect(useMapStore.getState().activeBasemapId).toBe("esri-satellite");
    } finally {
      view.unmount();
      await Promise.resolve();
      useMapStore.setState({ activeBasemapId: original });
    }
  });

  it("拖动中不持久化 viewport，只在 moveend 写入一次", async () => {
    mockState.instances.length = 0;
    const original = useMapStore.getState().setViewport;
    const setViewport = vi.fn();
    useMapStore.setState({ setViewport });

    const view = render(<MapView />);
    const map = mockState.instances[0];
    setViewport.mockClear();

    map.fire("move");
    map.fire("move");
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(setViewport).not.toHaveBeenCalled();

    map.fire("moveend");
    expect(setViewport).toHaveBeenCalledTimes(1);

    view.unmount();
    await Promise.resolve();
    useMapStore.setState({ setViewport: original });
  });

  it("排空 disposer 后等本轮所有 React cleanup 完成，再 remove MapLibre", async () => {
    mockState.instances.length = 0;
    mockState.calls.length = 0;
    const onMapReady = vi.fn((map: any) => {
      if (map) registerMapDisposer(map, () => mockState.calls.push("child"));
      else mockState.calls.push("ready:null");
    });

    const view = render(<MapView onMapReady={onMapReady} />);
    expect(mockState.instances).toHaveLength(1);

    view.unmount();

    // 当前 React 卸载调用栈内，兄弟 cleanup 仍可安全使用 MapLibre style。
    expect(mockState.calls).toEqual(["child", "ready:null"]);
    expect(onMapReady).toHaveBeenLastCalledWith(null);

    await Promise.resolve();
    expect(mockState.calls).toEqual(["child", "ready:null", "remove"]);
  });
});
