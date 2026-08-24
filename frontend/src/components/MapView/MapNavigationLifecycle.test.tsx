/** @vitest-environment jsdom */

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { registerMapDisposer } from "../../utils/mapLifecycle";
import { useMapStore } from "../../store/mapStore";

const mockState = vi.hoisted(() => ({
  instances: [] as any[],
  calls: [] as string[],
}));

vi.mock("maplibre-gl", () => {
  class FakeMap {
    private handlers = new Map<string, Set<(...args: any[]) => void>>();
    private canvas = document.createElement("canvas");

    constructor() {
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
    isStyleLoaded() { return false; }
    getSource() { return undefined; }
    getLayer() { return undefined; }
    addControl() { return this; }
    setProjection() { return this; }
    setMaxZoom() { return this; }
    scrollZoom = { setZoomRate: vi.fn(), setWheelZoomRate: vi.fn() };
    remove() { mockState.calls.push("remove"); }
  }

  return {
    default: {
      Map: FakeMap,
      NavigationControl: class {},
      AttributionControl: class {},
    },
  };
});

import MapView from "./MapView";

describe("MapView teardown", () => {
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
