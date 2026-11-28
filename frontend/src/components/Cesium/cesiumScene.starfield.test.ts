/**
 * 星表加载失败的可见提示回归。
 *
 * 曾状：CATALOG_URL 拉取失败只 console.warn 一句硬编码中文，三维星空静默为空。
 * 现在 installStarfield 接入 layerStatusStore（loading → ok / error），状态栏
 * 「信源异常」给出三语提示（mapDiagnostics.starfieldLoadFailed），离开三维工作区
 * 时清掉条目、不污染二维地图的状态栏。
 */

import { describe, expect, it, vi, beforeEach } from "vitest";

// cesium 只在 installStarfield 里用到这几个成员，stub 即可（模块顶层不执行任何渲染）
vi.mock("cesium", () => ({
  PointPrimitiveCollection: class { add() {} },
  Cartesian3: class { constructor(public x = 0, public y = 0, public z = 0) {} },
  Color: class { constructor(public r = 0, public g = 0, public b = 0, public a = 0) {} },
  Matrix3: class { IDENTITY = {} },
  Matrix4: class { static fromRotationTranslation() { return {}; } },
  Transforms: { computeTemeToPseudoFixedMatrix: () => ({}) },
}));
vi.mock("../../utils/cesium/starCatalog", () => ({
  CATALOG_URL: "https://catalog.test/hyg",
  decodeCatalog: () => ({ ra: [], dec: [], mag: [], ci: [] }),
  countUpToMag: () => 0,
  directionOf: () => [0, 0, 1],
  starStyle: () => ({ size: 1, rgb: [255, 255, 255], alpha: 1 }),
}));

import { installStarfield } from "./cesiumScene";
import { useLayerStatusStore } from "../../store/layerStatusStore";

const statusOf = () => useLayerStatusStore.getState().status["cesium-starfield"];

function fakeViewer() {
  const preRender: ((...a: any[]) => void)[] = [];
  const removeListener = vi.fn();
  return {
    scene: {
      moon: null, skyBox: null, backgroundColor: null,
      primitives: { add: () => ({}), remove: () => {} },
      preRender: { addEventListener: (f: (...a: any[]) => void) => { preRender.push(f); return removeListener; } },
      requestRender: () => {},
      camera: { positionCartographic: { height: 1e6 }, positionWC: {} },
    },
    clock: { currentTime: 0 },
    isDestroyed: () => false,
  } as any;
}

beforeEach(() => {
  useLayerStatusStore.getState().clear("cesium-starfield");
});

describe("installStarfield 的图层状态上报", () => {
  it("加载成功：loading → ok", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) })));
    const viewer = fakeViewer();
    const cleanup = installStarfield(viewer);
    expect(statusOf()?.state).toBe("loading");
    await vi.waitFor(() => expect(statusOf()?.state).toBe("ok"));
    cleanup();
    expect(statusOf()).toBeUndefined(); // 清理时撤掉条目
    vi.unstubAllGlobals();
  });

  it("加载失败：error + 三语诊断 id，console 为英文", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })));
    const viewer = fakeViewer();
    const cleanup = installStarfield(viewer);
    await vi.waitFor(() => expect(statusOf()?.state).toBe("error"));
    expect(statusOf()?.diagnosticId).toBe("starfieldLoadFailed");
    expect(statusOf()?.message).toContain("404");
    // console 文案不再有中文
    expect(warn.mock.calls[0][0]).not.toMatch(/[\u4e00-\u9fff]/);
    cleanup();
    expect(statusOf()).toBeUndefined();
    warn.mockRestore();
    vi.unstubAllGlobals();
  });

  it("卸载后晚到的失败不上报（alive 守卫）", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let resolveFetch!: (r: any) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise((res) => { resolveFetch = res; })));
    const viewer = fakeViewer();
    const cleanup = installStarfield(viewer);
    expect(statusOf()?.state).toBe("loading");
    cleanup();
    resolveFetch({ ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) });
    await new Promise((r) => setTimeout(r, 0));
    expect(statusOf()).toBeUndefined();
    warn.mockRestore();
    vi.unstubAllGlobals();
  });
});
