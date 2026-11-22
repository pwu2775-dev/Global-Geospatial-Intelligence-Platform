import { Ellipsoid } from "cesium";
import { describe, expect, it, vi } from "vitest";

// jsdom 没有 WebGL 上下文：外观/图元构造需要真实 RenderState，用轻量替身只测组装与清理逻辑
vi.mock("cesium", async (importOriginal) => {
  const actual = await importOriginal<typeof import("cesium")>();
  return {
    ...actual,
    PolylineColorAppearance: class { translucent = true; },
    GroundPolylinePrimitive: class {
      constructor(options: any) { Object.assign(this, options); }
      // 真实实现：地形高度表初始化完成后才允许建同步图元
      static initializeTerrainHeights = () => Promise.resolve();
    },
  };
});

import { installCesiumGraticule } from "./cesiumGraticuleLayer";

describe("地球 Cesium 经纬网", () => {
  it("贴地线用 groundPrimitives（等地形高度表就绪后建），标签只在朝向相机时显示，拆除后不残留", async () => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { cb(0); return 0; });
    const added: any[] = [];
    const entities = new Map<string, any>();
    const render = vi.fn();
    const viewer: any = {
      isDestroyed: () => false,
      scene: {
        globe: { ellipsoid: Ellipsoid.WGS84 },
        requestRender: render,
        groundPrimitives: {
          add: (p: any) => { added.push(p); return p; },
          remove: (p: any) => { const i = added.indexOf(p); if (i >= 0) added.splice(i, 1); },
        },
      },
      camera: { positionWC: { x: 0, y: 0, z: 2e7 } },
      entities: {
        add: (e: any) => { entities.set(e.id, e); return e; },
        getById: (id: string) => entities.get(id),
        remove: (e: any) => { entities.delete(e.id); },
      },
    };
    const dispose = installCesiumGraticule(viewer, 30);
    expect(added).toHaveLength(0);          // 高度表 promise 未决前不建图元（否则渲染循环会抛错）
    await Promise.resolve(); await Promise.resolve();
    expect(added).toHaveLength(1);
    expect(added[0].geometryInstances).toHaveLength(17); // 30°：11 纬线 + 6 经线（不含 ±180 重复）
    expect(entities.size).toBeGreaterThan(0);
    expect([...entities.values()].every(e => e.id.startsWith("cesium-graticule-label-"))).toBe(true);
    expect(render).toHaveBeenCalled();
    dispose();
    expect(added).toHaveLength(0);
    expect(entities.size).toBe(0);
  });

  it("高度表就绪前就被关掉：不会再补建图元", async () => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { cb(0); return 0; });
    const added: any[] = [];
    const viewer: any = {
      isDestroyed: () => false,
      scene: { globe: { ellipsoid: Ellipsoid.WGS84 }, requestRender: vi.fn(), groundPrimitives: { add: (p: any) => { added.push(p); return p; }, remove: vi.fn() } },
      camera: { positionWC: { x: 0, y: 0, z: 2e7 } },
      entities: { add: (e: any) => e, getById: () => undefined, remove: vi.fn() },
    };
    const dispose = installCesiumGraticule(viewer, 30);
    dispose();
    await Promise.resolve(); await Promise.resolve();
    expect(added).toHaveLength(0);
  });
});
