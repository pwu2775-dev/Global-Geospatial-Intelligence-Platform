import { describe, it, expect, vi } from "vitest";
import { syncGeoJSONData, setPaintIfChanged } from "./mapSourceSync";

const fc = (n: number): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: Array.from({ length: n }, () => ({ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: {} })),
});

describe("syncGeoJSONData", () => {
  it("同一个数据对象重复推送只 setData 一次——reconcile 每帧重跑时不能每次都重新切片", () => {
    const src = { setData: vi.fn() };
    const data = fc(3);
    for (let i = 0; i < 5; i++) syncGeoJSONData(src as any, data);
    expect(src.setData).toHaveBeenCalledTimes(1);
  });

  it("数据换了新对象（真正拉到新数据）才再次 setData", () => {
    const src = { setData: vi.fn() };
    syncGeoJSONData(src as any, fc(1));
    syncGeoJSONData(src as any, fc(1));
    expect(src.setData).toHaveBeenCalledTimes(2);
  });

  it("样式重建后是新的 source 对象，同一份数据要重新推送", () => {
    const data = fc(2);
    const a = { setData: vi.fn() }, b = { setData: vi.fn() };
    syncGeoJSONData(a as any, data);
    syncGeoJSONData(b as any, data);
    expect(a.setData).toHaveBeenCalledTimes(1);
    expect(b.setData).toHaveBeenCalledTimes(1);
  });

  it("source 不存在时安静跳过", () => {
    expect(() => syncGeoJSONData(undefined, fc(1))).not.toThrow();
  });
});

describe("setPaintIfChanged", () => {
  function fakeMap(initial: unknown) {
    let cur = initial;
    return {
      getPaintProperty: vi.fn(() => cur),
      setPaintProperty: vi.fn((_l: string, _p: string, v: unknown) => { cur = v; }),
    } as any;
  }

  it("值（按结构比较）未变时不调用 setPaintProperty——每次调用都会触发 styledata 与全图层重算", () => {
    const map = fakeMap(["case", ["==", ["get", "id"], "X"], 7, 4]);
    setPaintIfChanged(map, "L", "circle-radius", ["case", ["==", ["get", "id"], "X"], 7, 4]);
    expect(map.setPaintProperty).not.toHaveBeenCalled();
  });

  it("值变化时设置一次，之后同值不再重复设置", () => {
    const map = fakeMap(4);
    setPaintIfChanged(map, "L", "circle-radius", 7);
    setPaintIfChanged(map, "L", "circle-radius", 7);
    expect(map.setPaintProperty).toHaveBeenCalledTimes(1);
    expect(map.setPaintProperty).toHaveBeenCalledWith("L", "circle-radius", 7);
  });
});
