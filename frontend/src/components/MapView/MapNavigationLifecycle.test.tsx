/** @vitest-environment jsdom */

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { registerMapDisposer } from "../../utils/mapLifecycle";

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
  it("先排空子组件 disposer，再清除父引用，最后 remove MapLibre", () => {
    mockState.instances.length = 0;
    mockState.calls.length = 0;
    const onMapReady = vi.fn((map: any) => {
      if (map) registerMapDisposer(map, () => mockState.calls.push("child"));
      else mockState.calls.push("ready:null");
    });

    const view = render(<MapView onMapReady={onMapReady} />);
    expect(mockState.instances).toHaveLength(1);

    view.unmount();

    expect(mockState.calls).toEqual(["child", "ready:null", "remove"]);
    expect(onMapReady).toHaveBeenLastCalledWith(null);
  });
});
