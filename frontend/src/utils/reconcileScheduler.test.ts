/**
 * @vitest-environment jsdom
 *
 * reconcileScheduler 的行为断言。
 *
 * 这个模块要解决的具体问题是"styledata/idle 高频触发时不要每次都全量重跑"，
 * 以及"新注册的回调必须立即跑一次"——这两点在肉眼测试里都不直观（需要精确
 * 控制事件时序与 rAF 调度），必须用假时钟/假 rAF 锁定。
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { disposeMap } from "./mapLifecycle";
import { registerReconciler } from "./reconcileScheduler";

/** 最小 fake map：只需 on/off 能记录并可手动触发即可，不依赖真实 MapLibre 内部实现。 */
function fakeMap() {
  const handlers: Record<string, Set<() => void>> = { styledata: new Set(), idle: new Set() };
  return {
    on: vi.fn((evt: string, cb: () => void) => { handlers[evt]?.add(cb); }),
    off: vi.fn((evt: string, cb: () => void) => { handlers[evt]?.delete(cb); }),
    fire(evt: "styledata" | "idle") { for (const cb of [...handlers[evt]]) cb(); },
  } as any;
}

describe("registerReconciler", () => {
  let rafCallbacks: FrameRequestCallback[];
  let cancelRaf: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    rafCallbacks = [];
    cancelRaf = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.stubGlobal("cancelAnimationFrame", cancelRaf);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const flushRaf = () => {
    const pending = rafCallbacks; rafCallbacks = [];
    for (const cb of pending) cb(0);
  };

  it("注册时立即执行一次", () => {
    const map = fakeMap();
    const cb = vi.fn();
    registerReconciler(map, cb);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("styledata 触发后经 rAF 合批执行，而非同步立即执行第二次", () => {
    const map = fakeMap();
    const cb = vi.fn();
    registerReconciler(map, cb);
    cb.mockClear();

    map.fire("styledata");
    expect(cb).toHaveBeenCalledTimes(0);   // 尚未 flush rAF
    flushRaf();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("同一帧内连续多次 styledata/idle 只合批执行一次——这是本模块存在的核心目的", () => {
    const map = fakeMap();
    const cb = vi.fn();
    registerReconciler(map, cb);
    cb.mockClear();

    map.fire("styledata");
    map.fire("styledata");
    map.fire("idle");
    map.fire("styledata");
    flushRaf();
    expect(cb).toHaveBeenCalledTimes(1);   // 不是 4 次
  });

  it("多个图层共用同一对 map 级监听器：各自的回调独立、互不干扰", () => {
    const map = fakeMap();
    const cbA = vi.fn(), cbB = vi.fn();
    registerReconciler(map, cbA);
    registerReconciler(map, cbB);
    cbA.mockClear(); cbB.mockClear();

    map.fire("idle");
    flushRaf();
    expect(cbA).toHaveBeenCalledTimes(1);
    expect(cbB).toHaveBeenCalledTimes(1);
  });

  it("取消注册后不再被调用，但同批次里的其他回调不受影响", () => {
    const map = fakeMap();
    const cbA = vi.fn(), cbB = vi.fn();
    const unregisterA = registerReconciler(map, cbA);
    registerReconciler(map, cbB);
    cbA.mockClear(); cbB.mockClear();

    unregisterA();
    map.fire("styledata");
    flushRaf();
    expect(cbA).toHaveBeenCalledTimes(0);
    expect(cbB).toHaveBeenCalledTimes(1);
  });

  it("单个回调抛异常不影响同批次里的其他回调执行", () => {
    const map = fakeMap();
    const bad = vi.fn(() => { throw new Error("boom"); });
    const good = vi.fn();
    registerReconciler(map, bad);
    registerReconciler(map, good);
    bad.mockClear(); good.mockClear();
    vi.spyOn(console, "warn").mockImplementation(() => {});

    map.fire("idle");
    expect(() => flushRaf()).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
  });

  it("不同 map 实例的调度互相独立", () => {
    const mapA = fakeMap(), mapB = fakeMap();
    const cbA = vi.fn(), cbB = vi.fn();
    registerReconciler(mapA, cbA);
    registerReconciler(mapB, cbB);
    cbA.mockClear(); cbB.mockClear();

    mapA.fire("styledata");
    flushRaf();
    expect(cbA).toHaveBeenCalledTimes(1);
    expect(cbB).toHaveBeenCalledTimes(0);
  });

  it("持续数秒以帧率级频率重跑（某个回调非幂等形成自激循环）时警告一次，正常频率不警告", () => {
    const map = fakeMap();
    registerReconciler(map, vi.fn());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);

    // 正常：每秒几次 styledata
    for (let i = 0; i < 20; i++) { now += 250; map.fire("styledata"); flushRaf(); }
    expect(warn).not.toHaveBeenCalled();

    // 自激：连续 4 秒、每秒 60 次
    for (let i = 0; i < 240; i++) { now += 1000 / 60; map.fire("idle"); flushRaf(); }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("reconcile");

    // 只警告一次，不刷屏
    for (let i = 0; i < 240; i++) { now += 1000 / 60; map.fire("idle"); flushRaf(); }
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("地图销毁时取消待执行帧、解绑监听器并阻止后续 reconcile", () => {
    const map = fakeMap();
    const cb = vi.fn();
    registerReconciler(map, cb);
    cb.mockClear();

    map.fire("styledata");
    disposeMap(map);

    expect(cancelRaf).toHaveBeenCalledWith(1);
    expect(map.off).toHaveBeenCalledWith("styledata", expect.any(Function));
    expect(map.off).toHaveBeenCalledWith("idle", expect.any(Function));

    // 测试桩仍保留已取消 callback，模拟最差时序；执行也不能再访问 reconciler。
    flushRaf();
    map.fire("styledata");
    map.fire("idle");
    flushRaf();
    expect(cb).not.toHaveBeenCalled();
  });
});
