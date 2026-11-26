/** @vitest-environment jsdom */

/**
 * 疏散 / 野火 / 地震三个推演面板的渲染级三语检查：不只查目录表，而是真的把
 * 组件挂起来，确认容器标题/按钮在三种语言下取到对应文案，且英日界面不再漏出
 * 中文。任何在模块顶层调用 useCatalog / textOf 的写法都会在这里挂掉（模块顶层
 * 取词只会拿到首次加载时的语言）。
 */

import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react-dom/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

// 面板只用到 apiClient 的 get/post；离线 mock 让首屏的目录拉取走静默失败分支
vi.mock("../../api/client", () => ({
  default: {
    get: vi.fn(() => Promise.reject(new Error("offline"))),
    post: vi.fn(() => Promise.reject(new Error("offline"))),
  },
}));
// useMap 只需要一个可空的 map 句柄，不必把 maplibre 拉进 jsdom
vi.mock("../MapView/MapView", () => ({ useMap: () => null }));

import { useLanguageStore } from "../../i18n/store";
import type { Language } from "../../i18n/types";
import EvacuationPanel from "./EvacuationPanel";
import WildfirePanel from "./WildfirePanel";
import EarthquakePanel from "./EarthquakePanel";

function renderIn(language: Language, node: React.ReactElement) {
  act(() => { useLanguageStore.setState({ language, manual: true }); });
  return render(node);
}

const CASES: {
  name: string;
  panel: () => React.ReactElement;
  zh: string[];
  en: string[];
  ja: string[];
}[] = [
  {
    name: "EvacuationPanel",
    panel: () => <EvacuationPanel />,
    zh: ["灾害情景", "疏散起点", "待疏散区域半径", "运行推演"],
    en: ["Hazard scenario", "Evacuation origin", "Evacuation area radius", "Run simulation"],
    ja: ["災害シナリオ", "避難起点", "避難対象区域の半径", "推演を実行"],
  },
  {
    name: "WildfirePanel",
    panel: () => <WildfirePanel />,
    zh: ["起火点位置", "可燃物含水率", "气象条件", "运行推演"],
    en: ["Ignition point", "Fuel moisture content", "Weather conditions", "Run simulation"],
    ja: ["出火点の位置", "可燃物含水率", "気象条件", "推演を実行"],
  },
  {
    name: "EarthquakePanel",
    panel: () => <EarthquakePanel />,
    zh: ["震中位置", "震级来源", "震级 Mw", "震源深度", "运行推演"],
    en: ["Epicenter", "Magnitude source", "Magnitude Mw", "Focal depth", "Run simulation"],
    ja: ["震央位置", "マグニチュードのソース", "マグニチュード Mw", "震源深さ", "推演を実行"],
  },
];

describe("推演面板渲染期取词", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  for (const testCase of CASES) {
    it(`${testCase.name} 中文`, () => {
      renderIn("zh-CN", testCase.panel());
      for (const text of testCase.zh) expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
    });

    it(`${testCase.name} 英文（且不漏出中文标题）`, () => {
      renderIn("en", testCase.panel());
      for (const text of testCase.en) expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
      // 有些术语（如「可燃物含水率」）中日同形，是正常共享，不算漏译
      for (const text of testCase.zh.filter((t) => !testCase.en.includes(t))) {
        expect(screen.queryByText(text), text).toBeNull();
      }
    });

    it(`${testCase.name} 日文（且不漏出中文标题）`, () => {
      renderIn("ja", testCase.panel());
      for (const text of testCase.ja) expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
      for (const text of testCase.zh.filter((t) => !testCase.ja.includes(t))) {
        expect(screen.queryByText(text), text).toBeNull();
      }
    });
  }
});

// ── 结果分支：卡片标题、表头、枚举译名同样随语言 ──
// 结果结构用最小可用夹具（只填面板真正读到的字段），后端原文（advisory /
// disclaimer / site_note / 聚落名）故意留中文，验证它们作为数据原样展示。

const EVAC_RESULT = {
  type: "FeatureCollection",
  features: [],
  summary: {
    population_estimate: 12000,
    population_estimated: true,
    weather: {
      temperature_c: 21.4, humidity: 60, precipitation: 0.2, cloud_cover: 30,
      wind_speed_kmh: 12, wind_from_deg: 225, observed_at: "2026-01-02T03:04:00Z", mode: "current",
    },
    by_category: {
      shelter: [{
        category: "shelter", name: "人民公园避难所", lat: 0, lon: 0, distance_km: 1.2,
        profile: "walking", routed: true, duration_s: 900, weather_note: "",
        safety: "safe", route_crosses: [], route_crosses_count: 0, in_time: true, time_margin_s: 600,
      }],
      plaza: [], station: [], airport: [], highway: [],
    },
    best_overall: { category: "shelter", name: "最近安置点", duration_s: 900 },
    hazard: {
      kind: "wildfire", label: "野火", zone_count: 2, origin_in_hazard: "lethal",
      deadline_s: 1800, hazard_already_present: false, deadline_note: null,
      advisory: "后端建议原文", safe_candidate_count: 1, unsafe_candidate_count: 0,
    },
  },
  meta: {
    origin: { lat: 1, lon: 2 }, radius_km: 3, search_radius_km: 15,
    category_names: { shelter: "人防/掩蔽设施", plaza: "广场/开阔地", station: "火车站/铁路站", airport: "机场", highway: "对外高速/快速路" },
    sources: { hazard: "ok" }, degraded: false, disclaimer: "后端免责声明原文",
  },
};

const WILDFIRE_RESULT = {
  type: "FeatureCollection",
  features: [],
  summary: {
    spread_rates: { head_mh: 300, backing_mh: 50, flank_mh: 120, lb_ratio: 2.5 },
    steps: [{ hours: 1, area_km2: 0.4 }, { hours: 3, area_km2: 1.9 }],
    affected_places: [{ name: "某村", population: 12000, distance_km: 2.4 }],
    affected_facilities: [{ name: "某变电站", category: "power", distance_km: 1.1 }],
    affected_population: 12000,
  },
  meta: {
    ignition_point: { lat: 1, lon: 2 }, fuel_moisture_pct: 10, scenario: null,
    weather: {
      temperature_c: 25, humidity: 40, precipitation: 0, cloud_cover: 10,
      wind_speed_kmh: 18, wind_from_deg: 90, observed_at: "2026-01-02T03:04:00Z", mode: "current",
    },
    downwind_bearing: 270, sources: { weather: "ok", population: "ok" }, degraded: false,
    disclaimer: "后端免责声明原文",
  },
};

const EARTHQUAKE_RESULT = {
  type: "FeatureCollection",
  features: [],
  summary: {
    intensity_rings: [{ level: 6, radius_km: 30.2, label: "VI度 — 后端原文" }],
    site_note: "震中地形起伏适中",
    casualties: { exposed_population: 240000, fatalities: 12, injuries: 300 },
  },
  meta: {
    epicenter: { lat: 1, lon: 2 }, magnitude: 6.5, depth_km: 10, earthquake: null,
    elevation_m: 120, epicenter_intensity: 7.2,
    sources: { elevation: "ok", population: "ok" }, degraded: false,
    disclaimer: "后端免责声明原文",
  },
};

describe("推演面板结果分支取词", () => {
  afterEach(async () => {
    cleanup();
    const { useEvacuationStore } = await import("../../store/evacuationStore");
    const { useWildfireStore } = await import("../../store/wildfireStore");
    const { useEarthquakeStore } = await import("../../store/earthquakeStore");
    act(() => {
      useEvacuationStore.setState({ result: null, hazardKind: null, hazardSourceResult: null });
      useWildfireStore.setState({ result: null });
      useEarthquakeStore.setState({ result: null });
    });
  });

  it("疏散面板：灾害条件与候选行随语言", async () => {
    const { useEvacuationStore } = await import("../../store/evacuationStore");
    const { useEvacuationProgressStore } = await import("../../store/evacuationProgressStore");
    act(() => {
      useEvacuationStore.setState({ result: EVAC_RESULT as never });
      useEvacuationProgressStore.setState({ elapsedS: 300, maxElapsedS: 900 });
    });

    const zh = renderIn("zh-CN", <EvacuationPanel />);
    expect(screen.getAllByText("灾害条件").length).toBeGreaterThan(0);
    expect(screen.getAllByText("域内人口").length).toBeGreaterThan(0);
    expect(screen.getAllByText("安全候选").length).toBeGreaterThan(0);
    expect(screen.getAllByText("未穿越危险区").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/致命/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("疏散进度").length).toBeGreaterThan(0);
    expect(screen.getAllByText("20 分钟/秒").length).toBeGreaterThan(0);
    expect(screen.getAllByText("已过 5 分钟").length).toBeGreaterThan(0);
    zh.unmount();

    renderIn("ja", <EvacuationPanel />);
    expect(screen.getAllByText("災害条件").length).toBeGreaterThan(0);
    expect(screen.getAllByText("安全な候補").length).toBeGreaterThan(0);
    expect(screen.getAllByText("危険区域を通過していません").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/致命的/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("避難の進捗").length).toBeGreaterThan(0);
    expect(screen.getAllByText("20分/秒").length).toBeGreaterThan(0);
    expect(screen.getAllByText("経過 5分").length).toBeGreaterThan(0);
    // 后端原文仍是数据，原样展示
    expect(screen.getAllByText("人民公园避难所").length).toBeGreaterThan(0);
  });

  it("野火面板：速率行与时间步表头随语言", async () => {
    const { useWildfireStore } = await import("../../store/wildfireStore");
    act(() => { useWildfireStore.setState({ result: WILDFIRE_RESULT as never, stepValue: 3 }); });

    const zh = renderIn("zh-CN", <WildfirePanel />);
    expect(screen.getAllByText("蔓延速率").length).toBeGreaterThan(0);
    expect(screen.getAllByText("头火（顺风）").length).toBeGreaterThan(0);
    expect(screen.getAllByText("各时间步过火面积").length).toBeGreaterThan(0);
    expect(screen.getAllByText("火场范围内聚落（1）").length).toBeGreaterThan(0);
    zh.unmount();

    renderIn("ja", <WildfirePanel />);
    expect(screen.getAllByText("延焼速度").length).toBeGreaterThan(0);
    expect(screen.getAllByText("頭火（追い風）").length).toBeGreaterThan(0);
    expect(screen.getAllByText("時間ステップ別の延焼面積").length).toBeGreaterThan(0);
    expect(screen.getAllByText("火災範囲内の集落（1）").length).toBeGreaterThan(0);
  });

  it("地震面板：烈度与等震圈随语言", async () => {
    const { useEarthquakeStore } = await import("../../store/earthquakeStore");
    act(() => { useEarthquakeStore.setState({ result: EARTHQUAKE_RESULT as never }); });

    const zh = renderIn("zh-CN", <EarthquakePanel />);
    expect(screen.getAllByText("震中烈度").length).toBeGreaterThan(0);
    expect(screen.getAllByText("7.2 度").length).toBeGreaterThan(0);
    expect(screen.getAllByText("等震圈（由内向外）").length).toBeGreaterThan(0);
    // 烈度档位用目录译名，不是后端中文 label
    expect(screen.getAllByText(/少数房屋轻微损坏/).length).toBeGreaterThan(0);
    zh.unmount();

    renderIn("ja", <EarthquakePanel />);
    expect(screen.getAllByText("震央の震度").length).toBeGreaterThan(0);
    expect(screen.getAllByText("震度7.2").length).toBeGreaterThan(0);
    expect(screen.getAllByText("等震線リング（内側から外側へ）").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/少数の建物に軽微な損傷/).length).toBeGreaterThan(0);
  });
});
