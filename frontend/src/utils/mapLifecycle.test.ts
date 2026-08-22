import { describe, expect, it, vi } from "vitest";
import type maplibregl from "maplibre-gl";
import {
  disposeMap,
  getMapPhase,
  isMapActive,
  registerMapDisposer,
} from "./mapLifecycle";

function createMap(): maplibregl.Map {
  return {} as maplibregl.Map;
}

describe("mapLifecycle", () => {
  it("按注册顺序执行每个 disposer 且 release 与重复 dispose 都不会重复执行", () => {
    const map = createMap();
    const calls: string[] = [];
    const releaseA = registerMapDisposer(map, () => calls.push("a"));
    const releaseB = registerMapDisposer(map, () => calls.push("b"));

    disposeMap(map);
    releaseA();
    releaseB();
    disposeMap(map);

    expect(calls).toEqual(["a", "b"]);
    expect(getMapPhase(map)).toBe("disposed");
  });

  it("一个 disposer 抛异常时仍执行后续 disposer 并记录警告", () => {
    const map = createMap();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = new Error("cleanup failed");
    const calls: string[] = [];
    registerMapDisposer(map, () => {
      calls.push("a");
      throw error;
    });
    registerMapDisposer(map, () => calls.push("b"));

    disposeMap(map);

    expect(calls).toEqual(["a", "b"]);
    expect(warning).toHaveBeenCalledWith("[mapLifecycle]", error);
    expect(getMapPhase(map)).toBe("disposed");
    warning.mockRestore();
  });

  it("disposed 后登记的新 disposer 立即执行且只执行一次", () => {
    const map = createMap();
    disposeMap(map);
    const cleanup = vi.fn();

    const release = registerMapDisposer(map, cleanup);
    release();
    disposeMap(map);

    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("初始 phase 为 active，只有 active phase 才是活跃 map", () => {
    const map = createMap();

    expect(getMapPhase(map)).toBe("active");
    expect(isMapActive(map)).toBe(true);

    disposeMap(map);

    expect(getMapPhase(map)).toBe("disposed");
    expect(isMapActive(map)).toBe(false);
  });

  it("dispose 中 disposer 执行期间处于 disposing 阶段且不再活跃", () => {
    const map = createMap();
    registerMapDisposer(map, () => {
      expect(getMapPhase(map)).toBe("disposing");
      expect(isMapActive(map)).toBe(false);
    });

    disposeMap(map);

    expect(getMapPhase(map)).toBe("disposed");
  });

  it("dispose 中注册的 disposer 立即执行且不会漏掉", () => {
    const map = createMap();
    const calls: string[] = [];
    registerMapDisposer(map, () => {
      calls.push("a");
      registerMapDisposer(map, () => {
        expect(getMapPhase(map)).toBe("disposing");
        expect(isMapActive(map)).toBe(false);
        calls.push("nested");
      });
    });
    registerMapDisposer(map, () => calls.push("b"));

    disposeMap(map);

    expect(calls).toEqual(["a", "nested", "b"]);
    expect(getMapPhase(map)).toBe("disposed");
  });
});
