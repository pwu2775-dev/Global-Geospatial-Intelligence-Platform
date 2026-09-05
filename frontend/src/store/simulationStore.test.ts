// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { useSimulationStore, type NuclearResult } from "./simulationStore";

const result = {
  type: "FeatureCollection", features: [], max_radius_km: 1,
  summary: {
    cloud: { cloud_base_m: 1000, cloud_top_m: 2000, cap_radius_m: 500, stem_radius_m: 100, estimated: true, source: "test" },
    fireball: { radius_km: 1 }, crater: { radius_km: 0, depth_m: 0 },
    overpressure: [], thermal: [], radiation: [], fallout: [],
    casualties: { exposed_population: 0, fatalities: 0, injuries: 0, zones: [] },
    facilities: [], facility_count: 0, places: [], fire_risk: { score: 0, level: "低" },
    infrastructure_outage: {
      power: { status: "范围内无相关设施数据", worst_severity: null, destroyed_count: 0, total_count: 0 },
      water: { status: "范围内无相关设施数据", worst_severity: null, destroyed_count: 0, total_count: 0 },
      telecom: { status: "范围内无相关设施数据", worst_severity: null, destroyed_count: 0, total_count: 0 },
    },
  },
  meta: {} as NuclearResult["meta"],
} satisfies NuclearResult;

describe("simulationStore 展示开关", () => {
  beforeEach(() => {
    useSimulationStore.setState({ result: null, showEffectLabels: false, showCloudHeight: false });
  });

  it("范围文字和爆云高度默认关闭", () => {
    const s = useSimulationStore.getState();
    expect(s.showEffectLabels).toBe(false);
    expect(s.showCloudHeight).toBe(false);
  });

  it("切换展示开关不清空推演结果", () => {
    useSimulationStore.getState().setResult(result);
    useSimulationStore.getState().setShowEffectLabels(true);
    useSimulationStore.getState().setShowCloudHeight(true);
    const s = useSimulationStore.getState();
    expect(s.result).toBe(result);
    expect(s.showEffectLabels).toBe(true);
    expect(s.showCloudHeight).toBe(true);
  });
});

describe("simulationStore 持久化", () => {
  it("只固化范围文字这一个展示偏好，不固化爆心/结果等会话状态", () => {
    useSimulationStore.getState().setShowEffectLabels(true);
    const raw = localStorage.getItem("ggip-simulation-settings");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.state.showEffectLabels).toBe(true);
    expect(parsed.state.groundZero).toBeUndefined();
    expect(parsed.state.result).toBeUndefined();
    expect(parsed.state.showCloudHeight).toBeUndefined();
  });
});
