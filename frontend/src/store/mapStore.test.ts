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
