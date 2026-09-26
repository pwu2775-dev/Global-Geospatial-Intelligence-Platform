/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it } from "vitest";
import { normalizeActiveLayers, useMapStore } from "./mapStore";

const WEATHER = ["weather-temperatureerature", "weather-precipitationitation", "weather-clouds", "weather-pressure"];

describe("weather layer exclusivity", () => {
  beforeEach(() => {
    useMapStore.getState().setActiveLayers(["aircraft"]);
  });

  it("开启一个天气模式时自动关闭同组其他模式", () => {
    const store = useMapStore.getState();
    store.toggleLayer("weather-temperature");
    store.toggleLayer("weather-clouds");

    const active = useMapStore.getState().activeLayerIds;
    expect(active.has("weather-clouds")).toBe(true);
    expect(WEATHER.filter((id) => active.has(id))).toEqual(["weather-clouds"]);
    expect(active.has("aircraft")).toBe(true);
  });

  it("再次点击当前天气模式会正常关闭", () => {
    const store = useMapStore.getState();
    store.toggleLayer("weather-temperature");
    store.toggleLayer("weather-temperature");

    expect(useMapStore.getState().activeLayerIds.has("weather-temperature")).toBe(false);
  });

  it("批量预设中的冲突天气模式只保留最后一个", () => {
    useMapStore.getState().setActiveLayers([
      "aircraft",
      "weather-temperature",
      "weather-pressure",
      "weather-precipitation",
    ]);

    expect(Array.from(useMapStore.getState().activeLayerIds)).toEqual([
      "aircraft",
      "weather-precipitation",
    ]);
  });

  it("持久化恢复也会清理旧版本留下的冲突模式", () => {
    expect(normalizeActiveLayers(["weather-temperature", "ships", "weather-clouds"])).toEqual([
      "ships",
      "weather-clouds",
    ]);
  });
});

import { LAYER_CONFLICTS, conflictsOf } from "./mapStore";

describe("图层互斥（分层设色地形与其它整幅着色栅格）", () => {
  it("冲突关系是对称的", () => {
    for (const [a, list] of Object.entries(LAYER_CONFLICTS)) {
      for (const b of list) expect(conflictsOf(b)).toContain(a);
    }
    expect(conflictsOf("terrain-hypsometric")).toContain("osint-landcover");
  });

  it("开启分层设色会自动关闭地表覆盖/NDVI/卫星真彩/静止云图，但不动地形阴影与三维地形", () => {
    useMapStore.getState().setActiveLayers(["osint-landcover", "osint-ndvi", "terrain-hillshade", "terrain-3d", "aircraft"]);
    useMapStore.getState().toggleLayer("terrain-hypsometric");
    const on = useMapStore.getState().activeLayerIds;
    expect(on.has("terrain-hypsometric")).toBe(true);
    expect(on.has("osint-landcover")).toBe(false);
    expect(on.has("osint-ndvi")).toBe(false);
    expect(on.has("terrain-hillshade") && on.has("terrain-3d") && on.has("aircraft")).toBe(true);
  });

  it("反向：开启地表覆盖会关掉分层设色；关闭操作不影响其它", () => {
    useMapStore.getState().setActiveLayers(["terrain-hypsometric", "terrain-hillshade"]);
    useMapStore.getState().toggleLayer("osint-landcover");
    expect(useMapStore.getState().activeLayerIds.has("terrain-hypsometric")).toBe(false);
    expect(useMapStore.getState().activeLayerIds.has("osint-landcover")).toBe(true);
    useMapStore.getState().toggleLayer("osint-landcover");
    expect(useMapStore.getState().activeLayerIds.has("terrain-hillshade")).toBe(true);
  });

  it("既有图层之间的组合不受影响（地表覆盖与 NDVI 仍可同开）", () => {
    useMapStore.getState().setActiveLayers(["osint-landcover"]);
    useMapStore.getState().toggleLayer("osint-ndvi");
    expect(useMapStore.getState().activeLayerIds.has("osint-landcover")).toBe(true);
  });

  it("批量设置/恢复时后出现者胜出（与天气模式互斥同一规则）", () => {
    expect(normalizeActiveLayers(["osint-ndvi", "terrain-hypsometric", "ships"])).toEqual(["terrain-hypsometric", "ships"]);
    expect(normalizeActiveLayers(["terrain-hypsometric", "osint-ndvi"])).toEqual(["osint-ndvi"]);
  });
});
