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
