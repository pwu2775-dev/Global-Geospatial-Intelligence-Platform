import { describe, it, expect, vi, afterEach } from "vitest";
import { frameProjector, _resetFrameProjectorCache, DEM_SAMPLES_PER_FRAME } from "./frameProjector";

afterEach(() => { vi.restoreAllMocks(); _resetFrameProjectorCache(); });

/** 假 map：transform.locationToScreenPoint 按 "x=lng, y=lat - 高程/100" 投影，便于断言高程确实被用上。 */
class FakeLngLat {
  constructor(public lng: number, public lat: number) {}
  wrap() { return this; }
}

function fakeMap(opts: { terrain: boolean; zoom?: number; elev?: (lng: number, lat: number) => number }) {
  const elev = opts.elev ?? (() => 500);
  // 与真实 MapLibre 一致：内部会调 lnglat.wrap()，传普通对象会抛 "wrap is not a function"
  // （第一版实现就是这么挂的：异常被画布 try/catch 吞掉，缓存永远写不进去，卡顿毫无改善）
  const terrain = opts.terrain ? {
    getElevationForLngLat: vi.fn((ll: FakeLngLat) => { ll.wrap(); return elev(ll.lng, ll.lat); }),
    getElevationForLngLatZoom: vi.fn((ll: FakeLngLat) => { ll.wrap(); return elev(ll.lng, ll.lat); }),
  } : undefined;
  const transform = {
    locationToScreenPoint: vi.fn((ll: { lng: number; lat: number }, t?: any) => {
      const e = t ? t.getElevationForLngLat(ll, transform) : 0;
      return { x: ll.lng, y: ll.lat - e / 100 };
    }),
  };
  return {
    terrain, transform, style: {},
    getZoom: () => opts.zoom ?? 6,
    getCenter: () => new FakeLngLat(0, 0),
    project: vi.fn(([lng, lat]: [number, number]) => ({ x: lng, y: lat })),
  } as any;
}

describe("frameProjector", () => {
  it("没有三维地形时直接走 map.project（本来就只有 ~0.2µs，不需要缓存）", () => {
    const map = fakeMap({ terrain: false });
    const p = frameProjector(map)(10, 20);
    expect(p).toEqual({ x: 10, y: 20 });
    expect(map.project).toHaveBeenCalledTimes(1);
  });

  it("有地形时仍按真实高程投影（贴地不变），结果与逐点查询一致", () => {
    const map = fakeMap({ terrain: true, elev: () => 1200 });
    const p = frameProjector(map)(10, 20);
    expect(p.x).toBe(10);
    expect(p.y).toBeCloseTo(20 - 12);
  });

  it("同一网格内的大量点只查一次 DEM——这是修复 58µs/次×1.9 万次/帧 卡顿的核心", () => {
    const map = fakeMap({ terrain: true });
    const project = frameProjector(map);
    for (let i = 0; i < 1000; i++) project(10 + i * 1e-6, 20);
    expect(map.terrain.getElevationForLngLat).toHaveBeenCalledTimes(1);
  });

  it("跨帧复用缓存：下一帧新建投影器也不重复查询", () => {
    const map = fakeMap({ terrain: true });
    frameProjector(map)(10, 20);
    frameProjector(map)(10, 20);
    expect(map.terrain.getElevationForLngLat).toHaveBeenCalledTimes(1);
  });

  it("单个缓存条目过期后在下次访问时重新查询（DEM 瓦片陆续加载，早期查到的 0 不能一直沿用）", () => {
    const map = fakeMap({ terrain: true });
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    frameProjector(map)(10, 20);
    now = 5000;
    frameProjector(map)(10, 20);
    expect(map.terrain.getElevationForLngLat).toHaveBeenCalledTimes(1); // 未过期（最短 8s）
    now = 20000;
    frameProjector(map)(10, 20);
    expect(map.terrain.getElevationForLngLat).toHaveBeenCalledTimes(2);
  });

  it("每帧 DEM 采样有预算：粒子快速跨格时不会一帧里查上百次（倾斜视角实测 205 次/帧、40ms）", () => {
    const map = fakeMap({ terrain: true, zoom: 10 });
    const project = frameProjector(map);
    for (let i = 0; i < 500; i++) project(10 + i * 0.05, 20); // 500 个不同精细格
    expect(map.terrain.getElevationForLngLat.mock.calls.length).toBeLessThanOrEqual(DEM_SAMPLES_PER_FRAME);
  });

  it("预算用尽时退回粗网格的高程（同一粗格内的点共用），而不是退回 0 让轨迹掉到海平面", () => {
    const map = fakeMap({ terrain: true, zoom: 10, elev: () => 3000 });
    const project = frameProjector(map);
    for (let i = 0; i < DEM_SAMPLES_PER_FRAME; i++) project(50 + i * 0.05, 20); // 先把预算耗尽
    const p = project(10.001, 20);                                              // 新精细格，预算已无
    expect(p.y).toBeCloseTo(20 - 30); // 仍按 3000m 投影（fake 里 y = lat - 高程/100）
  });

  it("下一帧预算重置，精细格逐步补齐", () => {
    const map = fakeMap({ terrain: true, zoom: 10 });
    for (let f = 0; f < 4; f++) {
      const project = frameProjector(map);
      for (let i = 0; i < 40; i++) project(10 + i * 0.05, 20);
    }
    // 40 个精细格、每帧补 12 个，四帧内全部补齐后不再查询
    const before = map.terrain.getElevationForLngLat.mock.calls.length;
    const project = frameProjector(map);
    for (let i = 0; i < 40; i++) project(10 + i * 0.05, 20);
    expect(map.terrain.getElevationForLngLat.mock.calls.length).toBe(before);
  });

  it("缩放级别变化后网格换算重建，不沿用上一级别的粗网格", () => {
    let zoom = 6;
    const map = fakeMap({ terrain: true });
    map.getZoom = () => zoom;
    frameProjector(map)(10, 20);
    zoom = 9;
    frameProjector(map)(10, 20);
    expect(map.terrain.getElevationForLngLat).toHaveBeenCalledTimes(2);
  });
});
