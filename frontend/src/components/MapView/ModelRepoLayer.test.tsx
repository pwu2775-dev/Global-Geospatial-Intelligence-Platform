/** @vitest-environment jsdom */

/**
 * loadModel 的竞态守卫回归。
 *
 * GLB 下载窗口以秒计（单个可超 10 MB），期间再点另一个模型、关掉图层或卸载
 * 组件都应让在途加载作废——不得把旧目标的图层/弹窗加回地图，也不得掐掉
 * 新一次加载的「加载中」提示。守卫用独立的 loadSeq，与 fetchViewport 的
 * requestSeq 互不干扰。
 */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./MapView", async () => {
  const React = await import("react");
  const MapContext = React.createContext<any>(null);
  return { MapContext, useMap: () => React.useContext(MapContext) };
});
vi.mock("../../hooks/useReconcile", () => ({ useReconcile: () => {} }));

vi.mock("../../utils/deckOverlay", () => ({
  ensureDeckOverlay: vi.fn(async () => {}),
  setDeckLayerGroup: vi.fn(async () => {}),
  removeDeckLayerGroup: vi.fn(),
}));

vi.mock("maplibre-gl", () => {
  const popups: any[] = [];
  class Popup {
    static __popups = popups;
    opts: any; lngLat?: any; html?: string; text?: string; kind?: "html" | "text"; map?: any;
    constructor(opts?: any) { this.opts = opts ?? {}; popups.push(this); }
    setLngLat(v: any) { this.lngLat = v; return this; }
    setHTML(h: string) { this.html = h; this.kind = "html"; return this; }
    setText(t: string) { this.text = t; this.kind = "text"; return this; }
    addTo(m: any) { this.map = m; return this; }
  }
  return { default: { Popup } };
});

vi.mock("@deck.gl/mesh-layers", () => ({ ScenegraphLayer: function ScenegraphLayer() {} }));
vi.mock("@loaders.gl/core", () => ({ load: vi.fn(async () => ({ mesh: "fake" })) }));
vi.mock("@loaders.gl/gltf", () => ({ GLTFLoader: {} }));

import ModelRepoLayer, { MODELS3D_PICK_LAYERS } from "./ModelRepoLayer";
import { MapContext } from "./MapView";
import { setDeckLayerGroup } from "../../utils/deckOverlay";
import maplibregl from "maplibre-gl";
import { useMapStore } from "../../store/mapStore";

function fakeMap() {
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const handlers: Record<string, Set<(e: any) => void>> = {};
  const map: any = {
    getSource: (id: string) => sources.get(id),
    addSource: (id: string) => { sources.set(id, { setData: vi.fn() }); },
    removeSource: (id: string) => { sources.delete(id); },
    getLayer: () => undefined,
    addLayer: () => {},
    removeLayer: () => {},
    getZoom: () => 12,
    getBounds: () => ({ getSouthWest: () => ({ lat: 0, lng: 0 }), getNorthEast: () => ({ lat: 1, lng: 1 }) }),
    getCenter: () => ({ lat: 48.85, lng: 2.29 }),
    on: (type: string, a: any, b?: any) => {
      if (typeof a === "string" && b) (handlers[`${type}|${a}`] ??= new Set()).add(b);
      else (handlers[type] ??= new Set()).add(a);
    },
    off: (type: string, a: any, b?: any) => {
      if (typeof a === "string" && b) handlers[`${type}|${a}`]?.delete(b);
      else handlers[type]?.delete(a);
    },
    fire: (type: string, e: any, layerId?: string) => {
      (layerId ? handlers[`${type}|${layerId}`] : handlers[type])?.forEach((f) => f(e));
    },
    triggerRepaint: () => {},
  };
  return map;
}

const renderLayer = (map: any) => render(<MapContext.Provider value={map}><ModelRepoLayer /></MapContext.Provider>);

const point = (id: string, title: string) => ({
  features: [{ properties: { id, lat: 48.858, lon: 2.294, title } }],
});

/** 可手动放行的 fetch 响应对（info + model 两路）。 */
function deferredResponse(ok = true) {
  let resolve!: (r: any) => void;
  const promise = new Promise<any>((res) => { resolve = res; });
  return { promise, resolve, ok };
}

let mounted: { el: HTMLElement } | undefined;

describe("ModelRepoLayer loadModel 竞态守卫", () => {
  beforeEach(() => {
    useMapStore.setState({ activeLayerIds: new Set(["osint-3dmr"]) });
    (maplibregl.Popup as any).__popups.length = 0;
    (setDeckLayerGroup as any).mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    mounted = undefined;
  });

  it("连点两个模型、旧下载后完成：最终只显示第二个模型，且没有多余弹窗", async () => {
    const map = fakeMap();
    const searchResp = { ok: true, status: 200, json: async () => [] };
    const infoA = deferredResponse(), modelA = deferredResponse();
    const okJson = { ok: true, status: 200, json: async () => ({ author: "a", date: "d", license: "l", desc: "x" }), arrayBuffer: async () => new ArrayBuffer(8) };
    const stub = vi.fn(async (url: string) => {
      if (url.includes("/api/info/A")) return infoA.promise;
      if (url.includes("/api/model/A")) return modelA.promise;
      if (url.includes("/api/info/B") || url.includes("/api/model/B")) return okJson;
      return searchResp;
    });
    vi.stubGlobal("fetch", stub as any);

    mounted = { el: document.createElement("div") };
    const { container, unmount } = renderLayer(map);
    mounted.el = container;

    await act(async () => { map.fire("click", point("A", "铁塔"), MODELS3D_PICK_LAYERS[1]); });
    // A 的下载还挂着，「加载中」提示在
    expect(container.textContent).toContain("铁塔");
    expect((setDeckLayerGroup as any).mock.calls.filter((c: any) => c[2].length > 0)).toHaveLength(0);

    await act(async () => { map.fire("click", point("B", "凯旋门"), MODELS3D_PICK_LAYERS[1]); });
    // B 立刻完成：挂上 B 的图层 + B 的弹窗
    const withLayers = (setDeckLayerGroup as any).mock.calls.filter((c: any) => c[2].length > 0);
    expect(withLayers).toHaveLength(1);
    expect(withLayers[0][0]).toBe(map);
    expect(withLayers[0][1]).toBe("modelrepo");
    expect((maplibregl.Popup as any).__popups).toHaveLength(1);
    expect((maplibregl.Popup as any).__popups[0].html).toContain("凯旋门");

    // 旧请求 A 此刻才完成：不得覆盖 B，也不得多弹窗/多图层
    await act(async () => {
      infoA.resolve({ ok: true, status: 200, json: async () => ({}) });
      modelA.resolve({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) });
    });
    expect((setDeckLayerGroup as any).mock.calls.filter((c: any) => c[2].length > 0)).toHaveLength(1);
    expect((maplibregl.Popup as any).__popups).toHaveLength(1);
    expect((maplibregl.Popup as any).__popups[0].html).toContain("凯旋门");
    unmount();
  });

  it("加载中卸载组件：await 恢复后不再调用 setDeckLayerGroup、不弹窗", async () => {
    const map = fakeMap();
    const searchResp = { ok: true, status: 200, json: async () => [] };
    const infoA = deferredResponse(), modelA = deferredResponse();
    const stub = vi.fn(async (url: string) => {
      if (url.includes("/api/info/A")) return infoA.promise;
      if (url.includes("/api/model/A")) return modelA.promise;
      return searchResp;
    });
    vi.stubGlobal("fetch", stub as any);

    const { container, unmount } = renderLayer(map);
    await act(async () => { map.fire("click", point("A", "铁塔"), MODELS3D_PICK_LAYERS[1]); });
    expect(container.textContent).toContain("铁塔");
    const callsAtUnmount = (setDeckLayerGroup as any).mock.calls.length;

    unmount();
    expect((maplibregl.Popup as any).__popups).toHaveLength(0);

    await act(async () => {
      infoA.resolve({ ok: true, status: 200, json: async () => ({}) });
      modelA.resolve({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) });
    });
    // 卸载后不得有任何新的图层组调用（含 catch 分支的 clearModel 与弹窗）
    expect((setDeckLayerGroup as any).mock.calls).toHaveLength(callsAtUnmount);
    expect((maplibregl.Popup as any).__popups).toHaveLength(0);
  });

  it("过期加载失败（旧请求后报错）：不弹失败提示、不清新加载的提示", async () => {
    const map = fakeMap();
    const searchResp = { ok: true, status: 200, json: async () => [] };
    const infoA = deferredResponse(false), modelA = deferredResponse(false);
    const okJson = { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(8) };
    const stub = vi.fn(async (url: string) => {
      if (url.includes("/api/info/A")) return infoA.promise;
      if (url.includes("/api/model/A")) return modelA.promise;
      if (url.includes("/api/info/B") || url.includes("/api/model/B")) return okJson;
      return searchResp;
    });
    vi.stubGlobal("fetch", stub as any);

    const { container, unmount } = renderLayer(map);
    await act(async () => { map.fire("click", point("A", "铁塔"), MODELS3D_PICK_LAYERS[1]); });
    await act(async () => { map.fire("click", point("B", "凯旋门"), MODELS3D_PICK_LAYERS[1]); });
    expect(container.textContent).not.toContain("铁塔"); // B 完成后 loading 已清，且标题换成了 B

    // A 的两路都失败（info 返回 ok:false 会让 Promise.all 里的 json 兜底为 null，
    // 真正抛错的是 model 响应 ok:false）：过期加载不得弹「加载失败」
    await act(async () => {
      infoA.resolve({ ok: false, status: 404, json: async () => { throw new Error("404"); } });
      modelA.resolve({ ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) });
    });
    expect((maplibregl.Popup as any).__popups).toHaveLength(1); // 只有 B 的详情弹窗
    expect((maplibregl.Popup as any).__popups[0].kind).toBe("html");
    unmount();
  });
});
